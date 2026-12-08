import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AlertTriangle, ArrowRight, Check, Crown, ShieldCheck, User, Wallet } from 'lucide-react'
import {
  Block,
  Button,
  EsqueletoDeTabela,
  Modal,
  PageHead,
  Pill,
  SmallButton,
  Table,
  Toast,
} from '../../../shared/components'
import { useDocumentTitle } from '../../../shared/hooks'
import { supabase } from '../../../shared/services/supabaseClient'
import { apiFetch } from '../../../shared/services/api'
import { useAuth } from '../../auth/useAuth'
import { PLANO_DE_CARGOS, acharCargo, faixaDoCargo } from '../planoDeCargos'
import {
  FORM_VAZIO,
  TIPO_MOVIMENTACAO_LABEL,
  cadeiaDeAprovacao,
  formDaRequisicao,
  notasDaCadeia,
  previsaoDeEntrega,
  problemasDaRequisicao,
} from '../requisicao'
import type { EtapaDaCadeia, PapelDaCadeia, RequisicaoForm, TipoMovimentacao } from '../requisicao'
import { formatarData } from '../lib'

type Aba = 'nova' | 'fila'

/** Uma requisição como o banco a devolve (tabela `requisicoes_vaga`, 0062). */
interface Requisicao {
  id: string
  numero: string
  solicitante_id: string
  cargo: string
  area: string | null
  tipo_movimentacao: 'reposicao' | 'aumento' | 'nova'
  status: 'rascunho' | 'em_aprovacao' | 'aprovada' | 'reprovada' | 'descartada'
  /* O resto do formulário. Só interessa para continuar um rascunho. */
  sla_dias: number | null
  posicoes: number | null
  data_inicio: string | null
  regime: string | null
  modelo_trabalho: string | null
  substituido: string | null
  data_desligamento: string | null
  disc: string | null
  requisitos: string | null
  responsabilidades: string | null
  justificativa: string | null
  meta: string | null
  impacto: string | null
  risco: string | null
  nova_funcao: string | null
  salario_pretendido: string | null
  justificativa_excecao: string | null
  etapa_atual: 'rh' | 'cfo' | 'ceo' | null
  enviada_em: string | null
  excecao: boolean
  justificativa_decisao: string | null
  vaga_id: string | null
  created_at: string
}


/** O ícone de cada alçada no trilho — os do original, um por papel. */
const ICONE: Record<PapelDaCadeia, typeof User> = {
  gestor: User,
  rh: Check,
  cfo: Wallet,
  ceo: Crown,
  solides: ArrowRight,
}

const ETAPA_LABEL: Record<'rh' | 'cfo' | 'ceo', string> = {
  rh: 'RH · triagem',
  cfo: 'CFO · orçamento',
  ceo: 'CEO · aprovação',
}

const STATUS_LABEL: Record<Requisicao['status'], string> = {
  rascunho: 'Rascunho',
  em_aprovacao: 'Em aprovação',
  aprovada: 'Aprovada',
  reprovada: 'Reprovada',
  // Não aparece na lista (a fila filtra), mas o tipo cobre todo status — e
  // deixar de fora seria confiar que o filtro nunca vai falhar.
  descartada: 'Descartada',
}

const STATUS_PILL: Record<Requisicao['status'], 'draft' | 'rev' | 'ok' | 'bad'> = {
  rascunho: 'draft',
  em_aprovacao: 'rev',
  aprovada: 'ok',
  reprovada: 'bad',
  descartada: 'draft',
}

/** O prazo de 2 dias da fila, em texto — o "Prazo (2 dias)" do original. */
function textoDoPrazo(enviadaEm: string | null, hoje: string): string {
  if (enviadaEm == null) return '—'
  const dias = Math.floor(
    (Date.parse(`${hoje}T00:00:00Z`) - Date.parse(enviadaEm.slice(0, 10) + 'T00:00:00Z')) / 86400000,
  )
  const restam = 2 - dias
  if (restam < 0) return `Atrasada ${-restam}d`
  return restam === 0 ? 'Vence hoje' : `${restam}d`
}

