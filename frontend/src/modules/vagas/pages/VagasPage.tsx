import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Briefcase, DollarSign, FileText, Link2, Lock, Plus, UserPlus, Users } from 'lucide-react'
import { AbaAnuncios } from '../components/AbaAnuncios'
import { AbaCandidatosEntregues } from '../components/AbaCandidatosEntregues'
import {
  Block,
  Button,
  EsqueletoDeTabela,
  Field,
  Modal,
  PageHead,
  RestrictedBadge,
  SmallButton,
  Table,
  Tag,
  Toast,
} from '../../../shared/components'
import { useDocumentTitle } from '../../../shared/hooks'
import { supabase } from '../../../shared/services/supabaseClient'
import { apiFetch } from '../../../shared/services/api'
import { useAuth } from '../../auth/useAuth'
import {
  ETAPA_COR,
  ETAPA_LABEL,
  MODELO_LABEL,
  TIPO_CONTRATO_LABEL,
  TIPO_VAGA_LABEL,
  VISIBILIDADE_LABEL,
  classeDoSla,
  construirRelatorioVagasHtml,
  formatarBRL,
  formatarData,
  receitaDaCarteira,
  textoDoSla,
} from '../lib'
import type { Candidatura, FiltroRelatorio, TipoVaga, Vaga } from '../lib'

type Aba = 'abertas' | 'fechadas' | 'financeiro' | 'anuncios' | 'candidatos'

/** Campos do formulário de vaga (Modal de criar/editar), todos como string. */
interface VagaForm {
  cargo: string
  setor: string
  descricao: string
  requisitos: string
  responsabilidades: string
  tipo_contrato: string
  modelo_trabalho: string
  faixa_salarial: string
  lider_responsavel: string
  sla_dias: string
  etapa: string
  visibilidade: string
  /* O eixo da BRL Talentos (0061) */
  tipo: TipoVaga
  cliente: string
  valor_abertura: string
  valor_fechamento: string
  prioridade: boolean
}

const FORM_VAZIO: VagaForm = {
  tipo: 'interna',
  cliente: '',
  valor_abertura: '',
  valor_fechamento: '',
  prioridade: false,
  cargo: '',
  setor: '',
  descricao: '',
  requisitos: '',
  responsabilidades: '',
  tipo_contrato: '',
  modelo_trabalho: '',
  faixa_salarial: '',
  lider_responsavel: '',
  sla_dias: '',
  etapa: 'divulgacao',
  visibilidade: 'visivel',
}

function formDaVaga(v: Vaga): VagaForm {
  return {
    tipo: v.tipo,
    cliente: v.cliente ?? '',
    // O número volta ao formulário como texto, com vírgula: é como o RH digita
    // e como ele espera reencontrar o que digitou.
    valor_abertura: v.valor_abertura != null ? String(v.valor_abertura).replace('.', ',') : '',
    valor_fechamento:
      v.valor_fechamento != null ? String(v.valor_fechamento).replace('.', ',') : '',
    prioridade: v.prioridade,
    cargo: v.cargo,
    setor: v.setor ?? '',
    descricao: v.descricao ?? '',
    requisitos: v.requisitos ?? '',
    responsabilidades: v.responsabilidades ?? '',
    tipo_contrato: v.tipo_contrato ?? '',
    modelo_trabalho: v.modelo_trabalho ?? '',
    faixa_salarial: v.faixa_salarial ?? '',
    lider_responsavel: v.lider_responsavel ?? '',
    sla_dias: v.sla_dias != null ? String(v.sla_dias) : '',
    etapa: v.etapa,
    visibilidade: v.visibilidade,
  }
}

/** Body do POST/PUT a partir do formulário ('' vira null; sla vira número). */
function bodyDoForm(form: VagaForm): Record<string, unknown> {
  return {
    cargo: form.cargo,
    setor: form.setor || null,
    descricao: form.descricao || null,
    requisitos: form.requisitos || null,
    responsabilidades: form.responsabilidades || null,
    tipo_contrato: form.tipo_contrato || null,
    modelo_trabalho: form.modelo_trabalho || null,
    faixa_salarial: form.faixa_salarial || null,
    lider_responsavel: form.lider_responsavel || null,
    sla_dias: form.sla_dias === '' ? null : Number(form.sla_dias),
    etapa: form.etapa,
    visibilidade: form.visibilidade,
    tipo: form.tipo,
    // Cliente e valores só existem na vaga externa. Mandá-los numa interna
    // faria o banco recusar a linha inteira (`vagas_valores_coerentes`), e o
    // RH veria um erro de constraint por um campo que ele nem viu na tela.
    cliente: form.tipo === 'externa' ? form.cliente || null : null,
    valor_abertura:
      form.tipo === 'externa' && form.valor_abertura !== ''
        ? Number(form.valor_abertura.replace(',', '.'))
        : null,
    valor_fechamento:
      form.tipo === 'externa' && form.valor_fechamento !== ''
        ? Number(form.valor_fechamento.replace(',', '.'))
        : null,
    prioridade: form.prioridade,
  }
}

