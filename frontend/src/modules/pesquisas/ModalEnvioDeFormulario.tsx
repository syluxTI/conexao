import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link2, Search, Send } from 'lucide-react'
import { Button, EsqueletoDeLista, Modal, SmallButton } from '../../shared/components'
import { copiarTexto } from '../../shared/lib/areaDeTransferencia'
import { canon } from '../../shared/lib/ordenacaoDeTabela'
import { apiFetch } from '../../shared/services/api'
import { supabase } from '../../shared/services/supabaseClient'
import { pessoasAtivasParaSaida } from '../saida-form/lib'
import type { PessoaAtiva } from '../saida-form/lib'
import { estaNoAlvo, linkDoFormulario } from './lib'
import type { Pesquisa } from './lib'

/**
 * O LINK DO FORMULÁRIO — o RH escolhe quem recebe, e o portal manda por e-mail.
 *
 * O PEDIDO: toda pesquisa da empresa tinha o botão "Link de saída", que só
 * serve à Entrevista de Desligamento — ele abre a lista de DESLIGADOS e mostra
 * a credencial de uso único de cada um. Nas demais, o RH precisa do oposto:
 * marcar os COLABORADORES ATIVOS (com um "selecionar todos") e disparar o link
 * do questionário para a caixa de entrada de cada um.
 *
 * ⚠️ NÃO HÁ CREDENCIAL AQUI, e é por isso que esta tela pode ser uma lista de
 * caixas de seleção enquanto a da saída é uma lista de cartões que abrem um por
 * vez. O link é o mesmo para todo mundo — ele aponta para a PESQUISA, não para
 * a pessoa —, e quem identifica a resposta é a sessão de quem abrir.
 *
 * AS TRÊS DECISÕES DA LISTA, nenhuma cosmética:
 *
 *   • SÓ QUEM PODE RESPONDER APARECE. Ativo (sem linha em `desligamentos`), não
 *     protegido (0074) e dentro do público-alvo da pesquisa. Oferecer alguém de
 *     outro setor numa pesquisa `alvo: 'setor'` seria oferecer um convite que o
 *     backend recusa — e a pessoa descobriria isso ao clicar no link.
 *   • QUEM JÁ RESPONDEU FICA À VISTA, MARCADO E DESABILITADO. Sumir com ele
 *     faria a contagem da tela não bater com a do cartão; deixá-lo selecionável
 *     transformaria "selecionar todos" numa segunda cobrança a quem já
 *     respondeu. O backend recusa de qualquer jeito (`ja_respondeu`), mas o RH
 *     precisa VER a diferença antes de clicar.
 *   • "SELECIONAR TODOS" VALE O QUE ESTÁ FILTRADO. Com uma busca ativa, marcar
 *     a empresa inteira por trás do filtro é o jeito mais rápido de mandar
 *     e-mail para quem não se pretendia.
 *
 * O RELATÓRIO DEPOIS DO ENVIO não é enfeite: `enviarConvitesDaPesquisa` nunca
 * falha por causa de uma pessoa — cada destinatário vira uma linha. "Enviei
 * para 28 de 31" sem dizer quais três ficaram de fora deixa o RH sem saber a
 * quem avisar à mão.
 */

/** Uma linha do relatório, como o backend a devolve. */
interface ConviteEnviado {
  user_id: string
  nome: string | null
  destino: string | null
  status: 'sent' | 'skipped' | 'failed'
  error: string | null
}

interface EnvioDosConvites {
  total: number
  enviados: number
  link: string
  resultados: ConviteEnviado[]
}

/**
 * Por que o convite de alguém não saiu, em português.
 *
 * O backend devolve chaves (`sem_email`, `no_resend_key`) porque elas são
 * contrato e não mudam com a redação; a tradução mora aqui, que é onde alguém
 * lê. Chave desconhecida cai no texto cru em vez de sumir: um erro do Resend
 * chega como frase dele, e escondê-lo deixaria a linha sem motivo nenhum.
 */
const MOTIVO: Record<string, string> = {
  sem_email: 'sem e-mail cadastrado',
  sem_perfil: 'sem ficha no portal',
  ja_respondeu: 'já havia respondido',
  desligado: 'foi desligado nesse meio-tempo',
  fora_do_alvo: 'fora do setor desta pesquisa',
  conta_protegida: 'conta de administração do portal',
  no_resend_key: 'o portal está sem chave de e-mail configurada',
}

function motivo(error: string | null): string {
  if (error == null || error.trim() === '') return 'não enviado'
  return MOTIVO[error] ?? error
}

/** As iniciais do nome, para a linha ter rosto sem depender de foto. */
function iniciais(nome: string): string {
  const partes = nome.trim().split(/\s+/).filter(Boolean)
  if (partes.length === 0) return '?'
  const primeira = partes[0]?.[0] ?? ''
  const ultima = partes.length > 1 ? (partes[partes.length - 1]?.[0] ?? '') : ''
  return (primeira + ultima).toUpperCase()
}

