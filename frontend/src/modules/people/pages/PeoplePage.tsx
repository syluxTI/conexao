import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent, MouseEvent } from 'react'
import { BarChart3, FileDown, Link as LinkIcon } from 'lucide-react'
import {
  Button,
  Esqueleto,
  EsqueletoDePilha,
  Modal,
  PageHead,
  Select,
  Toast,
} from '../../../shared/components'
import { useDocumentTitle } from '../../../shared/hooks'
import { apiFetch } from '../../../shared/services/api'
import { useAuth } from '../../auth/useAuth'
import { RawSvg, rotuloDaLista, unidadeDoAtributo } from '../charts'
import type { UnidadeDaLista } from '../charts'
import PaginasResumo from '../components/PaginasResumo'
import {
  AVISO_SEM_RESPOSTA,
  PERIODOS_SAIDA,
  cartoesDoResumo,
  detalheDaOpcao,
  construirRelatorioHtml,
  ehMesIso,
  montarSecoesHtml,
  ranquearRespostas,
  resumoDasRespostasSub,
  rotuloMesCheio,
} from '../lib'
import type { DetalheDaOpcao, PeopleModelo, PeriodoSaida } from '../lib'

/**
 * Módulo People Analytics: relatório consolidado de RH, restrito a RH e
 * C-Level. Somente leitura, e só desenho: o modelo vem pronto do backend.
 *
 * A agregação saiu do navegador porque o relatório é da EMPRESA INTEIRA e as
 * fontes são escopadas por RLS — lido direto do Supabase por quem não é RH, ele
 * sairia com headcount menor e turnover zerado, sem aviso de estar parcial.
 * No backend a leitura é service_role e os números saem completos.
 */
