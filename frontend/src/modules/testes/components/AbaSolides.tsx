import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { rotuloDoColaborador } from '../../../shared/lib/pessoas'
import { AlertTriangle, CheckCircle2, RefreshCw, Trash2, Upload } from 'lucide-react'
import { Block } from '../../../shared/components/Block'
import { Button, SmallButton } from '../../../shared/components/Button'
import { Field } from '../../../shared/components/Field'
import { EsqueletoDeTabela } from '../../../shared/components/Esqueleto'
import { Pill, RestrictedBadge } from '../../../shared/components/Pill'
import { apiFetch } from '../../../shared/services/api'
import { formatarData } from '../lib'
import type { CandidatoPessoa, Confianca } from '../solidesProfiler'

/**
 * Importação do Relatório Comportamental (Sólides Profiler), aplicada pelo RH.
 *
 * O fluxo tem três passos porque o do meio é obrigatório: o casamento
 * automático ERRA, e erra calado. Um dos relatórios reais traz um e-mail que
 * pertence à SEGUNDA conta da mesma pessoa — gravar por e-mail escreveria o
 * diagnóstico no usuário errado sem nenhum sinal. Por isso a coluna "Pessoa" é
 * sempre um seletor editável, e as linhas duvidosas nascem DESMARCADAS.
 *
 * O PDF é lido no servidor; esta tela nunca manda o diagnóstico de volta, só
 * `{id, user_id}`. A decisão de quem é o dono é do RH; o conteúdo é do laudo.
 */

/** Espelha `ImportacaoResumo` do backend. */
export interface ImportacaoResumo {
  id: string
  arquivo_nome: string
  nome_no_pdf: string | null
  email_no_pdf: string | null
  realizado_em: string | null
  user_id: string | null
  confianca: Confianca | 'manual' | null
  status: 'pendente' | 'aplicada' | 'descartada' | 'erro'
  erro: string | null
  perfil: string | null
  competencias: number
  texto_incompleto: boolean
  created_at: string
}

/** Quantos PDFs sobem ao mesmo tempo. Dois: um de cada vez é lento com 36
 *  arquivos, e muitos de uma vez só enfileira cold start na Edge Function. */
const SIMULTANEOS = 2

const SINAL: Record<string, { variante: 'ok' | 'info' | 'rev' | 'bad'; texto: string; aviso?: string }> = {
  email: { variante: 'ok', texto: 'e-mail' },
  nome: { variante: 'ok', texto: 'nome' },
  manual: { variante: 'info', texto: 'escolhido' },
  conflito: {
    variante: 'rev',
    texto: 'conflito',
    aviso: 'O e-mail do relatório aponta uma conta e o nome aponta outra. Escolha qual é.',
  },
  ambigua: {
    variante: 'rev',
    texto: 'ambígua',
    aviso: 'Mais de uma conta com este mesmo nome. Escolha qual é.',
  },
  nenhuma: {
    variante: 'bad',
    texto: 'sem cadastro',
    aviso: 'Ninguém cadastrado corresponde. Cadastre a pessoa e use "Reavaliar sugestões".',
  },
}

interface Props {
  avisar: (msg: string) => void
  recarregarTestes: () => Promise<void>
}

