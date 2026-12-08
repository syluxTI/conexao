import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { rotuloDoColaborador } from '../../../shared/lib/pessoas'
import logoIcon from '../../../assets/logo_icon.png'
import {
  BarChart3,
  Copy,
  Download,
  ImagePlus,
  Link as LinkIcon,
  FileDown,
  FileSignature,
  FileText,
  KeyRound,
  ShieldCheck,
  Sun,
  Trash2,
  UserMinus,
  UserPlus,
  Users,
  Wallet,
} from 'lucide-react'
import {
  BalaoDeAcoes,
  BalaoDeFala,
  Block,
  BuscaNaColuna,
  Button,
  CabecalhoOrdenavel,
  Esqueleto,
  EsqueletoDeLista,
  EsqueletoDeTabela,
  Field,
  LINHAS_ANTES_DE_ROLAR,
  Modal,
  PageHead,
  Pill,
  SmallButton,
  Table,
  Tag,
  Toast,
} from '../../../shared/components'
import { useDocumentTitle } from '../../../shared/hooks'
import { useBuscaNaColuna } from '../../../shared/hooks/useBuscaNaColuna'
import { mesesDasLinhas } from '../../../shared/lib/buscaNaColuna'
import { copiarTexto } from '../../../shared/lib/areaDeTransferencia'
import { comprimirRosto } from '../../../shared/lib/imagem'
import {
  COLUNAS_DO_CONTRATO,
  COLUNAS_DO_DISTRATO,
  motivosDasLinhas,
  setoresDosPrestadores,
} from '../buscaNaTabela'
import type { LinhaDoDistrato } from '../buscaNaTabela'
import { supabase } from '../../../shared/services/supabaseClient'
import { apiFetch } from '../../../shared/services/api'
import { useAuth } from '../../auth/useAuth'
import { AbaSaida } from '../AbaSaida'
import type { EquipamentoSaida, ItemSaida } from '../saida'
import { ModalRelatorio } from '../components/ModalRelatorio'
import { gerarDocumento } from '../gerarDocumento'
import { construirRelatorioDesligadosHtml } from '../relatorioDesligados'
import { pendenciasDoDistrato } from '../documentos'
import type { FormatoDoDocumento, JobDescription, TipoDocumento } from '../documentos'
import { FUNCAO_LABEL, FUNCOES, ROLE_LABEL, ROLES } from '../../../shared/lib/roles'
import { problemaNaFoto } from '../../../shared/lib/foto'
import {
  gestoresPossiveis,
  BLOCOS_FICHA,
  CAMPOS_FICHA,
  abasDaVisao,
  FILTRO_VAZIO,
  TIPOS_ANEXO,
  MOTIVO_LABEL,
  MOTIVOS_DESLIGAVEIS,
  PIX_TIPO_LABEL,
  buscarPrestadores,
  ordenarPorSaida,
  fichaCompleta,
  filtrarPrestadores,
  formatarBRL,
  formatarData,
  formatarTamanho,
  hojeIso,
  mascaraDoCampo,
  mesesEntre,
  numeroSequencial,
  opcoesDoFiltro,
  problemaNaSenhaEscolhida,
  problemaNoEmailDeAcesso,
  rotuloDaTabela,
  rotuloMes,
  tempoDeCasa,
  turnoverDoMes,
} from '../lib'
import { SENHA_MIN } from '../../conta/lib'
import type {
  AcessoEnviado,
  Aba,
  ArquivoFicha,
  CampoFicha,
  FiltroPrestadores,
  Desligamento,
  Ficha,
  MinimoGarantido,
  MotivoDesligamento,
  PixTipo,
  Prestador,
  ResumoDaExclusao,
  TipoAnexo,
  RecessoResumo,
} from '../lib'
import {
  MAX_DIGITOS,
  cabeNaMascara,
  formatarSeCompleto,
  normalizarMascara,
  somenteDigitos,
} from '../../../shared/lib/mascaras'
import { InputMascarado, InputMoeda } from '../../../shared/components/InputMascarado'

const COLUNAS_LISTA = 'id, nome, papel, funcao_especifica, setor, cargo, gestor_id, data_contrato'

/*
 * A LISTA PEDE `protegido`, MAS NÃO DEPENDE DELE — e isto é cicatriz.
 *
 * `protegido` entrou junto com a 0074. Quando a coluna não existe, o PostgREST
 * não devolve as outras colunas sem ela: recusa a consulta INTEIRA com 42703, e
 * a tela fica sem um prestador sequer, ativo ou desligado, sem explicação.
 *
 * E a coluna pode faltar por uma janela real, não hipotética: a Netlify publica
 * o frontend pela integração git dela, sozinha, enquanto a migration sobe pelo
 * workflow do Supabase — que pode falhar ou atrasar. O frontend chega primeiro.
 * Foi exatamente o que derrubou a tela quando a 0074 foi mergeada.
 *
 * Então: pede com a coluna, e se o banco recusar, pede sem. A segunda ida só
 * acontece nessa janela; no dia a dia é uma consulta só, como antes. O que
 * degrada é a PROTEÇÃO — ninguém é escondido até a migration entrar —, e não a
 * lista. É a regra que o `financeiro/lib.ts` já escreveu: mostrar menos por
 * alguns minutos é degradação; tela vazia é queda.
 */
async function perfisComProtegido() {
  const comColuna = await supabase
    .from('profiles')
    .select(`${COLUNAS_LISTA}, protegido`)
    .order('nome')
  if (!comColuna.error) return comColuna
  return supabase.from('profiles').select(COLUNAS_LISTA).order('nome')
}