export default function PeoplePage() {
  useDocumentTitle('People Analytics')
  const { role } = useAuth()
  const acessoOk = role === 'rh' || role === 'cfo'
  // Só o RH divulga o relatório — o C-Level consome, não distribui.
  const podeCompartilhar = role === 'rh'

  /**
   * O grupo aberto no modal de nomes: o rótulo da fatia, quem (ou o quê) está
   * nela e a unidade da lista — gente, ou vaga no pipeline por etapa.
   * `null` = nenhum aberto.
   */
  const [detalhe, setDetalhe] = useState<{
    titulo: string
    nomes: string[]
    unidade: UnidadeDaLista
  } | null>(null)
  /**
   * A opção aberta no "Resumo das respostas": quem a marcou e o que cada um
   * respondeu. Resolvida NO CLIQUE contra o ranking do período à vista — por
   * isso é um estado próprio, e não derivado: trocar o período com o modal
   * aberto não troca a lista que a pessoa está lendo.
   */
  const [respostaAberta, setRespostaAberta] = useState<DetalheDaOpcao | null>(null)
  const [modelo, setModelo] = useState<PeopleModelo | null>(null)
  /**
   * O MÊS DE ANÁLISE, 'AAAA-MM' — ou '' para o mês corrente, que é o que a
   * página sempre mostrou e continua mostrando ao abrir.
   *
   * `/people?mes=AAAA-MM` abre direto nele: é o link que "Copiar link" monta
   * quando há um mês passado escolhido, para quem recebe ver o mesmo período.
   * Lido uma vez, na montagem, como o `?ficha=` do Cadastro.
   */
  const [mes, setMes] = useState(() => {
    const doLink = new URLSearchParams(window.location.search).get('mes')
    return ehMesIso(doLink) ? doLink : ''
  })
  const [erros, setErros] = useState<string[]>([])
  /**
   * O período das pizzas da entrevista de desligamento — separado do mês do
   * relatório: saem poucas pessoas por mês, e a leitura útil costuma ser de
   * vários. Termina sempre no mês analisado. Trocar não pede nada ao servidor.
   */
  const [periodoSaida, setPeriodoSaida] = useState<PeriodoSaida>('tudo')
  /**
   * A pergunta aberta no "Resumo das respostas" — a `ordem` dela, como texto;
   * '' é "todas as perguntas", que é como a seção abre.
   */
  const [perguntaResumo, setPerguntaResumo] = useState('')
  const [carregando, setCarregando] = useState(true)
  const [toastMsg, setToastMsg] = useState('')
  const toastTimer = useRef<number | undefined>(undefined)

  const avisar = useCallback((msg: string) => {
    setToastMsg(msg)
    window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToastMsg(''), 3200)
  }, [])

  const recarregar = useCallback(async (doMes: string) => {
    setCarregando(true)
    try {
      // Sem `?mes` no mês corrente: é a mesma chamada de sempre.
      const rota = doMes !== '' ? `/api/people/relatorio?mes=${doMes}` : '/api/people/relatorio'
      const resp = await apiFetch<{ modelo: PeopleModelo }>(rota)
      setModelo(resp.modelo)
      setErros([])
    } catch (e) {
      // O relatório anterior FICA na tela: a falha é deste mês, e o seletor
      // precisa continuar ali para escolher outro. O rótulo "Período" segue
      // dizendo qual mês é o que está à vista.
      setErros([e instanceof Error ? e.message : 'Não foi possível carregar o relatório.'])
    } finally {
      setCarregando(false)
    }
  }, [])

  useEffect(() => {
    if (acessoOk) void recarregar(mes)
  }, [acessoOk, recarregar, mes])

  useEffect(() => () => window.clearTimeout(toastTimer.current), [])

  const secoesHtml = useMemo(() => (modelo ? montarSecoesHtml(modelo) : ''), [modelo])

  /* ──────────────────── O resumo das respostas, ranqueado ────────────────── */

  /** As perguntas com marcação no período — as linhas do seletor. */
  const ranking = useMemo(
    () =>
      modelo?.desligamentos != null && modelo.mes != null
        ? ranquearRespostas(modelo.desligamentos, modelo.mes, periodoSaida)
        : [],
    [modelo, periodoSaida],
  )

  /**
   * A pergunta escolhida, DEPOIS de conferida contra o período.
   *
   * Encurtar o período pode tirar do ranking justamente a pergunta aberta — e
   * aí a seção ficaria vazia por um filtro que ninguém mexeu. Derivar em vez
   * de guardar no estado resolve sem `useEffect`: some a pergunta, volta a
   * "todas"; o período volta a abranger, a escolha dela reaparece intacta.
   */
  const perguntaValida = ranking.some((q) => String(q.ordem) === perguntaResumo)
    ? perguntaResumo
    : ''

  /**
   * OS CARTÕES DA PAGINAÇÃO — um por pergunta.
   *
   * A tela não injeta mais a seção inteira como uma string: a paginação precisa
   * dos cartões separados para repartir em páginas (ver `cartoesDoResumo`).
   */
  const cartoesResumo = useMemo(
    () =>
      modelo?.desligamentos != null && modelo.mes != null
        ? cartoesDoResumo(modelo.desligamentos, modelo.mes, periodoSaida, perguntaValida)
        : [],
    [modelo, periodoSaida, perguntaValida],
  )

  /**
   * QUEM ESTÁ NESTA FATIA — lido do markup, no clique.
   *
   * Os nomes já vão montados no HTML das seções (`dadosDePessoas`), escondidos
   * dentro do mesmo `.pa-card`. É de lá que eles saem, e não de um segundo
   * caminho em JS: o relatório é UMA string que serve à tela e ao PDF, e uma
   * segunda fonte para a tela divergiria da impressa no primeiro ajuste.
   *
   * A busca compara o ATRIBUTO em vez de montar um seletor
   * `[data-pa-grupo=…]`: o rótulo é texto livre do Cadastro — um setor batizado
   * com aspas, um apóstrofo num sobrenome — e entraria sem escapar no seletor.
   */
  function detalheDoAlvo(
    alvo: Element,
  ): { titulo: string; nomes: string[]; unidade: UnidadeDaLista } | null {
    const grupo = alvo.getAttribute('data-pa-grupo')
    if (grupo == null) return null
    // `.pa-kpis`: os cards de admissões e desligamentos guardam os nomes na
    // fileira de KPIs, que não está dentro de nenhum `.pa-card`.
    const card = alvo.closest('.pa-card, .pa-kpis')
    const bloco = [...(card?.querySelectorAll('.pa-dados > [data-pa-grupo]') ?? [])].find(
      (no) => no.getAttribute('data-pa-grupo') === grupo,
    )
    const nomes = [...(bloco?.querySelectorAll('span') ?? [])]
      .map((no) => no.textContent ?? '')
      .filter((nome) => nome !== '')
    // A unidade fica no `.pa-dados` do card, não em cada grupo: é do gráfico.
    const unidade = unidadeDoAtributo(bloco?.parentElement?.getAttribute('data-pa-unidade'))
    return nomes.length > 0 ? { titulo: grupo, nomes, unidade } : null
  }

  /**
   * UM handler para todos os gráficos, por delegação.
   *
   * A página inteira é injetada como string — não há componente por fatia onde
   * pendurar um `onClick`. Era isso que empurrava o antigo tooltip para CSS de
   * `:hover` puro, e `:hover` não existe em toque: no celular e no tablet a
   * lista de nomes nunca aparecia, e nada na tela dizia por quê.
   */
  function aoClicar(e: MouseEvent<HTMLDivElement>) {
    const alvo = (e.target as Element).closest?.('[data-pa-grupo]')
    if (alvo == null) return
    setDetalhe(detalheDoAlvo(alvo))
  }

  /**
   * Enter e Espaço na fatia do donut e na coluna do mês.
   *
   * O item da legenda NÃO passa por aqui: ele é um `<button>` de verdade e o
   * próprio navegador converte a tecla em clique — tratá-lo aqui também abriria
   * o modal duas vezes. O que sobra são os `role="button"` do SVG, que não têm
   * esse comportamento nativo.
   */
  function aoTeclar(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key !== 'Enter' && e.key !== ' ') return
    const alvo = (e.target as Element).closest?.('[data-pa-grupo]')
    if (alvo == null || alvo.tagName === 'BUTTON') return
    e.preventDefault()
    setDetalhe(detalheDoAlvo(alvo))
  }

  /**
   * Link do relatório DENTRO do portal: quem abrir precisa de login e o
   * RoleRoute confere o papel. Não existe token público nem página aberta —
   * compartilhar o endereço não compartilha o acesso.
   */
  async function copiarLink() {
    // Com o mês passado escolhido, o link leva a ele; no corrente, é o de sempre.
    const link = `${window.location.origin}/people${modelo?.mesAtual === false && modelo.mes ? `?mes=${modelo.mes}` : ''}`
    try {
      await navigator.clipboard.writeText(link)
      avisar('Link do relatório copiado. Quem abrir precisa de login com acesso ao People.')
    } catch {
      avisar(`Não foi possível copiar. Copie manualmente: ${link}`)
    }
  }

  /**
   * PDF do relatório: window.open + document.write + print (trata pop-up
   * bloqueado).
   *
   * O `window.open` vem ANTES de qualquer `await`: fora do gesto do clique, o
   * navegador trata a janela nova como pop-up e bloqueia.
   *
   * O timbre chega por IMPORT DINÂMICO — são 104 KB de SVG que servem só a
   * este botão, e carregá-los no pacote do portal faria todo mundo pagar por
   * eles ao abrir o Início. Se o pedido falhar (rede caída no meio da sessão),
   * o relatório sai sem o papel timbrado: melhor que um botão que não responde.
   */
  async function baixarPdf() {
    if (!modelo) return
    const janela = window.open('', '_blank')
    if (!janela) {
      avisar('Não foi possível abrir a janela do PDF. Libere pop-ups para este site.')
      return
    }
    let timbre = ''
    try {
      timbre = (await import('../timbre')).TIMBRE_SVG
    } catch {
      /* sem o timbre, o relatório sai igual — só sem o papel por baixo */
    }
    janela.document.open()
    janela.document.write(construirRelatorioHtml(modelo, periodoSaida, perguntaValida, timbre))
    janela.document.close()
    janela.focus()
    window.setTimeout(() => {
      try {
        janela.print()
      } catch {
        /* janela fechada antes da impressão */
      }
    }, 400)
  }

  return (
    <div className="wrap">
      <PageHead
        title="People Analytics"
        subtitle="Relatório consolidado de RH: headcount, turnover, custo de pessoal, recrutamento, perfil comportamental, desenvolvimento e clima. Somente leitura."
      />

      {!acessoOk && (
        <p className="login-err">Acesso restrito ao RH e ao C-Level.</p>
      )}

      {acessoOk && erros.length > 0 && (
        <p className="login-err">Falha ao carregar o relatório — {erros.join(' · ')}</p>
      )}

      {/* O relatório é uma barra com o seletor de mês e, embaixo, as seções
          de gráficos — e é assim que ele nasce. Antes era uma frase, e a
          página saltava de uma linha para quatro telas de gráfico. */}
      {acessoOk && carregando && modelo == null && (
        <>
          <Esqueleto altura={44} radius={10} style={{ marginBottom: 14 }} />
          <EsqueletoDePilha
            quantidade={3}
            altura={240}
            rotulo="Carregando os dados do relatório…"
          />
        </>
      )}

      {/* Na troca de mês o relatório anterior fica à vista até o novo chegar:
          a barra — e o seletor nela — não some e volta a cada escolha. */}
      {acessoOk && modelo && (
        <>
          <div className="pa-bar">
            {/* Some com a função anterior ao seletor, que não manda a lista. */}
            {modelo.mesesDisponiveis != null && modelo.mesesDisponiveis.length > 0 && (
              <Select
                className="pa-mes"
                aria-label="Mês de análise"
                value={mes !== '' ? mes : (modelo.mes ?? '')}
                onChange={(v) => setMes(v === modelo.mesesDisponiveis?.[0] ? '' : v)}
                disabled={carregando}
                opcoes={modelo.mesesDisponiveis.map((m, i) => ({
                  valor: m,
                  label: i === 0 ? `${rotuloMesCheio(m)} (mês atual)` : rotuloMesCheio(m),
                }))}
              />
            )}
            <span className="pa-period">
              {carregando ? 'Carregando…' : `Período: ${modelo.periodoLabel}`}
            </span>
            <div style={{ flex: 1 }} />
            {podeCompartilhar && (
              <Button variant="sec" onClick={() => void copiarLink()}>
                <LinkIcon size={15} /> Copiar link
              </Button>
            )}
            <Button variant="sec" onClick={() => void baixarPdf()}>
              <FileDown size={15} /> Baixar PDF
            </Button>
          </div>
          {/* Um contêiner só, e o clique é resolvido por delegação — ver
              `aoClicar`. O `onKeyDown` acompanha porque parte dos alvos são
              elementos de SVG, que não viram botão sozinhos. */}
          <div className="pa-secoes" onClick={aoClicar} onKeyDown={aoTeclar}>
            <RawSvg markup={secoesHtml} />
          </div>

          {/* RESUMO DAS RESPOSTAS — a entrevista de desligamento na tela, com
              as opções de cada pergunta ranqueadas e ponderadas dentro dela,
              um cartão por pergunta, cinco por página e lado a lado.
              As pizzas por pergunta saíram daqui: o ranking responde "o que
              pesou mais" na mesma leitura, e as duas seções juntas repetiam a
              mesma entrevista em telas e telas de rolagem. No PDF é o
              contrário — lá ficaram só as roscas (ver
              `construirRelatorioHtml`), e é por isso que
              `secaoDesligamentosHtml` continua existindo no `lib`.
              Os DOIS seletores vivem aqui: o período era do bloco de pizzas e
              veio junto, porque é ele que decide quais meses entram na conta
              deste ranking — e também no do PDF. */}
          {modelo.desligamentos != null && modelo.mes != null && (
            <section className="pa-resumo" aria-label="Resumo das respostas">
              <div className="pa-rr-topo">
                <BarChart3 size={24} className="pa-rr-ico" aria-hidden="true" />
                <div>
                  <div className="pa-rr-tit">Resumo das respostas</div>
                  <div className="pa-rr-sub">{resumoDasRespostasSub(ranking)}</div>
                </div>
              </div>
              <div className="pa-rr-ctrl">
                <div className="pa-rr-campo">
                  <label className="pa-rr-lblsel" htmlFor="pa-rr-pergunta">
                    Perguntas
                  </label>
                  <Select
                    id="pa-rr-pergunta"
                    className="pa-rr-sel"
                    value={perguntaValida}
                    onChange={setPerguntaResumo}
                    opcoes={[
                      { valor: '', label: 'Todas as perguntas' },
                      ...ranking.map((q) => ({
                        valor: String(q.ordem),
                        label: `${q.ordem}. ${q.titulo}`,
                      })),
                    ]}
                  />
                </div>
                <div className="pa-rr-campo">
                  <label className="pa-rr-lblsel" htmlFor="pa-rr-periodo">
                    Período
                  </label>
                  <Select
                    id="pa-rr-periodo"
                    className="pa-rr-sel"
                    aria-label="Período da entrevista de desligamento"
                    value={periodoSaida}
                    onChange={(v) => setPeriodoSaida(v as PeriodoSaida)}
                    opcoes={PERIODOS_SAIDA.map((p) => ({ valor: p.valor, label: p.rotulo }))}
                  />
                </div>
              </div>
              {cartoesResumo.length === 0 ? (
                <div className="pa-card full">
                  <p className="pa-sub">{AVISO_SEM_RESPOSTA}</p>
                </div>
              ) : (
                /* A `key` remonta a paginação quando o CONJUNTO de cartões
                   muda — outro período, outra pergunta no seletor. Sem ela, a
                   página guardada continuaria apontando para a 4ª de uma lista
                   que agora tem três cartões, e a seção abriria num recorte que
                   ninguém escolheu. */
                <PaginasResumo
                  key={`${periodoSaida}|${perguntaValida}`}
                  cartoes={cartoesResumo}
                  aoEscolherOpcao={(ordem, opcao) =>
                    setRespostaAberta(detalheDaOpcao(ranking, ordem, opcao))
                  }
                />
              )}
            </section>
          )}
        </>
      )}

      <Modal
        open={detalhe != null}
        title={detalhe?.titulo ?? ''}
        subtitle={detalhe == null ? undefined : rotuloDaLista(detalhe.nomes.length, detalhe.unidade)}
        onClose={() => setDetalhe(null)}
      >
        <ul className="pa-nomes">
          {/* Chave por posição: duas vagas de "SDR" na mesma etapa (ou dois
              homônimos) são duas linhas de verdade, não uma repetida. */}
          {(detalhe?.nomes ?? []).map((nome, i) => (
            <li key={`${i}-${nome}`}>{nome}</li>
          ))}
        </ul>
      </Modal>

      {/* QUEM MARCOU A OPÇÃO, e o que cada um respondeu. Com o fundo DESFOCADO
          (opt-in do Modal): aqui o modal é a leitura e o relatório atrás é só
          contexto — e a lista é curta, sem tabela grande para a GPU compor. */}
      {/* Montado SÓ enquanto aberto, ao contrário do modal de nomes acima: um
          segundo <div role="dialog"> sempre no DOM confundiria quem procura "o
          diálogo" da página — leitor de tela e teste incluídos. */}
      {respostaAberta != null && (
        <Modal
          open
          desfoque
          title={respostaAberta.opcao}
          subtitle={`${respostaAberta.pergunta} · ${respostaAberta.pessoas.length} ${
            respostaAberta.pessoas.length === 1 ? 'pessoa' : 'pessoas'
          }`}
          onClose={() => setRespostaAberta(null)}
        >
          <ul className="pa-respostas">
            {respostaAberta.pessoas.map((p, i) => (
              // Nome não é chave única (homônimos, "Sem nome"): entra o índice.
              <li key={`${p.nome}|${i}`}>
                <b>{p.nome}</b>
                <span>{p.opcoes.join(' · ')}</span>
              </li>
            ))}
          </ul>
        </Modal>
      )}

      <Toast show={toastMsg !== ''}>{toastMsg}</Toast>
    </div>
  )
}