/** Módulo Vagas · Requisição de Pessoal: abertura formal de vaga pela liderança. */
export default function RequisicaoPage() {
  useDocumentTitle('Requisição de Pessoal')
  const { role, realRole, funcao, session } = useAuth()
  const meuId = session?.user.id ?? ''
  const podeAbrir = role === 'lider' || role === 'rh' || role === 'cfo'

  const [aba, setAba] = useState<Aba>('nova')
  const [form, setForm] = useState<RequisicaoForm>(FORM_VAZIO)
  const [requisicoes, setRequisicoes] = useState<Requisicao[]>([])
  const [perfis, setPerfis] = useState<Record<string, string>>({})
  /**
   * A primeira leitura ainda está em voo.
   *
   * Sem isto a aba abria com "Nenhuma requisição aberta." — e quem aprova
   * requisição fecha a tela quando lê isso.
   */
  const [carregando, setCarregando] = useState(true)
  const [problemas, setProblemas] = useState<string[]>([])
  /** Rascunho aberto para continuar: existe = o salvar vira PUT, não POST. */
  const [rascunhoId, setRascunhoId] = useState<string | null>(null)
  const [rascunhoNumero, setRascunhoNumero] = useState('')
  /** Reprovação em curso — o motivo é pedido NA TELA, nunca em window.prompt. */
  const [reprovando, setReprovando] = useState<Requisicao | null>(null)
  const [motivo, setMotivo] = useState('')
  const [erroMotivo, setErroMotivo] = useState('')
  const [erro, setErro] = useState('')
  const [salvando, setSalvando] = useState(false)
  const [toastMsg, setToastMsg] = useState('')
  const toastTimer = useRef<number | undefined>(undefined)

  const avisar = useCallback((msg: string) => {
    setToastMsg(msg)
    window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToastMsg(''), 3200)
  }, [])

  const recarregar = useCallback(async () => {
    const [{ data: reqs }, { data: pfs }] = await Promise.all([
      supabase.from('requisicoes_vaga').select('*').order('created_at', { ascending: false }),
      supabase.from('profiles').select('id, nome'),
    ])
    setRequisicoes((reqs ?? []) as Requisicao[])
    const mapa: Record<string, string> = {}
    for (const p of (pfs ?? []) as { id: string; nome: string | null }[]) mapa[p.id] = p.nome ?? p.id
    setPerfis(mapa)
  }, [])

  useEffect(() => {
    void recarregar().finally(() => setCarregando(false))
    return () => window.clearTimeout(toastTimer.current)
  }, [recarregar])

  const hoje = new Date().toISOString().slice(0, 10)
  const cargo = useMemo(() => acharCargo(form.cargo), [form.cargo])
  const cadeia = useMemo(() => cadeiaDeAprovacao(form), [form])
  const notas = useMemo(() => notasDaCadeia(form), [form])
  const previsao = previsaoDeEntrega(hoje, form.sla_dias)

  /** A fila: o que espera decisão E é da minha alçada. */
  const naFila = requisicoes.filter((r) => r.status === 'em_aprovacao')
  /*
   * Descartada some da lista, mas NÃO some do banco: a trilha continua lá
   * (0065). Mostrá-la só encheria a fila de coisa que ninguém vai olhar.
   */
  const visiveis = requisicoes.filter((r) => r.status !== 'descartada')
  /** Rascunho é de quem escreveu — nem o RH continua o rascunho alheio. */
  const meuRascunho = useCallback(
    (r: Requisicao) => r.status === 'rascunho' && r.solicitante_id === meuId,
    [meuId],
  )
  const minhaAlcada = useCallback(
    (r: Requisicao) => {
      if (r.etapa_atual === 'rh') return realRole === 'rh'
      // O Financeiro decide a etapa do CFO: tem os mesmos acessos dele (0101).
      if (r.etapa_atual === 'cfo') return funcao === 'aprovador_financeiro' || funcao === 'financeiro'
      return realRole === 'cfo'
    },
    [realRole, funcao],
  )

  function editar(campos: Partial<RequisicaoForm>) {
    setForm((f) => {
      const novo = { ...f, ...campos }
      // Escolher o cargo pré-preenche área, faixa e DISC sugerido — é o que o
      // `select` do original faz pelos `data-*` de cada opção.
      if (campos.cargo != null) {
        const c = acharCargo(campos.cargo)
        if (c != null && novo.disc === '') novo.disc = c.disc
      }
      return novo
    })
    setProblemas([])
  }

  async function enviar(comoRascunho: boolean) {
    setErro('')
    setProblemas([])

    if (!comoRascunho) {
      const p = problemasDaRequisicao(form)
      if (p.length > 0) {
        setProblemas(p)
        return
      }
    }

    setSalvando(true)
    try {
      // Rascunho aberto reescreve a si mesmo. Sem isto, cada "Salvar rascunho"
      // criava OUTRA requisição, e a fila enchia de cópias pela metade.
      await apiFetch(rascunhoId != null ? `/api/requisicoes/${rascunhoId}` : '/api/requisicoes', {
        method: rascunhoId != null ? 'PUT' : 'POST',
        body: JSON.stringify({
          cargo: form.cargo === '__nova__' ? form.nova_funcao : form.cargo,
          area: cargo?.area ?? null,
          faixa_min: cargo?.min ?? null,
          faixa_max: cargo?.max ?? null,
          sla_dias: form.sla_dias,
          tipo_movimentacao: form.tipo,
          substituido: form.substituido || null,
          data_desligamento: form.data_desligamento || null,
          posicoes: form.posicoes,
          data_inicio: form.data_inicio || null,
          regime: form.regime,
          modelo_trabalho: form.modelo,
          disc: form.disc || null,
          requisitos: form.requisitos || null,
          responsabilidades: form.responsabilidades || null,
          justificativa: form.justificativa || null,
          meta: form.meta || null,
          impacto: form.impacto || null,
          risco: form.risco || null,
          excecao: form.excecao,
          nova_funcao: form.nova_funcao || null,
          salario_pretendido: form.salario_pretendido || null,
          justificativa_excecao: form.justificativa_excecao || null,
          enviar: !comoRascunho,
        }),
      })
      novoDoZero()
      avisar(comoRascunho ? 'Rascunho salvo.' : 'Requisição enviada para aprovação.')
      await recarregar()
      if (!comoRascunho) setAba('fila')
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível salvar a requisição.')
      const extra = (e as { problemas?: unknown })?.problemas
      if (Array.isArray(extra)) setProblemas(extra as string[])
    } finally {
      setSalvando(false)
    }
  }

  async function decidir(r: Requisicao, acao: 'aprovar' | 'reprovar', justificativa?: string) {
    try {
      await apiFetch(`/api/requisicoes/${r.id}/${acao}`, {
        method: 'POST',
        body: JSON.stringify({ justificativa: justificativa ?? null }),
      })
      avisar(acao === 'aprovar' ? 'Etapa aprovada.' : 'Requisição reprovada.')
      setReprovando(null)
      await recarregar()
    } catch (e) {
      avisar(e instanceof Error ? e.message : 'Não foi possível registrar a decisão.')
    }
  }

  /**
   * Confirma a reprovação com o motivo escrito na tela.
   *
   * O motivo vinha de `window.prompt`: caixa do navegador num portal que tem
   * modal próprio, e que alguns navegadores deixam o usuário suprimir — aí a
   * função voltava null e a reprovação sumia sem aviso nenhum.
   */
  function confirmarReprovacao() {
    if (reprovando == null) return
    if (motivo.trim() === '') {
      setErroMotivo('Escreva o motivo da reprovação — ele fica na trilha e volta para quem pediu.')
      return
    }
    void decidir(reprovando, 'reprovar', motivo.trim())
  }

  /* ── O rascunho: continuar, enviar, descartar ───────────────────────────── */

  /** Traz o rascunho de volta ao formulário. Salvar depois disso é PUT. */
  function continuar(r: Requisicao) {
    setForm(formDaRequisicao(r))
    setRascunhoId(r.id)
    setRascunhoNumero(r.numero)
    setProblemas([])
    setErro('')
    setAba('nova')
  }

  /** Larga o rascunho aberto e volta a folha em branco. */
  function novoDoZero() {
    setForm(FORM_VAZIO)
    setRascunhoId(null)
    setRascunhoNumero('')
    setProblemas([])
  }

  async function enviarRascunho(r: Requisicao) {
    try {
      await apiFetch(`/api/requisicoes/${r.id}/enviar`, { method: 'POST' })
      avisar('Requisição enviada para aprovação.')
      if (rascunhoId === r.id) novoDoZero()
      await recarregar()
    } catch (e) {
      avisar(e instanceof Error ? e.message : 'Não foi possível enviar a requisição.')
      const extra = (e as { problemas?: unknown })?.problemas
      if (Array.isArray(extra)) {
        continuar(r)
        setProblemas(extra as string[])
      }
    }
  }

  /**
   * Descartar NÃO apaga: a trilha é imutável e o cascade bate no trigger, então
   * o DELETE falharia sempre. A requisição vira 'descartada' e some da lista.
   */
  async function descartar(r: Requisicao) {
    try {
      await apiFetch(`/api/requisicoes/${r.id}/descartar`, { method: 'POST' })
      avisar(`Rascunho ${r.numero} descartado.`)
      if (rascunhoId === r.id) novoDoZero()
      await recarregar()
    } catch (e) {
      avisar(e instanceof Error ? e.message : 'Não foi possível descartar o rascunho.')
    }
  }

  return (
    <div className="wrap">
      <PageHead
        title="Requisição de Pessoal"
        subtitle="Abertura formal de vaga pela liderança. Preencha os campos abaixo, ao aprovar a requisição segue para o processo de R&S."
        right={
          <div style={{ textAlign: 'right' }}>
            <Pill variant="draft">Rascunho</Pill>
            <span className="rp-gate">
              Porta de entrada <b>Sólides</b>
            </span>
          </div>
        }
      />

      <div className="finseg">
        <button type="button" className="finseg-b active">
          Requisições
        </button>
        <button
          type="button"
          className="finseg-b"
          onClick={() => {
            window.location.href = '/vagas'
          }}
        >
          Vagas abertas
        </button>
      </div>

      <div className="rp-tabs">
        <button
          type="button"
          className={`vtab ${aba === 'nova' ? 'active' : ''}`.trim()}
          onClick={() => setAba('nova')}
        >
          Nova requisição
        </button>
        <button
          type="button"
          className={`vtab ${aba === 'fila' ? 'active' : ''}`.trim()}
          onClick={() => setAba('fila')}
        >
          Fila de aprovação <span className="vtag">{naFila.length}</span>
        </button>
      </div>

      {aba === 'nova' && rascunhoId != null && (
        <p className="priv-note" style={{ marginBottom: 12 }}>
          Continuando o rascunho <b>{rascunhoNumero}</b>. Salvar reescreve este mesmo rascunho.{' '}
          <button type="button" className="lnk" onClick={novoDoZero}>
            Começar uma requisição do zero
          </button>
        </p>
      )}

      {aba === 'nova' && (
        <div className="rp-layout">
          <div>
            {!podeAbrir && (
              <p className="priv-note" style={{ marginBottom: 14 }}>
                A abertura de requisição é da liderança. Você acompanha as suas na fila.
              </p>
            )}

            {/* 01 */}
            <Block number={<span>01</span>} title="Identificação" subtitle="Preenchido automaticamente pelo login">
              <div className="grid">
                <div className="f">
                  <label>Gestor solicitante</label>
                  <div className="ro">
                    <span>{perfis[meuId] ?? '—'}</span>
                    <span className="auto">via login</span>
                  </div>
                </div>
                <div className="f">
                  <label>Data da solicitação</label>
                  <div className="ro">
                    <span>{formatarData(hoje)}</span>
                    <span className="auto">automático</span>
                  </div>
                </div>
                <div className="f">
                  <label>Área / Centro de custo</label>
                  <div className="ro">
                    <span>{cargo?.area ?? '—'}</span>
                    <span className="auto">do cargo</span>
                  </div>
                </div>
                <div className="f">
                  <label>Nº da requisição</label>
                  <div className="ro">
                    {/* O número real é gerado no servidor ao salvar: contá-lo aqui
                        daria dois gestores com o mesmo RP na tela. */}
                    <span>ao salvar</span>
                    <span className="auto">automático</span>
                  </div>
                </div>
              </div>

              <div className="f full" style={{ marginTop: 18 }}>
                <label>
                  SLA de entrega da vaga <span className="hint">· definido pelo RH</span>
                </label>
                <div style={{ display: 'flex', gap: 14, alignItems: 'center', flexWrap: 'wrap' }}>
                  <div className="seg" style={{ flex: '0 0 auto' }}>
                    {[15, 30].map((d) => (
                      <label key={d}>
                        <input
                          type="radio"
                          name="rp-sla"
                          checked={form.sla_dias === d}
                          onChange={() => editar({ sla_dias: d })}
                        />
                        <span>{d} dias corridos</span>
                      </label>
                    ))}
                  </div>
                  <div className="ro val" style={{ flex: 1, minWidth: 230 }}>
                    <span>Previsão de entrega</span>
                    <b>{previsao != null ? formatarData(previsao) : 'selecione o SLA'}</b>
                  </div>
                </div>
              </div>
            </Block>

            {/* 02 */}
            <Block
              number={<span>02</span>}
              title="A vaga"
              subtitle="Cargo, movimentação e condições"
              className="mt-4"
            >
              <div className="grid">
                <div className="f">
                  <label htmlFor="rp-cargo">
                    Cargo <span className="req">*</span>
                  </label>
                  <select
                    id="rp-cargo"
                    value={form.cargo}
                    onChange={(e) => editar({ cargo: e.target.value })}
                  >
                    <option value="">Selecione o cargo…</option>
                    {PLANO_DE_CARGOS.map((g) => (
                      <optgroup key={g.grupo} label={g.grupo}>
                        {g.cargos.map((c) => (
                          <option key={c.nome} value={c.nome}>
                            {c.nome}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                    <option value="__nova__">✦ Cargo não listado / nova função…</option>
                  </select>
                </div>
                <div className="f">
                  <label>
                    Faixa salarial <span className="hint">· Plano de Cargos 2026</span>
                  </label>
                  <div className="ro val">
                    <b>{faixaDoCargo(cargo)}</b>
                    <span className="auto">do plano</span>
                  </div>
                </div>
              </div>

              <div className="f full" style={{ marginTop: 16 }}>
                <label>
                  Tipo de movimentação <span className="req">*</span>
                </label>
                <div className="seg">
                  {(
                    [
                      ['reposicao', 'Reposição', 'quadro atual'],
                      ['aumento', 'Aumento de quadro', '+ headcount'],
                      ['nova', 'Vaga nova / projeto', ''],
                    ] as const
                  ).map(([valor, rotulo, nota]) => (
                    <label key={valor}>
                      <input
                        type="radio"
                        name="rp-tipo"
                        checked={form.tipo === valor}
                        onChange={() => editar({ tipo: valor as TipoMovimentacao })}
                      />
                      <span>
                        {rotulo}
                        {nota !== '' && <small>{nota}</small>}
                      </span>
                    </label>
                  ))}
                </div>
              </div>

              {/* Só na reposição: quem saiu e quando. */}
              {form.tipo === 'reposicao' && (
                <div className="grid" style={{ marginTop: 16 }}>
                  <div className="f">
                    <label htmlFor="rp-subst">Colaborador substituído</label>
                    <input
                      id="rp-subst"
                      value={form.substituido}
                      onChange={(e) => editar({ substituido: e.target.value })}
                      placeholder="Nome de quem saiu"
                    />
                  </div>
                  <div className="f">
                    <label htmlFor="rp-deslig">Data de desligamento</label>
                    <input
                      id="rp-deslig"
                      type="date"
                      value={form.data_desligamento}
                      onChange={(e) => editar({ data_desligamento: e.target.value })}
                    />
                  </div>
                </div>
              )}

              <div className="grid" style={{ marginTop: 16 }}>
                <div className="f">
                  <label htmlFor="rp-pos">Nº de posições</label>
                  <input
                    id="rp-pos"
                    type="number"
                    min={1}
                    value={form.posicoes}
                    onChange={(e) => editar({ posicoes: Number(e.target.value) || 1 })}
                  />
                </div>
                <div className="f">
                  <label htmlFor="rp-inicio">Data desejada de início</label>
                  <input
                    id="rp-inicio"
                    type="date"
                    value={form.data_inicio}
                    onChange={(e) => editar({ data_inicio: e.target.value })}
                  />
                </div>
                <div className="f">
                  <label htmlFor="rp-regime">Regime de contratação</label>
                  <select
                    id="rp-regime"
                    value={form.regime}
                    onChange={(e) => editar({ regime: e.target.value })}
                  >
                    {['CLT', 'PJ', 'Estágio', 'Temporário'].map((r) => (
                      <option key={r}>{r}</option>
                    ))}
                  </select>
                </div>
                <div className="f">
                  <label htmlFor="rp-modelo">Modelo de trabalho</label>
                  <select
                    id="rp-modelo"
                    value={form.modelo}
                    onChange={(e) => editar({ modelo: e.target.value })}
                  >
                    {['Presencial', 'Híbrido', 'Remoto'].map((m) => (
                      <option key={m}>{m}</option>
                    ))}
                  </select>
                </div>
              </div>

              <label className="chk" style={{ marginTop: 16 }} htmlFor="rp-exc">
                <input
                  id="rp-exc"
                  type="checkbox"
                  checked={form.excecao}
                  onChange={(e) => editar({ excecao: e.target.checked })}
                />
                <div className="ct">
                  <b>Solicitar salário acima da faixa do plano</b>
                  <p>Aciona aprovação de exceção: validação do RH e, na sequência, do CFO.</p>
                </div>
              </label>
            </Block>

            {/* 03 */}
            <Block
              number={<span>03</span>}
              title="Perfil da vaga"
              subtitle="Competências e fit comportamental"
              headerRight={<span className="tag">Sólides Profiler</span>}
              className="mt-4"
            >
              <div className="f full">
                <label>
                  Perfil comportamental esperado (DISC){' '}
                  <span className="hint">· sugerido pelo cargo</span>
                </label>
                <div className="seg disc">
                  {['Executor', 'Comunicador', 'Planejador', 'Analista'].map((d) => (
                    <label key={d}>
                      <input
                        type="radio"
                        name="rp-disc"
                        checked={form.disc === d}
                        onChange={() => editar({ disc: d })}
                      />
                      <span>{d}</span>
                    </label>
                  ))}
                </div>
              </div>
              <div className="f full" style={{ marginTop: 16 }}>
                <label htmlFor="rp-req">Requisitos técnicos e formação</label>
                <textarea
                  id="rp-req"
                  value={form.requisitos}
                  onChange={(e) => editar({ requisitos: e.target.value })}
                  placeholder="Formação, experiência, ferramentas e certificações desejadas…"
                />
              </div>
              <div className="f full" style={{ marginTop: 16 }}>
                <label htmlFor="rp-resp">Principais responsabilidades</label>
                <textarea
                  id="rp-resp"
                  value={form.responsabilidades}
                  onChange={(e) => editar({ responsabilidades: e.target.value })}
                  placeholder="O que a pessoa vai entregar no dia a dia…"
                />
              </div>
            </Block>

            {/* 04 */}
            <Block
              number={<span>04</span>}
              title="Justificativa (business case)"
              subtitle="Por que esta vaga é necessária agora"
              className="mt-4"
            >
              {(form.tipo === 'aumento' || form.tipo === 'nova') && (
                <div className="reinf">
                  <AlertTriangle size={14} />
                  Aumento de quadro exige justificativa reforçada, impacto e meta são obrigatórios.
                </div>
              )}
              <div className="f full">
                <label htmlFor="rp-just">
                  Justificativa <span className="req">*</span>
                </label>
                <textarea
                  id="rp-just"
                  value={form.justificativa}
                  onChange={(e) => editar({ justificativa: e.target.value })}
                  placeholder="Contexto da necessidade…"
                />
              </div>
              {(form.tipo === 'aumento' || form.tipo === 'nova') && (
                <>
                  <div className="f full" style={{ marginTop: 16 }}>
                    <label htmlFor="rp-meta">
                      Meta / OKR que sustenta a vaga <span className="req">*</span>
                    </label>
                    <input
                      id="rp-meta"
                      value={form.meta}
                      onChange={(e) => editar({ meta: e.target.value })}
                      placeholder="Ex.: crescer receita da unidade em 30% no S2/2026"
                    />
                  </div>
                  <div className="grid" style={{ marginTop: 16 }}>
                    <div className="f">
                      <label htmlFor="rp-imp">
                        Impacto esperado <span className="req">*</span>
                      </label>
                      <input
                        id="rp-imp"
                        value={form.impacto}
                        onChange={(e) => editar({ impacto: e.target.value })}
                        placeholder="Resultado que a vaga gera"
                      />
                    </div>
                    <div className="f">
                      <label htmlFor="rp-risco">Risco de não contratar</label>
                      <input
                        id="rp-risco"
                        value={form.risco}
                        onChange={(e) => editar({ risco: e.target.value })}
                        placeholder="O que se perde sem a vaga"
                      />
                    </div>
                  </div>
                </>
              )}
            </Block>

            {/* 05 — só com exceção marcada */}
            {form.excecao && (
              <Block
                number={<span>05</span>}
                title="Solicitação de exceção"
                subtitle="Nova função ou salário fora da faixa"
                headerRight={<span className="tag">RH → CFO</span>}
                className="mt-4"
              >
                {form.cargo === '__nova__' && (
                  <div className="f full">
                    <label htmlFor="rp-nova">
                      Nova função pretendida <span className="req">*</span>
                    </label>
                    <input
                      id="rp-nova"
                      value={form.nova_funcao}
                      onChange={(e) => editar({ nova_funcao: e.target.value })}
                      placeholder="Nome do cargo que ainda não existe no plano"
                    />
                  </div>
                )}
                <div className="grid" style={{ marginTop: 16 }}>
                  <div className="f">
                    <label htmlFor="rp-salpret">
                      Salário pretendido <span className="req">*</span>
                    </label>
                    <input
                      id="rp-salpret"
                      inputMode="decimal"
                      value={form.salario_pretendido}
                      onChange={(e) => editar({ salario_pretendido: e.target.value })}
                      placeholder="R$ 0.000,00"
                    />
                  </div>
                  <div className="f">
                    <label>Teto atual da faixa</label>
                    <div className="ro val">
                      <b>
                        {cargo?.max != null
                          ? cargo.max.toLocaleString('pt-BR', {
                              style: 'currency',
                              currency: 'BRL',
                              maximumFractionDigits: 0,
                            })
                          : '—'}
                      </b>
                      <span className="auto">do plano</span>
                    </div>
                  </div>
                </div>
                <div className="f full" style={{ marginTop: 16 }}>
                  <label htmlFor="rp-justexc">
                    Justificativa da exceção <span className="req">*</span>
                  </label>
                  <textarea
                    id="rp-justexc"
                    value={form.justificativa_excecao}
                    onChange={(e) => editar({ justificativa_excecao: e.target.value })}
                    placeholder="Por que a exceção se justifica (mercado, senioridade, escassez)…"
                  />
                </div>
                <div className="gov">
                  <ShieldCheck size={16} />
                  <div>
                    <b>Governança:</b> aprovar uma exceção não altera o Plano de Cargos
                    automaticamente, gera um <b>registro de revisão</b> para decisão manual da
                    Diretoria de RH.
                  </div>
                </div>
              </Block>
            )}

            {problemas.length > 0 && (
              <div className="reinf" style={{ marginTop: 16, display: 'block' }}>
                <b>Faltam informações para enviar:</b>
                <ul style={{ margin: '6px 0 0 18px' }}>
                  {problemas.map((p) => (
                    <li key={p}>{p}</li>
                  ))}
                </ul>
              </div>
            )}
            {erro !== '' && <p className="login-err">{erro}</p>}

            {podeAbrir && (
              <div className="rp-actions">
                <div className="note">
                  Ao aprovar, os dados seguem para o <b>Sólides</b>
                </div>
                <div className="sp" />
                <Button variant="ghost" onClick={() => setForm(FORM_VAZIO)}>
                  Cancelar
                </Button>
                <Button variant="sec" disabled={salvando} onClick={() => void enviar(true)}>
                  Salvar rascunho
                </Button>
                <Button variant="pri" disabled={salvando} onClick={() => void enviar(false)}>
                  <ArrowRight size={16} /> Enviar para aprovação
                </Button>
              </div>
            )}
          </div>

          {/* ── O trilho ─────────────────────────────────────────────────── */}
          <aside className="rail">
            <div className="rc">
              <h3>
                <span className="k" />
                Ciclo da requisição
              </h3>
              <div className="life">
                {['Rascunho', 'Em aprovação', 'Aprovada', 'Enviada ao Sólides'].map((s, i) => (
                  <div key={s} className={`s ${i === 0 ? 'cur' : ''}`.trim()}>
                    <div className="m">{i + 1}</div>
                    {s}
                  </div>
                ))}
              </div>
            </div>

            <div className="rc">
              <h3>
                <span className="k" />
                Fluxo de aprovação
              </h3>
              <div className="flow">
                {cadeia.map((etapa: EtapaDaCadeia, i) => {
                  const Icone = ICONE[etapa.papel]
                  const classe = etapa.daExcecao
                    ? 'exc'
                    : etapa.papel === 'solides'
                      ? 'end'
                      : etapa.papel === 'rh' && !etapa.daExcecao
                        ? 'you'
                        : ''
                  return (
                    <div key={`${etapa.papel}-${i}`} className={`step ${classe}`.trim()}>
                      <div className="node">
                        <Icone size={13} />
                      </div>
                      <div className="tx">
                        <b>{etapa.titulo}</b>
                        <span>{etapa.detalhe}</span>
                      </div>
                    </div>
                  )
                })}
              </div>
              <div className="flow-note">
                {notas.map((n) => (
                  <p key={n} style={{ marginTop: 4 }}>
                    {n}
                  </p>
                ))}
              </div>
            </div>

            <div className="rc">
              <h3>
                <span className="k" />
                Resumo
              </h3>
              <div className="sum">
                <div className="r">
                  <span>Cargo</span>
                  <b>{form.cargo === '__nova__' ? form.nova_funcao || 'Nova função' : form.cargo || '—'}</b>
                </div>
                <div className="r">
                  <span>Área</span>
                  <b>{cargo?.area ?? '—'}</b>
                </div>
                <div className="r">
                  <span>Movimentação</span>
                  <b>{form.tipo === '' ? '—' : TIPO_MOVIMENTACAO_LABEL[form.tipo]}</b>
                </div>
                <div className="r">
                  <span>Faixa</span>
                  <b>{faixaDoCargo(cargo)}</b>
                </div>
                <div className="r">
                  <span>SLA / entrega</span>
                  <b>{previsao != null ? formatarData(previsao) : '—'}</b>
                </div>
                <div className="r">
                  <span>Exceção</span>
                  <b className={form.excecao ? 'em' : ''}>{form.excecao ? 'Sim' : 'Não'}</b>
                </div>
              </div>
            </div>
          </aside>
        </div>
      )}

      {aba === 'fila' && (
        <Block
          number={<Check size={15} />}
          title="Fila de aprovação"
          subtitle="Reposição aprova o RH. Nova vaga aprova o CFO e depois o RH. A vaga só nasce na aprovação final."
        >
          <div className="vagas-tbl rp-fila">
            <Table>
              <thead>
                <tr>
                  <th>Nº</th>
                  <th>Cargo</th>
                  <th>Tipo</th>
                  <th>Solicitante</th>
                  <th>Etapa</th>
                  <th>Prazo</th>
                  <th>Status</th>
                  <th>Ação</th>
                </tr>
              </thead>
              <tbody>
                {carregando && (
                  <EsqueletoDeTabela colunas={8} rotulo="Carregando as requisições…" />
                )}
                {!carregando && visiveis.length === 0 && (
                  <tr>
                    <td colSpan={8} className="v-empty">
                      Nenhuma requisição aberta.
                    </td>
                  </tr>
                )}
                {visiveis.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <b>{r.numero}</b>
                    </td>
                    <td>
                      {r.cargo}
                      {r.excecao && <span className="v-prio">EXCEÇÃO</span>}
                    </td>
                    <td>{TIPO_MOVIMENTACAO_LABEL[r.tipo_movimentacao]}</td>
                    <td>{perfis[r.solicitante_id] ?? '—'}</td>
                    <td>{r.etapa_atual != null ? ETAPA_LABEL[r.etapa_atual] : '—'}</td>
                    <td>
                      {r.status === 'em_aprovacao' ? textoDoPrazo(r.enviada_em, hoje) : '—'}
                    </td>
                    <td>
                      <Pill variant={STATUS_PILL[r.status]}>{STATUS_LABEL[r.status]}</Pill>
                      {r.justificativa_decisao != null && (
                        <span className="hint" style={{ display: 'block' }}>
                          {r.justificativa_decisao}
                        </span>
                      )}
                    </td>
                    <td className="v-act">
                      {r.status === 'em_aprovacao' && minhaAlcada(r) && (
                        <div className="acoes">
                          {/* SmallButton, e não Button: ação em linha de tabela
                              é de 30px no portal inteiro. Com os de 42px a
                              coluna não cabia e as ações saíam da tela. */}
                          <SmallButton onClick={() => void decidir(r, 'aprovar')}>
                            Aprovar
                          </SmallButton>
                          <SmallButton
                            tone="reject"
                            onClick={() => {
                              setReprovando(r)
                              setMotivo('')
                              setErroMotivo('')
                            }}
                          >
                            Reprovar
                          </SmallButton>
                        </div>
                      )}
                      {meuRascunho(r) && (
                        <div className="acoes">
                          <SmallButton onClick={() => continuar(r)}>Continuar</SmallButton>
                          <SmallButton onClick={() => void enviarRascunho(r)}>Enviar</SmallButton>
                          {/* Neutro: descartar rascunho não é decisão sobre a
                              requisição, e vermelho aqui competiria com o
                              Reprovar da linha de cima. */}
                          <SmallButton tone="neutral" onClick={() => void descartar(r)}>
                            Descartar
                          </SmallButton>
                        </div>
                      )}
                      {r.vaga_id != null && <span className="hint">Vaga aberta</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </div>
          <p className="priv-note">
            Cada alçada decide a sua etapa; a requisição muda de dono até a última. A vaga só é
            criada na aprovação final — antes disso ela não aparece na lista de recrutamento.
          </p>
        </Block>
      )}

      {/* O motivo da reprovação, na tela. Era window.prompt — ver decidir(). */}
      {reprovando != null && (
        <Modal
          open
          title={`Reprovar ${reprovando.numero}`}
          subtitle={`${reprovando.cargo} · o motivo volta para quem pediu e fica na trilha.`}
          onClose={() => setReprovando(null)}
        >
          <div className="f full">
            <label htmlFor="rp-motivo">
              Por que esta requisição foi reprovada? <span className="req">*</span>
            </label>
            <textarea
              id="rp-motivo"
              value={motivo}
              onChange={(e) => {
                setMotivo(e.target.value)
                setErroMotivo('')
              }}
              placeholder="Ex.: orçamento do trimestre já comprometido; retomar no próximo ciclo."
            />
          </div>
          {erroMotivo !== '' && (
            <p className="login-err" role="alert">
              {erroMotivo}
            </p>
          )}
          <div className="rp-actions" style={{ position: 'static' }}>
            <div className="sp" />
            <Button variant="ghost" onClick={() => setReprovando(null)}>
              Cancelar
            </Button>
            <Button variant="danger" onClick={confirmarReprovacao}>
              Confirmar reprovação
            </Button>
          </div>
        </Modal>
      )}

      <Toast show={toastMsg !== ''}>{toastMsg}</Toast>
    </div>
  )
}