/** Módulo Vagas: pipeline de recrutamento (RH/C-Level gerem; líder acompanha). */
export default function VagasPage() {
  useDocumentTitle('Vagas')
  const navegar = useNavigate()
  const { role } = useAuth()
  const ehRh = role === 'rh' || role === 'cfo'

  const [aba, setAba] = useState<Aba>('abertas')
  // O total vive aqui porque a ABA o mostra; quem o conta é o painel.
  const [totalCandidatos, setTotalCandidatos] = useState(0)
  const [vagas, setVagas] = useState<Vaga[]>([])
  /**
   * A PRIMEIRA leitura ainda está em voo.
   *
   * `vagas` nasce `[]`, e a tabela desenha isso como "Nenhuma vaga aberta no
   * momento." — a frase que faz o RH abrir uma vaga que já está aberta.
   *
   * Só a primeira: as recargas depois de criar, editar ou fechar uma vaga
   * acontecem com a tabela na tela.
   */
  const [carregando, setCarregando] = useState(true)
  const [toastMsg, setToastMsg] = useState('')
  const toastTimer = useRef<number | undefined>(undefined)

  // Modal de criar/editar
  const [modalAberto, setModalAberto] = useState(false)
  const [editandoId, setEditandoId] = useState<string | null>(null)
  const [form, setForm] = useState<VagaForm>(FORM_VAZIO)
  const [erroForm, setErroForm] = useState('')
  const [salvando, setSalvando] = useState(false)

  // Modal de candidaturas
  const [vagaCandidaturas, setVagaCandidaturas] = useState<Vaga | null>(null)
  /** Abre o mesmo modal, mas para as fichas sem vaga. */
  const [verBancoTalentos, setVerBancoTalentos] = useState(false)
  const [totalTalentos, setTotalTalentos] = useState(0)

  /** Quantos currículos cada vaga recebeu — o "Currículos (N)" do original. */
  const [candidaturasPorVaga, setCandidaturasPorVaga] = useState<Record<string, number>>({})

  /* Sugestões do campo "Quem preencheu a vaga": os candidatos daquela vaga e
     os entregues já aprovados. São SUGESTÃO, não lista fechada — quem entrou
     por indicação ou movimentação interna não passou por nenhuma das duas. */
  const [nomesPorVaga, setNomesPorVaga] = useState<Record<string, string[]>>({})
  const [nomesAprovados, setNomesAprovados] = useState<string[]>([])

  /** A vaga em preenchimento (modal aberto), com o nome e o dia. */
  const [preenchendo, setPreenchendo] = useState<Vaga | null>(null)
  const [preenchidoPor, setPreenchidoPor] = useState('')
  const [preenchidoEm, setPreenchidoEm] = useState('')
  const [erroPreencher, setErroPreencher] = useState('')

  const [erro, setErro] = useState('')
  const [agindo, setAgindo] = useState(false)

  const avisar = useCallback((msg: string) => {
    setToastMsg(msg)
    window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToastMsg(''), 3200)
  }, [])

  /** Leitura via supabase (anon key): o RLS escopa (RH/C-Level tudo; líder só visíveis). */
  const recarregar = useCallback(async () => {
    const { data } = await supabase
      .from('vagas')
      .select('*')
      .order('created_at', { ascending: false })
    setVagas((data ?? []) as Vaga[])

    // A contagem por vaga. O RLS de `candidaturas` libera só RH/C-Level, então
    // para o líder isto volta vazio — e é o certo: o botão de currículos também
    // é só de quem gere.
    // O `nome` entra junto da contagem porque a mesma leitura serve às duas
    // coisas: o "Currículos (N)" do botão e as sugestões do preenchimento.
    // Uma segunda consulta traria as mesmas linhas de novo.
    const { data: cands } = await supabase.from('candidaturas').select('vaga_id, nome')
    const porVaga: Record<string, number> = {}
    const nomes: Record<string, string[]> = {}
    let semVaga = 0
    for (const c of (cands ?? []) as { vaga_id: string | null; nome?: string | null }[]) {
      // Ficha sem vaga é do banco de talentos (0064) e não conta para vaga
      // nenhuma — sem este desvio ela viraria a chave "null" no mapa.
      if (c.vaga_id == null) semVaga += 1
      else {
        porVaga[c.vaga_id] = (porVaga[c.vaga_id] ?? 0) + 1
        if (c.nome) nomes[c.vaga_id] = [...(nomes[c.vaga_id] ?? []), c.nome]
      }
    }
    setCandidaturasPorVaga(porVaga)
    setNomesPorVaga(nomes)
    setTotalTalentos(semVaga)

    // O total de candidatos entregues é lido AQUI, e não só quando a aba abre:
    // ele aparece no nome da aba, e um número que só nasce depois do clique
    // deixaria de informar justamente antes do clique. O painel o atualiza
    // depois de cada registro e decisão. Para quem não é RH, o RLS da 0063
    // devolve vazio — e a aba nem existe.
    const { data: entregues } = await supabase
      .from('candidatos_entregues')
      .select('id, nome, status')
    const listaEntregues = (entregues ?? []) as { nome?: string | null; status?: string }[]
    setTotalCandidatos(listaEntregues.length)
    // Só os APROVADOS sugerem preenchimento: oferecer um reprovado como quem
    // assumiu a vaga é sugerir o contrário do que a área decidiu.
    setNomesAprovados(
      listaEntregues.filter((c) => c.status === 'aprovado' && c.nome).map((c) => c.nome as string),
    )
  }, [])

  /**
   * O link público do banco de talentos, para o RH divulgar.
   *
   * `window.location.origin` e não uma variável de ambiente: o link tem de
   * apontar para o mesmo lugar de onde a pessoa o copiou — em produção, o
   * domínio do portal; em desenvolvimento, o localhost de quem está testando.
   */
  async function copiarLinkDosTalentos() {
    const link = `${window.location.origin}/banco-talentos`
    try {
      await navigator.clipboard.writeText(link)
      avisar('Link do banco de talentos copiado. Envie para os candidatos.')
    } catch {
      avisar(`Não foi possível copiar. O link é: ${link}`)
    }
  }

  /**
   * Abre o relatório numa janela para impressão. O HTML é montado na lib, que
   * é testável; aqui fica só o `window.open`, que não é.
   *
   * Sem 'noopener': com ele o navegador abre a aba mas devolve null, e o
   * document.write abaixo nunca roda — a aba fica em branco. A janela é nossa
   * (about:blank preenchido por nós), não há terceiro de quem se proteger.
   */
  function gerarRelatorio(filtro: FiltroRelatorio) {
    const janela = window.open('', '_blank')
    if (janela == null) {
      avisar('O navegador bloqueou a janela do relatório. Permita pop-ups para este site.')
      return
    }
    janela.document.write(construirRelatorioVagasHtml(vagas, filtro, hoje))
    janela.document.close()
    // O PDF sai daqui: o diálogo de impressão tem o "Salvar como PDF". Quem
    // fechar o diálogo ainda tem o botão "Baixar em PDF" do próprio relatório.
    janela.focus()
    janela.print()
  }

  useEffect(() => {
    void recarregar().finally(() => setCarregando(false))
    return () => window.clearTimeout(toastTimer.current)
  }, [recarregar])

  /** A data entra por parâmetro na régua do SLA; aqui ela é lida uma vez. */
  const hoje = new Date().toISOString().slice(0, 10)

  /* As prioritárias sobem — é a ordenação do `renderVagas` do portal antigo, e
     é o que faz o selo vermelho servir para alguma coisa numa lista longa. */
  const abertas = vagas
    .filter((v) => v.status === 'aberta')
    .sort((a, b) => Number(b.prioridade) - Number(a.prioridade))
  const fechadas = vagas.filter((v) => v.status === 'fechada')
  // Sugestão do campo "Cargo almejado": o que já está aberto no portal.
  const cargosDasVagas = [...new Set(vagas.map((v) => v.cargo))].sort((a, b) =>
    a.localeCompare(b, 'pt-BR'),
  )
  const visiveis = aba === 'abertas' ? abertas : fechadas

  function abrirNova() {
    setEditandoId(null)
    setForm(FORM_VAZIO)
    setErroForm('')
    setModalAberto(true)
  }

  function abrirEdicao(v: Vaga) {
    setEditandoId(v.id)
    setForm(formDaVaga(v))
    setErroForm('')
    setModalAberto(true)
  }

  function set<K extends keyof VagaForm>(campo: K, valor: string) {
    setForm((f) => ({ ...f, [campo]: valor }))
  }

  async function salvar() {
    setErroForm('')
    if (!form.cargo.trim()) {
      setErroForm('Informe o cargo da vaga.')
      return
    }
    setSalvando(true)
    try {
      if (editandoId == null) {
        await apiFetch('/api/vagas', { method: 'POST', body: JSON.stringify(bodyDoForm(form)) })
        avisar('Vaga criada.')
      } else {
        await apiFetch(`/api/vagas/${editandoId}`, {
          method: 'PUT',
          body: JSON.stringify(bodyDoForm(form)),
        })
        avisar('Vaga atualizada.')
      }
      setModalAberto(false)
      await recarregar()
    } catch (e) {
      setErroForm(e instanceof Error ? e.message : 'Não foi possível salvar a vaga.')
    } finally {
      setSalvando(false)
    }
  }


  /**
   * Abre o modal de preenchimento. A data nasce em HOJE porque é o caso comum
   * — o RH fecha a vaga no dia em que a proposta é aceita — e fica editável
   * para o registro que chega com atraso.
   */
  function abrirPreenchimento(v: Vaga) {
    setPreenchendo(v)
    setPreenchidoPor('')
    setPreenchidoEm(new Date().toISOString().slice(0, 10))
    setErroPreencher('')
  }

  /**
   * Fecha a vaga com o nome de quem a preencheu.
   *
   * Antes isto era o próprio clique no botão: uma etapa só, sem pergunta e sem
   * desfazer pela tela — e foi assim que duas vagas foram fechadas por engano.
   * O nome é exigido aqui e também no service, que é quem de fato recusa.
   */
  async function confirmarPreenchimento() {
    const v = preenchendo
    if (v == null) return
    const nome = preenchidoPor.trim()
    if (nome === '') {
      setErroPreencher('Informe quem preencheu a vaga.')
      return
    }
    setErroPreencher('')
    setAgindo(true)
    try {
      await apiFetch(`/api/vagas/${v.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          status: 'fechada',
          preenchido_por: nome,
          preenchimento: preenchidoEm,
        }),
      })
      setPreenchendo(null)
      avisar(`Vaga "${v.cargo}" preenchida por ${nome}.`)
      await recarregar()
    } catch (e) {
      setErroPreencher(e instanceof Error ? e.message : 'Não foi possível fechar a vaga.')
    } finally {
      setAgindo(false)
    }
  }

  /**
   * O desfazer do clique errado: devolve a vaga às abertas.
   *
   * Manda só o status. Quem limpa o nome e a data é o service (0082) — se a
   * tela os zerasse daqui, um dia alguém fecharia a vaga por outro caminho e a
   * limpeza não aconteceria.
   */
  async function reabrirVaga(v: Vaga) {
    const quem = v.preenchido_por != null ? ` (preenchida por ${v.preenchido_por})` : ''
    if (
      !window.confirm(
        `Reabrir a vaga "${v.cargo}"${quem}?\n\nEla volta para as abertas e o registro do preenchimento é apagado.`,
      )
    ) {
      return
    }
    setErro('')
    setAgindo(true)
    try {
      await apiFetch(`/api/vagas/${v.id}`, {
        method: 'PUT',
        body: JSON.stringify({ status: 'aberta' }),
      })
      avisar(`Vaga "${v.cargo}" reaberta.`)
      await recarregar()
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível reabrir a vaga.')
    } finally {
      setAgindo(false)
    }
  }

  async function copiarLink(v: Vaga) {
    const link = `${window.location.origin}/candidatura?vaga=${v.id}`
    try {
      await navigator.clipboard.writeText(link)
      avisar('Link de candidatura copiado para a área de transferência.')
    } catch {
      setErro('Não foi possível copiar o link. Copie manualmente: ' + link)
    }
  }

  return (
    <div className="wrap">
      <PageHead
        title="Vagas abertas"
        subtitle="Acompanhe o recrutamento em andamento, o SLA de cada vaga e o fechamento. Vagas internas ficam visíveis à liderança; vagas externas, dos clientes BRL Talentos, são restritas ao RH."
        right={ehRh ? undefined : <RestrictedBadge>Gestão restrita ao RH</RestrictedBadge>}
      />

      {/* O segmento do original: as duas metades do mesmo assunto. */}
      <div className="finseg">
        <button type="button" className="finseg-b" onClick={() => navegar('/vagas/requisicoes')}>
          Requisições
        </button>
        <button type="button" className="finseg-b active">
          Vagas abertas
        </button>
      </div>

      {/* A faixa do original: a nota do que este papel enxerga, e o botão de
          nova vaga solto à direita — não dentro do cabeçalho de um bloco. */}
      <div className="vaga-bar">
        <span className="vrole-note">
          {ehRh
            ? 'RH vê e gerencia tudo: vagas internas e externas, valores e receita.'
            : 'O líder acompanha as vagas internas do processo. Vagas externas e sigilosas são do RH.'}
        </span>
        {ehRh && (
          <Button variant="pri" onClick={abrirNova}>
            <Plus size={16} /> Nova vaga
          </Button>
        )}
      </div>

      {/* Abas sublinhadas com contagem, como no portal antigo. As três últimas
          só existem para quem enxerga vaga externa — a mesma régua que a policy
          da 0061 aplica no banco. */}
      <div className="vtabs">
        <button
          type="button"
          className={`vtab ${aba === 'abertas' ? 'active' : ''}`.trim()}
          onClick={() => setAba('abertas')}
        >
          Abertas <span className="vtag">{abertas.length}</span>
        </button>
        <button
          type="button"
          className={`vtab ${aba === 'fechadas' ? 'active' : ''}`.trim()}
          onClick={() => setAba('fechadas')}
        >
          Fechadas <span className="vtag">{fechadas.length}</span>
        </button>
        {ehRh && (
          <button
            type="button"
            className={`vtab ${aba === 'financeiro' ? 'active' : ''}`.trim()}
            onClick={() => setAba('financeiro')}
          >
            Financeiro BRL Talentos
          </button>
        )}
        {ehRh && (
          <button
            type="button"
            className={`vtab ${aba === 'anuncios' ? 'active' : ''}`.trim()}
            onClick={() => setAba('anuncios')}
          >
            Anúncios de vagas
          </button>
        )}
        {ehRh && (
          <button
            type="button"
            className={`vtab ${aba === 'candidatos' ? 'active' : ''}`.trim()}
            onClick={() => setAba('candidatos')}
          >
            Candidatos entregues <span className="vtag">{totalCandidatos}</span>
          </button>
        )}
      </div>

      {aba === 'financeiro' && ehRh && (
        <BlocoReceita vagas={vagas} carregando={carregando} />
      )}

      {aba === 'anuncios' && ehRh && (
        <>
          <p className="priv-note" style={{ marginBottom: 14 }}>
            <Lock size={14} /> Texto padrão de anúncio montado para cada cargo do Job Description.
            Selecione o cargo, revise e use "Copiar anúncio". Restrito ao RH.
          </p>
          <AbaAnuncios avisar={avisar} />
        </>
      )}

      {aba === 'candidatos' && ehRh && (
        <AbaCandidatosEntregues
          podeGerir={ehRh}
          avisar={avisar}
          cargosSugeridos={cargosDasVagas}
          aoMudarTotal={setTotalCandidatos}
        />
      )}

      {(aba === 'abertas' || aba === 'fechadas') && (
        <Block
          number={<Briefcase size={15} />}
          title={aba === 'abertas' ? 'Vagas abertas' : 'Vagas fechadas'}
          subtitle={
            aba === 'abertas'
              ? 'Posições em recrutamento e a etapa atual de cada processo'
              : 'Posições preenchidas, com a abertura, o fechamento e quem assumiu'
          }
          headerRight={ehRh ? undefined : <Tag>Visão do líder</Tag>}
        >
          {/* A faixa do original: explica o link de candidatura e reúne o banco
            de talentos e os relatórios. Só na aba de abertas, como lá. */}
          {aba === 'abertas' && (
            <div className="v-cand-bar">
              <div className="v-cand-note">
                <Users size={16} />
                Cada vaga tem um link de candidatura: o candidato anexa o currículo. Ou deixe o
                currículo no banco de talentos.
              </div>
              <div className="v-cand-btns">
                <Button variant="sec" onClick={() => void copiarLinkDosTalentos()}>
                  <Link2 size={16} /> Link do banco de talentos
                </Button>
                {/* Abre a MESMA página pública, em outra aba: o RH que recebeu um
                  currículo por e-mail cadastra por aqui sem perder a lista.

                  `sec` e não `ghost`: o ghost é transparente e sem borda, então
                  no meio de uma faixa de botões ele se lê como texto solto — e
                  ninguém clica no que não parece clicável. */}
                <Button
                  variant="sec"
                  onClick={() => window.open('/banco-talentos', '_blank', 'noopener,noreferrer')}
                >
                  <UserPlus size={16} /> Cadastrar currículo
                </Button>
                {ehRh && (
                  <Button variant="sec" onClick={() => setVerBancoTalentos(true)}>
                    <Users size={16} /> Ver banco de talentos ({totalTalentos})
                  </Button>
                )}
                {ehRh && (
                  <>
                    <span className="v-rel-lbl">
                      <FileText size={16} /> Gerar relatório:
                    </span>
                    {(['todas', 'interna', 'externa'] as const).map((r) => (
                      <Button
                        key={r}
                        variant={r === 'todas' ? 'pri' : 'sec'}
                        className="fbtn"
                        onClick={() => gerarRelatorio(r)}
                      >
                        {r === 'todas' ? 'Todas' : r === 'interna' ? 'Só internas' : 'Só externas'}
                      </Button>
                    ))}
                  </>
                )}
              </div>
            </div>
          )}
          {erro && (
            <p className="login-err" style={{ marginBottom: 12 }}>
              {erro}
            </p>
          )}
          <div className="vagas-tbl">
            <Table>
              <thead>
                <tr>
                  <th>Cargo</th>
                  <th>Setor</th>
                  <th>Líder</th>
                  <th>Tipo</th>
                  <th>Etapa</th>
                  {/* "Data" no plural disfarçado: na fechada a célula carrega as
                  DUAS pontas do processo (abertura → preenchimento), e um
                  cabeçalho chamado "Preenchimento" mentiria sobre a primeira. */}
                  <th>{aba === 'abertas' ? 'Abertura' : 'Data'}</th>
                  {/* Quem assumiu a posição (0082). Só nas fechadas: nas abertas a
                  coluna estaria vazia em todas as linhas, por definição. */}
                  {aba === 'fechadas' && <th>Nome</th>}
                  <th>SLA</th>
                  <th>{ehRh ? 'Ações' : 'Candidatura'}</th>
                </tr>
              </thead>
              <tbody>
                {carregando && (
                  <EsqueletoDeTabela
                    colunas={(ehRh ? 8 : 7) + (aba === 'fechadas' ? 1 : 0)}
                    rotulo="Carregando as vagas…"
                  />
                )}
                {!carregando && visiveis.length === 0 && (
                  <tr>
                    <td
                      colSpan={(ehRh ? 8 : 7) + (aba === 'fechadas' ? 1 : 0)}
                      style={{ textAlign: 'center', padding: 18, color: 'var(--muted)' }}
                    >
                      {aba === 'abertas' ? 'Nenhuma vaga aberta no momento.' : 'Nenhuma vaga fechada.'}
                    </td>
                  </tr>
                )}
                {visiveis.map((v) => (
                  <tr key={v.id}>
                    <td>
                      <b>{v.cargo}</b>
                      {v.prioridade && <span className="v-prio">★ PRIORIDADE MÁXIMA</span>}
                      {v.visibilidade === 'sigilosa' && <span className="v-sig">🔒 SIGILOSA</span>}
                      {/* O cliente fica sob o CARGO, como no original — e não na
                      coluna Tipo: quem lê a linha quer saber de quem é a vaga
                      junto do que ela é. */}
                      {v.tipo === 'externa' && v.cliente != null && (
                        <div className="v-cli">{v.cliente}</div>
                      )}
                      {/* Contrato e modelo saem como sub-rótulo: a coluna "Tipo" é
                      interna/externa, como no portal antigo, e acrescentar uma
                      nona coluna só para o contrato apertaria a tabela no
                      celular sem necessidade. */}
                      {(v.tipo_contrato != null || v.modelo_trabalho != null) && (
                        <span className="auto" style={{ marginLeft: 6 }}>
                          {[
                            v.tipo_contrato ? TIPO_CONTRATO_LABEL[v.tipo_contrato] : null,
                            v.modelo_trabalho ? MODELO_LABEL[v.modelo_trabalho] : null,
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </span>
                      )}
                    </td>
                    <td>{v.setor ?? '—'}</td>
                    {/* "A definir" e não travessão: a vaga existe e o líder ainda
                    não foi designado — é uma pendência, não uma ausência. */}
                    <td>{v.lider_responsavel ?? 'A definir'}</td>
                    <td>
                      <span className={`vt-badge ${v.tipo === 'externa' ? 'vt-ext' : 'vt-int'}`}>
                        {TIPO_VAGA_LABEL[v.tipo]}
                      </span>
                    </td>
                    <td>
                      {/* Pílula, não `<select>`. No original a etapa se troca pelo
                      modal de edição; um select por linha enche a tabela de
                      caixas e some com a cor, que é o que se lê de relance. */}
                      {(
                        <span
                          className="et-badge"
                          style={{
                            background: ETAPA_COR[v.etapa][0],
                            color: ETAPA_COR[v.etapa][1],
                          }}
                        > 
                          {ETAPA_LABEL[v.etapa]}
                        </span>
                      )}
                    </td>
                    {/* Na aberta só há uma data a mostrar. Na fechada as duas
                    juntas são o que conta a história: sozinha, a data do
                    preenchimento diz QUANDO fechou e não quanto levou — e era
                    preciso abrir a vaga para descobrir. */}
                    <td className="num">
                      {aba === 'abertas' ? (
                        formatarData(v.abertura)
                      ) : (
                        <span className="v-datas" title="Abertura → preenchimento">
                          <span className="vt-badge vt-int">
                            Início
                          </span>
                          <span>{formatarData(v.abertura)}</span>
                          <br/>
                         <span className="vt-badge vt-ext">
                            Fechamento
                          </span>
                          <span>{formatarData(v.preenchimento)}</span>
                        </span>
                      )}
                    </td>
                    {/* Travessão, e não "A definir": a vaga fechada antes da 0082
                    não tem o nome guardado em lugar nenhum — é ausência de
                    registro, não pendência de alguém. */}
                    {aba === 'fechadas' && <td>{v.preenchido_por ?? '—'}</td>}
                    {/* O SLA do portal antigo: conta o que resta, acusa o atraso e
                    marca o cumprimento de quem já fechou. O número cru ("30
                    dias") não dizia se a vaga estava no prazo. */}
                    <td title={`SLA de ${v.sla_dias ?? '—'} dias`}>
                      <span className={classeDoSla(v, hoje)}>{textoDoSla(v, hoje)}</span>
                    </td>
                    {ehRh && (
                      <td>
                        <div className="acoes">
                          {/* A ordem e os rótulos do portal antigo: copiar link
                          primeiro (é o que mais se usa), depois currículos com
                          a CONTAGEM, e por fim editar. */}
                          <Button variant="sec" className="fbtn" onClick={() => void copiarLink(v)}>
                            <Link2 size={14} /> Copiar link
                          </Button>
                          <Button
                            variant="ghost"
                            className="fbtn"
                            onClick={() => setVagaCandidaturas(v)}
                          >
                            Currículos ({candidaturasPorVaga[v.id] ?? 0})
                          </Button>
                          <Button variant="ghost" className="fbtn" onClick={() => abrirEdicao(v)}>
                            Editar
                          </Button>
                          {v.status === 'aberta' ? (
                            <Button
                              variant="sec"
                              className="fbtn"
                              disabled={agindo}
                              onClick={() => abrirPreenchimento(v)}
                            >
                              Preencher
                            </Button>
                          ) : (
                            /* O desfazer que faltava. Fechar a vaga era uma via de
                               mão única pela tela, e o clique errado só se corrigia
                               no banco. */
                            <Button
                              variant="ghost"
                              className="fbtn"
                              disabled={agindo}
                              onClick={() => void reabrirVaga(v)}
                            >
                              Reabrir
                            </Button>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </Table>
          </div>
          <p className="priv-note">
            {ehRh
              ? 'Compartilhe o link de candidatura com os candidatos: a página é pública e não exige login. Vagas sigilosas não aparecem para os líderes.'
              : 'Acompanhamento das vagas em recrutamento. A gestão das vagas e das candidaturas é restrita ao RH e ao C-Level.'}
          </p>
        </Block>
      )}

      {/* Modal criar/editar vaga (RH/C-Level) */}
      <Modal
        open={modalAberto}
        title={editandoId == null ? 'Nova vaga' : 'Editar vaga'}
        subtitle="Os campos com * são obrigatórios. O link público de candidatura fica disponível após salvar."
        onClose={() => setModalAberto(false)}
      >
        <div className="grid">
          <Field label="Cargo" required htmlFor="vagaCargo">
            <input
              id="vagaCargo"
              type="text"
              placeholder="Ex.: Analista Pedagógico"
              value={form.cargo}
              onChange={(e) => set('cargo', e.target.value)}
            />
          </Field>
          <Field label="Setor" htmlFor="vagaSetor">
            <input
              id="vagaSetor"
              type="text"
              placeholder="Ex.: Pedagógico"
              value={form.setor}
              onChange={(e) => set('setor', e.target.value)}
            />
          </Field>
          <Field label="Líder responsável" htmlFor="vagaLider">
            <input
              id="vagaLider"
              type="text"
              placeholder="Nome do líder da posição"
              value={form.lider_responsavel}
              onChange={(e) => set('lider_responsavel', e.target.value)}
            />
          </Field>
          {/* O eixo interna × externa vem PRIMEIRO no formulário: ele decide
              se os campos de cliente e receita fazem sentido, e escolher o
              tipo depois de preencher valores só produziria campos jogados
              fora na hora de salvar. */}
          <Field label="Tipo de vaga" required htmlFor="vagaTipoVaga">
            <select
              id="vagaTipoVaga"
              value={form.tipo}
              onChange={(e) => setForm({ ...form, tipo: e.target.value as TipoVaga })}
            >
              <option value="interna">Interna — contratação da BRL</option>
              <option value="externa">Externa — cliente BRL Talentos</option>
            </select>
          </Field>
          {form.tipo === 'externa' && (
            <Field label="Cliente" required hint="· da BRL Talentos" htmlFor="vagaCliente">
              <input
                id="vagaCliente"
                value={form.cliente}
                onChange={(e) => setForm({ ...form, cliente: e.target.value })}
                placeholder="Nome do cliente"
              />
            </Field>
          )}
          {form.tipo === 'externa' && (
            <Field label="Valor de abertura (R$)" htmlFor="vagaVAbre">
              <input
                id="vagaVAbre"
                inputMode="decimal"
                value={form.valor_abertura}
                onChange={(e) => setForm({ ...form, valor_abertura: e.target.value })}
                placeholder="Ex.: 3.000,00"
              />
            </Field>
          )}
          {form.tipo === 'externa' && (
            <Field label="Valor de fechamento (R$)" htmlFor="vagaVFech">
              <input
                id="vagaVFech"
                inputMode="decimal"
                value={form.valor_fechamento}
                onChange={(e) => setForm({ ...form, valor_fechamento: e.target.value })}
                placeholder="Ex.: 7.000,00"
              />
            </Field>
          )}
          <Field label="Prioridade" hint="· destaca a vaga na lista" htmlFor="vagaPrio">
            <select
              id="vagaPrio"
              value={form.prioridade ? 'sim' : 'nao'}
              onChange={(e) => setForm({ ...form, prioridade: e.target.value === 'sim' })}
            >
              <option value="nao">Normal</option>
              <option value="sim">Prioritária</option>
            </select>
          </Field>
          <Field label="Tipo de contrato" htmlFor="vagaTipo">
            <select
              id="vagaTipo"
              value={form.tipo_contrato}
              onChange={(e) => set('tipo_contrato', e.target.value)}
            >
              <option value="">—</option>
              {Object.entries(TIPO_CONTRATO_LABEL).map(([valor, rotulo]) => (
                <option key={valor} value={valor}>
                  {rotulo}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Modelo de trabalho" htmlFor="vagaModelo">
            <select
              id="vagaModelo"
              value={form.modelo_trabalho}
              onChange={(e) => set('modelo_trabalho', e.target.value)}
            >
              <option value="">—</option>
              {Object.entries(MODELO_LABEL).map(([valor, rotulo]) => (
                <option key={valor} value={valor}>
                  {rotulo}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Faixa salarial" htmlFor="vagaFaixa">
            <input
              id="vagaFaixa"
              type="text"
              placeholder="Ex.: R$ 3.000 – R$ 4.000"
              value={form.faixa_salarial}
              onChange={(e) => set('faixa_salarial', e.target.value)}
            />
          </Field>
          <Field label="SLA (dias)" htmlFor="vagaSla" hint="· prazo alvo do processo">
            <input
              id="vagaSla"
              type="number"
              min={0}
              placeholder="Ex.: 30"
              value={form.sla_dias}
              onChange={(e) => set('sla_dias', e.target.value)}
            />
          </Field>
          <Field label="Etapa" htmlFor="vagaEtapa">
            <select id="vagaEtapa" value={form.etapa} onChange={(e) => set('etapa', e.target.value)}>
              {Object.entries(ETAPA_LABEL).map(([valor, rotulo]) => (
                <option key={valor} value={valor}>
                  {rotulo}
                </option>
              ))}
            </select>
          </Field>
          <Field
            label="Visibilidade"
            htmlFor="vagaVisibilidade"
            hint="· sigilosa não aparece para líderes"
          >
            <select
              id="vagaVisibilidade"
              value={form.visibilidade}
              onChange={(e) => set('visibilidade', e.target.value)}
            >
              {Object.entries(VISIBILIDADE_LABEL).map(([valor, rotulo]) => (
                <option key={valor} value={valor}>
                  {rotulo}
                </option>
              ))}
            </select>
          </Field>
        </div>

        <div className="f full" style={{ marginTop: 16 }}>
          <label htmlFor="vagaDescricao">Descrição</label>
          <textarea
            id="vagaDescricao"
            rows={3}
            placeholder="Resumo da posição, mostrado ao candidato…"
            value={form.descricao}
            onChange={(e) => set('descricao', e.target.value)}
          />
        </div>
        <div className="f full" style={{ marginTop: 12 }}>
          <label htmlFor="vagaRequisitos">Requisitos</label>
          <textarea
            id="vagaRequisitos"
            rows={3}
            placeholder="Formação, experiência, habilidades…"
            value={form.requisitos}
            onChange={(e) => set('requisitos', e.target.value)}
          />
        </div>
        <div className="f full" style={{ marginTop: 12 }}>
          <label htmlFor="vagaResponsabilidades">Responsabilidades</label>
          <textarea
            id="vagaResponsabilidades"
            rows={3}
            placeholder="Principais entregas e rotinas da posição…"
            value={form.responsabilidades}
            onChange={(e) => set('responsabilidades', e.target.value)}
          />
        </div>

        {erroForm && (
          <p className="login-err" style={{ marginTop: 12 }}>
            {erroForm}
          </p>
        )}
        <div style={{ marginTop: 16, display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
          <Button variant="sec" onClick={() => setModalAberto(false)}>
            Cancelar
          </Button>
          <Button variant="pri" disabled={salvando} onClick={() => void salvar()}>
            {salvando ? 'Salvando…' : editandoId == null ? 'Criar vaga' : 'Salvar alterações'}
          </Button>
        </div>
      </Modal>

      {/* Modal de preenchimento (RH/C-Level).
          Renderizado sob condição, e não sempre com `open`: o Modal monta os
          filhos mesmo fechado, e dois "Cancelar" no DOM ao mesmo tempo
          confundem tanto o leitor de tela quanto o teste. */}
      {preenchendo && (
        <Modal
          open
          title="Preencher vaga"
          subtitle={`${preenchendo.cargo} — a vaga sai das abertas e o nome passa a constar na lista de fechadas.`}
          onClose={() => setPreenchendo(null)}
        >
          <div className="grid">
            <Field label="Quem preencheu a vaga" required htmlFor="preenchidoPor">
              {/* `input` com datalist, e não `select`: a lista SUGERE (candidatos
                  da vaga e entregues aprovados) sem fechar a porta para quem
                  entrou por indicação, headhunter ou movimentação interna — que
                  é boa parte do que a BRL preenche. */}
              <input
                id="preenchidoPor"
                type="text"
                list="preenchidoPorSugestoes"
                autoComplete="off"
                placeholder="Nome de quem assumiu a posição"
                value={preenchidoPor}
                onChange={(e) => setPreenchidoPor(e.target.value)}
              />
              <datalist id="preenchidoPorSugestoes">
                {[
                  ...new Set([
                    ...(nomesPorVaga[preenchendo.id] ?? []),
                    ...nomesAprovados,
                  ]),
                ].map((nome) => (
                  <option key={nome} value={nome} />
                ))}
              </datalist>
            </Field>
            <Field
              label="Data do preenchimento"
              required
              hint="· hoje, por padrão"
              htmlFor="preenchidoEm"
            >
              <input
                id="preenchidoEm"
                type="date"
                value={preenchidoEm}
                onChange={(e) => setPreenchidoEm(e.target.value)}
              />
            </Field>
          </div>

          {erroPreencher && (
            <p className="login-err" style={{ marginTop: 12 }}>
              {erroPreencher}
            </p>
          )}
          <p className="priv-note" style={{ marginTop: 12 }}>
            A data alimenta o SLA do processo. Errou o clique? A vaga fechada tem
            "Reabrir" na aba Fechadas.
          </p>
          <div style={{ marginTop: 16, display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
            <Button variant="sec" onClick={() => setPreenchendo(null)}>
              Cancelar
            </Button>
            <Button variant="pri" disabled={agindo} onClick={() => void confirmarPreenchimento()}>
              {agindo ? 'Fechando…' : 'Confirmar preenchimento'}
            </Button>
          </div>
        </Modal>
      )}

      {/* Modal de candidaturas (RH/C-Level) */}
      {vagaCandidaturas && (
        <ModalCandidaturas
          vaga={vagaCandidaturas}
          onClose={() => setVagaCandidaturas(null)}
          avisar={avisar}
        />
      )}

      {/* Banco de talentos: o mesmo modal, sem vaga. */}
      {verBancoTalentos && (
        <ModalCandidaturas
          vaga={null}
          onClose={() => {
            setVerBancoTalentos(false)
            void recarregar()
          }}
          avisar={avisar}
        />
      )}

      <Toast show={toastMsg !== ''}>{toastMsg}</Toast>
    </div>
  )
}

/* ───────────────────────── Modal de candidaturas ───────────────────────── */

interface ModalCandidaturasProps {
  /** NULL = banco de talentos (as fichas sem vaga). */
  vaga: Vaga | null
  onClose: () => void
  avisar: (msg: string) => void
}

function ModalCandidaturas({ vaga, onClose, avisar }: ModalCandidaturasProps) {
  // `vaga` nulo é o BANCO DE TALENTOS: as mesmas fichas, sem vaga (0064). O
  // modal é um só porque a tabela é uma só — duplicá-lo seria manter duas
  // telas iguais para a mesma linha de banco.
  const doBanco = vaga == null
  const [candidaturas, setCandidaturas] = useState<Candidatura[]>([])
  const [erro, setErro] = useState('')
  const [agindo, setAgindo] = useState(false)
  /** A primeira leitura: sem ela, o modal abre dizendo que não há currículo. */
  const [carregando, setCarregando] = useState(true)

  /** Leitura via supabase (anon key): o RLS restringe candidaturas a RH/C-Level. */
  const recarregar = useCallback(async () => {
    const consulta = supabase.from('candidaturas').select('*')
    const { data } = await (vaga == null
      ? consulta.is('vaga_id', null)
      : consulta.eq('vaga_id', vaga.id)
    ).order('created_at', { ascending: false })
    setCandidaturas((data ?? []) as Candidatura[])
  }, [vaga])

  useEffect(() => {
    void recarregar().finally(() => setCarregando(false))
  }, [recarregar])

  async function baixarCv(c: Candidatura) {
    setErro('')
    try {
      // Signed URL de 120s gerada pelo backend (bucket privado, sem acesso direto).
      const { url } = await apiFetch<{ url: string }>(`/api/vagas/candidaturas/${c.id}/cv`)
      window.open(url, '_blank', 'noopener')
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível gerar o link do currículo.')
    }
  }

  /** Bom candidato reprovado nesta vaga serve para a próxima. */
  async function paraTalentos(c: Candidatura) {
    setErro('')
    setAgindo(true)
    try {
      await apiFetch(`/api/vagas/candidaturas/${c.id}/para-talentos`, { method: 'POST' })
      avisar(`${c.nome} foi para o banco de talentos.`)
      await recarregar()
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível mover o candidato.')
    } finally {
      setAgindo(false)
    }
  }

  async function remover(c: Candidatura) {
    setErro('')
    setAgindo(true)
    try {
      await apiFetch(`/api/vagas/candidaturas/${c.id}`, { method: 'DELETE' })
      avisar('Candidatura removida (currículo apagado do armazenamento).')
      await recarregar()
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível remover a candidatura.')
    } finally {
      setAgindo(false)
    }
  }

  return (
    <Modal
      open
      title={doBanco ? 'Banco de talentos' : `Candidaturas — ${vaga.cargo}`}
      subtitle="Dados pessoais de candidatos externos (LGPD): acesso restrito ao RH e ao C-Level."
      onClose={onClose}
    >
      {erro && (
        <p className="login-err" style={{ marginBottom: 12 }}>
          {erro}
        </p>
      )}
      <Table>
        <thead>
          <tr>
            <th>Nome</th>
            <th>Contato</th>
            <th>Área</th>
            <th>Recebida em</th>
            <th>Currículo</th>
            <th>Ação</th>
          </tr>
        </thead>
        <tbody>
          {carregando && <EsqueletoDeTabela colunas={6} rotulo="Carregando as candidaturas…" />}
          {!carregando && candidaturas.length === 0 && (
            <tr>
              <td colSpan={6} style={{ textAlign: 'center', padding: 18, color: 'var(--muted)' }}>
                {doBanco
                  ? 'Nenhum currículo no banco de talentos ainda.'
                  : 'Nenhuma candidatura recebida para esta vaga até agora.'}
              </td>
            </tr>
          )}
          {candidaturas.map((c) => (
            <tr key={c.id}>
              <td>
                <b>{c.nome}</b>
              </td>
              <td>
                {[c.email, c.whatsapp].filter(Boolean).join(' · ') || '—'}
              </td>
              <td>{c.area ?? '—'}</td>
              <td className="num">{formatarData(c.created_at)}</td>
              <td>
                {c.cv_path ? (
                  <SmallButton tone="approve" onClick={() => void baixarCv(c)}>
                    Baixar CV
                  </SmallButton>
                ) : (
                  '—'
                )}
              </td>
              <td>
                <div className="v-act">
                  {!doBanco && (
                    <SmallButton
                      tone="neutral"
                      disabled={agindo}
                      title="Enviar este candidato para o banco de talentos"
                      onClick={() => void paraTalentos(c)}
                    >
                      → Talentos
                    </SmallButton>
                  )}
                  <SmallButton tone="reject" disabled={agindo} onClick={() => void remover(c)}>
                    Remover
                  </SmallButton>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </Table>
      <p className="priv-note">
        “Baixar CV” gera um link assinado de curta duração (120 segundos) para o bucket privado de
        currículos. “Remover” apaga a ficha e o arquivo definitivamente.
        {!doBanco && ' “→ Talentos” tira a ficha desta vaga e a guarda no banco de talentos, com o currículo.'}
      </p>
    </Modal>
  )
}

/* ─────────────────── Financeiro BRL Talentos (carteira) ────────────────── */

/**
 * A receita gerada pelas vagas EXTERNAS já preenchidas.
 *
 * Réplica da aba do portal antigo: quatro cartões e a lista por cliente. Tudo
 * derivado das próprias vagas a cada consulta — não há tabela de totais que
 * possa divergir das linhas que a formam, pelo mesmo motivo da folha.
 */
function BlocoReceita({ vagas, carregando }: { vagas: Vaga[]; carregando: boolean }) {
  const receita = receitaDaCarteira(vagas)
  const fechadas = vagas
    .filter((v) => v.tipo === 'externa' && v.status === 'fechada')
    .sort((a, b) => (a.cliente ?? '').localeCompare(b.cliente ?? ''))

  return (
    <Block
      number={<DollarSign size={15} />}
      title="Receita via BRL Talentos"
      subtitle="Gerada pelas vagas externas já preenchidas"
      headerRight={<RestrictedBadge>Acesso restrito ao RH e C-Level</RestrictedBadge>}
    >
      <div className="fin-cards">
        <div className="fin-card">
          <span>Vagas externas fechadas</span>
          <b>{receita.quantidade}</b>
        </div>
        <div className="fin-card">
          <span>Receita de abertura</span>
          <b>{formatarBRL(receita.abertura)}</b>
        </div>
        <div className="fin-card">
          <span>Receita de fechamento</span>
          <b>{formatarBRL(receita.fechamento)}</b>
        </div>
        <div className="fin-card fin-total">
          <span>Receita total</span>
          <b>{formatarBRL(receita.total)}</b>
        </div>
      </div>

      <Table>
        <thead>
          <tr>
            <th>Cliente</th>
            <th>Cargo</th>
            <th>Fechamento</th>
            <th>Valor abertura</th>
            <th>Valor fechamento</th>
            <th>Total</th>
          </tr>
        </thead>
        <tbody>
          {carregando && <EsqueletoDeTabela colunas={6} rotulo="Carregando a receita…" />}
          {!carregando && fechadas.length === 0 && (
            <tr>
              <td colSpan={6} style={{ textAlign: 'center', padding: 18, color: 'var(--muted)' }}>
                Nenhuma vaga externa preenchida ainda.
              </td>
            </tr>
          )}
          {fechadas.map((v) => (
            <tr key={v.id}>
              <td>
                <b>{v.cliente ?? '—'}</b>
              </td>
              <td>{v.cargo}</td>
              <td className="num">{formatarData(v.preenchimento)}</td>
              <td className="num">{formatarBRL(v.valor_abertura ?? 0)}</td>
              <td className="num">{formatarBRL(v.valor_fechamento ?? 0)}</td>
              <td className="num">
                <b>{formatarBRL((v.valor_abertura ?? 0) + (v.valor_fechamento ?? 0))}</b>
              </td>
            </tr>
          ))}
        </tbody>
      </Table>
      <p className="priv-note">
        A receita entra quando a vaga externa é preenchida — vaga aberta é previsão, e previsão não
        soma em &quot;Receita total&quot;. Vaga interna não fatura: o banco recusa valor nela.
      </p>
    </Block>
  )
}