export function ModalEnvioDeFormulario({
  pesquisa,
  avisar,
  aoFechar,
}: {
  pesquisa: Pesquisa
  avisar: (msg: string) => void
  aoFechar: () => void
}) {
  const [pessoas, setPessoas] = useState<PessoaAtiva[]>([])
  /** Quem já respondeu esta pesquisa — não recebe de novo. */
  const [responderam, setResponderam] = useState<Set<string>>(new Set())
  const [marcados, setMarcados] = useState<Set<string>>(new Set())
  const [busca, setBusca] = useState('')
  const [carregando, setCarregando] = useState(true)
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState('')
  const [relatorio, setRelatorio] = useState<EnvioDosConvites | null>(null)

  const link = linkDoFormulario(window.location.origin, pesquisa.id)

  const recarregar = useCallback(async () => {
    /*
     * `protegido` pode não existir em bancos que ainda não rodaram a 0074 — a
     * mesma defesa do Cadastro e do modal de saída. Sem ela a consulta inteira
     * falha e a lista nasce vazia, dizendo que a empresa não tem ninguém.
     */
    const comColuna = await supabase
      .from('profiles')
      .select('id, nome, cargo, setor, protegido')
      .order('nome')
    const perfis = comColuna.error
      ? await supabase.from('profiles').select('id, nome, cargo, setor').order('nome')
      : comColuna

    const [{ data: desligados }, { data: respostas }] = await Promise.all([
      supabase.from('desligamentos').select('user_id'),
      supabase.from('pesquisa_respostas').select('user_id').eq('pesquisa_id', pesquisa.id),
    ])

    /*
     * `pessoasAtivasParaSaida` vem do módulo do formulário de saída, e o nome
     * fala de lá — mas a regra que ela aplica é "quem está ATIVO no quadro":
     * sem linha em `desligamentos` e sem a conta protegida. É exatamente a
     * mesma pergunta desta tela, e duplicá-la aqui seria convidar as duas
     * cópias a discordarem no dia em que uma terceira exclusão aparecer.
     */
    const ativos = pessoasAtivasParaSaida(
      (perfis.data ?? []) as PessoaAtiva[],
      (desligados ?? []) as { user_id: string }[],
    )

    setPessoas(ativos.filter((p) => estaNoAlvo(pesquisa, p.setor ?? null)))
    setResponderam(
      new Set(((respostas ?? []) as { user_id: string }[]).map((r) => r.user_id)),
    )
  }, [pesquisa])

  useEffect(() => {
    void recarregar().finally(() => setCarregando(false))
  }, [recarregar])

  const filtradas = useMemo(() => {
    const alvo = canon(busca)
    if (alvo === '') return pessoas
    // Nome, cargo e setor: numa empresa com homônimos, "comercial" é a busca
    // que separa os dois Brunos.
    return pessoas.filter((p) =>
      canon(`${p.nome ?? ''} ${p.cargo ?? ''} ${p.setor ?? ''}`).includes(alvo),
    )
  }, [pessoas, busca])

  /** As que o "selecionar todos" alcança: as filtradas que ainda não responderam. */
  const selecionaveis = useMemo(
    () => filtradas.filter((p) => !responderam.has(p.id)),
    [filtradas, responderam],
  )

  const todasMarcadas =
    selecionaveis.length > 0 && selecionaveis.every((p) => marcados.has(p.id))

  function alternar(id: string) {
    setMarcados((atual) => {
      const novo = new Set(atual)
      if (novo.has(id)) novo.delete(id)
      else novo.add(id)
      return novo
    })
  }

  /**
   * Marca ou desmarca o que está NA TELA.
   *
   * Desmarcar não limpa a seleção inteira: quem marcou dez pessoas, buscou mais
   * uma e desistiu dela não perdeu as dez. É o `delete` dirigido, e não um
   * `new Set()`.
   */
  function alternarTodas() {
    setMarcados((atual) => {
      const novo = new Set(atual)
      if (todasMarcadas) for (const p of selecionaveis) novo.delete(p.id)
      else for (const p of selecionaveis) novo.add(p.id)
      return novo
    })
  }

  async function copiarLink() {
    if (await copiarTexto(link)) {
      avisar('O link do formulário foi copiado.')
      return
    }
    avisar(`Não consegui copiar sozinho. O link: ${link}`)
  }

  async function enviar() {
    setErro('')
    setEnviando(true)
    try {
      const envio = await apiFetch<EnvioDosConvites>(`/api/pesquisas/${pesquisa.id}/convites`, {
        method: 'POST',
        body: JSON.stringify({ user_ids: [...marcados] }),
      })
      setRelatorio(envio)
      avisar(
        envio.enviados === 1
          ? 'Formulário enviado para 1 pessoa.'
          : `Formulário enviado para ${envio.enviados} pessoas.`,
      )
      // Quem recebeu agora não deve reaparecer desmarcado na próxima rodada —
      // e quem respondeu enquanto a tela estava aberta precisa sair da lista.
      setMarcados(new Set())
      await recarregar()
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível enviar o formulário.')
    } finally {
      setEnviando(false)
    }
  }

  const naoEnviados = relatorio?.resultados.filter((r) => r.status !== 'sent') ?? []

  return (
    <Modal
      open
      rolagemInterna
      title="Enviar o formulário"
      subtitle={`Escolha quem recebe o link de “${pesquisa.nome}” por e-mail — ou copie o link e mande por outro canal.`}
      onClose={aoFechar}
    >
      {/* O ENVIO MANUAL À VISTA, no topo: o botão de copiar no rodapé ficava
          abaixo de uma lista longa, e quem queria só o link não o encontrava. */}
      <div className="mef-link">
        <span className="mef-link-rotulo">Envio manual</span>
        <input
          className="sf-input"
          readOnly
          value={link}
          aria-label="Link do formulário"
          onFocus={(e) => e.currentTarget.select()}
        />
        <SmallButton tone="neutral" onClick={() => void copiarLink()}>
          <Link2 size={12} /> Copiar link
        </SmallButton>
      </div>

      <div className="mls-busca">
        <Search size={15} />
        <input
          type="search"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          placeholder="Buscar por nome, cargo ou setor…"
          aria-label="Buscar colaborador ativo"
        />
      </div>

      {erro && <p className="login-err">{erro}</p>}

      {carregando ? (
        <EsqueletoDeLista quantidade={4} rotulo="Carregando os colaboradores…" />
      ) : pessoas.length === 0 ? (
        <p className="pqs-vazio">
          Nenhum colaborador ativo no público-alvo desta pesquisa.
        </p>
      ) : (
        <>
          <label className="chk mef-todos" htmlFor="mef-todos">
            <input
              id="mef-todos"
              type="checkbox"
              checked={todasMarcadas}
              disabled={selecionaveis.length === 0}
              onChange={alternarTodas}
            />
            <div className="ct">
              <b>Selecionar todos</b>
              <p>
                {busca.trim() === ''
                  ? `marca os ${selecionaveis.length} que ainda não responderam`
                  : `marca os ${selecionaveis.length} que aparecem nesta busca`}
              </p>
            </div>
          </label>

          <div className="mls-filtros">
            <span className="mls-conta">
              {marcados.size} selecionado{marcados.size === 1 ? '' : 's'} · {filtradas.length} de{' '}
              {pessoas.length}
            </span>
          </div>

          {filtradas.length === 0 ? (
            <p className="pqs-vazio">Nenhum colaborador com esse nome.</p>
          ) : (
            <ul className="mls-lista">
              {filtradas.map((p) => {
                const nome = p.nome?.trim() || 'Sem nome'
                const respondeu = responderam.has(p.id)
                return (
                  <li key={p.id} className="mls-item">
                    <label className="mls-card mef-linha" htmlFor={`mef-${p.id}`}>
                      <input
                        id={`mef-${p.id}`}
                        type="checkbox"
                        /* Quem já respondeu aparece marcado E travado: marcado
                           porque a tarefa dele está feita, travado porque um
                           segundo e-mail seria cobrança de algo já entregue. */
                        checked={respondeu || marcados.has(p.id)}
                        disabled={respondeu}
                        onChange={() => alternar(p.id)}
                      />
                      <span className="mls-avatar" aria-hidden="true">
                        {iniciais(nome)}
                      </span>
                      <span className="mls-quem">
                        <span className="mls-nome">{nome}</span>
                        <span className="mls-cargo">
                          {[p.cargo?.trim(), p.setor?.trim()].filter(Boolean).join(' · ') ||
                            'Sem cargo'}
                        </span>
                      </span>
                      {respondeu && <span className="mls-selo">Já respondeu</span>}
                    </label>
                  </li>
                )
              })}
            </ul>
          )}
        </>
      )}

      {relatorio != null && (
        <div className="mef-relatorio">
          <p className="mef-resumo">
            {relatorio.enviados} de {relatorio.total} convite
            {relatorio.total === 1 ? '' : 's'} {relatorio.enviados === 1 ? 'saiu' : 'saíram'} por
            e-mail.
          </p>
          {naoEnviados.length > 0 && (
            <ul className="mef-faltas">
              {naoEnviados.map((r) => (
                <li key={r.user_id}>
                  <b>{r.nome?.trim() || 'Sem nome'}</b> — {motivo(r.error)}
                </li>
              ))}
            </ul>
          )}
          {naoEnviados.length > 0 && (
            /* O link na mão é o plano B inteiro: sem chave do Resend, sem
               e-mail na ficha ou com o domínio recusado, é por ele que o RH
               manda a pessoa pelo canal que tiver. */
            <p className="mls-dica">
              Copie o link no topo e mande por outro canal a quem ficou de fora.
            </p>
          )}
        </div>
      )}

      <div className="mef-acoes">
        <Button
          variant="pri"
          disabled={enviando || marcados.size === 0}
          onClick={() => void enviar()}
        >
          <Send size={15} />
          {enviando
            ? 'Enviando…'
            : marcados.size === 0
              ? 'Enviar formulário'
              : `Enviar para ${marcados.size} ${marcados.size === 1 ? 'pessoa' : 'pessoas'}`}
        </Button>
      </div>
    </Modal>
  )
}