/** Módulo Cadastro: gestão de prestadores PJ (RH edita; C-Level só lê). */
export default function CadastroPage() {
  useDocumentTitle('Cadastro')
  const { role } = useAuth()
  const ehRh = role === 'rh'
  /*
   * A visão da função Financeiro. Desde a 0132 ela lê o Cadastro inteiro, como
   * o C-Level, e a flag decide UMA coisa só: o relatório comportamental fica
   * fora da ficha — é resultado de teste, não dado cadastral.
   */
  const ehFinanceiro = role === 'financeiro'

  const abas = abasDaVisao(role)
  /*
   * `/cadastro?ficha=<id>` ABRE A FICHA DAQUELA PESSOA.
   *
   * Existe por causa da folha de pagamento: quem está ativo e sem salário
   * cadastrado aparece lá com um "Completar cadastro", e mandar esse botão para
   * a lista seria devolver ao RH a busca que ele acabou de fazer.
   *
   * Lido UMA vez, na montagem, e de `window.location.search` em vez do
   * `useSearchParams`: o link é navegação de página inteira vinda de outro
   * módulo, então o componente monta do zero e não há o que sincronizar. O hook
   * ainda obrigaria os quinze arquivos de teste deste módulo a embrulhar a
   * página num Router para testar outra coisa.
   */
  const fichaDoLink = useState(() => new URLSearchParams(window.location.search).get('ficha'))[0]
  const [aba, setAba] = useState<Aba>(fichaDoLink != null ? 'ativos' : ehRh ? 'novo' : 'ativos')
  const [prestadores, setPrestadores] = useState<Prestador[]>([])
  /**
   * A PRIMEIRA leitura ainda está em voo.
   *
   * `prestadores` nasce `[]` — e `[]` é exatamente o que a tela mostra quando
   * a empresa não tem ninguém cadastrado. Sem esta bandeira, cada aba de lista
   * abria com "Nenhum prestador ativo cadastrado." por um instante, que é a
   * frase mais assustadora que o RH pode ler ao entrar no módulo.
   *
   * Só a PRIMEIRA: as recargas depois de gravar acontecem com a lista na tela,
   * e trocá-la por esqueleto a cada salvamento faria a tabela piscar.
   */
  const [carregando, setCarregando] = useState(true)
  const [fichas, setFichas] = useState<Record<string, Ficha>>({})
  const [desligamentos, setDesligamentos] = useState<Record<string, Desligamento>>({})
  const [minimos, setMinimos] = useState<Record<string, MinimoGarantido>>({})
  const [recessos, setRecessos] = useState<RecessoResumo[]>([])
  /* O offboarding: as etapas e os equipamentos de TODAS as saídas, agrupados
     por pessoa. A aba Saída precisa do conjunto inteiro para mostrar o
     progresso na lista, e não só o da pessoa aberta. */
  const [itensSaida, setItensSaida] = useState<Record<string, ItemSaida[]>>({})
  const [equipamentosSaida, setEquipamentosSaida] = useState<Record<string, EquipamentoSaida[]>>({})
  /** Catálogo de cargos: alimenta as atribuições do contrato. */
  const [jds, setJds] = useState<JobDescription[]>([])

  const [toastMsg, setToastMsg] = useState('')
  const toastTimer = useRef<number | undefined>(undefined)

  /* Modais */
  const [senhaTemp, setSenhaTemp] = useState<{
    senha: string
    motivo: 'cadastro' | 'redefinicao'
  } | null>(null)
  const [fichaId, setFichaId] = useState<string | null>(fichaDoLink)
  const [editando, setEditando] = useState(false)
  const [desligarId, setDesligarId] = useState<string | null>(null)
  const [excluirId, setExcluirId] = useState<string | null>(null)
  const [minimoAberto, setMinimoAberto] = useState(false)
  const [minimoUserId, setMinimoUserId] = useState<string | null>(null)

  const avisar = useCallback((msg: string) => {
    setToastMsg(msg)
    window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToastMsg(''), 3200)
  }, [])

  /**
   * Leituras via supabase (anon key): o RLS limita a RH, C-Level e à função
   * Financeiro (ou à própria linha).
   *
   * Até a 0132 a visão do Financeiro tinha caminho próprio — as duas RPCs
   * recortadas da 0053 — porque as policies de `fichas`, `desligamentos` e
   * `minimo_garantido` não conheciam a função. A 0132 as abriu para ela, e o
   * caminho é um só: o que o C-Level lê, o Financeiro lê.
   */
  const recarregar = useCallback(async () => {
    const [
      perfisRes,
      fichasRes,
      desligRes,
      minimosRes,
      recessosRes,
      jdsRes,
      saidaRes,
      equipRes,
    ] = await Promise.all([
      perfisComProtegido(),
      supabase.from('fichas').select('*'),
      supabase.from('desligamentos').select('*'),
      supabase.from('minimo_garantido').select('*'),
      supabase
        .from('ausencias')
        .select('id, user_id, data_inicio, data_fim, dias, status')
        .eq('tipo', 'recesso'),
      // As atribuições da Cláusula Primeira do contrato saem daqui, casadas
      // pelo cargo. A policy de `job_descriptions` já é de RH e C-Level.
      supabase.from('job_descriptions').select('cargo, dia_a_dia'),
      // O offboarding (0079). A policy libera a RH, C-Level e às duas funções
      // do financeiro.
      supabase.from('saida_checklist').select('*'),
      // Os equipamentos vêm da tabela do Controle (0109): o que foi entregue na
      // entrada já aparece na saída. A policy é de RH, C-Level e Financeiro.
      supabase.from('equipamentos').select('*'),
    ])
    /*
     * A CONTA DE ADMINISTRAÇÃO SAI AQUI, na fonte — e não em cada aba.
     *
     * `prestadores` alimenta ativos, desligados, turnover, NDA, contrato,
     * distrato, recesso, mínimo garantido, a contagem do cabeçalho e o seletor
     * de gestor. Filtrar em cada uma seria oito lugares para alguém esquecer de
     * um, e o esquecido é o que reabre o caminho para desligá-la.
     *
     * `!== true` e não `!p.protegido`: quando o banco ainda não tem a coluna, o
     * campo vem `undefined` e NINGUÉM é filtrado. A proteção fica suspensa por
     * alguns minutos; a lista, não. A barreira de verdade é o
     * `recusarSeProtegida` do backend, que não depende desta tela.
     */
    setPrestadores(((perfisRes.data ?? []) as Prestador[]).filter((p) => p.protegido !== true))

    const mapaFichas: Record<string, Ficha> = {}
    for (const f of (fichasRes.data ?? []) as Ficha[]) mapaFichas[f.user_id] = f
    setFichas(mapaFichas)
    const mapaDeslig: Record<string, Desligamento> = {}
    for (const d of (desligRes.data ?? []) as Desligamento[]) mapaDeslig[d.user_id] = d
    setDesligamentos(mapaDeslig)
    const mapaMinimos: Record<string, MinimoGarantido> = {}
    for (const m of (minimosRes.data ?? []) as MinimoGarantido[]) mapaMinimos[m.user_id] = m
    setMinimos(mapaMinimos)
    setRecessos((recessosRes.data ?? []) as RecessoResumo[])
    setJds((jdsRes.data ?? []) as JobDescription[])

    const mapaItens: Record<string, ItemSaida[]> = {}
    for (const i of (saidaRes.data ?? []) as ItemSaida[]) {
      ;(mapaItens[i.user_id] ??= []).push(i)
    }
    // A ordem das etapas é a ordem em que elas acontecem, e o `select('*')` sem
    // `order` não garante nenhuma. Ordenar aqui, uma vez, evita que cada leitor
    // da lista tenha de lembrar disso.
    for (const lista of Object.values(mapaItens)) {
      lista.sort((a, b) => a.ordem - b.ordem || a.created_at.localeCompare(b.created_at))
    }
    setItensSaida(mapaItens)

    const mapaEquip: Record<string, EquipamentoSaida[]> = {}
    for (const e of (equipRes.data ?? []) as EquipamentoSaida[]) {
      ;(mapaEquip[e.user_id] ??= []).push(e)
    }
    for (const lista of Object.values(mapaEquip)) {
      lista.sort((a, b) => a.created_at.localeCompare(b.created_at))
    }
    setEquipamentosSaida(mapaEquip)
  }, [])

  useEffect(() => {
    void recarregar().finally(() => setCarregando(false))
    return () => window.clearTimeout(toastTimer.current)
  }, [recarregar])

  const porId = useMemo(() => {
    const mapa: Record<string, Prestador> = {}
    for (const p of prestadores) mapa[p.id] = p
    return mapa
  }, [prestadores])

  /** Ativo = sem linha em `desligamentos`. */
  const ativos = useMemo(
    () => prestadores.filter((p) => !desligamentos[p.id]),
    [prestadores, desligamentos],
  )
  const desligados = useMemo(
    () => prestadores.filter((p) => desligamentos[p.id]),
    [prestadores, desligamentos],
  )
  /**
   * Quem pode ser apontado como gestor. Inclui RH e C-Level: eles mandam em
   * gente, e ficavam de fora só porque o papel deles não é `lider`. A exclusão
   * de si mesmo é feita no formulário, que sabe quem está sendo editado.
   */
  const gestores = useMemo(
    () => gestoresPossiveis(prestadores, desligamentos, null),
    [prestadores, desligamentos],
  )

  function abrirFicha(id: string, editar = false) {
    setFichaId(id)
    setEditando(editar)
  }

  function abrirMinimo(userId: string | null) {
    setMinimoUserId(userId)
    setMinimoAberto(true)
  }

  async function reverter(id: string) {
    try {
      await apiFetch(`/api/cadastro/prestadores/${id}/reverter`, { method: 'POST' })
      avisar('Desligamento revertido — prestador ativo novamente.')
      await recarregar()
    } catch (e) {
      avisar(e instanceof Error ? e.message : 'Não foi possível reverter o desligamento.')
    }
  }

  const prestadorAberto = fichaId != null ? porId[fichaId] : undefined

  return (
    <div className="wrap">
      <PageHead
        title="Cadastro"
        subtitle="Gestão de prestadores PJ: cadastro completo, ativos, desligados, turnover e documentos. Acesso restrito ao RH, C-Level e Financeiro."
      />

      <div className="ftabs">
        {abas.map((t) => (
          <button
            key={t.id}
            type="button"
            className={`gtab ${aba === t.id ? 'active' : ''}`.trim()}
            onClick={() => setAba(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/*
        O ESQUELETO COBRE TODAS AS ABAS DE LISTA DE UMA VEZ, e não uma por aba,
        porque todas saem da MESMA leitura: ativos, desligados, turnover, NDA,
        contrato, distrato, saída, recesso e mínimo garantido são recortes de
        `prestadores`. Um esqueleto por aba seria nove cópias da mesma espera.

        A aba "novo" fica fora: é formulário em branco, e não tem o que esperar.
      */}
      {carregando && aba !== 'novo' && (
        <>
          <Esqueleto altura={38} radius={10} style={{ marginBottom: 12 }} />
          <Table>
            <tbody>
              <EsqueletoDeTabela colunas={4} rotulo="Carregando os prestadores…" />
            </tbody>
          </Table>
        </>
      )}

      {aba === 'novo' && ehRh && (
        <AbaNovo
          lideres={gestores}
          avisar={avisar}
          aoCriado={async (senha) => {
            setSenhaTemp({ senha, motivo: 'cadastro' })
            setAba('ativos')
            await recarregar()
          }}
        />
      )}
      {!carregando && aba === 'ativos' && (
        <AbaAtivos
          ativos={ativos}
          fichas={fichas}
          porId={porId}
          ehRh={ehRh}
          aoAbrir={(id) => abrirFicha(id)}
          avisar={avisar}
        />
      )}
      {!carregando && aba === 'desligados' && (
        <AbaDesligados
          desligados={desligados}
          desligamentos={desligamentos}
          ehRh={ehRh}
          aoAbrir={(id) => abrirFicha(id)}
          aoEditar={(id) => abrirFicha(id, true)}
          aoReverter={(id) => void reverter(id)}
          aoCorrigirMotivo={(id) => setDesligarId(id)}
        />
      )}
      {!carregando && aba === 'turnover' && (
        <AbaTurnover ativos={ativos} desligados={desligados} desligamentos={desligamentos} />
      )}
      {!carregando && aba === 'nda' && (
        <AbaNda ativos={ativos} fichas={fichas} jds={jds} ehRh={ehRh} avisar={avisar} />
      )}
      {!carregando && aba === 'contrato' && (
        <AbaContrato ativos={ativos} fichas={fichas} jds={jds} ehRh={ehRh} avisar={avisar} />
      )}
      {!carregando && aba === 'distrato' && (
        <AbaDistrato
          desligados={desligados}
          desligamentos={desligamentos}
          fichas={fichas}
          ehRh={ehRh}
          avisar={avisar}
        />
      )}
      {!carregando && aba === 'saida' && (
        <AbaSaida
          desligados={desligados}
          desligamentos={desligamentos}
          itensPorPessoa={itensSaida}
          equipamentosPorPessoa={equipamentosSaida}
          ehRh={ehRh}
          recarregar={recarregar}
          avisar={avisar}
        />
      )}
      {!carregando && aba === 'recesso' && (
        <AbaRecesso
          recessos={recessos}
          porId={porId}
          fichas={fichas}
          ehRh={ehRh}
          avisar={avisar}
        />
      )}
      {!carregando && aba === 'minimo' && (
        <AbaMinimo
          minimos={minimos}
          porId={porId}
          fichas={fichas}
          ehRh={ehRh}
          aoDefinir={() => abrirMinimo(null)}
          aoEditar={(id) => abrirMinimo(id)}
          avisar={avisar}
        />
      )}

      {/* Modal da senha temporária (exibida uma única vez após o cadastro) */}
      <Modal
        open={senhaTemp != null}
        title={senhaTemp?.motivo === 'redefinicao' ? 'Nova senha gerada' : 'Prestador cadastrado'}
        subtitle="Repasse a senha com segurança — ela não será exibida de novo."
        onClose={() => setSenhaTemp(null)}
      >
        <div
          style={{
            fontFamily: 'monospace',
            fontSize: 26,
            fontWeight: 700,
            letterSpacing: 2,
            textAlign: 'center',
            padding: '18px 12px',
            border: '1px dashed var(--line-2)',
            borderRadius: 10,
            background: 'var(--blue-tint-2)',
            userSelect: 'all',
          }}
        >
          {senhaTemp?.senha}
        </div>
        <p className="priv-note" style={{ marginTop: 12 }}>
          {senhaTemp?.motivo === 'redefinicao'
            ? 'A senha anterior deixou de valer. Com esta, o prestador entra e troca por uma sua em Minha conta (no nome dele, no topo da tela).'
            : 'O prestador acessa o portal com o e-mail cadastrado e esta senha. Peça que troque por uma sua em Minha conta (no nome dele, no topo da tela).'}
        </p>
        <div style={{ marginTop: 16, display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
          <Button variant="sec" onClick={() => setSenhaTemp(null)}>
            Fechar
          </Button>
          <Button
            variant="pri"
            onClick={() => {
              if (senhaTemp) void navigator.clipboard.writeText(senhaTemp.senha)
              avisar('Senha copiada para a área de transferência.')
            }}
          >
            <Copy size={16} /> Copiar senha
          </Button>
        </div>
      </Modal>

      {/* Modal de ficha (dossiê completo; RH edita, C-Level só lê) */}
      {prestadorAberto && (
        <ModalFicha
          prestador={prestadorAberto}
          ficha={fichas[prestadorAberto.id]}
          desligamento={desligamentos[prestadorAberto.id]}
          gestorNome={
            prestadorAberto.gestor_id != null ? (porId[prestadorAberto.gestor_id]?.nome ?? '—') : '—'
          }
          lideres={gestores}
          ehRh={ehRh}
          ehFinanceiro={ehFinanceiro}
          editando={editando}
          aoEditar={() => setEditando(true)}
          aoCancelarEdicao={() => setEditando(false)}
          aoFechar={() => {
            setFichaId(null)
            setEditando(false)
          }}
          aoDesligar={() => setDesligarId(prestadorAberto.id)}
          aoExcluir={() => setExcluirId(prestadorAberto.id)}
          aoReverter={() => void reverter(prestadorAberto.id)}
          aoMinimo={() => abrirMinimo(prestadorAberto.id)}
          aoSalvo={async () => {
            setEditando(false)
            avisar('Ficha atualizada.')
            await recarregar()
          }}
          avisar={avisar}
          aoNovaSenha={(senha) => setSenhaTemp({ senha, motivo: 'redefinicao' })}
          aoFotoAtualizada={recarregar}
        />
      )}

      {/* Modal de desligamento */}
      {desligarId != null && (
        <ModalDesligar
          prestador={porId[desligarId]}
          desligamento={desligamentos[desligarId]}
          aoFechar={() => setDesligarId(null)}
          avisar={avisar}
          aoRecarregar={recarregar}
          aoDesligado={async (msg) => {
            setDesligarId(null)
            setFichaId(null)
            avisar(msg)
            await recarregar()
          }}
        />
      )}

      {/* Modal de exclusão definitiva */}
      {excluirId != null && (
        <ModalExcluir
          prestador={porId[excluirId]}
          aoFechar={() => setExcluirId(null)}
          aoExcluido={async (msg) => {
            setExcluirId(null)
            setFichaId(null)
            setEditando(false)
            avisar(msg)
            await recarregar()
          }}
        />
      )}

      {/* Modal de mínimo garantido */}
      {minimoAberto && (
        <ModalMinimo
          userIdInicial={minimoUserId}
          ativos={ativos}
          minimos={minimos}
          aoFechar={() => setMinimoAberto(false)}
          aoSalvo={async (msg) => {
            setMinimoAberto(false)
            avisar(msg)
            await recarregar()
          }}
        />
      )}

      <Toast show={toastMsg !== ''}>{toastMsg}</Toast>
    </div>
  )
}

/* ──────────────────────── Formulário (Novo + Editar) ───────────────────────── */

/** Valor sentinela da opção "Outro…" — não colide com nenhum valor real. */
const OUTRO = '__outro__'

/**
 * Select de um campo da ficha, com dois casos de compatibilidade:
 *
 * · valor legado FORA da lista e campo sem "Outro…" → vira uma opção extra
 *   ("valor atual"), então reabrir a ficha NÃO apaga o que já estava gravado;
 * · campo com `permitirOutro` (banco) → "Outro…" abre uma caixa de texto livre,
 *   e um valor legado ('Itau') já entra nesse modo.
 */
function SelectCampo({
  campo,
  valor,
  aoMudar,
}: {
  campo: CampoFicha
  valor: string
  aoMudar: (v: string) => void
}) {
  const opcoes = campo.options ?? []
  const naLista = opcoes.some((o) => o.value === valor)
  const [livre, setLivre] = useState(campo.permitirOutro === true && valor !== '' && !naLista)
  const legado = !naLista && valor !== '' && campo.permitirOutro !== true

  if (campo.permitirOutro === true && livre) {
    return (
      <>
        <select
          id={`ficha-${campo.key}`}
          value={OUTRO}
          onChange={(e) => {
            if (e.target.value === OUTRO) return
            setLivre(false)
            aoMudar(e.target.value)
          }}
        >
          {opcoes.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
          <option value={OUTRO}>Outro…</option>
        </select>
        <input
          type="text"
          aria-label={`${campo.label} (outro)`}
          placeholder={campo.placeholder}
          value={valor}
          onChange={(e) => aoMudar(e.target.value)}
        />
      </>
    )
  }

  return (
    <select
      id={`ficha-${campo.key}`}
      value={naLista || legado ? valor : (opcoes[0]?.value ?? '')}
      onChange={(e) => {
        if (e.target.value === OUTRO) {
          setLivre(true)
          aoMudar('')
          return
        }
        aoMudar(e.target.value)
      }}
    >
      {opcoes.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
      {legado && <option value={valor}>{valor} · valor atual</option>}
      {campo.permitirOutro === true && <option value={OUTRO}>Outro…</option>}
    </select>
  )
}

/** Input de um campo da ficha, conforme o tipo declarado em BLOCOS_FICHA. */
function CampoInput({
  campo,
  valor,
  valores,
  aoMudar,
}: {
  campo: CampoFicha
  valor: string
  /** Ficha inteira em edição — só para máscara que depende de outro campo (pix). */
  valores: Record<string, string>
  aoMudar: (v: string) => void
}) {
  if (campo.type === 'textarea') {
    return (
      <textarea
        id={`ficha-${campo.key}`}
        rows={2}
        placeholder={campo.placeholder}
        value={valor}
        onChange={(e) => aoMudar(e.target.value)}
      />
    )
  }
  if (campo.type === 'select') {
    return <SelectCampo campo={campo} valor={valor} aoMudar={aoMudar} />
  }
  if (campo.type === 'seg') {
    // Radios escondidos com o rótulo no <span> irmão — padrão `.seg` do projeto
    // (Folgas, Feedback, Treinamentos). Clicar no valor já marcado desmarca,
    // porque o campo é opcional e não há outra forma de voltar ao vazio.
    return (
      <div className="seg">
        {(campo.options ?? []).map((o) => (
          <label key={o.value}>
            <input
              type="radio"
              name={`ficha-${campo.key}`}
              value={o.value}
              checked={valor === o.value}
              onChange={() => aoMudar(o.value)}
              onClick={() => valor === o.value && aoMudar('')}
            />
            <span>{o.label}</span>
          </label>
        ))}
      </div>
    )
  }
  if (campo.moeda === true) {
    return (
      <InputMoeda
        id={`ficha-${campo.key}`}
        valor={valor}
        placeholder={campo.placeholder}
        aoMudar={aoMudar}
      />
    )
  }

  const mascara = mascaraDoCampo(campo, valores)
  if (mascara !== 'nenhuma' || campo.digitos != null) {
    return (
      <InputMascarado
        id={`ficha-${campo.key}`}
        mascara={campo.digitos != null ? 'digitos' : mascara}
        maxDigitos={campo.digitos ?? MAX_DIGITOS[mascara]}
        placeholder={campo.placeholder}
        valor={valor}
        aoMudar={aoMudar}
      />
    )
  }

  const input = (
    <input
      id={`ficha-${campo.key}`}
      type={campo.type ?? 'text'}
      step={campo.type === 'number' ? '0.01' : undefined}
      min={campo.type === 'number' ? 0 : undefined}
      inputMode={campo.type === 'number' ? 'decimal' : undefined}
      placeholder={campo.placeholder}
      value={valor}
      /* Scroll do mouse sobre um type=number altera o valor sem querer. */
      onWheel={campo.type === 'number' ? (e) => e.currentTarget.blur() : undefined}
      onChange={(e) => aoMudar(e.target.value)}
    />
  )

  if (campo.prefixo == null) return input
  return (
    <div className="in-pref">
      <span className="in-pref-tag" aria-hidden>
        {campo.prefixo}
      </span>
      {input}
    </div>
  )
}

/**
 * Converte o valor gravado para o formato que o input edita.
 *
 * Campos mascarados/só-dígitos editam o valor canônico: '123.456.789-01' vira
 * '12345678901'. Campo sem máscara efetiva passa INTACTO — é o que preserva a
 * chave Pix legada (pix_tipo NULL ⇒ máscara 'nenhuma' ⇒ texto livre).
 */
function paraEdicao(campo: CampoFicha, bruto: string, origem: Ficha | undefined): string {
  if (campo.digitos != null) {
    // Texto legado que não é numérico ('M' num tamanho de calça) fica como está:
    // normalizar devolveria '' e o próximo save gravaria NULL sem avisar.
    if (!cabeNaMascara('digitos', bruto)) return bruto
    return somenteDigitos(bruto).slice(0, campo.digitos)
  }
  const mascara = mascaraDoCampo(campo, origem as unknown as Record<string, unknown>)
  if (mascara === 'nenhuma' || !cabeNaMascara(mascara, bruto)) return bruto
  return normalizarMascara(mascara, bruto).slice(0, MAX_DIGITOS[mascara])
}

interface FormPrestadorProps {
  lideres: Prestador[]
  /** Preenche o formulário para edição; ausente = cadastro novo (com e-mail de acesso). */
  inicial?: { perfil: Prestador; ficha?: Ficha }
  enviando: boolean
  erro: string
  rotuloEnvio: string
  /**
   * Motivo para travar o envio, vindo de fora do formulário. Hoje é a foto
   * obrigatória do cadastro novo, que mora no componente de cima porque não é
   * campo de ficha.
   */
  impedimento?: string | null
  aoEnviar: (body: Record<string, unknown>) => void
}

/** Formulário completo do prestador: acesso/contrato + os 10 blocos do dossiê. */
function FormPrestador({
  lideres,
  inicial,
  enviando,
  erro,
  rotuloEnvio,
  impedimento,
  aoEnviar,
}: FormPrestadorProps) {
  const novo = inicial == null
  // O e-mail de quem está cadastrando, para barrar o preenchimento automático
  // do navegador quando ele trocar o campo pelo login salvo do portal.
  const { session } = useAuth()
  const [email, setEmail] = useState('')
  const [papel, setPapel] = useState(inicial?.perfil.papel ?? 'colaborador')
  const [funcao, setFuncao] = useState(inicial?.perfil.funcao_especifica ?? null)
  const [gestorId, setGestorId] = useState(inicial?.perfil.gestor_id ?? '')
  const [senhaNova, setSenhaNova] = useState('')
  /**
   * UM estado para os dois lados. O schema (`BLOCOS_FICHA`) descreve campos de
   * `fichas` e de `profiles` — o original apresenta os dois juntos — e o body do
   * envio já era plano, então separar aqui só criaria dois caminhos para manter.
   */
  const [ficha, setFicha] = useState<Record<string, string>>(() => {
    const valores: Record<string, string> = {}
    for (const campo of CAMPOS_FICHA) {
      const bruto =
        campo.origem === 'perfil'
          ? (inicial?.perfil[campo.key as keyof Prestador] as string | null | undefined)
          : inicial?.ficha?.[campo.key as keyof Ficha]
      valores[campo.key] =
        bruto == null ? '' : paraEdicao(campo, String(bruto), inicial?.ficha)
    }
    return valores
  })
  const [erroLocal, setErroLocal] = useState('')

  /** Muda um campo e zera os dependentes (trocar pix_tipo invalida a chave). */
  function mudarCampo(campo: CampoFicha, v: string) {
    setFicha((f) => {
      if (f[campo.key] === v) return f
      const proximo = { ...f, [campo.key]: v }
      for (const dep of campo.limpaAoMudar ?? []) proximo[dep] = ''
      return proximo
    })
  }

  function enviar() {
    setErroLocal('')
    if (novo) {
      const problema = problemaNoEmailDeAcesso(email, session?.user.email)
      if (problema != null) return setErroLocal(problema)
    }
    // A obrigatoriedade vem do schema, então o asterisco na tela e a validação
    // nunca divergem.
    const faltando = CAMPOS_FICHA.find((c) => c.required === true && ficha[c.key].trim() === '')
    if (faltando != null) return setErroLocal(`Informe ${faltando.label.toLowerCase()}.`)

    // CPF e CNPJ não cabem no `required` do schema porque dependem um do outro:
    // o PJ é identificado pelo CNPJ da empresa, o CLT pelo próprio CPF. Marcar
    // os dois travaria o CLT, que não tem CNPJ.
    const ehPj = (ficha.tipo_contrato || 'pj') === 'pj'
    if (ehPj && ficha.cnpj.trim() === '') {
      return setErroLocal('Informe o CNPJ — é ele que identifica o prestador PJ.')
    }
    if (!ehPj && ficha.cpf.trim() === '') {
      return setErroLocal('Informe o CPF — é ele que identifica o colaborador CLT.')
    }
    if (!novo && senhaNova !== '') {
      const problema = problemaNaSenhaEscolhida(senhaNova)
      if (problema != null) return setErroLocal(problema)
    }

    // Em cadastro novo o `papel` NÃO vai no corpo: `extrairPerfil` só o
    // considera quando a chave existe, e `criarPrestador` aplica 'colaborador'.
    const body: Record<string, unknown> = { gestor_id: gestorId || null }
    if (!novo) body.papel = papel
    // Vai junto do papel, e com o mesmo `if`: os dois campos só existem na
    // edição. `null` aqui é valor, não ausência — é assim que a função sai.
    if (!novo) body.funcao_especifica = funcao
    if (novo) body.email = email.trim()
    if (!novo && senhaNova !== '') body.senha_nova = senhaNova
    for (const campo of CAMPOS_FICHA) body[campo.key] = ficha[campo.key]
    aoEnviar(body)
  }

  return (
    <>
      {/* Acesso ao portal fica em cartão próprio: não é dado da ficha, e o
          original não o mostra em nenhum dos 10 blocos do dossiê. */}
      <Block number={<KeyRound size={15} />} title="Acesso ao portal" subtitle="Login e nível de permissão">
        <div className="grid">
          {novo && (
            <Field label="E-mail de acesso (login)" required htmlFor="pr-email">
              {/* `name` fora do padrão e `autocomplete` desligado de propósito:
                  o campo de login da LoginPage é `autocomplete="username"`, então
                  o navegador guarda o e-mail de quem entra no portal e oferece
                  ele em todo `<input type="email">` que encontra depois. Aqui
                  isso trocava silenciosamente o e-mail do prestador pelo de quem
                  estava cadastrando. `data-1p-ignore`/`data-lpignore` dizem o
                  mesmo ao 1Password e ao LastPass. */}
              <input
                id="pr-email"
                type="email"
                name="prestador-email-acesso"
                autoComplete="off"
                data-1p-ignore
                data-lpignore="true"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="nome@brleducacao.com.br"
              />
            </Field>
          )}
          {/* Só na EDIÇÃO da ficha. No cadastro novo ele não aparece — como no
              original, todo prestador nasce colaborador e o RH promove depois,
              abrindo a ficha. Evita também que o papel seja escolhido antes de
              a pessoa existir de fato. */}
          {!novo && (
            <Field
              label="Perfil de liberação"
              /* "· o CFO fica ao lado" existe porque quem procura CFO procura
                 AQUI primeiro, não acha, e conclui que não dá para nomear um.
                 C-Level e CFO são coisas diferentes na casa — papel e função —,
                 e essa distinção não tem por que ser adivinhada por quem só
                 quer marcar o diretor financeiro. */
              hint="· define o que a pessoa vê — o CFO fica ao lado"
              htmlFor="pr-papel"
            >
              <select
                id="pr-papel"
                value={papel ?? 'colaborador'}
                onChange={(e) => setPapel(e.target.value as typeof papel)}
              >
                {/* Os quatro papéis, sempre. A lista sai de `ROLES`, a mesma
                    que o backend valida com `isRole` — assim a tela não pode
                    oferecer menos (nem mais) do que a rota aceita. */}
                {ROLES.map((p) => (
                  <option key={p} value={p}>
                    {ROLE_LABEL[p]}
                  </option>
                ))}
              </select>
            </Field>
          )}
          {/* Logo abaixo do papel, e é o lugar certo: as duas coisas respondem
              "o que esta pessoa alcança". Mas são campos diferentes, em colunas
              diferentes — a função ACRESCENTA, não substitui. Quem recebe uma
              continua com o papel que tem e ganha um seletor na topbar para
              alternar entre os dois. */}
          {!novo && (
            <Field
              label="Função específica"
              hint="· acesso adicional, sem trocar o perfil · CFO aprova pagamentos · CRO aprova diárias de evento"
              htmlFor="pr-funcao"
            >
              <select
                id="pr-funcao"
                value={funcao ?? ''}
                onChange={(e) => setFuncao((e.target.value || null) as typeof funcao)}
              >
                {/* O vazio é o que REMOVE a função — o backend grava o null. */}
                <option value="">— Nenhuma —</option>
                {FUNCOES.map((f) => (
                  <option key={f} value={f}>
                    {FUNCAO_LABEL[f]}
                  </option>
                ))}
              </select>
            </Field>
          )}
          {!novo && (
            <Field
              label="Nova senha"
              hint={`· em branco mantém a atual · mínimo ${SENHA_MIN} caracteres · a pessoa troca no primeiro acesso`}
              htmlFor="pr-senha"
            >
              <input
                id="pr-senha"
                type="password"
                name="prestador-senha-nova"
                autoComplete="new-password"
                data-1p-ignore
                data-lpignore="true"
                value={senhaNova}
                onChange={(e) => setSenhaNova(e.target.value)}
                placeholder="Deixe em branco para não alterar"
              />
            </Field>
          )}
          <Field
            label="Gestor (líder direto)"
            hint="· líderes, RH e C-Level"
            htmlFor="pr-gestor"
          >
            <select id="pr-gestor" value={gestorId ?? ''} onChange={(e) => setGestorId(e.target.value)}>
              <option value="">— Sem gestor —</option>
              {/* Ninguém é gestor de si mesmo: seria um ciclo de uma pessoa só,
                  e a decisão de folga dela ficaria com ela. */}
              {lideres
                .filter((l) => l.id !== inicial?.perfil.id)
                .map((l) => (
                  <option key={l.id} value={l.id}>
                    {rotuloDoColaborador(l)}
                  </option>
                ))}
            </select>
          </Field>
        </div>
      </Block>

      {BLOCOS_FICHA.map((bloco, i) => (
        <Block
          key={bloco.titulo}
          number={String(i + 1).padStart(2, '0')}
          title={bloco.titulo}
          subtitle={bloco.subtitulo}
        >
          {/* Anexos são gravados em `<user_id>/…`, então não há onde colocá-los
              antes de o usuário existir. Aqui só o aviso; o upload fica na
              ficha, depois de salvar. */}
          {bloco.titulo === 'Documentos' && novo && (
            <p className="flow-note" style={{ marginBottom: 14 }}>
              Os documentos são anexados na ficha do prestador, depois de salvar o cadastro.
            </p>
          )}
          <div className="grid">
            {bloco.campos.map((campo) => (
              <Field
                key={campo.key}
                label={campo.label}
                hint={campo.hint}
                required={campo.required}
                htmlFor={`ficha-${campo.key}`}
                // textarea e segmented ocupam a linha inteira, como no original
                className={campo.type === 'textarea' || campo.type === 'seg' ? 'full' : undefined}
              >
                <CampoInput
                  campo={campo}
                  valor={ficha[campo.key]}
                  valores={ficha}
                  aoMudar={(v) => mudarCampo(campo, v)}
                />
              </Field>
            ))}
          </div>
        </Block>
      ))}

      {(erroLocal || erro) && (
        <p className="login-err" style={{ marginTop: 14 }}>
          {erroLocal || erro}
        </p>
      )}

      <div style={{ marginTop: 18, display: 'flex', justifyContent: 'flex-end' }}>
        <Button
          variant="pri"
          disabled={enviando || impedimento != null}
          title={impedimento ?? undefined}
          onClick={enviar}
        >
          <UserPlus size={16} /> {enviando ? 'Salvando…' : rotuloEnvio}
        </Button>
      </div>
    </>
  )
}

/* ───────────────────────────────── Aba Novo ────────────────────────────────── */

function AbaNovo({
  avisar,
  lideres,
  aoCriado,
}: {
  lideres: Prestador[]
  aoCriado: (senha: string) => Promise<void>
  avisar: (msg: string) => void
}) {
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState('')
  const [foto, setFoto] = useState<File | null>(null)
  const [erroFoto, setErroFoto] = useState<string | null>(null)

  /** Mesma regra de Minha conta: imagem, até 10 MB, e nada de arquivo vazio. */
  function escolherFoto(f: File | null) {
    if (f == null) {
      setFoto(null)
      setErroFoto(null)
      return
    }
    const problema = problemaNaFoto(f)
    setErroFoto(problema)
    setFoto(problema == null ? f : null)
  }

  async function criar(body: Record<string, unknown>) {
    setErro('')
    setEnviando(true)
    try {
      const resp = await apiFetch<{ prestador: Prestador; senha_temporaria: string }>(
        '/api/cadastro/prestadores',
        { method: 'POST', body: JSON.stringify(body) },
      )
      // A foto vai DEPOIS: a key do Storage é `<user_id>/…`, e o id só existe
      // agora. Se ela falhar, o prestador já está criado e o RH reanexa pela
      // ficha — não faz sentido desfazer o cadastro por causa de uma imagem.
      if (foto != null) {
        try {
          const dados = new FormData()
          dados.append('foto', await comprimirRosto(foto))
          await apiFetch(`/api/cadastro/prestadores/${resp.prestador.id}/foto`, {
            method: 'POST',
            body: dados,
          })
        } catch {
          avisar('Prestador cadastrado, mas a foto não subiu. Anexe pela ficha.')
        }
      }
      await aoCriado(resp.senha_temporaria)
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível cadastrar o prestador.')
    } finally {
      setEnviando(false)
    }
  }

  // Sem <Block> em volta: no original os blocos numerados são cartões de primeiro
  // nível, e embrulhá-los criava cartão dentro de cartão.
  return (
    <>
      <GerarLinkCadastro avisar={avisar} />

      <FotoDePerfil foto={foto} erro={erroFoto} aoEscolher={escolherFoto} />

      <p className="nr1-intro">
        O caminho normal é o link acima: o prestador preenche a própria ficha e a conta nasce
        pronta. O formulário abaixo existe para as exceções — quem não consegue preencher, ou
        quem já está na empresa. A senha temporária aparece uma única vez, ao final.
      </p>
      <FormPrestador
        lideres={lideres}
        enviando={enviando}
        erro={erro}
        rotuloEnvio="Cadastrar prestador"
        impedimento={foto == null ? 'Anexe a foto de perfil para cadastrar.' : null}
        aoEnviar={(body) => void criar(body)}
      />
    </>
  )
}

/**
 * "Foto de perfil" do cadastro manual. A imagem fica em estado e só sobe depois
 * que o prestador existe — a key do bucket é `<user_id>/…`.
 */
function FotoDePerfil({
  foto,
  erro,
  aoEscolher,
}: {
  foto: File | null
  erro: string | null
  aoEscolher: (f: File | null) => void
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  const previa = useMemo(() => (foto ? URL.createObjectURL(foto) : null), [foto])
  useEffect(() => {
    return () => {
      if (previa != null) URL.revokeObjectURL(previa)
    }
  }, [previa])

  return (
    <Block
      number={<ImagePlus size={15} />}
      title="Foto de perfil *"
      subtitle="Obrigatória: sem ela o cadastro não é enviado."
    >
      <div className="squad-bandeira">
        {previa != null ? (
          <img className="squad-bandeira-mini" src={previa} alt="Prévia da foto do prestador" />
        ) : (
          <img className="squad-bandeira-mini" src={logoIcon} alt="" />
        )}
        <div className="squad-bandeira-acoes">
          <input
            ref={inputRef}
            type="file"
            accept="image/*"
            style={{ display: 'none' }}
            aria-label="Anexar foto do prestador"
            onChange={(e) => aoEscolher(e.target.files?.[0] ?? null)}
          />
          <Button variant="sec" onClick={() => inputRef.current?.click()}>
            <ImagePlus size={15} /> {foto ? 'Trocar foto' : 'Anexar foto'}
          </Button>
          {foto != null && (
            <Button
              variant="ghost"
              onClick={() => {
                aoEscolher(null)
                if (inputRef.current) inputRef.current.value = ''
              }}
            >
              Remover
            </Button>
          )}
          <span className="squad-bandeira-nota">
            {foto ? `${foto.name} — sobe ao salvar o cadastro` : 'Obrigatória.'}
          </span>
          {erro != null && (
            <p className="login-err" role="alert">
              {erro}
            </p>
          )}
        </div>
      </div>
    </Block>
  )
}

/**
 * "Link de cadastro para o prestador" — o caminho principal da aba.
 *
 * O RH informa o que ELE sabe (nome, cargo, setor, tipo de contrato e data de
 * contratação) e recebe um link nominal. Esses dados viajam no convite para o
 * prestador não declarar o próprio cargo nem escolher se é PJ ou CLT — essa
 * escolha decide se o login dele será por CNPJ ou por CPF.
 *
 * O token aparece UMA vez, na resposta que o cria: o banco guarda só o hash.
 */
function GerarLinkCadastro({ avisar }: { avisar: (msg: string) => void }) {
  const [aberto, setAberto] = useState(false)
  const [form, setForm] = useState({
    nome: '',
    cargo: '',
    setor: '',
    tipo_contrato: 'pj',
    data_contrato: '',
    valor_mensal: '',
  })
  const [link, setLink] = useState<string | null>(null)
  const [erro, setErro] = useState('')
  const [gerando, setGerando] = useState(false)

  const campo = (k: keyof typeof form, v: string) => setForm((f) => ({ ...f, [k]: v }))

  async function gerar() {
    if (form.nome.trim() === '') {
      setErro('Informe o nome de quem vai receber o link.')
      return
    }
    setErro('')
    setGerando(true)
    try {
      const { token } = await apiFetch<{ token: string }>('/api/cadastro/convites', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          // Vai como veio do `InputMoeda`: já é o decimal canônico ('3500.50'),
          // e quem converte é o backend, com o mesmo `Number()` que trata a
          // ficha. Havia aqui um `replace(/\./g, '')` para desfazer o separador
          // de milhar do campo de texto antigo — sobre o valor de hoje ele
          // multiplicaria por 100.
          valor_mensal: form.valor_mensal.trim() === '' ? null : form.valor_mensal,
        }),
      })
      setLink(`${window.location.origin}/convite/${token}`)
      setAberto(false)
      avisar('Link gerado. Envie ao prestador para ele preencher o cadastro.')
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível gerar o link.')
    } finally {
      setGerando(false)
    }
  }

  async function copiar() {
    if (link == null) return
    try {
      await navigator.clipboard.writeText(link)
      avisar('Link copiado para a área de transferência.')
    } catch {
      // clipboard falha em contexto não-seguro e em vários WebViews; o link
      // fica visível na caixa ao lado, então dá para copiar à mão.
      setErro(`Não foi possível copiar. O link está aí ao lado: ${link}`)
    }
  }

  return (
    <Block
      className="bloco-convite"
      number={<LinkIcon size={15} />}
      title="Link de cadastro para o prestador"
      subtitle="Gere um link e envie ao prestador para ele preencher o próprio cadastro."
      headerRight={
        !aberto && link == null ? (
          <Button variant="sec" onClick={() => setAberto(true)}>
            <LinkIcon size={15} /> Gerar link
          </Button>
        ) : undefined
      }
    >
      {aberto && (
        <>
          <div className="grid">
            <Field label="Nome do prestador" required htmlFor="cv-nome">
              <input
                id="cv-nome"
                value={form.nome}
                placeholder="Como ele assina o contrato"
                onChange={(e) => campo('nome', e.target.value)}
              />
            </Field>
            <Field label="Função contratada" htmlFor="cv-cargo">
              <input id="cv-cargo" value={form.cargo} onChange={(e) => campo('cargo', e.target.value)} />
            </Field>
            <Field label="Setor" htmlFor="cv-setor">
              <input id="cv-setor" value={form.setor} onChange={(e) => campo('setor', e.target.value)} />
            </Field>
            {/* O valor viaja no convite e aparece em LEITURA para o prestador
                conferir. Quem está sendo contratado não escreve o próprio valor.

                `InputMoeda`, e não um campo de texto: era texto livre, e o
                backend fazia `Number()` no que chegasse. "3.500" — o milhar
                escrito como se escreve — virava 3.5 sem erro nenhum, e a pessoa
                contratada via R$ 3,50 na própria ficha. "3.500,50" era NaN e
                dava 400. Uma máscara só de dinheiro no módulo resolve os dois. */}
            <Field label="Valor mensal do contrato" hint="· aparece em leitura para ele" htmlFor="cv-valor">
              <InputMoeda
                id="cv-valor"
                valor={form.valor_mensal}
                placeholder="0,00"
                aoMudar={(v) => campo('valor_mensal', v)}
              />
            </Field>
            <Field label="Data da contratação" htmlFor="cv-data">
              <input
                id="cv-data"
                type="date"
                value={form.data_contrato}
                onChange={(e) => campo('data_contrato', e.target.value)}
              />
            </Field>
          </div>

          <div className="f full" style={{ marginTop: 14 }}>
            <label>
              Tipo de contrato
              <span className="hint">· decide se ele entra com CNPJ ou com CPF</span>
            </label>
            <div className="seg">
              {(['pj', 'clt'] as const).map((t) => (
                <label key={t}>
                  <input
                    type="radio"
                    name="cvtipo"
                    value={t}
                    checked={form.tipo_contrato === t}
                    onChange={() => campo('tipo_contrato', t)}
                  />
                  <span>{t === 'pj' ? 'PJ · entra com CNPJ' : 'CLT · entra com CPF'}</span>
                </label>
              ))}
            </div>
          </div>

          {erro !== '' && <p className="login-err">{erro}</p>}

          <div style={{ marginTop: 16, display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
            <Button variant="ghost" onClick={() => setAberto(false)}>
              Cancelar
            </Button>
            <Button variant="pri" disabled={gerando} onClick={() => void gerar()}>
              {gerando ? 'Gerando…' : 'Gerar link'}
            </Button>
          </div>
        </>
      )}

      {link != null && (
        <>
          <div className="convite-link">
            <input value={link} readOnly aria-label="Link de cadastro" />
            <Button variant="sec" onClick={() => void copiar()}>
              <Copy size={15} /> Copiar
            </Button>
          </div>
          <p className="priv-note">
            Vale para um cadastro só e não expira. O link aparece uma única vez — se fechar
            esta tela sem copiar, gere outro.
          </p>
          <div style={{ marginTop: 12 }}>
            <Button
              variant="ghost"
              onClick={() => {
                setLink(null)
                setForm({ nome: '', cargo: '', setor: '', tipo_contrato: 'pj', data_contrato: '', valor_mensal: '' })
              }}
            >
              Gerar outro link
            </Button>
          </div>
        </>
      )}

      {!aberto && link == null && (
        <p className="anexos-vazio" style={{ marginTop: 0 }}>
          O link vale para um cadastro só e não expira — some quando alguém o usa. Você informa a
          função e o setor; o resto quem preenche é o prestador.
        </p>
      )}
      {erro !== '' && !aberto && link == null && <p className="login-err">{erro}</p>}
    </Block>
  )
}

/* ──────────────────────────────── Aba Ativos ───────────────────────────────── */

function AbaAtivos({
  ativos,
  fichas,
  porId,
  ehRh,
  aoAbrir,
  avisar,
}: {
  ativos: Prestador[]
  fichas: Record<string, Ficha>
  porId: Record<string, Prestador>
  ehRh: boolean
  aoAbrir: (id: string) => void
  avisar: (msg: string) => void
}) {
  const [filtro, setFiltro] = useState<FiltroPrestadores>(FILTRO_VAZIO)
  const [busca, setBusca] = useState('')
  const [relatorioAberto, setRelatorioAberto] = useState(false)
  const { setores, cargos } = useMemo(() => opcoesDoFiltro(ativos, filtro), [ativos, filtro])
  // A busca vem DEPOIS dos selects: os dois se somam. Invertida, ela devolveria
  // quem o select já tirou, e o "N de M" do cabeçalho passaria a mentir.
  const lista = useMemo(
    () => buscarPrestadores(filtrarPrestadores(ativos, filtro), busca),
    [ativos, filtro, busca],
  )
  const filtrando = filtro.setor !== '' || filtro.cargo !== '' || busca.trim() !== ''

  // Trocar de setor pode deixar o cargo escolhido órfão (não existe naquele
  // setor); manter os dois daria uma tabela vazia sem motivo aparente.
  const escolherSetor = (setor: string) => {
    const aindaVale = opcoesDoFiltro(ativos, { setor, cargo: '' }).cargos.includes(filtro.cargo)
    setFiltro({ setor, cargo: aindaVale ? filtro.cargo : '' })
  }

  return (
    <Block
      className="bloco-ativos"
      number={<Users size={15} />}
      title="Prestadores ativos"
      subtitle="Clique na linha para abrir a ficha completa"
      headerRight={
        <>
          {/* A pílula ANTES do botão: quem empurra o conteúdo para a direita do
              cabeçalho é o `margin-left: auto` do `.bh .tag` (index.css:193).
              Com o botão na frente, ele ficaria colado no subtítulo. */}
          <Tag>{filtrando ? `${lista.length} de ${ativos.length}` : `${ativos.length} ativos`}</Tag>
          {/* Só o RH. O C-Level e o financeiro leem a mesma lista na tela; o que
              o botão faz é TIRÁ-LA do portal, e essa é uma decisão do RH.
              O gate é de TELA, não de segurança: quem já lê pelo RLS continua
              lendo. A barreira de verdade é a policy do banco. */}
          {ehRh && (
            <Button variant="sec" onClick={() => setRelatorioAberto(true)}>
              <Download size={16} /> Baixar relatório
            </Button>
          )}
        </>
      }
    >
      <div className="cad-filtros">
        {/* Primeiro item da barra porque é o que se usa primeiro: quem sabe o
            nome não passa pelos selects. `search` em vez de `text` para o
            navegador oferecer o × de limpar. */}
        <Field label="Buscar" htmlFor="busca-ativos">
          <input
            id="busca-ativos"
            type="search"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Nome, cargo ou setor..."
            aria-label="Buscar prestador por nome, cargo ou setor"
          />
        </Field>
        <Field label="Setor" htmlFor="filtro-setor">
          <select
            id="filtro-setor"
            value={filtro.setor}
            onChange={(e) => escolherSetor(e.target.value)}
          >
            <option value="">Todos os setores</option>
            {setores.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Cargo" htmlFor="filtro-cargo">
          <select
            id="filtro-cargo"
            value={filtro.cargo}
            onChange={(e) => setFiltro({ ...filtro, cargo: e.target.value })}
          >
            <option value="">Todos os cargos</option>
            {cargos.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </Field>
        {/* `ghost`, não `SmallButton`: as variantes dele são aprovar/recusar, e
            limpar um filtro não é nem uma coisa nem outra. */}
        {filtrando && (
          <Button
            variant="ghost"
            onClick={() => {
              setFiltro(FILTRO_VAZIO)
              setBusca('')
            }}
          >
            Limpar filtro
          </Button>
        )}
      </div>

      <Table>
        <thead>
          <tr>
            <th>Nome</th>
            <th>Função</th>
            <th>Setor</th>
            <th>Ficha</th>
          </tr>
        </thead>
        <tbody>
          {lista.length === 0 && (
            <tr>
              <td colSpan={4} style={{ textAlign: 'center', padding: 18, color: 'var(--muted)' }}>
                {filtrando
                  ? 'Nenhum prestador ativo com esse recorte.'
                  : 'Nenhum prestador ativo cadastrado.'}
              </td>
            </tr>
          )}
          {lista.map((p) => (
            <tr key={p.id} style={{ cursor: 'pointer' }} onClick={() => aoAbrir(p.id)}>
              <td>{p.nome ?? '—'}</td>
              <td>{p.cargo ?? '—'}</td>
              <td>{p.setor ?? '—'}</td>
              <td>
                {fichaCompleta(fichas[p.id]) ? (
                  <Pill variant="ok">Completa</Pill>
                ) : (
                  <Pill variant="draft">Incompleta</Pill>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </Table>

      {/* O pop-up recebe `ativos` inteiro, e não a `lista` já buscada: o recorte
          do relatório é o dele, feito nos selects de lá. A busca da tela é para
          achar UMA pessoa — levá-la para dentro do arquivo faria um relatório
          de uma linha só, sem que o nome dele dissesse isso. */}
      {/* Montado SÓ quando aberto. Um modal fechado continua no DOM — o CSS o
          esconde, o jsdom não —, e os seis selects dele colidiam com os campos
          de mesmo nome da ficha. Fora isso, calcular as opções de seis selects
          a cada render da lista é trabalho jogado fora. */}
      {ehRh && relatorioAberto && (
        <ModalRelatorio
          open
          onClose={() => setRelatorioAberto(false)}
          ativos={ativos}
          fichas={fichas}
          porId={porId}
          filtroDaTela={filtro}
          avisar={avisar}
        />
      )}
    </Block>
  )
}

/* ────────────────────────────── Aba Desligados ─────────────────────────────── */

function AbaDesligados({
  desligados,
  desligamentos,
  ehRh,
  aoAbrir,
  aoEditar,
  aoReverter,
  aoCorrigirMotivo,
}: {
  desligados: Prestador[]
  desligamentos: Record<string, Desligamento>
  ehRh: boolean
  aoAbrir: (id: string) => void
  aoEditar: (id: string) => void
  aoReverter: (id: string) => void
  aoCorrigirMotivo: (id: string) => void
}) {
  // Quantos ainda estão com o motivo por levantar. Fica no cabeçalho porque é
  // uma fila de trabalho do RH: sem o número, as saídas importadas se diluem
  // entre as outras e ninguém percebe que há motivo faltando.
  const pendentes = desligados.filter((p) => desligamentos[p.id]?.motivo === 'pendente').length
  const [busca, setBusca] = useState('')
  const [avisoDoPdf, setAvisoDoPdf] = useState('')
  // Do mais recente para o mais antigo: a busca preserva a ordem que recebe,
  // então ordenar antes dela vale para a tabela e para o PDF de uma vez.
  const lista = useMemo(
    () => buscarPrestadores(ordenarPorSaida(desligados, desligamentos), busca),
    [desligados, desligamentos, busca],
  )
  const procurando = busca.trim() !== ''

  /**
   * Abre o relatório numa janela e dispara a impressão — o diálogo é onde vive
   * o "Salvar como PDF". O HTML é montado em `relatorioDesligados.ts`, que é
   * função pura e testável.
   *
   * Leva `lista`, e não `desligados`: o relatório é foto da tela, e o cabeçalho
   * dele escreve a busca que está valendo. Imprimir sempre o histórico inteiro
   * faria o PDF desmentir quem acabou de recortar um nome.
   */
  function gerarPdf() {
    const janela = window.open('', '_blank')
    if (janela == null) {
      setAvisoDoPdf('O navegador bloqueou a janela do relatório. Permita pop-ups para este site.')
      return
    }
    setAvisoDoPdf('')
    janela.document.write(
      construirRelatorioDesligadosHtml({
        lista,
        desligamentos,
        total: desligados.length,
        busca,
        hoje: hojeIso(),
      }),
    )
    janela.document.close()
    janela.focus()
    janela.print()
  }

  return (
    <Block
      number={<UserMinus size={15} />}
      title="Prestadores desligados"
      subtitle="Histórico de desligamentos — reverter reativa o prestador"
      headerRight={
        <>
          {pendentes > 0 && <Tag>{pendentes} sem motivo</Tag>}
          <Tag>
            {procurando
              ? `${lista.length} de ${desligados.length}`
              : `${desligados.length} desligados`}
          </Tag>
        </>
      }
    >
      <div className="cad-filtros">
        <Field label="Buscar" htmlFor="busca-desligados">
          <input
            id="busca-desligados"
            type="search"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Nome, cargo ou setor..."
            aria-label="Buscar desligado por nome, cargo ou setor"
          />
        </Field>
        {procurando && (
          <Button variant="ghost" onClick={() => setBusca('')}>
            Limpar busca
          </Button>
        )}
        {/* O relatório é de quem vê a tabela: mesmo escopo da RLS, mesmo
            recorte da tela. Desabilitado com a lista vazia — um PDF de zero
            linhas não é documento, é confusão. */}
        <div style={{ marginLeft: 'auto', paddingBottom: 4 }}>
          <Button variant="sec" disabled={lista.length === 0} onClick={gerarPdf}>
            <FileText size={16} /> Baixar em PDF
          </Button>
        </div>
      </div>

      {avisoDoPdf !== '' && <p className="login-err">{avisoDoPdf}</p>}

      {/* Esta lista só cresce: sem rolar dentro do card, depois de alguns anos
          de empresa ela empurra o rodapé da página para longe. */}
      <Table rolar={lista.length > LINHAS_ANTES_DE_ROLAR}>
        <thead>
          <tr>
            <th>Nome</th>
            <th>Função</th>
            <th>Motivo</th>
            <th>Data de saída</th>
            {ehRh && <th>Ação</th>}
          </tr>
        </thead>
        <tbody>
          {lista.length === 0 && (
            <tr>
              <td
                colSpan={ehRh ? 5 : 4}
                style={{ textAlign: 'center', padding: 18, color: 'var(--muted)' }}
              >
                {procurando
                  ? 'Nenhum desligado com esse termo.'
                  : 'Nenhum prestador desligado.'}
              </td>
            </tr>
          )}
          {lista.map((p) => {
            const d = desligamentos[p.id]
            return (
              <tr key={p.id} style={{ cursor: 'pointer' }} onClick={() => aoAbrir(p.id)}>
                <td>{p.nome ?? '—'}</td>
                <td>{p.cargo ?? '—'}</td>
                <td>
                  {d == null ? (
                    '—'
                  ) : d.motivo === 'pendente' && ehRh ? (
                    // O rótulo vira o botão: o motivo que falta é justamente o
                    // que o RH precisa clicar, e um "Editar" genérico na coluna
                    // de ação levaria à ficha, que não edita desligamento.
                    <SmallButton
                      tone="reject"
                      onClick={(e) => {
                        // A linha inteira abre a ficha; sem barrar aqui, o
                        // clique faria as duas coisas e o modal nasceria atrás
                        // da ficha recém-aberta.
                        e.stopPropagation()
                        aoCorrigirMotivo(p.id)
                      }}
                    >
                      Pendente — definir
                    </SmallButton>
                  ) : (
                    MOTIVO_LABEL[d.motivo]
                  )}
                </td>
                <td className="num">{d ? formatarData(d.data) : '—'}</td>
                {ehRh && (
                  <td onClick={(e) => e.stopPropagation()}>
                    <div className="act">
                      <SmallButton tone="approve" onClick={() => aoReverter(p.id)}>
                        Reverter
                      </SmallButton>
                      <SmallButton tone="reject" onClick={() => aoEditar(p.id)}>
                        Editar
                      </SmallButton>
                    </div>
                  </td>
                )}
              </tr>
            )
          })}
        </tbody>
      </Table>
    </Block>
  )
}

/* ─────────────────────────────── Aba Turnover ──────────────────────────────── */

/** Cartão de KPI simples (rótulo pequeno + valor grande). */
function Kpi({ label, valor }: { label: string; valor: string }) {
  return (
    <div style={{ border: '1px solid var(--line)', borderRadius: 10, padding: '12px 14px' }}>
      <div
        style={{
          fontSize: 10.5,
          fontWeight: 700,
          textTransform: 'uppercase',
          letterSpacing: 0.4,
          color: 'var(--muted)',
        }}
      >
        {label}
      </div>
      <div style={{ fontSize: 21, fontWeight: 800, marginTop: 2 }}>{valor}</div>
    </div>
  )
}

/** Gráfico de barras horizontais em CSS (série única, azul da marca). */
function Barras({ titulo, dados }: { titulo: string; dados: { label: string; valor: number }[] }) {
  const max = Math.max(1, ...dados.map((d) => d.valor))
  return (
    <div style={{ border: '1px solid var(--line)', borderRadius: 10, padding: '14px 16px' }}>
      <h3 style={{ fontSize: 12.5, fontWeight: 800, marginBottom: 10 }}>{titulo}</h3>
      {dados.length === 0 && (
        <p style={{ fontSize: 12, color: 'var(--muted)' }}>Sem desligamentos para agregar.</p>
      )}
      {dados.map((d) => (
        <div
          key={d.label}
          style={{
            display: 'grid',
            gridTemplateColumns: '110px 1fr 30px',
            gap: 8,
            alignItems: 'center',
            marginBottom: 6,
          }}
        >
          <span
            title={d.label}
            style={{
              fontSize: 11.5,
              color: 'var(--biz)',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            {d.label}
          </span>
          <div style={{ background: 'var(--blue-tint)', borderRadius: 4, height: 14 }}>
            <div
              style={{
                width: `${(d.valor / max) * 100}%`,
                minWidth: d.valor > 0 ? 3 : 0,
                height: 14,
                background: 'var(--blue)',
                borderRadius: '4px',
              }}
            />
          </div>
          <span style={{ fontSize: 11.5, fontWeight: 700, textAlign: 'right' }}>{d.valor}</span>
        </div>
      ))}
    </div>
  )
}

function contar<T>(itens: T[], chave: (item: T) => string): { label: string; valor: number }[] {
  const mapa = new Map<string, number>()
  for (const item of itens) {
    const k = chave(item)
    mapa.set(k, (mapa.get(k) ?? 0) + 1)
  }
  return [...mapa.entries()].map(([label, valor]) => ({ label, valor }))
}

function AbaTurnover({
  ativos,
  desligados,
  desligamentos,
}: {
  ativos: Prestador[]
  desligados: Prestador[]
  desligamentos: Record<string, Desligamento>
}) {
  const saidas = useMemo(
    () =>
      desligados
        .map((perfil) => ({ perfil, deslig: desligamentos[perfil.id] }))
        .filter((s) => s.deslig != null),
    [desligados, desligamentos],
  )

  const total = saidas.length
  const mesAtual = hojeIso().slice(0, 7)
  const taxa = turnoverDoMes(ativos, desligados, desligamentos, mesAtual)

  const temposMeses = saidas
    .filter((s) => s.perfil.data_contrato != null)
    .map((s) => mesesEntre(s.perfil.data_contrato as string, s.deslig.data))
  const tempoMedio =
    temposMeses.length > 0
      ? Math.round(temposMeses.reduce((soma, m) => soma + m, 0) / temposMeses.length)
      : 0

  const mesesDistintos = new Set(saidas.map((s) => s.deslig.data.slice(0, 7)))
  const mediaMes =
    mesesDistintos.size > 0 ? (total / mesesDistintos.size).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) : '0'

  const porSetor = contar(saidas, (s) => s.perfil.setor ?? 'Sem setor').sort((a, b) => b.valor - a.valor)
  const setorTop = porSetor[0]?.label ?? '—'

  const porMes = [...contar(saidas, (s) => s.deslig.data.slice(0, 7))]
    .sort((a, b) => a.label.localeCompare(b.label))
    .map((d) => ({ label: rotuloMes(`${d.label}-01`), valor: d.valor }))

  const porFuncao = contar(saidas, (s) => s.perfil.cargo ?? 'Sem função')
    .sort((a, b) => b.valor - a.valor)
    .slice(0, 8)

  const FAIXAS = ['< 1 mês', '1–3 meses', '3–6 meses', '> 6 meses']
  const porFaixaMapa = contar(
    saidas.filter((s) => s.perfil.data_contrato != null),
    (s) => {
      const m = mesesEntre(s.perfil.data_contrato as string, s.deslig.data)
      if (m < 1) return FAIXAS[0]
      if (m < 3) return FAIXAS[1]
      if (m < 6) return FAIXAS[2]
      return FAIXAS[3]
    },
  )
  const porFaixa = FAIXAS.map((label) => ({
    label,
    valor: porFaixaMapa.find((d) => d.label === label)?.valor ?? 0,
  }))

  const porMotivo = contar(saidas, (s) => MOTIVO_LABEL[s.deslig.motivo]).sort(
    (a, b) => b.valor - a.valor,
  )

  return (
    <Block
      number={<BarChart3 size={15} />}
      title="Turnover"
      subtitle="Indicadores de rotatividade calculados sobre admissões e desligamentos"
      headerRight={<Tag>Somente leitura</Tag>}
    >
      <p className="nr1-intro">
        Análise de rotatividade a partir do histórico de desligamentos. Atualiza automaticamente
        sempre que um prestador é marcado como desligado na ficha. A taxa de turnover é a do mês
        corrente: desligamentos do mês ÷ quadro médio do mês.
      </p>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(150px, 100%), 1fr))',
          gap: 12,
        }}
      >
        <Kpi label="Total de desligamentos" valor={String(total)} />
        <Kpi
          label={`Taxa de turnover · ${rotuloMes(`${mesAtual}-01`)}`}
          valor={`${taxa.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`}
        />
        <Kpi label="Tempo médio de casa" valor={`${tempoMedio} ${tempoMedio === 1 ? 'mês' : 'meses'}`} />
        <Kpi label="Média de saídas por mês" valor={mediaMes} />
        <Kpi label="Setor com mais saídas" valor={setorTop} />
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(280px, 100%), 1fr))',
          gap: 14,
          marginTop: 16,
        }}
      >
        <Barras titulo="Desligamentos por mês" dados={porMes} />
        <Barras titulo="Desligamentos por setor" dados={porSetor} />
        <Barras titulo="Desligamentos por função" dados={porFuncao} />
        <Barras titulo="Tempo de casa até a saída" dados={porFaixa} />
        <Barras titulo="Motivo de saída" dados={porMotivo} />
      </div>
    </Block>
  )
}

/* ─────────────────────────── Abas NDA e Contrato ───────────────────────────── */

const ROTULO_DOCUMENTO: Record<TipoDocumento, string> = {
  nda: 'NDA',
  contrato: 'Contrato',
  distrato: 'Distrato',
  minimo: 'Termo de mínimo garantido',
  recesso: 'Termo de recesso antecipado',
}

const FORMATOS_DO_DOCUMENTO = [
  {
    chave: 'docx',
    label: 'Word (.docx)',
    descricao: 'Para editar antes de assinar',
    icone: <FileText size={15} aria-hidden="true" />,
  },
  {
    chave: 'pdf',
    label: 'PDF',
    descricao: 'Abre a impressão: salve como PDF',
    icone: <FileDown size={15} aria-hidden="true" />,
  },
] as const

/**
 * O botão que gera o .docx, igual em todas as abas de documento.
 *
 * Ele se recusa a gerar com a ficha incompleta, e DIZ isso no `title` — um
 * contrato sem CPF e sem valor não é um documento pela metade, é um documento
 * errado. Quem decide o que é "completa" é o `fichaCompleta()` do lib.ts, o
 * mesmo critério que já pinta a pílula da lista de ativos.
 */
function BotaoDocumento({
  tipo,
  prestador,
  ficha,
  jds,
  desligamento,
  avisar,
}: {
  tipo: TipoDocumento
  prestador: Prestador
  ficha: Ficha | undefined
  jds: JobDescription[]
  /** Só o distrato usa: dele saem a data da saída e o mês de pagamento. */
  desligamento?: Desligamento
  avisar: (msg: string) => void
}) {
  const [gerando, setGerando] = useState(false)
  const [erro, setErro] = useState('')
  const completa = tipo === 'distrato' || fichaCompleta(ficha)

  async function clicar(formato: FormatoDoDocumento) {
    setGerando(true)
    setErro('')
    try {
      await gerarDocumento({ tipo, formato, prestador, ficha, jds, desligamento })
      avisar(
        formato === 'pdf'
          ? `${ROTULO_DOCUMENTO[tipo]} aberto para salvar em PDF — ${prestador.nome ?? ''}.`
          : `${ROTULO_DOCUMENTO[tipo]} gerado — ${prestador.nome ?? ''}.`,
      )
    } catch (e) {
      // Na TELA, e não no console: a mensagem nomeia o campo que faltou, e é
      // ela que diz ao RH o que abrir na ficha.
      setErro(e instanceof Error ? e.message : 'Não foi possível gerar o documento.')
    } finally {
      setGerando(false)
    }
  }

  return (
    <>
      <BalaoDeAcoes
        nome={`Baixar ${ROTULO_DOCUMENTO[tipo]} de ${prestador.nome ?? 'prestador'}`}
        titulo={`Baixar ${ROTULO_DOCUMENTO[tipo]} em`}
        opcoes={FORMATOS_DO_DOCUMENTO}
        disabled={!completa || gerando}
        title={completa ? undefined : 'A ficha deste prestador está incompleta.'}
        aoEscolher={(formato) => void clicar(formato as FormatoDoDocumento)}
      >
        <Download size={14} /> {gerando ? 'Gerando...' : 'Baixar'}
      </BalaoDeAcoes>
      {erro !== '' && (
        <p className="login-err" style={{ marginTop: 6, fontSize: 11.5 }}>
          {erro}
        </p>
      )}
    </>
  )
}


function AbaNda({
  ativos,
  fichas,
  jds,
  ehRh,
  avisar,
}: {
  ativos: Prestador[]
  fichas: Record<string, Ficha>
  jds: JobDescription[]
  ehRh: boolean
  avisar: (msg: string) => void
}) {
  const ano = new Date().getFullYear()
  return (
    <Block
      number={<ShieldCheck size={15} />}
      title="NDA — acordo de confidencialidade"
      subtitle="O número nasce na primeira emissão e não muda depois"
      headerRight={<Tag>{ativos.length} ativos</Tag>}
    >
      <Table>
        <thead>
          <tr>
            <th>Nº</th>
            <th>Prestador</th>
            <th>Função</th>
            <th>Ação</th>
          </tr>
        </thead>
        <tbody>
          {ativos.length === 0 && (
            <tr>
              <td colSpan={4} style={{ textAlign: 'center', padding: 18, color: 'var(--muted)' }}>
                Nenhum prestador ativo.
              </td>
            </tr>
          )}
          {ativos.map((p, i) => (
            <tr key={p.id}>
              {/* A prévia do número, para quem ainda não emitiu. O que vale é o
                  que o servidor devolve na emissão — este aqui ainda é
                  posicional, e por isso é PRÉVIA, não promessa. */}
              <td className="num">{numeroSequencial(i, ano)}</td>
              <td>{p.nome ?? '—'}</td>
              <td>{p.cargo ?? '—'}</td>
              <td>
                {ehRh && (
                  <BotaoDocumento
                    tipo="nda"
                    prestador={p}
                    ficha={fichas[p.id]}
                    jds={jds}
                    avisar={avisar}
                  />
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </Table>
    </Block>
  )
}

function AbaContrato({
  ativos,
  fichas,
  jds,
  ehRh,
  avisar,
}: {
  ativos: Prestador[]
  fichas: Record<string, Ficha>
  jds: JobDescription[]
  ehRh: boolean
  avisar: (msg: string) => void
}) {
  const setores = useMemo(() => setoresDosPrestadores(ativos), [ativos])
  const meses = useMemo(() => mesesDasLinhas(ativos, COLUNAS_DO_CONTRATO, 'admissao'), [ativos])
  const b = useBuscaNaColuna(COLUNAS_DO_CONTRATO, {
    data: { coluna: 'admissao', meses },
    area: { coluna: 'setor', opcoes: setores },
  })
  const lista = b.aplicar(ativos)

  return (
    <Block
      number={<FileText size={15} />}
      title="Contrato de prestação de serviços"
      subtitle="As atribuições saem da descrição do cargo; a data é a de admissão"
      headerRight={<Tag>{b.filtrando ? `${lista.length} de ${ativos.length}` : `${ativos.length} ativos`}</Tag>}
    >
      <BuscaNaColuna {...b.props} colunaFixa />

      <Table>
        <thead>
          <tr>
            <th>Prestador</th>
            <th>Cargo</th>
            <th>Setor</th>
            <th>Valor mensal</th>
            <th>Ação</th>
          </tr>
        </thead>
        <tbody>
          {ativos.length === 0 && (
            <tr>
              <td colSpan={5} style={{ textAlign: 'center', padding: 18, color: 'var(--muted)' }}>
                Nenhum prestador ativo.
              </td>
            </tr>
          )}
          {ativos.length > 0 && lista.length === 0 && (
            <tr>
              <td colSpan={5} style={{ textAlign: 'center', padding: 18, color: 'var(--muted)' }}>
                Nenhum prestador encontrado com essa busca e esses filtros.{' '}
                <Button variant="ghost" onClick={b.limparFiltros}>
                  Limpar filtros
                </Button>
              </td>
            </tr>
          )}
          {lista.map((p) => (
            <tr key={p.id}>
              <td>{p.nome ?? '—'}</td>
              <td>{p.cargo ?? '—'}</td>
              <td>{p.setor ?? '—'}</td>
              <td className="num">{formatarBRL(fichas[p.id]?.valor_mensal ?? null)}</td>
              <td>
                {ehRh && (
                  <BotaoDocumento
                    tipo="contrato"
                    prestador={p}
                    ficha={fichas[p.id]}
                    jds={jds}
                    avisar={avisar}
                  />
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </Table>
    </Block>
  )
}

/* ───────────────────────────── Aba Distrato ─────────────────────────────── */

/**
 * O TERMO DE DISTRATO lista quem SAIU, e não os ativos.
 *
 * É a diferença que justifica a aba existir em vez de o botão morar junto do
 * NDA e do Contrato: o distrato formaliza uma saída que já aconteceu, e a data
 * dela — que o documento precisa em dois lugares — só existe na linha de
 * `desligamentos`.
 */
function AbaDistrato({
  desligados,
  desligamentos,
  fichas,
  ehRh,
  avisar,
}: {
  desligados: Prestador[]
  desligamentos: Record<string, Desligamento>
  fichas: Record<string, Ficha>
  ehRh: boolean
  avisar: (msg: string) => void
}) {
  const linhas = useMemo<LinhaDoDistrato[]>(
    () => desligados.map((p) => ({ prestador: p, desligamento: desligamentos[p.id] })),
    [desligados, desligamentos],
  )
  const meses = useMemo(() => mesesDasLinhas(linhas, COLUNAS_DO_DISTRATO, 'saida'), [linhas])
  const motivos = useMemo(() => motivosDasLinhas(linhas), [linhas])
  const b = useBuscaNaColuna(COLUNAS_DO_DISTRATO, {
    data: { coluna: 'saida', meses },
    status: { coluna: 'motivo', opcoes: motivos },
  })
  const lista = b.aplicar(linhas)
  const colunas = COLUNAS_DO_DISTRATO.length + 1

  return (
    <Block
      number={<FileSignature size={15} />}
      title="Distrato e quitação"
      subtitle="A data do termo é a da saída; o mês de pagamento vem dela também"
      headerRight={
        <Tag>{b.filtrando ? `${lista.length} de ${linhas.length}` : `${linhas.length} desligados`}</Tag>
      }
    >
      <BuscaNaColuna {...b.props} colunaFixa />

      <Table rolar={lista.length > LINHAS_ANTES_DE_ROLAR}>
        <thead className="th-ordenavel">
          <CabecalhoOrdenavel {...b.cabecalho} extras={<th>Ação</th>} />
        </thead>
        <tbody>
          {linhas.length === 0 && (
            <tr>
              <td colSpan={colunas} style={{ textAlign: 'center', padding: 18, color: 'var(--muted)' }}>
                Nenhum prestador desligado.
              </td>
            </tr>
          )}
          {linhas.length > 0 && lista.length === 0 && (
            <tr>
              <td colSpan={colunas} style={{ textAlign: 'center', padding: 18, color: 'var(--muted)' }}>
                Nenhum prestador encontrado com essa busca e esses filtros.{' '}
                <Button variant="ghost" onClick={b.limparFiltros}>
                  Limpar filtros
                </Button>
              </td>
            </tr>
          )}
          {lista.map(({ prestador: p, desligamento: d }) => (
            <tr key={p.id}>
              <td>
                <BalaoDeFala
                  nome={`Resumo da saída de ${p.nome ?? 'prestador'}`}
                  conteudo={<FichaDaSaida prestador={p} ficha={fichas[p.id]} desligamento={d} />}
                >
                  {p.nome ?? '—'}
                </BalaoDeFala>
              </td>
              <td>{p.cargo ?? '—'}</td>
              <td className="num">{formatarData(p.data_contrato)}</td>
              <td className="num">{formatarData(d?.data ?? null)}</td>
              <td>{d != null ? MOTIVO_LABEL[d.motivo] : '—'}</td>
              <td>
                {ehRh && (
                  <BotaoDocumento
                    tipo="distrato"
                    prestador={p}
                    ficha={fichas[p.id]}
                    jds={[]}
                    desligamento={d}
                    avisar={avisar}
                  />
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </Table>
    </Block>
  )
}

function FichaDaSaida({
  prestador,
  ficha,
  desligamento,
}: {
  prestador: Prestador
  ficha: Ficha | undefined
  desligamento: Desligamento | undefined
}) {
  const documento =
    formatarSeCompleto('cpf', ficha?.cpf) || formatarSeCompleto('cnpj', ficha?.cnpj) || '—'
  const cidade = [ficha?.cidade, ficha?.estado]
    .map((v) => (v ?? '').trim())
    .filter((v) => v !== '')
    .join('/')
  const endereco = [(ficha?.endereco ?? '').trim(), cidade].filter((v) => v !== '').join(' · ') || '—'
  const pendencias = pendenciasDoDistrato({ prestador, ficha, desligamento })
  const obs = (desligamento?.obs ?? '').trim()

  return (
    <div className="ficha-saida">
      <div className="ficha-saida-cabecalho">
        <strong>{prestador.nome ?? '—'}</strong>
        <span>{prestador.cargo ?? 'Cargo não informado'}</span>
      </div>
      <dl className="ficha-saida-dados">
        <div>
          <dt>Setor</dt>
          <dd>{prestador.setor ?? '—'}</dd>
        </div>
        <div>
          <dt>Documento</dt>
          <dd>{documento}</dd>
        </div>
        <div className="largo">
          <dt>Endereço</dt>
          <dd>{endereco}</dd>
        </div>
        <div>
          <dt>Admissão</dt>
          <dd>{formatarData(prestador.data_contrato)}</dd>
        </div>
        <div>
          <dt>Saída</dt>
          <dd>{formatarData(desligamento?.data ?? null)}</dd>
        </div>
        <div>
          <dt>Tempo de casa</dt>
          <dd>{desligamento != null ? tempoDeCasa(prestador.data_contrato, desligamento.data) : '—'}</dd>
        </div>
        <div>
          <dt>Motivo</dt>
          <dd>{desligamento != null ? MOTIVO_LABEL[desligamento.motivo] : '—'}</dd>
        </div>
      </dl>
      {obs !== '' && <p className="ficha-saida-obs">{obs}</p>}
      {pendencias.length === 0 ? (
        <p className="ficha-saida-aviso ok">Tudo pronto para o termo.</p>
      ) : (
        <p className="ficha-saida-aviso">Para o termo falta {listarPendencias(pendencias)}.</p>
      )}
    </div>
  )
}

function listarPendencias(itens: string[]): string {
  if (itens.length <= 1) return itens.join('')
  return `${itens.slice(0, -1).join(', ')} e ${itens[itens.length - 1]}`
}

/* ─────────────────────────── Aba Recesso antecipado ────────────────────────── */

function AbaRecesso({
  recessos,
  porId,
  fichas,
  ehRh,
  avisar,
}: {
  recessos: RecessoResumo[]
  porId: Record<string, Prestador>
  fichas: Record<string, Ficha>
  ehRh: boolean
  avisar: (msg: string) => void
}) {
  /** Recesso antecipado = início a menos de 6 meses da data de contrato do dono. */
  const antecipados = recessos.filter((r) => {
    const perfil = porId[r.user_id]
    if (!perfil?.data_contrato) return false
    return mesesEntre(perfil.data_contrato, r.data_inicio) < 6
  })

  return (
    <Block
      number={<Sun size={15} />}
      title="Recesso antecipado"
      subtitle="Recessos iniciados antes de 6 meses de casa — exigem termo de antecipação"
      headerRight={<Tag>{antecipados.length} casos</Tag>}
    >
      <Table>
        <thead>
          <tr>
            <th>Prestador</th>
            <th>Função</th>
            <th>Admissão</th>
            <th>Recesso</th>
            <th>Dias</th>
            <th>Tempo de casa</th>
            <th>Ação</th>
          </tr>
        </thead>
        <tbody>
          {antecipados.length === 0 && (
            <tr>
              <td colSpan={7} style={{ textAlign: 'center', padding: 18, color: 'var(--muted)' }}>
                Nenhum recesso antecipado registrado.
              </td>
            </tr>
          )}
          {antecipados.map((r) => {
            const perfil = porId[r.user_id]
            return (
              <tr key={r.id}>
                <td>{perfil?.nome ?? '—'}</td>
                <td>{perfil?.cargo ?? '—'}</td>
                <td className="num">{formatarData(perfil?.data_contrato)}</td>
                <td className="num">
                  {formatarData(r.data_inicio)} – {formatarData(r.data_fim)}
                </td>
                <td className="num">{Number(r.dias).toLocaleString('pt-BR')}</td>
                <td>{tempoDeCasa(perfil?.data_contrato ?? null, r.data_inicio)}</td>
                <td>
                  {ehRh && perfil && (
                    <BotaoDocumento
                      tipo="recesso"
                      prestador={perfil}
                      ficha={fichas[r.user_id]}
                      jds={[]}
                      avisar={avisar}
                    />
                  )}
                </td>
              </tr>
            )
          })}
        </tbody>
      </Table>
      <p className="priv-note">
        Derivado do módulo Folgas & recessos (tabela de ausências) cruzado com a data de contrato de
        cada prestador.
      </p>
    </Block>
  )
}

/* ─────────────────────────── Aba Mínimo garantido ──────────────────────────── */

function AbaMinimo({
  minimos,
  porId,
  fichas,
  ehRh,
  aoDefinir,
  aoEditar,
  avisar,
}: {
  minimos: Record<string, MinimoGarantido>
  porId: Record<string, Prestador>
  fichas: Record<string, Ficha>
  ehRh: boolean
  aoDefinir: () => void
  aoEditar: (id: string) => void
  avisar: (msg: string) => void
}) {
  const linhas = Object.values(minimos)
  return (
    <Block
      number={<Wallet size={15} />}
      title="Mínimo garantido"
      subtitle="Acordos de remuneração mínima por prestador"
      headerRight={ehRh ? <Tag>Visão do RH</Tag> : <Tag>Somente leitura</Tag>}
    >
      {ehRh && (
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 12 }}>
          <Button variant="pri" onClick={aoDefinir}>
            <FileSignature size={16} /> Definir mínimo garantido
          </Button>
        </div>
      )}
      <Table>
        <thead>
          <tr>
            <th>Prestador</th>
            <th>Função</th>
            <th>Valor</th>
            <th>Válido até</th>
            <th>Fixo após</th>
            <th>Ação</th>
          </tr>
        </thead>
        <tbody>
          {linhas.length === 0 && (
            <tr>
              <td colSpan={7} style={{ textAlign: 'center', padding: 18, color: 'var(--muted)' }}>
                Nenhum acordo de mínimo garantido definido.
              </td>
            </tr>
          )}
          {linhas.map((m) => {
            const perfil = porId[m.user_id]
            return (
              <tr key={m.user_id}>
                <td>{perfil?.nome ?? '—'}</td>
                <td>{perfil?.cargo ?? '—'}</td>
                <td className="num">{formatarBRL(m.valor)}</td>
                <td className="num">{formatarData(m.valido_ate)}</td>
                <td>{m.fixo_apos ?? '—'}</td>
                <td>
                  <div className="act">
                    {ehRh && ( 
                      //
                      <SmallButton tone="approve" onClick={() => aoEditar(m.user_id)}>
                        Editar
                      </SmallButton>
                    )}
                    {ehRh && perfil && (
                      <BotaoDocumento
                        tipo="minimo"
                        prestador={perfil}
                        ficha={fichas[m.user_id]}
                        jds={[]}
                        avisar={avisar}
                      />
                    )}
                  </div>
                </td>
              </tr>
            )
          })}
        </tbody>
      </Table>
    </Block>
  )
}

/* ───────────────────────── Foto do prestador (avatar) ──────────────────────── */

/** Iniciais do nome (primeiro + último) para o placeholder do avatar. */
function iniciaisDoNome(nome: string | null): string {
  const partes = (nome ?? '').trim().split(/\s+/).filter(Boolean)
  if (partes.length === 0) return '—'
  const primeira = partes[0][0] ?? ''
  const ultima = partes.length > 1 ? (partes[partes.length - 1][0] ?? '') : ''
  return (primeira + ultima).toUpperCase()
}


/**
 * Anexos do bloco 10 — os documentos do prestador.
 *
 * Antes eram três campos onde o RH colava uma URL: nada garantia que o link
 * existisse, apontasse para o documento certo ou continuasse acessível, e o
 * arquivo vivia fora do portal. Agora é upload para bucket privado, e a
 * entrega é sempre por signed URL de 300s gerada pelo backend.
 *
 * Só aparece na ficha de um prestador JÁ CRIADO: o arquivo é gravado em
 * `<user_id>/…`, então não há onde colocá-lo antes de o usuário existir.
 */
function AnexosDaFicha({
  userId,
  ehRh,
  comRelatorioComportamental,
  avisar,
}: {
  userId: string
  ehRh: boolean
  /** false na visão do Financeiro: o relatório Sólides é resultado de teste, não anexo cadastral. */
  comRelatorioComportamental: boolean
  avisar: (msg: string) => void
}) {
  const [arquivos, setArquivos] = useState<ArquivoFicha[] | null>(null)
  const [erro, setErro] = useState('')
  const [enviando, setEnviando] = useState<TipoAnexo | null>(null)
  const inputs = useRef<Partial<Record<TipoAnexo, HTMLInputElement | null>>>({})

  const recarregar = useCallback(async () => {
    try {
      const { arquivos } = await apiFetch<{ arquivos: ArquivoFicha[] }>(
        `/api/cadastro/prestadores/${userId}/arquivos`,
      )
      setArquivos(arquivos)
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível carregar os anexos.')
      setArquivos([])
    }
  }, [userId])

  useEffect(() => {
    void recarregar()
  }, [recarregar])

  async function enviar(tipo: TipoAnexo, file: File) {
    setErro('')
    setEnviando(tipo)
    try {
      const formData = new FormData()
      formData.append('tipo', tipo)
      formData.append('arquivo', file)
      await apiFetch(`/api/cadastro/prestadores/${userId}/arquivos`, {
        method: 'POST',
        body: formData,
      })
      avisar('Anexo enviado.')
      await recarregar()
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível enviar o anexo.')
    } finally {
      setEnviando(null)
      const input = inputs.current[tipo]
      if (input) input.value = ''
    }
  }

  /** Abre em nova aba com signed URL fresca — a de 300s pode ter expirado. */
  async function abrir(arquivo: ArquivoFicha) {
    setErro('')
    try {
      const { url } = await apiFetch<{ url: string }>(
        `/api/cadastro/prestadores/${userId}/arquivos/${arquivo.id}`,
      )
      window.open(url, '_blank', 'noopener')
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível abrir o anexo.')
    }
  }

  async function remover(arquivo: ArquivoFicha) {
    if (!window.confirm(`Remover "${arquivo.nome}"? O arquivo é apagado definitivamente.`)) return
    setErro('')
    try {
      await apiFetch(`/api/cadastro/prestadores/${userId}/arquivos/${arquivo.id}`, {
        method: 'DELETE',
      })
      avisar('Anexo removido.')
      await recarregar()
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível remover o anexo.')
    }
  }

  return (
    <div className="anexos">
      <h4>Documentos anexados</h4>
      {erro !== '' && <p className="login-err">{erro}</p>}
      {arquivos == null ? (
        <EsqueletoDeLista quantidade={3} rotulo="Carregando os anexos…" />
      ) : (
        TIPOS_ANEXO.map(({ tipo, label, varios }) => {
          const doTipo = arquivos.filter((a) => a.tipo === tipo)
          return (
            <div key={tipo} className="anexos-slot">
              <div className="anexos-cab">
                <b>{label}</b>
                {varios && <span className="hint">· pode ser mais de uma</span>}
                {ehRh && (
                  <>
                    <input
                      ref={(el) => {
                        inputs.current[tipo] = el
                      }}
                      type="file"
                      accept={tipo === 'foto' ? 'image/*' : 'application/pdf,image/*,.doc,.docx'}
                      style={{ display: 'none' }}
                      aria-label={`Anexar ${label}`}
                      onChange={(e) => {
                        const file = e.target.files?.[0]
                        if (file) void enviar(tipo, file)
                      }}
                    />
                    <SmallButton
                      tone="approve"
                      disabled={enviando === tipo}
                      onClick={() => inputs.current[tipo]?.click()}
                    >
                      {enviando === tipo
                        ? 'Enviando…'
                        : doTipo.length > 0 && !varios
                          ? 'Substituir'
                          : 'Anexar'}
                    </SmallButton>
                  </>
                )}
              </div>
              {doTipo.length === 0 ? (
                <p className="anexos-vazio">Nenhum arquivo anexado.</p>
              ) : (
                <ul className="anexos-lista">
                  {doTipo.map((a) => (
                    <li key={a.id}>
                      <button type="button" className="anexos-nome" onClick={() => void abrir(a)}>
                        {a.nome}
                      </button>
                      <span className="anexos-tam">{formatarTamanho(a.tamanho)}</span>
                      {ehRh && (
                        <button
                          type="button"
                          className="anexos-del"
                          title="Remover anexo"
                          onClick={() => void remover(a)}
                        >
                          ×
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )
        })
      )}
      {comRelatorioComportamental && (
        <RelatorioSolides userId={userId} ehRh={ehRh} avisar={avisar} />
      )}
    </div>
  )
}

/**
 * O Relatório Comportamental (Sólides Profiler) como um slot da ficha.
 *
 * Fica junto dos anexos porque é onde quem abre a ficha procura — mas NÃO é um
 * anexo comum: o PDF é lido no servidor e vira o diagnóstico estruturado
 * (`solides_perfil` + `solides_competencias`) que a aba Feedback & PDI, o
 * `/testes` e o People Analytics consomem. Por isso não passa por
 * `/prestadores/:id/arquivos`, e sim pela rota do módulo de testes.
 *
 * É 1:1 por pessoa: enviar de novo SUBSTITUI o diagnóstico anterior, e o PDF
 * velho sai do bucket. Não há "remover" aqui de propósito — apagar o laudo
 * apagaria junto o perfil e as competências, que é decisão de outra ordem; ela
 * mora na aba Testes.
 */
function RelatorioSolides({
  userId,
  ehRh,
  avisar,
}: {
  userId: string
  ehRh: boolean
  avisar: (msg: string) => void
}) {
  const [perfil, setPerfil] = useState<{
    perfil: string | null
    arquivo_nome: string | null
    arquivo_path: string | null
    atualizado_em: string | null
  } | null>(null)
  const [carregando, setCarregando] = useState(true)
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState('')
  const input = useRef<HTMLInputElement>(null)

  const recarregar = useCallback(async () => {
    setCarregando(true)
    const { data } = await supabase
      .from('solides_perfil')
      .select('perfil, arquivo_nome, arquivo_path, atualizado_em')
      .eq('user_id', userId)
      .maybeSingle()
    setPerfil((data as typeof perfil) ?? null)
    setCarregando(false)
  }, [userId])

  useEffect(() => {
    void recarregar()
  }, [recarregar])

  async function enviar(file: File) {
    setErro('')
    setEnviando(true)
    try {
      const corpo = new FormData()
      corpo.append('arquivo', file)
      const { resultado } = await apiFetch<{
        resultado: { nome_no_pdf: string | null; perfil: string | null; competencias: number }
      }>(`/api/testes/solides/${userId}/arquivo`, { method: 'POST', body: corpo })
      await recarregar()
      avisar(
        `Relatório de ${resultado.nome_no_pdf ?? 'nome não lido'} aplicado · ` +
          `${resultado.perfil ?? 'perfil não lido'} · ${resultado.competencias} competências.`,
      )
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível ler este relatório.')
    } finally {
      setEnviando(false)
      // Sem isto, escolher o MESMO arquivo de novo não dispara `change`.
      if (input.current) input.current.value = ''
    }
  }

  /** Signed URL fresca a cada clique — a de 300s pode ter expirado. */
  async function abrir() {
    setErro('')
    try {
      const { url } = await apiFetch<{ url: string }>(`/api/testes/solides/${userId}/arquivo`)
      window.open(url, '_blank', 'noopener')
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível abrir o relatório.')
    }
  }

  return (
    <div className="anexos-slot">
      <div className="anexos-cab">
        <b>Relatório comportamental</b>
        <span className="hint">· PDF do Sólides, modelo REGULAR</span>
        {ehRh && (
          <>
            <input
              ref={input}
              type="file"
              accept="application/pdf"
              style={{ display: 'none' }}
              aria-label="Anexar relatório comportamental do Sólides"
              onChange={(e) => {
                const file = e.target.files?.[0]
                if (file) void enviar(file)
              }}
            />
            <SmallButton tone="approve" disabled={enviando} onClick={() => input.current?.click()}>
              {enviando ? 'Lendo o PDF…' : perfil != null ? 'Substituir' : 'Anexar'}
            </SmallButton>
          </>
        )}
      </div>
      {erro !== '' && <p className="login-err">{erro}</p>}
      {carregando ? (
        <EsqueletoDeLista quantidade={1} rotulo="Carregando o relatório do Sólides…" />
      ) : perfil == null ? (
        <p className="anexos-vazio">Nenhum relatório importado.</p>
      ) : (
        <ul className="anexos-lista">
          <li>
            {perfil.arquivo_path != null ? (
              <button type="button" className="anexos-nome" onClick={() => void abrir()}>
                {perfil.arquivo_nome ?? 'Relatório do Sólides'}
              </button>
            ) : (
              // Diagnóstico importado antes de a 0046 guardar o arquivo: os
              // dados existem, o PDF não.
              <span className="anexos-nome-sem-link">{perfil.perfil ?? 'Diagnóstico importado'}</span>
            )}
            <span className="anexos-tam">
              {perfil.perfil ?? '—'}
              {perfil.atualizado_em != null && ` · teste de ${formatarData(perfil.atualizado_em)}`}
            </span>
          </li>
        </ul>
      )}
    </div>
  )
}

/**
 * Avatar do prestador na ficha: mostra a foto do bucket privado (signed URL de
 * 300s via backend) ou um placeholder com as iniciais. O RH anexa/troca a foto
 * por upload multipart (campo `foto`); o C-Level só visualiza.
 */
function FotoPrestador({
  userId,
  nome,
  ehRh,
  avisar,
  aoTrocada,
}: {
  userId: string
  nome: string | null
  ehRh: boolean
  avisar: (msg: string) => void
  aoTrocada: () => Promise<void>
}) {
  const [fotoUrl, setFotoUrl] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  const carregar = useCallback(async () => {
    try {
      const { url } = await apiFetch<{ url: string }>(`/api/cadastro/prestadores/${userId}/foto`)
      setFotoUrl(url)
    } catch {
      setFotoUrl(null) // 404: sem foto anexada — fica o placeholder de iniciais
    }
  }, [userId])

  useEffect(() => {
    void carregar()
  }, [carregar])

  async function enviar(file: File | null) {
    if (!file) return
    if (!file.type.startsWith('image/')) {
      avisar('Selecione um arquivo de imagem.')
      return
    }
    setEnviando(true)
    try {
      // Multipart via FormData: o apiFetch NÃO define Content-Type nesse caso.
      const formData = new FormData()
      formData.append('foto', await comprimirRosto(file))
      await apiFetch(`/api/cadastro/prestadores/${userId}/foto`, { method: 'POST', body: formData })
      avisar('Foto do prestador salva.')
      await carregar()
      await aoTrocada()
    } catch (e) {
      avisar(e instanceof Error ? e.message : 'Não foi possível anexar a foto.')
    } finally {
      setEnviando(false)
      if (inputRef.current) inputRef.current.value = ''
    }
  }

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 16 }}>
      {fotoUrl != null ? (
        <img
          src={fotoUrl}
          alt={`Foto de ${nome ?? 'prestador'}`}
          style={{
            width: 84,
            height: 84,
            borderRadius: '50%',
            objectFit: 'cover',
            border: '1px solid var(--line)',
            background: 'var(--blue-tint-2)',
            flex: 'none',
          }}
        />
      ) : (
        <div
          aria-hidden
          style={{
            width: 84,
            height: 84,
            borderRadius: '50%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: 'var(--blue-tint)',
            color: 'var(--blue)',
            fontWeight: 800,
            fontSize: 24,
            border: '1px solid var(--line-2)',
            flex: 'none',
          }}
        >
          {iniciaisDoNome(nome)}
        </div>
      )}
      {ehRh && (
        <label
          className="btn sec"
          style={{ cursor: enviando ? 'default' : 'pointer', opacity: enviando ? 0.6 : 1 }}
        >
          <ImagePlus size={16} />
          {enviando ? 'Enviando…' : fotoUrl != null ? 'Trocar foto' : 'Anexar foto'}
          <input
            ref={inputRef}
            type="file"
            accept="image/*"
            hidden
            disabled={enviando}
            onChange={(e) => void enviar(e.target.files?.[0] ?? null)}
          />
        </label>
      )}
    </div>
  )
}

/* ────────────────────────── Modal de ficha (dossiê) ────────────────────────── */

function Dado({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <div
        style={{
          fontSize: 10.5,
          fontWeight: 700,
          textTransform: 'uppercase',
          letterSpacing: 0.4,
          color: 'var(--muted)',
        }}
      >
        {label}
      </div>
      <div style={{ fontSize: 13 }}>{children}</div>
    </div>
  )
}

/** Exibição de um campo com a formatação certa (moeda, data, link). */
function valorDoCampo(
  campo: CampoFicha,
  ficha: Ficha | undefined,
  perfil: Prestador | undefined,
): React.ReactNode {
  // O schema descreve campos das duas tabelas; a leitura segue a mesma origem.
  const bruto =
    campo.origem === 'perfil'
      ? perfil?.[campo.key as keyof Prestador]
      : ficha?.[campo.key as keyof Ficha]
  if (bruto == null || bruto === '') return '—'
  if (campo.key === 'valor_mensal') return formatarBRL(Number(bruto))
  if (campo.type === 'date') return formatarData(String(bruto))
  if (campo.key === 'tipo_contrato') return String(bruto).toUpperCase()
  if (campo.key.endsWith('_url')) {
    return (
      <a href={String(bruto)} target="_blank" rel="noreferrer" style={{ color: 'var(--blue)' }}>
        Abrir documento
      </a>
    )
  }
  if (campo.key === 'pix_tipo') return PIX_TIPO_LABEL[String(bruto) as PixTipo] ?? String(bruto)
  // O armazenamento é canônico (só dígitos): remascara para leitura. Valor
  // legado incompleto passa intacto (formatarSeCompleto).
  const mascara = mascaraDoCampo(campo, ficha as unknown as Record<string, unknown>)
  if (mascara !== 'nenhuma') return formatarSeCompleto(mascara, String(bruto))
  return String(bruto)
}

interface ModalFichaProps {
  prestador: Prestador
  ficha: Ficha | undefined
  desligamento: Desligamento | undefined
  gestorNome: string
  lideres: Prestador[]
  ehRh: boolean
  /** Visão da função Financeiro: a ficha vem inteira (0132); só o relatório comportamental fica de fora. */
  ehFinanceiro: boolean
  editando: boolean
  aoEditar: () => void
  aoCancelarEdicao: () => void
  aoFechar: () => void
  aoDesligar: () => void
  aoExcluir: () => void
  aoReverter: () => void
  aoMinimo: () => void
  aoSalvo: () => Promise<void>
  avisar: (msg: string) => void
  aoFotoAtualizada: () => Promise<void>
  /** Nova senha gerada pelo RH — a página a mostra no mesmo modal do cadastro. */
  aoNovaSenha: (senha: string) => void
}

function ModalFicha({
  prestador,
  ficha,
  desligamento,
  gestorNome,
  lideres,
  ehRh,
  ehFinanceiro,
  editando,
  aoEditar,
  aoCancelarEdicao,
  aoFechar,
  aoDesligar,
  aoExcluir,
  aoReverter,
  aoMinimo,
  aoSalvo,
  avisar,
  aoFotoAtualizada,
  aoNovaSenha,
}: ModalFichaProps) {
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState('')
  const [gerandoSenha, setGerandoSenha] = useState(false)

  async function gerarNovaSenha() {
    setErro('')
    setGerandoSenha(true)
    try {
      const { senha_temporaria } = await apiFetch<{ senha_temporaria: string }>(
        `/api/cadastro/prestadores/${prestador.id}/senha`,
        { method: 'POST' },
      )
      aoNovaSenha(senha_temporaria)
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível gerar uma nova senha.')
    } finally {
      setGerandoSenha(false)
    }
  }

  async function salvar(body: Record<string, unknown>) {
    setErro('')
    setEnviando(true)
    const { senha_nova: senhaNova, ...ficha } = body
    try {
      await apiFetch(`/api/cadastro/prestadores/${prestador.id}`, {
        method: 'PUT',
        body: JSON.stringify(ficha),
      })
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível salvar a ficha.')
      setEnviando(false)
      return
    }
    if (typeof senhaNova === 'string' && senhaNova !== '') {
      try {
        await apiFetch(`/api/cadastro/prestadores/${prestador.id}/senha`, {
          method: 'POST',
          body: JSON.stringify({ senha: senhaNova }),
        })
        avisar('Ficha salva e senha alterada. A pessoa troca por uma sua no primeiro acesso.')
      } catch (e) {
        setErro(
          `A ficha foi salva, mas a senha não. ${e instanceof Error ? e.message : 'Não foi possível redefinir a senha.'}`,
        )
        setEnviando(false)
        return
      }
    }
    try {
      await aoSalvo()
    } finally {
      setEnviando(false)
    }
  }

  /*
   * As ações ficam no TOPO, e a ficha rola por dentro. A ficha é o modal mais
   * longo do portal (contrato, dados pessoais, saúde, anexos): com os botões no
   * fim e a rolagem na página, desligar alguém exigia descer a ficha inteira.
   */
  const acoes =
    ehRh && !editando ? (
      <>
        <Button variant="sec" onClick={aoMinimo}>
          Mínimo garantido
        </Button>
        {/* Não há recuperação por e-mail no portal (SMTP desligado), então
            quem destrava alguém que perdeu a senha é o RH. */}
        <Button variant="sec" disabled={gerandoSenha} onClick={gerarNovaSenha}>
          <KeyRound size={16} /> {gerandoSenha ? 'Gerando…' : 'Gerar nova senha'}
        </Button>
        <Button variant="sec" onClick={aoEditar}>
          Editar
        </Button>
        <Button variant="danger" onClick={aoExcluir}>
          <Trash2 size={16} /> Excluir
        </Button>
        {desligamento ? (
          <Button variant="pri" onClick={aoReverter}>
            Reverter desligamento
          </Button>
        ) : (
          <Button variant="danger" onClick={aoDesligar}>
            Desligar
          </Button>
        )}
      </>
    ) : undefined

  return (
    <Modal
      open
      title={prestador.nome ?? 'Ficha do prestador'}
      subtitle={
        editando
          ? 'Edição da ficha — os campos em branco são gravados como vazios'
          : `${prestador.cargo ?? 'Sem função'} · ${prestador.setor ?? 'Sem setor'}`
      }
      onClose={aoFechar}
      rolagemInterna
      acoes={acoes}
    >
      {editando ? (
        <FormPrestador
          lideres={lideres}
          inicial={{ perfil: prestador, ficha }}
          enviando={enviando}
          erro={erro}
          rotuloEnvio="Salvar alterações"
          aoEnviar={(body) => void salvar(body)}
        />
      ) : (
        <>
          {/* O erro de "Gerar nova senha". Fora da edição, `erro` não era lido
              por ninguém — a falha passava calada. Fica no alto do corpo, junto
              das ações de onde ele vem. */}
          {erro && (
            <p className="login-err" style={{ marginBottom: 14 }}>
              {erro}
            </p>
          )}
          {desligamento && (
            <p className="login-err" style={{ marginBottom: 14 }}>
              Prestador desligado em {formatarData(desligamento.data)} —{' '}
              {MOTIVO_LABEL[desligamento.motivo]}
              {desligamento.obs ? ` · ${desligamento.obs}` : ''}
            </p>
          )}

          <FotoPrestador
            userId={prestador.id}
            nome={prestador.nome}
            ehRh={ehRh}
            avisar={avisar}
            aoTrocada={aoFotoAtualizada}
          />

          <h3 style={{ fontSize: 12.5, fontWeight: 800, margin: '0 0 10px' }}>Contrato</h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '10px 16px' }}>
            <Dado label="Cargo / função">{prestador.cargo ?? '—'}</Dado>
            <Dado label="Setor">{prestador.setor ?? '—'}</Dado>
            <Dado label="Papel no portal">
              {prestador.papel != null ? ROLE_LABEL[prestador.papel] : '—'}
            </Dado>
            <Dado label="Função específica">
              {prestador.funcao_especifica != null ? FUNCAO_LABEL[prestador.funcao_especifica] : '—'}
            </Dado>
            <Dado label="Gestor">{gestorNome}</Dado>
            <Dado label="Data de contrato">{formatarData(prestador.data_contrato)}</Dado>
            <Dado label="Tempo de casa">
              {prestador.data_contrato != null ? tempoDeCasa(prestador.data_contrato, hojeIso()) : '—'}
            </Dado>
          </div>

          {BLOCOS_FICHA.map((bloco) => (
            <div key={bloco.titulo}>
              <h3
                style={{
                  fontSize: 12.5,
                  fontWeight: 800,
                  margin: '16px 0 10px',
                  paddingTop: 12,
                  borderTop: '1px solid var(--line)',
                }}
              >
                {bloco.titulo}
              </h3>
              <div
                style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '10px 16px' }}
              >
                {bloco.campos.map((campo) => (
                  <Dado key={campo.key} label={campo.label}>
                    {valorDoCampo(campo, ficha, prestador)}
                  </Dado>
                ))}
              </div>
            </div>
          ))}

          {/* O relatório comportamental é resultado de teste, não dado cadastral:
              fica fora da visão do Financeiro (0132). */}
          <AnexosDaFicha
            userId={prestador.id}
            ehRh={ehRh}
            comRelatorioComportamental={!ehFinanceiro}
            avisar={avisar}
          />

        </>
      )}
      {editando && (
        <div style={{ marginTop: 10, display: 'flex', justifyContent: 'flex-end' }}>
          <Button variant="ghost" onClick={aoCancelarEdicao}>
            Cancelar edição
          </Button>
        </div>
      )}
    </Modal>
  )
}

/* ───────────────────────── Modal de desligamento ───────────────────────────── */

/**
 * Desliga um prestador ativo e TAMBÉM corrige o desligamento de quem já saiu.
 *
 * São a mesma tela porque são a mesma rota: `/desligar` faz upsert (1 linha por
 * prestador), então reenviar com outro motivo corrige a linha no lugar de criar
 * outra. É o caminho pelo qual o RH troca o "Pendente" das 34 saídas importadas
 * pelo motivo de verdade — sem isso, "Pendente" seria um beco sem saída e a
 * única correção possível seria reverter e desligar de novo, o que apagaria a
 * observação e mudaria o `created_at`.
 */
function ModalDesligar({
  prestador,
  desligamento,
  aoFechar,
  aoDesligado,
  aoRecarregar,
  avisar,
}: {
  prestador: Prestador | undefined
  /** Presente = já saiu, e a tela está corrigindo o registro. */
  desligamento: Desligamento | undefined
  aoFechar: () => void
  /** Deu certo e não há nada a copiar: fecha, avisa e recarrega. */
  aoDesligado: (msg: string) => Promise<void>
  /**
   * Recarrega a lista SEM fechar.
   *
   * Existe por causa do caso em que o desligamento deu certo e o e-mail não:
   * a tabela atrás já tem de mostrar a pessoa como desligada, mas o modal não
   * pode sumir — ele está segurando a senha que ninguém mais vai ver.
   */
  aoRecarregar: () => Promise<void>
  avisar: (msg: string) => void
}) {
  const corrigindo = desligamento != null
  const [motivo, setMotivo] = useState<MotivoDesligamento>(
    // 'pendente' não é opção do seletor: quem está corrigindo justamente veio
    // trocá-lo, e deixá-lo como valor inicial daria um `<select>` sem `<option>`
    // correspondente, que o navegador resolve mostrando o primeiro item — a
    // tela diria "a pedido do prestador" antes de o RH escolher qualquer coisa.
    desligamento && desligamento.motivo !== 'pendente'
      ? desligamento.motivo
      : 'a_pedido_prestador',
  )
  const [data, setData] = useState(desligamento?.data ?? hojeIso())
  const [obs, setObs] = useState(desligamento?.obs ?? '')
  const [erro, setErro] = useState('')
  const [enviando, setEnviando] = useState(false)
  /**
   * O envio que NÃO deu (0123) — e por isso o modal não fecha.
   *
   * Só é preenchido quando há algo a dizer ao RH: envio bem-sucedido fecha a
   * tela pelo `aoDesligado`, como antes. Enquanto isto não for null, o que está
   * na tela não é mais um formulário, é um recado.
   */
  const [pendencia, setPendencia] = useState<AcessoEnviado | null>(null)

  async function confirmar() {
    if (!prestador) return
    setErro('')
    if (!data) {
      setErro('Informe a data de saída.')
      return
    }
    setEnviando(true)
    try {
      const { desligamento: feito } = await apiFetch<{
        desligamento: { acesso: AcessoEnviado | null }
      }>(`/api/cadastro/prestadores/${prestador.id}/desligar`, {
        method: 'POST',
        body: JSON.stringify({ motivo, data, obs: obs.trim() || null }),
      })

      const acesso = feito?.acesso ?? null

      /*
       * Correção de registro, ou nenhuma Entrevista de Desligamento ativa: não
       * houve e-mail a mandar, e a tela se comporta como antes da 0123.
       */
      if (acesso == null) {
        await aoDesligado(corrigindo ? 'Desligamento corrigido.' : 'Prestador desligado.')
        return
      }

      if (acesso.status === 'sent') {
        await aoDesligado(`Prestador desligado — acesso da saída enviado para ${acesso.destino}.`)
        return
      }

      /*
       * O DESLIGAMENTO VALEU, O E-MAIL NÃO. A lista atrás precisa recarregar
       * (a pessoa já saiu), mas o modal FICA: se há senha na resposta, ela só
       * existe aqui, e fechar a tela a perderia para sempre.
       */
      await aoRecarregar()
      setPendencia(acesso)
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível registrar o desligamento.')
    } finally {
      setEnviando(false)
    }
  }

  if (pendencia != null) {
    return (
      <ModalAcessoNaoEnviado
        nome={prestador?.nome ?? '—'}
        acesso={pendencia}
        avisar={avisar}
        aoFechar={aoFechar}
      />
    )
  }

  return (
    <Modal
      open
      title={corrigindo ? 'Corrigir desligamento' : 'Desligar prestador'}
      subtitle={
        corrigindo
          ? `${prestador?.nome ?? '—'} já está desligado — isto corrige o motivo, a data e a observação.`
          : `${prestador?.nome ?? '—'} deixa de aparecer como ativo. No próximo login verá só a pesquisa de desligamento e, ao concluí-la, perde o acesso. A ação pode ser revertida.`
      }
      onClose={aoFechar}
    >
      <div className="grid">
        <Field label="Motivo" required>
          {/* `MOTIVOS_DESLIGAVEIS`, e não as chaves de `MOTIVO_LABEL`: o rótulo
              cobre também 'pendente', que é estado de importação e não pode ser
              escolhido aqui (a rota também recusa — ver `MOTIVOS_AO_DESLIGAR`). */}
          <select value={motivo} onChange={(e) => setMotivo(e.target.value as MotivoDesligamento)}>
            {(MOTIVOS_DESLIGAVEIS as readonly MotivoDesligamento[]).map((m) => (
              <option key={m} value={m}>
                {MOTIVO_LABEL[m]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Data de saída" required>
          <input type="date" value={data} onChange={(e) => setData(e.target.value)} />
        </Field>
      </div>
      <div className="f full" style={{ marginTop: 14 }}>
        <label>Observações</label>
        <textarea
          rows={3}
          placeholder="Contexto do desligamento…"
          value={obs}
          onChange={(e) => setObs(e.target.value)}
        />
      </div>
      {erro && (
        <p className="login-err" style={{ marginTop: 12 }}>
          {erro}
        </p>
      )}
      <div style={{ marginTop: 16, display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
        <Button variant="sec" onClick={aoFechar}>
          Cancelar
        </Button>
        <Button variant="danger" disabled={enviando} onClick={() => void confirmar()}>
          {enviando
            ? 'Registrando…'
            : corrigindo
              ? 'Salvar correção'
              : 'Confirmar desligamento'}
        </Button>
      </div>
    </Modal>
  )
}

/* ─────────── O acesso da saída que não foi por e-mail (0123) ─────────────── */

/**
 * O diagnóstico, na frase que o RH precisa ler.
 *
 * Os códigos (`sem_email`, `no_resend_key`…) são do backend e não servem para
 * ninguém nesta tela: o que resolve o problema é saber se falta e-mail na ficha,
 * se falta configuração no portal, ou se o servidor recusou.
 */
function diagnosticoDoEnvio(acesso: AcessoEnviado): string {
  switch (acesso.error) {
    case 'sem_email':
      return 'A ficha não tem e-mail pessoal e a conta não tem e-mail — não havia para onde mandar.'
    case 'sem_login':
      return 'A conta não tem e-mail nem documento na ficha, então não há login para informar a ela.'
    case 'link_ja_gerado':
      return 'Já existia um link de saída em aberto para esta pessoa, gerado na aba Pesquisas — criar outro invalidaria aquele.'
    case 'no_resend_key':
      return 'O portal ainda não tem o envio de e-mail configurado.'
    default:
      return `O servidor de e-mail recusou a mensagem (${acesso.error ?? 'erro desconhecido'}).`
  }
}

/** Uma das três linhas copiáveis. Monoespaçada, selecionável, com botão. */
function LinhaDoAcesso({
  rotulo,
  valor,
  avisar,
}: {
  rotulo: string
  valor: string
  avisar: (msg: string) => void
}) {
  return (
    <div style={{ marginTop: 10 }}>
      <label style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase' }}>{rotulo}</label>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 4 }}>
        <input
          readOnly
          value={valor}
          onFocus={(e) => e.currentTarget.select()}
          style={{ fontFamily: 'monospace', flex: 1 }}
        />
        <SmallButton
          tone="approve"
          onClick={(e) => {
            void (async () => {
              if (await copiarTexto(valor)) {
                avisar(`${rotulo} copiado.`)
                return
              }
              // Nem a área de transferência nem o plano B: o campo ao lado fica
              // SELECIONADO e o Ctrl+C de quem clicou termina o serviço. Mesma
              // saída do painel de links de saída.
              const campo = e.currentTarget.parentElement?.querySelector('input')
              campo?.focus()
              campo?.select()
              avisar('Não consegui copiar sozinho. O campo já está selecionado: aperte Ctrl+C.')
            })()
          }}
        >
          <Copy size={12} /> Copiar
        </SmallButton>
      </div>
    </div>
  )
}

/**
 * O DESLIGAMENTO VALEU E O E-MAIL NÃO — a tela que segura o estrago.
 *
 * ⚠️ ESTE MODAL NÃO PODE SER FECHADO POR ENGANO quando há senha nele. A senha do
 * último acesso é sorteada no servidor e gravada no Auth na hora; ela aparece
 * nesta resposta e em nenhum outro lugar, nunca mais — nem para o RH. Fechar sem
 * copiar deixa a pessoa desligada com uma senha que ninguém no mundo conhece, e
 * o único conserto é redefinir de novo pela ficha. Daí o aviso em vermelho e o
 * botão de fechar ser o secundário, nunca o primário.
 *
 * Quando NÃO há senha (não houve e-mail para onde mandar, ou o Auth recusou
 * liberar o acesso), nada foi perdido: a 0117 continua de pé e a pessoa entra
 * com o login de sempre, caindo direto no formulário. O recado, aí, é só o
 * diagnóstico — e o caminho é a aba Pesquisas, como antes.
 */
function ModalAcessoNaoEnviado({
  nome,
  acesso,
  avisar,
  aoFechar,
}: {
  nome: string
  acesso: AcessoEnviado
  avisar: (msg: string) => void
  aoFechar: () => void
}) {
  const temAcesso = acesso.link != null && acesso.login != null && acesso.senha != null

  return (
    <Modal
      open
      title="Desligado, mas o e-mail não saiu"
      subtitle={`${nome} já está desligado${
        acesso.destino != null ? ` — a mensagem para ${acesso.destino} não foi entregue` : ''
      }.`}
      onClose={aoFechar}
    >
      <p className="login-err">{diagnosticoDoEnvio(acesso)}</p>

      {temAcesso ? (
        <>
          <p className="priv-note" style={{ marginTop: 12 }}>
            O acesso FOI criado e já vale. Copie os três campos abaixo e mande à mão — eles{' '}
            <b>não serão exibidos de novo</b>, nem para você.
          </p>
          <LinhaDoAcesso rotulo="Link" valor={acesso.link ?? ''} avisar={avisar} />
          <LinhaDoAcesso rotulo="Login" valor={acesso.login ?? ''} avisar={avisar} />
          <LinhaDoAcesso rotulo="Senha" valor={acesso.senha ?? ''} avisar={avisar} />
        </>
      ) : (
        <p className="priv-note" style={{ marginTop: 12 }}>
          Nada foi perdido: nenhuma senha nova foi criada, e a pessoa entra com o login dela,
          caindo direto na pesquisa de desligamento. Para mandar o acesso à mão, use o painel de
          links de saída na aba Pesquisas.
        </p>
      )}

      <div style={{ marginTop: 16, display: 'flex', justifyContent: 'flex-end' }}>
        <Button variant="sec" onClick={aoFechar}>
          {temAcesso ? 'Já copiei, fechar' : 'Fechar'}
        </Button>
      </div>
    </Modal>
  )
}

function ModalExcluir({
  prestador,
  aoFechar,
  aoExcluido,
}: {
  prestador: Prestador | undefined
  aoFechar: () => void
  aoExcluido: (msg: string) => Promise<void>
}) {
  const [previa, setPrevia] = useState<ResumoDaExclusao | null>(null)
  const [carregando, setCarregando] = useState(true)
  const [confirmacao, setConfirmacao] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState('')

  const id = prestador?.id

  useEffect(() => {
    if (id == null) return
    let vivo = true
    setCarregando(true)
    apiFetch<{ previa: ResumoDaExclusao }>(`/api/cadastro/prestadores/${id}/exclusao`)
      .then((resp) => {
        if (vivo) setPrevia(resp.previa)
      })
      .catch((e: unknown) => {
        if (vivo) setErro(e instanceof Error ? e.message : 'Não foi possível medir a exclusão.')
      })
      .finally(() => {
        if (vivo) setCarregando(false)
      })
    return () => {
      vivo = false
    }
  }, [id])

  async function confirmar() {
    if (id == null) return
    setErro('')
    setEnviando(true)
    try {
      const { exclusao } = await apiFetch<{ exclusao: ResumoDaExclusao }>(
        `/api/cadastro/prestadores/${id}`,
        { method: 'DELETE' },
      )
      await aoExcluido(
        `${prestador?.nome ?? 'Prestador'} foi excluído — ${exclusao.total} registro(s) apagados.`,
      )
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível excluir o prestador.')
      setEnviando(false)
    }
  }

  const itens = (previa?.itens ?? []).filter((item) => item.acao === 'apagar')
  const desvinculados = (previa?.itens ?? []).filter((item) => item.acao === 'desvincular')
  const liberado = confirmacao.trim().toUpperCase() === 'EXCLUIR' && previa != null

  return (
    <Modal
      open
      title={`Excluir ${prestador?.nome ?? 'prestador'}`}
      subtitle="Apaga a pessoa e todos os vínculos dela no sistema — não há como desfazer"
      onClose={aoFechar}
      rolagemInterna
    >
      <p className="login-err" style={{ marginBottom: 14 }}>
        Isto não é desligamento. Desligar guarda o histórico (folha, rescisão,
        turnover); excluir apaga o cadastro e tudo que depende dele. Para quem saiu
        da empresa, use <strong>Desligar</strong>.
      </p>

      {carregando && <EsqueletoDeLista quantidade={4} />}

      {!carregando && previa != null && (
        <>
          <p style={{ fontSize: 13, margin: '0 0 10px' }}>
            Serão apagados <strong>{previa.total}</strong> registro(s):
          </p>
          <ul style={{ fontSize: 12.5, margin: '0 0 14px', paddingLeft: 18 }}>
            {itens.map((item) => (
              <li key={`${item.tabela}.${item.coluna}`}>
                {rotuloDaTabela(item.tabela)} — {item.linhas}
              </li>
            ))}
          </ul>
          {desvinculados.length > 0 && (
            <p className="priv-note" style={{ marginBottom: 14 }}>
              Registros da empresa em que a pessoa aparece como autor ou responsável
              ({desvinculados.map((item) => rotuloDaTabela(item.tabela)).join(', ')}) são
              mantidos, sem o vínculo com ela.
            </p>
          )}
        </>
      )}

      {erro && (
        <p className="login-err" style={{ marginBottom: 14 }}>
          {erro}
        </p>
      )}

      <Field label="Para confirmar, escreva EXCLUIR">
        <input
          className="inp"
          value={confirmacao}
          onChange={(e) => setConfirmacao(e.target.value)}
          placeholder="EXCLUIR"
          autoComplete="off"
        />
      </Field>

      <div style={{ marginTop: 16, display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
        <Button variant="ghost" onClick={aoFechar}>
          Cancelar
        </Button>
        <Button variant="danger" disabled={!liberado || enviando} onClick={() => void confirmar()}>
          <Trash2 size={16} /> {enviando ? 'Excluindo…' : 'Excluir definitivamente'}
        </Button>
      </div>
    </Modal>
  )
}

/* ──────────────────────── Modal de mínimo garantido ────────────────────────── */

function ModalMinimo({
  userIdInicial,
  ativos,
  minimos,
  aoFechar,
  aoSalvo,
}: {
  userIdInicial: string | null
  ativos: Prestador[]
  minimos: Record<string, MinimoGarantido>
  aoFechar: () => void
  aoSalvo: (msg: string) => Promise<void>
}) {
  const [userId, setUserId] = useState(userIdInicial ?? '')
  const existente = userId !== '' ? minimos[userId] : undefined
  const [valor, setValor] = useState(existente?.valor != null ? String(existente.valor) : '')
  const [validoAte, setValidoAte] = useState(existente?.valido_ate ?? '')
  const [fixoApos, setFixoApos] = useState(existente?.fixo_apos ?? '')
  const [erro, setErro] = useState('')
  const [enviando, setEnviando] = useState(false)

  function selecionar(id: string) {
    setUserId(id)
    const m = id !== '' ? minimos[id] : undefined
    setValor(m?.valor != null ? String(m.valor) : '')
    setValidoAte(m?.valido_ate ?? '')
    setFixoApos(m?.fixo_apos ?? '')
  }

  async function enviar(limpar: boolean) {
    setErro('')
    if (!userId) {
      setErro('Escolha o prestador.')
      return
    }
    if (!limpar && !valor) {
      setErro('Informe o valor do mínimo garantido.')
      return
    }
    setEnviando(true)
    try {
      await apiFetch(`/api/cadastro/prestadores/${userId}/minimo-garantido`, {
        method: 'PUT',
        body: JSON.stringify(
          limpar ? {} : { valor, valido_ate: validoAte || null, fixo_apos: fixoApos || null },
        ),
      })
      await aoSalvo(limpar ? 'Mínimo garantido removido.' : 'Mínimo garantido salvo.')
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível salvar o mínimo garantido.')
    } finally {
      setEnviando(false)
    }
  }

  return (
    <Modal
      open
      title="Mínimo garantido"
      subtitle="Valor mínimo assegurado ao prestador durante o período acordado."
      onClose={aoFechar}
    >
      <div className="grid">
        <Field label="Prestador" required htmlFor={userIdInicial == null ? 'mg-prestador' : undefined}>
          {userIdInicial != null ? (
            // `.ro` é o idiom do portal para campo preenchido pelo sistema. Um
            // input disabled não recebe foco e é pulado por leitor de tela.
            <div className="ro">
              <b>{ativos.find((p) => p.id === userIdInicial)?.nome ?? userIdInicial}</b>
              <span className="auto">fixo</span>
            </div>
          ) : (
            <select id="mg-prestador" value={userId} onChange={(e) => selecionar(e.target.value)}>
              <option value="">— Escolha o prestador —</option>
              {ativos.map((p) => (
                <option key={p.id} value={p.id}>
                  {rotuloDoColaborador(p)}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label="Valor" required htmlFor="mg-valor">
          <InputMoeda id="mg-valor" valor={valor} placeholder="0" aoMudar={setValor} />
        </Field>
        <Field label="Válido até" htmlFor="mg-valido-ate">
          <input
            id="mg-valido-ate"
            type="date"
            value={validoAte}
            onChange={(e) => setValidoAte(e.target.value)}
          />
        </Field>
        <Field label="Fixo após o período" htmlFor="mg-fixo-apos">
          <input
            id="mg-fixo-apos"
            type="text"
            value={fixoApos}
            onChange={(e) => setFixoApos(e.target.value)}
            placeholder="Ex.: passa a comissão pura"
          />
        </Field>
      </div>
      {erro && (
        <p className="login-err" style={{ marginTop: 12 }}>
          {erro}
        </p>
      )}
      <div style={{ marginTop: 16, display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
        {existente != null && (
          <Button variant="danger" disabled={enviando} onClick={() => void enviar(true)}>
            Limpar acordo
          </Button>
        )}
        <Button variant="sec" onClick={aoFechar}>
          Cancelar
        </Button>
        <Button variant="pri" disabled={enviando} onClick={() => void enviar(false)}>
          {enviando ? 'Salvando…' : 'Salvar'}
        </Button>
      </div>
    </Modal>
  )
}