export default function AbaSolides({ avisar, recarregarTestes }: Props) {
  const [candidatos, setCandidatos] = useState<CandidatoPessoa[]>([])
  const [importacoes, setImportacoes] = useState<ImportacaoResumo[]>([])
  /**
   * A primeira leitura da fila ainda está em voo.
   *
   * Sem isto o card abria com "Nenhum relatório aguardando. Envie os PDFs
   * acima para começar." — e quem lê isso reenvia os PDFs que já estão na
   * fila, que é como nascem as importações em duplicata.
   */
  const [carregando, setCarregando] = useState(true)
  const [marcadas, setMarcadas] = useState<Set<string>>(new Set())
  const [conferido, setConferido] = useState(false)
  const [progresso, setProgresso] = useState<{ feitos: number; total: number } | null>(null)
  const [agindo, setAgindo] = useState(false)
  const [erro, setErro] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)

  const carregar = useCallback(async () => {
    const [c, i] = await Promise.all([
      apiFetch<{ candidatos: CandidatoPessoa[] }>('/api/testes/solides/candidatos'),
      apiFetch<{ importacoes: ImportacaoResumo[] }>('/api/testes/solides/importacoes'),
    ])
    setCandidatos(c.candidatos)
    setImportacoes(i.importacoes)
    return i.importacoes
  }, [])

  useEffect(() => {
    void carregar()
      .catch((e: unknown) =>
        setErro(e instanceof Error ? e.message : 'Não foi possível carregar a fila.'),
      )
      .finally(() => setCarregando(false))
  }, [carregar])

  const pendentes = useMemo(
    () => importacoes.filter((i) => i.status !== 'aplicada'),
    [importacoes],
  )
  const aplicadas = useMemo(
    () => importacoes.filter((i) => i.status === 'aplicada'),
    [importacoes],
  )

  const nomePorId = useMemo(
    () => new Map(candidatos.map((c) => [c.id, c.nome ?? c.email ?? c.id])),
    [candidatos],
  )

  /** Marca por padrão só o que já tem pessoa E veio de um casamento confiável. */
  const marcarPadrao = useCallback((linhas: ImportacaoResumo[]) => {
    setMarcadas(
      new Set(
        linhas
          .filter(
            (l) =>
              l.status !== 'aplicada' &&
              l.user_id != null &&
              (l.confianca === 'email' || l.confianca === 'nome' || l.confianca === 'manual'),
          )
          .map((l) => l.id),
      ),
    )
  }, [])

  useEffect(() => {
    marcarPadrao(importacoes)
  }, [importacoes, marcarPadrao])

  /* ─────────────────────────── Passo 1: enviar ─────────────────────────── */

  async function enviar(arquivos: FileList | null) {
    if (arquivos == null || arquivos.length === 0) return
    setErro('')
    const lista = Array.from(arquivos)
    setProgresso({ feitos: 0, total: lista.length })

    const falhas: string[] = []
    let proximo = 0
    let feitos = 0

    // Fila com concorrência fixa: cada worker puxa o próximo da lista até
    // acabar. Um PDF por requisição — ver o comentário de `receberImportacao`.
    async function worker() {
      for (;;) {
        const i = proximo++
        if (i >= lista.length) return
        const formData = new FormData()
        formData.append('arquivo', lista[i])
        try {
          await apiFetch('/api/testes/solides/importacoes', { method: 'POST', body: formData })
        } catch (e) {
          falhas.push(`${lista[i].name}: ${e instanceof Error ? e.message : 'falhou'}`)
        }
        feitos++
        setProgresso({ feitos, total: lista.length })
      }
    }

    await Promise.all(Array.from({ length: Math.min(SIMULTANEOS, lista.length) }, worker))
    setProgresso(null)
    if (inputRef.current) inputRef.current.value = ''
    await carregar()
    if (falhas.length > 0) setErro(`${falhas.length} arquivo(s) não puderam ser lidos:\n${falhas.join('\n')}`)
    avisar(`${lista.length - falhas.length} de ${lista.length} relatório(s) lido(s).`)
  }

  /* ─────────────────────────── Passo 2: revisar ────────────────────────── */

  async function mudarPessoa(id: string, userId: string) {
    setErro('')
    try {
      await apiFetch(`/api/testes/solides/importacoes/${id}/pessoa`, {
        method: 'PUT',
        body: JSON.stringify({ user_id: userId }),
      })
      setImportacoes((atual) =>
        atual.map((i) =>
          i.id === id ? { ...i, user_id: userId === '' ? null : userId, confianca: userId === '' ? 'nenhuma' : 'manual' } : i,
        ),
      )
      if (userId !== '') setMarcadas((s) => new Set(s).add(id))
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível trocar a pessoa.')
    }
  }

  async function recasar() {
    setAgindo(true)
    setErro('')
    try {
      const { importacoes: novas } = await apiFetch<{ importacoes: ImportacaoResumo[] }>(
        '/api/testes/solides/importacoes/recasar',
        { method: 'POST' },
      )
      setImportacoes(novas)
      avisar('Sugestões reavaliadas.')
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível reavaliar.')
    } finally {
      setAgindo(false)
    }
  }

  async function descartar(id: string) {
    setErro('')
    try {
      await apiFetch(`/api/testes/solides/importacoes/${id}`, { method: 'DELETE' })
      setImportacoes((atual) => atual.filter((i) => i.id !== id))
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível descartar.')
    }
  }

  /* ─────────────────────────── Passo 3: aplicar ────────────────────────── */

  const paraAplicar = pendentes.filter((i) => marcadas.has(i.id) && i.user_id != null)
  const marcadaSemPessoa = pendentes.some((i) => marcadas.has(i.id) && i.user_id == null)

  async function aplicar() {
    setAgindo(true)
    setErro('')
    try {
      const { resultados } = await apiFetch<{ resultados: { id: string; ok: boolean; erro?: string }[] }>(
        '/api/testes/solides/importacoes/aplicar',
        {
          method: 'POST',
          body: JSON.stringify({
            itens: paraAplicar.map((i) => ({ id: i.id, user_id: i.user_id })),
          }),
        },
      )
      const ok = resultados.filter((r) => r.ok).length
      const ruins = resultados.filter((r) => !r.ok)
      await carregar()
      await recarregarTestes()
      setConferido(false)
      avisar(`${ok} diagnóstico(s) gravado(s).`)
      if (ruins.length > 0) {
        setErro(`${ruins.length} não gravou:\n${ruins.map((r) => r.erro ?? r.id).join('\n')}`)
      }
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível aplicar.')
    } finally {
      setAgindo(false)
    }
  }

  /* ──────────────────────────────── Tela ───────────────────────────────── */

  return (
    <>
      <Block
        number={<Upload size={15} />}
        title="Importar relatórios do Sólides"
        subtitle="Solte os PDFs do Relatório Comportamental (modelo REGULAR). A leitura é feita no servidor; nada é gravado antes de você conferir de quem é cada um."
        headerRight={<RestrictedBadge>Acesso restrito ao RH</RestrictedBadge>}
      >
        <input
          ref={inputRef}
          type="file"
          accept="application/pdf"
          multiple
          style={{ display: 'none' }}
          onChange={(e) => void enviar(e.target.files)}
        />
        <div className="grid">
          <Field label="Arquivos">
            <Button type="button" onClick={() => inputRef.current?.click()} disabled={progresso != null}>
              <Upload size={15} /> Escolher PDFs
            </Button>
          </Field>
          <Field label="Leitura" hint="Pode selecionar todos de uma vez.">
            <div className="ro val">
              {progresso != null ? (
                <b>
                  lendo {progresso.feitos} de {progresso.total}…
                </b>
              ) : (
                <>{pendentes.length} aguardando revisão · {aplicadas.length} já aplicado(s)</>
              )}
            </div>
          </Field>
        </div>
      </Block>

      {erro !== '' && (
        <p className="login-err" style={{ marginTop: 12, whiteSpace: 'pre-line' }}>
          {erro}
        </p>
      )}

      <Block
        number={<CheckCircle2 size={15} />}
        title="Revisar e aplicar"
        subtitle="Confira de quem é cada relatório antes de gravar. Linhas em conflito ou sem cadastro nascem desmarcadas."
        className="mt-4"
        headerRight={
          <SmallButton type="button" onClick={() => void recasar()} disabled={agindo}>
            <RefreshCw size={13} /> Reavaliar sugestões
          </SmallButton>
        }
      >
        {carregando ? (
          <div className="tbl-wrap">
            <table className="tbl">
              <tbody>
                <EsqueletoDeTabela colunas={6} linhas={3} rotulo="Carregando a fila…" />
              </tbody>
            </table>
          </div>
        ) : pendentes.length === 0 ? (
          <p className="flow-note">
            Nenhum relatório aguardando. Envie os PDFs acima para começar.
          </p>
        ) : (
          <>
            <div className="tbl-wrap">
              <table className="tbl">
                <thead>
                  <tr>
                    <th style={{ width: 34 }} />
                    <th>Arquivo</th>
                    <th>Nome no PDF</th>
                    <th>Realizado</th>
                    <th>Pessoa</th>
                    <th>Perfil</th>
                    <th>Sinal</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {pendentes.map((linha) => {
                    const sinal = SINAL[linha.confianca ?? 'nenhuma'] ?? SINAL.nenhuma
                    return (
                      <tr key={linha.id}>
                        <td>
                          <input
                            type="checkbox"
                            aria-label={`Aplicar ${linha.arquivo_nome}`}
                            checked={marcadas.has(linha.id)}
                            onChange={(e) =>
                              setMarcadas((s) => {
                                const novo = new Set(s)
                                if (e.target.checked) novo.add(linha.id)
                                else novo.delete(linha.id)
                                return novo
                              })
                            }
                          />
                        </td>
                        <td>{linha.arquivo_nome}</td>
                        <td>
                          {linha.nome_no_pdf ?? '—'}
                          {linha.texto_incompleto && (
                            <>
                              {' '}
                              <AlertTriangle
                                size={13}
                                aria-label="O extrator perdeu caracteres na identificação deste relatório"
                              />
                            </>
                          )}
                          <div className="anexos-tam">{linha.email_no_pdf ?? '—'}</div>
                        </td>
                        <td className="num">{formatarData(linha.realizado_em)}</td>
                        <td>
                          <select
                            aria-label={`Pessoa de ${linha.arquivo_nome}`}
                            value={linha.user_id ?? ''}
                            onChange={(e) => void mudarPessoa(linha.id, e.target.value)}
                          >
                            <option value="">— escolha —</option>
                            {candidatos.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.nome ? rotuloDoColaborador(c) : (c.email ?? c.id)}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td>{linha.perfil ?? '—'}</td>
                        <td title={sinal.aviso}>
                          <Pill variant={sinal.variante}>{sinal.texto}</Pill>
                        </td>
                        <td>
                          <SmallButton
                            type="button"
                            tone="reject"
                            onClick={() => void descartar(linha.id)}
                            aria-label={`Descartar ${linha.arquivo_nome}`}
                          >
                            <Trash2 size={13} />
                          </SmallButton>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>

            <label className="flow-note" style={{ display: 'flex', gap: 8, marginTop: 14 }}>
              <input
                type="checkbox"
                checked={conferido}
                onChange={(e) => setConferido(e.target.checked)}
              />
              Conferi de quem é cada um dos {paraAplicar.length} relatório(s) marcado(s).
            </label>

            <div style={{ marginTop: 12 }}>
              <Button
                type="button"
                onClick={() => void aplicar()}
                disabled={agindo || !conferido || paraAplicar.length === 0 || marcadaSemPessoa}
              >
                Aplicar {paraAplicar.length} selecionado(s)
              </Button>
              {marcadaSemPessoa && (
                <p className="flow-note" style={{ marginTop: 8 }}>
                  Há linha marcada sem pessoa escolhida. Escolha ou desmarque para continuar.
                </p>
              )}
            </div>
          </>
        )}

        {aplicadas.length > 0 && (
          <p className="flow-note" style={{ marginTop: 18 }}>
            Já aplicados: {aplicadas.map((a) => nomePorId.get(a.user_id ?? '') ?? a.arquivo_nome).join(' · ')}
          </p>
        )}
      </Block>
    </>
  )
}
