import { useCallback, useEffect, useRef, useState, type CSSProperties, useMemo } from 'react'
import { rotuloDoColaborador } from '../../../shared/lib/pessoas'
import { ChevronRight, Check, Download, Image as ImageIcon, Eye, FileText, Flag, Network, Plus, Rocket, Sparkles, Target, Users } from 'lucide-react'
import {
  Block,
  Button,
  Esqueleto,
  EsqueletoDeCards,
  EsqueletoDePilha,
  Field,
  Modal,
  PageHead,
  RestrictedBadge,
  SmallButton,
  Tag,
  Toast,
} from '../../../shared/components'
import { useDocumentTitle } from '../../../shared/hooks'
import { supabase } from '../../../shared/services/supabaseClient'
import { apiFetch } from '../../../shared/services/api'
import { useAuth } from '../../auth/useAuth'
import { alcancaModulo } from '../../../shared/lib/modules'
import { TETO_BANDEIRA, comprimirImagem } from '../../../shared/lib/imagem'
import { PainelDestaques } from '../../destaques'
import {
  CULTURA_GUIA,
  CULTURA_HERO,
  CULTURA_MISSAO,
  CULTURA_VALORES,
  CULTURA_VISAO,
  DOCS_CULTURA,
  TIPO_SECAO_LABEL,
} from '../lib'
import {
  INDICADORES_SQUAD,
  PROJETO_SQUADS,
  competenciaDoMes,
  formatarData,
  integrantesDaSquad,
  setoresDeSquad,
  mediaDaAvaliacao,
  mesPorExtenso,
  prazoDaAvaliacao,
  resumoDoSetor,
  squadDestaqueDoMes,
  squadsDeCadaPessoa,
} from '../lib'
import type {
  AvaliacaoSquad,
  DocChave,
  Documento,
  EscolhidosPorSquad,
  PessoaOrganograma,
  ResumoMetasSetor,
  Secao,
  Squad,
  TipoSecao,
  Trilha,
} from '../lib'
import { montarOrganograma, totalDePessoas, type AreaOrganograma } from '../organograma'
import { baixarOrganogramaPng, nomeDoArquivoDoOrganograma } from '../organogramaImagem'
import { CampoIntegrantes, type IntegrantesForm } from '../components/CampoIntegrantes'
import { EquipeCards } from '../components/EquipeCards'
import { ModalVerSquad } from '../components/ModalVerSquad'
import { RoscaDeMetas } from '../components/RoscaDeMetas'

type Aba = 'cultura' | DocChave | 'organograma' | 'onboarding' | 'squads' | 'destaques'

function abaDoLink(veDestaques: boolean): Aba {
  const pedida = new URLSearchParams(window.location.search).get('aba')
  if (pedida === 'destaques' && veDestaques) return 'destaques'
  return 'cultura'
}

/** Linha do construtor de seções (Modal de trilha), tudo como string. */
interface SecaoForm {
  tipo: TipoSecao
  titulo: string
  texto: string
}

/** Campos do formulário de trilha (Modal de nova/editar trilha). */
interface TrilhaForm {
  nome: string
  setor: string
}

const TRILHA_FORM_VAZIO: TrilhaForm = { nome: '', setor: '' }

/** Campos do formulário de squad (Modal de nova/editar squad), todos como string. */
interface SquadForm {
  setor: string
  nome: string
  slogan: string
  cor: string
  missao: string
  valores: string
  postura: string
  dna: string
  grito: string
  lider: string
  /** A pessoa escolhida como líder (0098); '' = nenhuma. */
  lider_id: string
  vice: string
}

/**
 * Códigos de "essa tabela não existe": o PGRST205 do PostgREST atual e o 42P01
 * do Postgres, que versões antigas repassavam. É o banco sem a migration 0088.
 */
const TABELA_AUSENTE = ['PGRST205', '42P01']

/** Linha do grid da aba Squads: um setor distinto, com contagem e a squad (se criada). */
const SQUAD_FORM_VAZIO: SquadForm = {
  setor: '',
  nome: '',
  slogan: '',
  cor: '#26356e',
  missao: '',
  valores: '',
  postura: '',
  dna: '',
  grito: '',
  lider: '',
  lider_id: '',
  vice: '',
}

/** Módulo Cultura organizacional: missão/visão/valores, documentos e organograma. */
export default function CulturaPage() {
  useDocumentTitle('Cultura organizacional')
  const { role, funcao, session } = useAuth()
  const meuId = session?.user.id ?? ''
  const ehRh = role === 'rh'
  const veDestaques = alcancaModulo('destaques', role, funcao)

  const [aba, setAba] = useState<Aba>(() => abaDoLink(veDestaques))
  const [toastMsg, setToastMsg] = useState('')
  const toastTimer = useRef<number | undefined>(undefined)

  // Documentos institucionais (slots fixos, associados por `chave`)
  const [documentos, setDocumentos] = useState<Documento[] | null>(null)

  // Organograma
  const [pessoas, setPessoas] = useState<PessoaOrganograma[] | null>(null)
  const [baixandoOrg, setBaixandoOrg] = useState(false)
  const [erroOrg, setErroOrg] = useState('')

  // Onboarding (trilhas + seções)
  const [trilhas, setTrilhas] = useState<Trilha[] | null>(null)
  const [secoes, setSecoes] = useState<Secao[]>([])
  const [trilhaSelId, setTrilhaSelId] = useState<string | null>(null)
  const [erroOnb, setErroOnb] = useState('')
  const [agindoTrilha, setAgindoTrilha] = useState(false)

  // Modal de nova/editar trilha (RH)
  const [modalTrilhaAberto, setModalTrilhaAberto] = useState(false)
  const [editandoTrilhaId, setEditandoTrilhaId] = useState<string | null>(null)
  const [trilhaForm, setTrilhaForm] = useState<TrilhaForm>(TRILHA_FORM_VAZIO)
  const [secoesForm, setSecoesForm] = useState<SecaoForm[]>([])
  const [erroTrilhaForm, setErroTrilhaForm] = useState('')
  const [salvandoTrilha, setSalvandoTrilha] = useState(false)

  // Squads (uma por setor). As pessoas são as do organograma (`pessoas`): é a
  // única lista da tela que traz o `id`, e sem ele não há como casar quem o RH
  // escolheu para a squad.
  const [squads, setSquads] = useState<Squad[] | null>(null)
  const [erroSquads, setErroSquads] = useState('')
  /** Quem o RH escolheu para cada squad (0088). Squad fora do mapa segue o setor. */
  const [escolhidos, setEscolhidos] = useState<EscolhidosPorSquad>(new Map())
  /**
   * Por que a leitura dos escolhidos falhou ('' quando não falhou). A tela cai
   * no setor, como era antes, e o campo de integrantes trava: gravar sem saber
   * o que está gravado apagaria a escolha do RH sem erro nenhum.
   */
  const [erroEscolhidos, setErroEscolhidos] = useState('')
  /** Avaliação do mês corrente por squad_id. */
  const [avaliacoes, setAvaliacoes] = useState<Record<string, AvaliacaoSquad>>({})
  const [avaliandoSquad, setAvaliandoSquad] = useState<Squad | null>(null)
  /** Squad aberta no "Ver squad" — só leitura, para qualquer papel. */
  const [vendoSquad, setVendoSquad] = useState<Squad | null>(null)
  /*
   * A COMPOSIÇÃO DAS METAS DE CADA SETOR — a rosca dos cards (0114).
   *
   * Lida UMA vez aqui, e não por card: a função devolve uma linha por setor da
   * empresa, e chamá-la em cada `SquadCard` seria a mesma consulta repetida
   * tantas vezes quantos setores a tela desenha. Quem escolhe a linha de cada
   * card é `resumoDoSetor`.
   *
   * É uma RPC, e não uma consulta a `metas`, porque `metas_select` entrega ao
   * colaborador as metas DELE e as do setor dele (0105) — nada do vizinho —, e
   * esta tela é aberta por qualquer autenticado. A função devolve CONTAGENS por
   * setor, e nada além.
   *
   * FALHA EM SILÊNCIO: a rosca é um extra no card, e um erro de leitura aqui
   * não pode esconder a squad.
   */
  const [resumoDeMetas, setResumoDeMetas] = useState<ResumoMetasSetor[] | null>(null)

  useEffect(() => {
    let ativo = true
    supabase
      .rpc('metas_resumo_por_setor')
      .then(({ data }) => {
        if (ativo) setResumoDeMetas((data ?? []) as ResumoMetasSetor[])
      })
    return () => {
      ativo = false
    }
  }, [])

  /** A squad de maior média no mês — o KPI "Squad destaque do mês". */
  const destaqueDoMes = useMemo(
    () =>
      squadDestaqueDoMes(
        (squads ?? []).map((sq) => ({ nome: sq.nome, notas: avaliacoes[sq.id]?.notas })),
      ),
    [squads, avaliacoes],
  )

  /**
   * Quem preenche a avaliação: o RH, ou o líder DAQUELE setor. O backend
   * revalida — isto aqui só decide se o botão aparece.
   */
  // O setor vem do PRÓPRIO perfil: `equipe` só traz nome, cargo e setor, sem id,
  // e casar por nome escolheria errado no primeiro homônimo.
  const [meuSetor, setMeuSetor] = useState<string | null>(null)
  useEffect(() => {
    let ativo = true
    void supabase
      .from('profiles')
      .select('setor')
      .eq('id', meuId)
      .maybeSingle()
      .then(({ data }) => {
        if (ativo) setMeuSetor((data?.setor as string | null) ?? null)
      })
    return () => {
      ativo = false
    }
  }, [meuId])

  const podeAvaliarSetor = useCallback(
    (setor: string) => ehRh || (role === 'lider' && meuSetor === setor),
    [ehRh, role, meuSetor],
  )
  const [agindoSquad, setAgindoSquad] = useState(false)

  // Modal de nova/editar squad (RH)
  const [modalSquadAberto, setModalSquadAberto] = useState(false)
  const [editandoSquadId, setEditandoSquadId] = useState<string | null>(null)
  const [squadForm, setSquadForm] = useState<SquadForm>(SQUAD_FORM_VAZIO)
  const [bandeiraArquivo, setBandeiraArquivo] = useState<File | null>(null)
  const [integrantesForm, setIntegrantesForm] = useState<IntegrantesForm>({ modo: 'setor', ids: [] })
  /**
   * O RH mexeu no campo Integrantes? Só então o save manda a lista: abrir a
   * squad para trocar o slogan não pode regravar quem faz parte dela.
   */
  const [integrantesMexidos, setIntegrantesMexidos] = useState(false)
  const [erroSquadForm, setErroSquadForm] = useState('')
  const [salvandoSquad, setSalvandoSquad] = useState(false)

  const avisar = useCallback((msg: string) => {
    setToastMsg(msg)
    window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToastMsg(''), 3200)
  }, [])

  /** Leitura via supabase (anon key): o RLS libera a lista a todos os autenticados. */
  const recarregarDocumentos = useCallback(async () => {
    const { data } = await supabase
      .from('documentos')
      .select('*')
      .eq('categoria', 'cultura')
      .order('ordem', { ascending: true })
    setDocumentos((data ?? []) as Documento[])
  }, [])

  /**
   * Baixa o organograma como PNG.
   *
   * A imagem é desenhada do MODELO (ver `organogramaImagem.ts`), não capturada
   * da tela: assim o arquivo sai igual em qualquer navegador e não depende de a
   * aba estar rolada até o fim.
   */
  async function baixarImagemDoOrganograma() {
    if (pessoas == null || pessoas.length === 0) return
    setBaixandoOrg(true)
    try {
      const atual = await apiFetch<{ pessoas: PessoaOrganograma[] }>('/api/cultura/organograma')
        .then((r) => r.pessoas)
        .catch(() => pessoas)
      setPessoas(atual)
      await baixarOrganogramaPng(
        montarOrganograma(atual),
        nomeDoArquivoDoOrganograma(new Date().toISOString().slice(0, 10)),
      )
    } catch (e) {
      avisar(e instanceof Error ? e.message : 'Não foi possível gerar a imagem do organograma.')
    } finally {
      setBaixandoOrg(false)
    }
  }

  /** Organograma derivado de profiles, montado pelo backend. */
  const recarregarOrganograma = useCallback(async () => {
    setErroOrg('')
    try {
      const { pessoas } = await apiFetch<{ pessoas: PessoaOrganograma[] }>(
        '/api/cultura/organograma',
      )
      setPessoas(pessoas)
    } catch (e) {
      setErroOrg(e instanceof Error ? e.message : 'Não foi possível carregar o organograma.')
    }
  }, [])

  /** Leitura via supabase (anon key): o RLS libera trilhas e seções a todos. */
  const recarregarOnboarding = useCallback(async () => {
    setErroOnb('')
    const [trilhasRes, secoesRes] = await Promise.all([
      supabase.from('onboarding_trilhas').select('*').order('ordem', { ascending: true }),
      supabase.from('onboarding_secoes').select('*').order('ordem', { ascending: true }),
    ])
    if (trilhasRes.error || secoesRes.error) {
      setErroOnb('Não foi possível carregar as trilhas de onboarding.')
      setTrilhas([])
      setSecoes([])
      return
    }
    const lista = (trilhasRes.data ?? []) as Trilha[]
    setTrilhas(lista)
    setSecoes((secoesRes.data ?? []) as Secao[])
    // Mantém a trilha selecionada se ela ainda existir; senão, seleciona a primeira.
    setTrilhaSelId((atual) =>
      atual != null && lista.some((t) => t.id === atual) ? atual : (lista[0]?.id ?? null),
    )
  }, [])

  /** Leitura via supabase (anon key): o RLS libera as squads a todos os autenticados. */
  const recarregarSquads = useCallback(async () => {
    const competencia = competenciaDoMes(new Date())
    const [{ data, error }, { data: avals }, integrantes] = await Promise.all([
      supabase.from('squads').select('*').order('ordem', { ascending: true }),
      // Só a competência corrente: o card e os KPIs falam do mês em curso.
      supabase.from('squad_avaliacoes').select('*').eq('competencia', competencia),
      // Quem o RH escolheu para cada squad — o RLS da 0088 libera a leitura a
      // todos, como o das próprias squads.
      supabase.from('squad_integrantes').select('squad_id, user_id'),
    ])
    if (error) {
      setErroSquads('Não foi possível carregar as squads.')
      setSquads([])
      return
    }
    setErroSquads('')
    setSquads((data ?? []) as Squad[])
    const mapa: Record<string, AvaliacaoSquad> = {}
    for (const a of (avals ?? []) as AvaliacaoSquad[]) mapa[a.squad_id] = a
    setAvaliacoes(mapa)
    const porSquad = new Map<string, Set<string>>()
    for (const linha of (integrantes.data ?? []) as { squad_id: string; user_id: string }[]) {
      porSquad.set(linha.squad_id, (porSquad.get(linha.squad_id) ?? new Set()).add(linha.user_id))
    }
    setEscolhidos(porSquad)
    setErroEscolhidos(
      integrantes.error == null
        ? ''
        : TABELA_AUSENTE.includes(integrantes.error.code)
          ? 'Vincular colaboradores ainda não está disponível neste banco: falta aplicar a migration 0088 (tabela squad_integrantes).'
          : 'Não foi possível ler os integrantes das squads. Recarregue a página para alterá-los.',
    )
  }, [])

  useEffect(() => {
    void recarregarDocumentos()
    void recarregarOrganograma()
    void recarregarOnboarding()
    void recarregarSquads()
    return () => window.clearTimeout(toastTimer.current)
  }, [recarregarDocumentos, recarregarOrganograma, recarregarOnboarding, recarregarSquads])

  /* ─────────────────────── Onboarding: handlers (RH) ─────────────────────── */

  function secoesDaTrilha(trilhaId: string): Secao[] {
    return secoes.filter((s) => s.trilha_id === trilhaId)
  }

  function abrirNovaTrilha() {
    setEditandoTrilhaId(null)
    setTrilhaForm(TRILHA_FORM_VAZIO)
    setSecoesForm([{ tipo: 'capa', titulo: '', texto: '' }])
    setErroTrilhaForm('')
    setModalTrilhaAberto(true)
  }

  function abrirEdicaoTrilha(t: Trilha) {
    setEditandoTrilhaId(t.id)
    setTrilhaForm({ nome: t.nome, setor: t.setor ?? '' })
    setSecoesForm(
      secoesDaTrilha(t.id).map((s) => ({ tipo: s.tipo, titulo: s.titulo ?? '', texto: s.texto ?? '' })),
    )
    setErroTrilhaForm('')
    setModalTrilhaAberto(true)
  }

  function setTrilhaCampo<K extends keyof TrilhaForm>(campo: K, valor: string) {
    setTrilhaForm((f) => ({ ...f, [campo]: valor }))
  }

  function adicionarSecao() {
    setSecoesForm((lista) => [...lista, { tipo: 'texto', titulo: '', texto: '' }])
  }

  function removerSecao(indice: number) {
    setSecoesForm((lista) => lista.filter((_, i) => i !== indice))
  }

  /** Sobe (delta -1) ou desce (delta +1) a seção — a ordem final é o índice. */
  function moverSecao(indice: number, delta: -1 | 1) {
    setSecoesForm((lista) => {
      const destino = indice + delta
      if (destino < 0 || destino >= lista.length) return lista
      const nova = [...lista]
      ;[nova[indice], nova[destino]] = [nova[destino], nova[indice]]
      return nova
    })
  }

  function setSecaoCampo<K extends keyof SecaoForm>(indice: number, campo: K, valor: SecaoForm[K]) {
    setSecoesForm((lista) => lista.map((s, i) => (i === indice ? { ...s, [campo]: valor } : s)))
  }

  async function salvarTrilha() {
    setErroTrilhaForm('')
    if (!trilhaForm.nome.trim()) {
      setErroTrilhaForm('Informe o nome da trilha.')
      return
    }
    setSalvandoTrilha(true)
    try {
      const trilhaAtual =
        editandoTrilhaId != null ? (trilhas ?? []).find((t) => t.id === editandoTrilhaId) : undefined
      const body = JSON.stringify({
        nome: trilhaForm.nome.trim(),
        setor: trilhaForm.setor.trim(),
        // Nova trilha entra no fim da lista; na edição preserva a ordem atual.
        ordem: trilhaAtual?.ordem ?? (trilhas ?? []).length,
        secoes: secoesForm.map((s) => ({ tipo: s.tipo, titulo: s.titulo.trim(), texto: s.texto.trim() })),
      })
      if (editandoTrilhaId == null) {
        await apiFetch('/api/cultura/onboarding/trilhas', { method: 'POST', body })
        avisar('Trilha de onboarding criada.')
      } else {
        await apiFetch(`/api/cultura/onboarding/trilhas/${editandoTrilhaId}`, { method: 'PUT', body })
        avisar('Trilha de onboarding atualizada.')
      }
      setModalTrilhaAberto(false)
      await recarregarOnboarding()
    } catch (e) {
      setErroTrilhaForm(e instanceof Error ? e.message : 'Não foi possível salvar a trilha.')
    } finally {
      setSalvandoTrilha(false)
    }
  }

  async function removerTrilha(t: Trilha) {
    if (!window.confirm(`Remover a trilha "${t.nome}"? Todas as seções serão apagadas.`)) {
      return
    }
    setErroOnb('')
    setAgindoTrilha(true)
    try {
      await apiFetch(`/api/cultura/onboarding/trilhas/${t.id}`, { method: 'DELETE' })
      avisar('Trilha de onboarding removida.')
      await recarregarOnboarding()
    } catch (e) {
      setErroOnb(e instanceof Error ? e.message : 'Não foi possível remover a trilha.')
    } finally {
      setAgindoTrilha(false)
    }
  }

  /* ───────────────────────── Squads: handlers (RH) ───────────────────────── */

  /** `setor` pré-preenche o formulário — usado pelo card "squad a definir". */
  function abrirNovaSquad(setor = '') {
    setEditandoSquadId(null)
    setSquadForm({ ...SQUAD_FORM_VAZIO, setor })
    setBandeiraArquivo(null)
    setIntegrantesForm({ modo: 'setor', ids: [] })
    setIntegrantesMexidos(false)
    setErroSquadForm('')
    setModalSquadAberto(true)
  }

  function abrirEdicaoSquad(s: Squad) {
    setEditandoSquadId(s.id)
    setSquadForm({
      setor: s.setor,
      nome: s.nome,
      slogan: s.slogan ?? '',
      cor: s.cor ?? '#26356e',
      missao: s.missao ?? '',
      valores: s.valores ?? '',
      postura: s.postura ?? '',
      dna: s.dna ?? '',
      grito: s.grito ?? '',
      lider: s.lider ?? '',
      lider_id: s.lider_id ?? '',
      vice: s.vice ?? '',
    })
    setBandeiraArquivo(null)
    const escolha = escolhidos.get(s.id)
    setIntegrantesForm(
      escolha != null && escolha.size > 0
        ? // Só quem ainda está na equipe: o desligado não aparece marcado e, no
          // próximo save com o campo mexido, sai também do banco.
          { modo: 'escolha', ids: integrantesDaSquad(s, pessoas ?? [], escolha).map((p) => p.id) }
        : { modo: 'setor', ids: [] },
    )
    setIntegrantesMexidos(false)
    setErroSquadForm('')
    setModalSquadAberto(true)
  }

  function setSquadCampo<K extends keyof SquadForm>(campo: K, valor: string) {
    setSquadForm((f) => ({ ...f, [campo]: valor }))
  }

  async function salvarSquad() {
    setErroSquadForm('')
    if (!squadForm.setor.trim()) {
      setErroSquadForm('Informe o setor da squad.')
      return
    }
    if (!squadForm.nome.trim()) {
      setErroSquadForm('Informe o nome da squad.')
      return
    }
    if (integrantesMexidos && integrantesForm.modo === 'escolha' && integrantesForm.ids.length === 0) {
      setErroSquadForm('Marque ao menos um integrante — ou deixe a squad seguir todo o setor.')
      return
    }
    setSalvandoSquad(true)
    try {
      const squadAtual =
        editandoSquadId != null ? (squads ?? []).find((s) => s.id === editandoSquadId) : undefined
      const body = JSON.stringify({
        setor: squadForm.setor.trim(),
        nome: squadForm.nome.trim(),
        slogan: squadForm.slogan.trim(),
        cor: squadForm.cor.trim(),
        missao: squadForm.missao.trim(),
        valores: squadForm.valores.trim(),
        postura: squadForm.postura.trim(),
        dna: squadForm.dna.trim(),
        grito: squadForm.grito.trim(),
        // A PESSOA é quem vale (0098): com ela escolhida, o backend regrava o
        // `lider` com o nome dela. Sem pessoa, o texto antigo fica como está.
        lider: squadForm.lider.trim(),
        lider_id: squadForm.lider_id || null,
        vice: squadForm.vice.trim(),
        // Nova squad entra no fim da lista; na edição preserva a ordem atual.
        ordem: squadAtual?.ordem ?? (squads ?? []).length,
        // Sem mexida no campo, a chave nem vai — e o backend não toca na lista.
        // `null` devolve a squad ao setor; a lista fixa quem é da squad.
        ...(integrantesMexidos
          ? { integrantes: integrantesForm.modo === 'setor' ? null : integrantesForm.ids }
          : {}),
      })
      let squadId = editandoSquadId
      if (squadId == null) {
        const { squad } = await apiFetch<{ squad: Squad }>('/api/cultura/squads', {
          method: 'POST',
          body,
        })
        squadId = squad.id
      } else {
        await apiFetch(`/api/cultura/squads/${squadId}`, { method: 'PUT', body })
      }
      // Bandeira (opcional): multipart separado — o apiFetch NÃO define
      // Content-Type com FormData; o browser define o boundary sozinho.
      if (bandeiraArquivo) {
        const formData = new FormData()
        formData.append('bandeira', await comprimirImagem(bandeiraArquivo, { teto: TETO_BANDEIRA }))
        await apiFetch(`/api/cultura/squads/${squadId}/bandeira`, { method: 'PUT', body: formData })
      }
      avisar(editandoSquadId == null ? 'Squad criada.' : 'Squad atualizada.')
      setModalSquadAberto(false)
      await recarregarSquads()
    } catch (e) {
      setErroSquadForm(e instanceof Error ? e.message : 'Não foi possível salvar a squad.')
    } finally {
      setSalvandoSquad(false)
    }
  }

  async function removerSquad(s: Squad) {
    if (!window.confirm(`Remover a squad "${s.nome}"? A bandeira será apagada definitivamente.`)) {
      return
    }
    setErroSquads('')
    setAgindoSquad(true)
    try {
      await apiFetch(`/api/cultura/squads/${s.id}`, { method: 'DELETE' })
      avisar('Squad removida.')
      setModalSquadAberto(false)
      await recarregarSquads()
    } catch (e) {
      setErroSquads(e instanceof Error ? e.message : 'Não foi possível remover a squad.')
    } finally {
      setAgindoSquad(false)
    }
  }

  const trilhaSel = (trilhas ?? []).find((t) => t.id === trilhaSelId) ?? null

  // Um card por setor da lista do original — Diretoria e Pedagógico ficam de
  // fora, como lá. A regra e os casos de borda vivem em `setoresDeSquad`.
  const setores = setoresDeSquad(pessoas ?? [], squads ?? [], escolhidos)
  const squadEmEdicao = (squads ?? []).find((s) => s.id === editandoSquadId) ?? null
  /** Dica do campo Integrantes: em que OUTRA squad cada pessoa já está. */
  const emOutraSquad = squadsDeCadaPessoa(
    (squads ?? []).filter((s) => s.id !== editandoSquadId),
    pessoas ?? [],
    escolhidos,
  )
  const erroDosIntegrantes = erroOrg
    ? 'Não foi possível carregar as pessoas do Cadastro, então os integrantes não podem ser alterados agora.'
    : erroEscolhidos

  /** Slot de documento por chave (seed da migration 0015). */
  const docPorChave = new Map((documentos ?? []).map((d) => [d.chave, d]))

  return (
    <div className="wrap">
      <PageHead
        title="Cultura organizacional"
        subtitle="Missão, visão e valores da BRL Educação, documentos institucionais e o organograma da empresa."
        right={ehRh ? undefined : <RestrictedBadge>Gestão restrita ao RH</RestrictedBadge>}
      />

      <div className="ftabs">
        <button
          type="button"
          className={`gtab ${aba === 'cultura' ? 'active' : ''}`.trim()}
          onClick={() => setAba('cultura')}
        >
          Cultura
        </button>
        {DOCS_CULTURA.map(({ chave, label }) => (
          <button
            key={chave}
            type="button"
            className={`gtab ${aba === chave ? 'active' : ''}`.trim()}
            onClick={() => setAba(chave)}
          >
            {label}
          </button>
        ))}
        <button
          type="button"
          className={`gtab ${aba === 'organograma' ? 'active' : ''}`.trim()}
          onClick={() => setAba('organograma')}
        >
          Organograma
        </button>
        <button
          type="button"
          className={`gtab ${aba === 'onboarding' ? 'active' : ''}`.trim()}
          onClick={() => setAba('onboarding')}
        >
          Onboarding
        </button>
        <button
          type="button"
          className={`gtab ${aba === 'squads' ? 'active' : ''}`.trim()}
          onClick={() => setAba('squads')}
        >
          Squads
        </button>
        {veDestaques && (
          <button
            type="button"
            className={`gtab ${aba === 'destaques' ? 'active' : ''}`.trim()}
            onClick={() => setAba('destaques')}
          >
            Destaques
          </button>
        )}
      </div>

      {veDestaques && aba === 'destaques' && <PainelDestaques aba="destaques" />}

      {/* ───────────────────────── Aba Cultura (estática) ───────────────────── */}
      {aba === 'cultura' && (
        <>
          <section className="cult-hero">
            <p className="cult-hero-lead">{CULTURA_HERO.lead}</p>
            <p className="cult-hero-sub">{CULTURA_HERO.sub}</p>
          </section>

          <div className="cult-mv">
            <section className="cult-card">
              <div className="cult-ic">
                <Target size={20} />
              </div>
              <h2>Missão</h2>
              <p>{CULTURA_MISSAO}</p>
            </section>
            <section className="cult-card">
              <div className="cult-ic verde">
                <Eye size={20} />
              </div>
              <h2>Visão</h2>
              <p>{CULTURA_VISAO}</p>
            </section>
          </div>

          <Block number={<Sparkles size={15} />} title="Nossos valores" subtitle="O que praticamos no dia a dia">
            <div className="cult-vals">
              {CULTURA_VALORES.map((valor) => (
                <div key={valor} className="cult-val">
                  <span className="cv-ic">
                    <Check size={14} />
                  </span>
                  <b>{valor}</b>
                </div>
              ))}
            </div>
          </Block>

          <Block number={<Target size={15} />} title="O que nos guia" subtitle="Princípios da nossa gestão de pessoas">
            <div className="cult-guia">
              {CULTURA_GUIA.map((item) => (
                <div key={item} className="cg-item">
                  {item}
                </div>
              ))}
            </div>
          </Block>
        </>
      )}

      {/* ─────────────── Abas de documento institucional (slots fixos) ──────── */}
      {DOCS_CULTURA.map(({ chave, label }) =>
        aba === chave ? (
          <DocumentoViewer
            key={chave}
            label={label}
            doc={docPorChave.get(chave)}
            carregando={documentos == null}
            ehRh={ehRh}
            avisar={avisar}
            onEnviado={recarregarDocumentos}
          />
        ) : null,
      )}

      {/* ───────────────────────── Aba Organograma ──────────────────────────── */}
      {aba === 'organograma' && (
        <Block
          number={<Network size={15} />}
          title="Organograma · BRL Educação"
          subtitle="Como a empresa se organiza — por área, com a liderança de cada uma"
          headerRight={
            pessoas != null && pessoas.length > 0 ? (
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                {/* Baixar o mapa é do RH: é ele que apresenta o organograma
                    fora do portal. Quem só consulta usa a tela. */}
                {ehRh && (
                  <Button
                    variant="sec"
                    disabled={baixandoOrg}
                    onClick={() => void baixarImagemDoOrganograma()}
                  >
                    <Download size={15} /> {baixandoOrg ? 'Gerando…' : 'Baixar imagem'}
                  </Button>
                )}
              </div>
            ) : undefined
          }
        >
          {erroOrg && (
            <p className="login-err" style={{ marginBottom: 12 }}>
              {erroOrg}
            </p>
          )}
          {pessoas == null && !erroOrg && (
            <EsqueletoDePilha quantidade={1} altura={320} rotulo="Carregando o organograma…" />
          )}
          {pessoas != null && pessoas.length === 0 && (
            <p className="cult-empty">
              O organograma ainda não tem pessoas. Ele é montado a partir do Cadastro.
            </p>
          )}
          {pessoas != null && pessoas.length > 0 && <Organograma pessoas={pessoas} />}
        </Block>
      )}

      {/* ───────────────────────── Aba Onboarding ───────────────────────────── */}
      {aba === 'onboarding' && (
        <Block
          number={<Rocket size={15} />}
          title="Trilhas de onboarding"
          subtitle="Boas-vindas e integração de novos colaboradores, geral e por setor"
          headerRight={
            ehRh ? (
              <Button variant="pri" onClick={abrirNovaTrilha}>
                <Plus size={16} /> Nova trilha
              </Button>
            ) : (
              <Tag>Leitura</Tag>
            )
          }
        >
          {erroOnb && (
            <p className="login-err" style={{ marginBottom: 12 }}>
              {erroOnb}
            </p>
          )}
          {trilhas == null && !erroOnb && (
            <EsqueletoDePilha quantidade={2} altura={120} rotulo="Carregando as trilhas…" />
          )}
          {trilhas != null && trilhas.length === 0 && !erroOnb && (
            <p className="cult-empty">
              Nenhuma trilha de onboarding publicada até agora.
              {ehRh ? ' Use “Nova trilha” para criar a primeira.' : ''}
            </p>
          )}
          {trilhas != null && trilhas.length > 0 && (
            <>
              <div className="onb-pills">
                {trilhas.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    className={`onb-pill ${trilhaSel?.id === t.id ? 'active' : ''}`.trim()}
                    onClick={() => setTrilhaSelId(t.id)}
                  >
                    {t.nome}
                  </button>
                ))}
              </div>
              {trilhaSel != null && (
                <>
                  {ehRh && (
                    <div className="onb-actions">
                      {trilhaSel.setor && <Tag>Setor: {trilhaSel.setor}</Tag>}
                      <SmallButton tone="approve" onClick={() => abrirEdicaoTrilha(trilhaSel)}>
                        Editar
                      </SmallButton>
                      <SmallButton
                        tone="reject"
                        disabled={agindoTrilha}
                        onClick={() => void removerTrilha(trilhaSel)}
                      >
                        Remover
                      </SmallButton>
                    </div>
                  )}
                  {secoesDaTrilha(trilhaSel.id).length === 0 ? (
                    <p className="cult-empty">
                      Esta trilha ainda não tem seções.
                      {ehRh ? ' Use “Editar” para montar o conteúdo.' : ''}
                    </p>
                  ) : (
                    secoesDaTrilha(trilhaSel.id).map((s) => (
                      <SecaoView key={s.id} secao={s} setor={trilhaSel.setor} />
                    ))
                  )}
                </>
              )}
            </>
          )}
          <p className="priv-note">
            As trilhas de onboarding são visíveis a todos os colaboradores.{' '}
            {ehRh
              ? 'A gestão das trilhas é restrita ao RH.'
              : 'A criação e a edição das trilhas são feitas pelo RH.'}
          </p>
        </Block>
      )}

      {/* ───────────────────────── Aba Squads ───────────────────────────────── */}
      {aba === 'squads' && (
        <Block
          number={<Flag size={15} />}
          title="Squads"
          subtitle="Uma squad por setor, com identidade e bandeira"
          headerRight={
            ehRh ? (
              <Button variant="pri" onClick={() => abrirNovaSquad()}>
                <Plus size={16} /> Nova squad
              </Button>
            ) : (
              <Tag>Leitura</Tag>
            )
          }
        >
          <ProjetoDeSquads />
          {erroSquads && (
            <p className="login-err" style={{ marginBottom: 12 }}>
              {erroSquads}
            </p>
          )}
          {/* Sem as pessoas, as squads ainda aparecem — só sem ninguém dentro. */}
          {erroOrg && squads != null && (
            <p className="login-err" style={{ marginBottom: 12 }}>
              Não foi possível carregar as pessoas do Cadastro: os integrantes das squads não
              aparecem agora.
            </p>
          )}
          {(squads == null || (pessoas == null && !erroOrg)) && !erroSquads && (
            <>
              {/* A faixa de KPIs e, embaixo, a grade de cards de squad. */}
              <Esqueleto altura={70} radius={12} style={{ marginBottom: 12 }} />
              <EsqueletoDeCards
                quantidade={4}
                altura={170}
                minimo={260}
                rotulo="Carregando as squads…"
              />
            </>
          )}
          {squads != null && (pessoas != null || erroOrg !== '') && (
            <>
              <div className="squad-kpis">
                <div className="squad-kpi">
                  <span>Squads formadas</span>
                  <b>
                    {squads.length}
                    <small> / {setores.length}</small>
                  </b>
                </div>
                <div className="squad-kpi">
                  <span>Squad destaque do mês</span>
                  <b style={{ fontSize: 18 }}>
                    {destaqueDoMes
                      ? `${destaqueDoMes.nome} · ${destaqueDoMes.media.toFixed(1).replace('.', ',')}`
                      : '—'}
                  </b>
                </div>
                <div className="squad-kpi">
                  <span>Prazo da avaliação deste mês</span>
                  <b>{formatarData(prazoDaAvaliacao(new Date()))}</b>
                </div>
              </div>
              <p className="sqd-aval-note">
                Avaliação de <b>{mesPorExtenso(new Date())}</b> · prazo até{' '}
                {formatarData(prazoDaAvaliacao(new Date()))}. O líder de cada squad preenche até o
                último dia útil do mês.
              </p>

              {setores.length === 0 ? (
                <p className="cult-empty">
                  Nenhum setor encontrado no Cadastro e nenhuma squad criada até agora.
                  {ehRh ? ' Use “Nova squad” para criar a primeira.' : ''}
                </p>
              ) : (
                <div className="squad-grid">
                  {setores.map((info) => (
                    <SquadCard
                      key={info.rotulo}
                      setor={info.rotulo}
                      squad={info.squad}
                      integrantes={info.integrantes}
                      ehRh={ehRh}
                      avaliacao={info.squad ? avaliacoes[info.squad.id] : undefined}
                      /* A linha do setor DESTE card, entre as que a função
                         devolveu. `null` quando o setor não tem meta nenhuma —
                         e aí o card não desenha rosca. */
                      metas={resumoDoSetor(resumoDeMetas, info.rotulo)}
                      podeAvaliar={podeAvaliarSetor(info.rotulo)}
                      onVer={() => info.squad && setVendoSquad(info.squad)}
                      onAvaliar={() => info.squad && setAvaliandoSquad(info.squad)}
                      onEditar={() => info.squad && abrirEdicaoSquad(info.squad)}
                      onCriar={() => abrirNovaSquad(info.rotulo)}
                    />
                  ))}
                </div>
              )}
            </>
          )}
          <p className="priv-note">
            Cada squad reúne, por padrão, todo o seu setor no Cadastro e se atualiza sozinha;
            quando o RH escolhe os integrantes, vale a lista escolhida.{' '}
            {ehRh
              ? 'A gestão das squads é restrita ao RH.'
              : 'A criação e a edição das squads são feitas pelo RH.'}
          </p>
        </Block>
      )}

      {/* Modal nova/editar trilha de onboarding (RH) */}
      <Modal
        open={modalTrilhaAberto}
        title={editandoTrilhaId == null ? 'Nova trilha de onboarding' : 'Editar trilha de onboarding'}
        subtitle="Monte as seções na ordem em que devem aparecer; salvar substitui todas as seções da trilha."
        onClose={() => setModalTrilhaAberto(false)}
      >
        <div className="grid">
          <Field label="Nome" required htmlFor="trilhaNome">
            <input
              id="trilhaNome"
              type="text"
              placeholder="Ex.: Onboarding Comercial"
              value={trilhaForm.nome}
              onChange={(e) => setTrilhaCampo('nome', e.target.value)}
            />
          </Field>
          <Field label="Setor" htmlFor="trilhaSetor" hint="· filtra a equipe das seções Time (vazio = todos)">
            <input
              id="trilhaSetor"
              type="text"
              placeholder="Ex.: Comercial"
              value={trilhaForm.setor}
              onChange={(e) => setTrilhaCampo('setor', e.target.value)}
            />
          </Field>
        </div>

        <div className="onb-build">
          <div className="onb-build-bar">
            <b>Seções da trilha</b>
            <SmallButton tone="approve" onClick={adicionarSecao}>
              + Adicionar seção
            </SmallButton>
          </div>
          {secoesForm.length === 0 && (
            <p className="cult-empty">Nenhuma seção. Use “Adicionar seção” para começar.</p>
          )}
          {secoesForm.map((s, i) => (
            <div key={i} className="onb-build-row">
              <div className="onb-build-head">
                <span className="onb-build-num">{i + 1}</span>
                <select
                  aria-label={`Tipo da seção ${i + 1}`}
                  value={s.tipo}
                  onChange={(e) => setSecaoCampo(i, 'tipo', e.target.value as TipoSecao)}
                >
                  {(Object.keys(TIPO_SECAO_LABEL) as TipoSecao[]).map((tipo) => (
                    <option key={tipo} value={tipo}>
                      {TIPO_SECAO_LABEL[tipo]}
                    </option>
                  ))}
                </select>
                <span className="sp" />
                <SmallButton tone="approve" disabled={i === 0} onClick={() => moverSecao(i, -1)}>
                  ↑ Sobe
                </SmallButton>
                <SmallButton
                  tone="approve"
                  disabled={i === secoesForm.length - 1}
                  onClick={() => moverSecao(i, 1)}
                >
                  ↓ Desce
                </SmallButton>
                <SmallButton tone="reject" onClick={() => removerSecao(i)}>
                  Remover
                </SmallButton>
              </div>
              <input
                type="text"
                aria-label={`Título da seção ${i + 1}`}
                placeholder={s.tipo === 'time' ? 'Título (opcional) — ex.: Nosso time' : 'Título da seção'}
                value={s.titulo}
                onChange={(e) => setSecaoCampo(i, 'titulo', e.target.value)}
              />
              {s.tipo !== 'time' && (
                <textarea
                  aria-label={`Texto da seção ${i + 1}`}
                  rows={s.tipo === 'lista' ? 5 : 3}
                  placeholder={
                    s.tipo === 'lista'
                      ? 'Um item por linha…'
                      : s.tipo === 'capa'
                        ? 'Subtítulo da capa…'
                        : 'Texto da seção (quebras de linha viram parágrafos)…'
                  }
                  value={s.texto}
                  onChange={(e) => setSecaoCampo(i, 'texto', e.target.value)}
                />
              )}
              {s.tipo === 'time' && (
                <p className="priv-note" style={{ margin: 0 }}>
                  Os cards da equipe são montados automaticamente a partir do Cadastro
                  {trilhaForm.setor.trim() ? ` (setor “${trilhaForm.setor.trim()}”)` : ' (todos os setores)'}.
                </p>
              )}
            </div>
          ))}
        </div>

        {erroTrilhaForm && (
          <p className="login-err" style={{ marginTop: 12 }}>
            {erroTrilhaForm}
          </p>
        )}
        <div style={{ marginTop: 16, display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
          <Button variant="sec" onClick={() => setModalTrilhaAberto(false)}>
            Cancelar
          </Button>
          <Button variant="pri" disabled={salvandoTrilha} onClick={() => void salvarTrilha()}>
            {salvandoTrilha ? 'Salvando…' : editandoTrilhaId == null ? 'Criar trilha' : 'Salvar alterações'}
          </Button>
        </div>
      </Modal>

      {/* Modal nova/editar squad (RH) */}
      <Modal
        open={modalSquadAberto}
        title={editandoSquadId == null ? 'Nova squad' : 'Editar squad'}
        subtitle="Identidade do time e quem faz parte dela — por padrão, todo o setor informado, pelo Cadastro."
        onClose={() => setModalSquadAberto(false)}
      >
        <div className="grid">
          <Field label="Setor" required htmlFor="squadSetor" hint="· liga a squad ao setor do Cadastro">
            <input
              id="squadSetor"
              type="text"
              placeholder="Ex.: Comercial"
              value={squadForm.setor}
              onChange={(e) => setSquadCampo('setor', e.target.value)}
            />
          </Field>
          <Field label="Nome" required htmlFor="squadNome">
            <input
              id="squadNome"
              type="text"
              placeholder="Ex.: Squad Falcões"
              value={squadForm.nome}
              onChange={(e) => setSquadCampo('nome', e.target.value)}
            />
          </Field>
          <Field label="Slogan" htmlFor="squadSlogan">
            <input
              id="squadSlogan"
              type="text"
              placeholder="Ex.: Voamos mais alto"
              value={squadForm.slogan}
              onChange={(e) => setSquadCampo('slogan', e.target.value)}
            />
          </Field>
          <Field label="Cor" htmlFor="squadCor" hint="· acento do card da squad">
            <input
              id="squadCor"
              type="color"
              value={squadForm.cor || '#26356e'}
              onChange={(e) => setSquadCampo('cor', e.target.value)}
            />
          </Field>
          {/* Uma PESSOA, e não um nome digitado (0098): quem for escolhido aqui
              passa a ver o time da squad em PDI, Feedback, testes e diárias.
              Texto livre não serve de credencial — um nome escrito diferente
              decidiria quem lê o PDI de quem. */}
          <Field label="Líder" htmlFor="squadLider" hint="vê o time da squad em PDI, Feedback e diárias">
            <select
              id="squadLider"
              value={squadForm.lider_id}
              onChange={(e) => {
                const escolhido = (pessoas ?? []).find((p) => p.id === e.target.value)
                // Trocar de pessoa troca o nome; tirar a pessoa tira o nome junto.
                setSquadForm((f) => ({
                  ...f,
                  lider_id: e.target.value,
                  lider: e.target.value === '' ? '' : (escolhido?.nome ?? f.lider),
                }))
              }}
            >
              <option value="">
                {squadForm.lider_id === '' && squadForm.lider.trim() !== ''
                  ? `${squadForm.lider.trim()} (escolha a pessoa na lista)`
                  : '— Sem líder —'}
              </option>
              {(pessoas ?? []).map((p) => (
                <option key={p.id} value={p.id}>
                  {rotuloDoColaborador(p)}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Vice" htmlFor="squadVice">
            <input
              id="squadVice"
              type="text"
              placeholder="Nome do vice"
              value={squadForm.vice}
              onChange={(e) => setSquadCampo('vice', e.target.value)}
            />
          </Field>
        </div>
        <CampoIntegrantes
          // O Modal mantém os filhos montados fechado: sem a `key`, a busca
          // digitada numa squad reapareceria ao abrir a próxima.
          key={modalSquadAberto ? (editandoSquadId ?? 'nova') : 'fechado'}
          setor={squadForm.setor}
          pessoas={pessoas}
          erro={erroDosIntegrantes}
          valor={integrantesForm}
          onChange={(valor) => {
            setIntegrantesForm(valor)
            setIntegrantesMexidos(true)
          }}
          emOutraSquad={emOutraSquad}
        />
        <div className="f full" style={{ marginTop: 16 }}>
          <label htmlFor="squadMissao">Missão</label>
          <textarea
            id="squadMissao"
            rows={2}
            placeholder="Missão da squad…"
            value={squadForm.missao}
            onChange={(e) => setSquadCampo('missao', e.target.value)}
          />
        </div>
        <div className="f full" style={{ marginTop: 12 }}>
          <label htmlFor="squadValores">Valores</label>
          <textarea
            id="squadValores"
            rows={2}
            placeholder="Valores da squad…"
            value={squadForm.valores}
            onChange={(e) => setSquadCampo('valores', e.target.value)}
          />
        </div>
        <div className="f full" style={{ marginTop: 12 }}>
          <label htmlFor="squadPostura">Postura</label>
          <textarea
            id="squadPostura"
            rows={2}
            placeholder="Postura da squad…"
            value={squadForm.postura}
            onChange={(e) => setSquadCampo('postura', e.target.value)}
          />
        </div>
        <div className="f full" style={{ marginTop: 12 }}>
          <label htmlFor="squadDna">DNA</label>
          <textarea
            id="squadDna"
            rows={2}
            placeholder="DNA da squad…"
            value={squadForm.dna}
            onChange={(e) => setSquadCampo('dna', e.target.value)}
          />
        </div>
        <div className="f full" style={{ marginTop: 12 }}>
          <label htmlFor="squadGrito">Grito de guerra</label>
          <textarea
            id="squadGrito"
            rows={2}
            placeholder="Grito de guerra da squad…"
            value={squadForm.grito}
            onChange={(e) => setSquadCampo('grito', e.target.value)}
          />
        </div>
        <CampoBandeira
          squad={squadEmEdicao}
          arquivo={bandeiraArquivo}
          onArquivo={setBandeiraArquivo}
          onRemovida={async () => {
            await recarregarSquads()
            avisar('Bandeira removida.')
          }}
          onErro={setErroSquadForm}
        />

        {erroSquadForm && (
          <p className="login-err" style={{ marginTop: 12 }}>
            {erroSquadForm}
          </p>
        )}
        <div style={{ marginTop: 16, display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 10 }}>
          {squadEmEdicao != null && (
            <SmallButton
              tone="reject"
              disabled={agindoSquad}
              style={{ marginRight: 'auto' }}
              onClick={() => void removerSquad(squadEmEdicao)}
            >
              Remover squad
            </SmallButton>
          )}
          <Button variant="sec" onClick={() => setModalSquadAberto(false)}>
            Cancelar
          </Button>
          <Button variant="pri" disabled={salvandoSquad} onClick={() => void salvarSquad()}>
            {salvandoSquad ? 'Salvando…' : editandoSquadId == null ? 'Criar squad' : 'Salvar alterações'}
          </Button>
        </div>
      </Modal>

      {avaliandoSquad != null && (
        <ModalAvaliacaoSquad
          squad={avaliandoSquad}
          avaliacao={avaliacoes[avaliandoSquad.id]}
          onFechar={() => setAvaliandoSquad(null)}
          onSalvo={async (mensagem) => {
            setAvaliandoSquad(null)
            avisar(mensagem)
            await recarregarSquads()
          }}
        />
      )}

      {vendoSquad != null && (
        <ModalVerSquad
          squad={vendoSquad}
          membros={integrantesDaSquad(vendoSquad, pessoas ?? [], escolhidos.get(vendoSquad.id))}
          onFechar={() => setVendoSquad(null)}
        />
      )}

      <Toast show={toastMsg !== ''}>{toastMsg}</Toast>
    </div>
  )
}

/* ───────────────── Visualizador de documento institucional ────────────────── */

/**
 * Aba dedicada de UM documento institucional (slot fixo da migration 0015):
 * barra com o título + Abrir em nova aba/Baixar, visualizador embutido
 * (iframe com signed URL de 300s) e, para o RH, Enviar/Substituir PDF
 * (PUT multipart no slot — os slots não são criados nem removidos aqui).
 */
function DocumentoViewer({
  label,
  doc,
  carregando,
  ehRh,
  avisar,
  onEnviado,
}: {
  label: string
  doc: Documento | undefined
  carregando: boolean
  ehRh: boolean
  avisar: (msg: string) => void
  onEnviado: () => Promise<void>
}) {
  const [url, setUrl] = useState<string | null>(null)
  const [carregandoUrl, setCarregandoUrl] = useState(false)
  const [erro, setErro] = useState('')
  const [enviando, setEnviando] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  const temArquivo = doc?.arquivo_path != null

  /**
   * Carrega o PDF para exibição.
   *
   * A signed URL é usada para BUSCAR os bytes e depois descartada: o que vai
   * para o `src` do iframe é um blob local (`blob:`), que só vale nesta aba e
   * não é um endereço que se copie e mande para alguém. Antes, a URL assinada
   * ficava no DOM — bastava inspecionar o iframe para ter um link do arquivo.
   */
  useEffect(() => {
    let ativo = true
    let blobUrl: string | null = null
    setUrl(null)
    setErro('')
    if (doc == null || doc.arquivo_path == null) return
    setCarregandoUrl(true)
    apiFetch<{ url: string }>(`/api/cultura/documentos/${doc.id}/arquivo`)
      .then(async ({ url: assinada }) => {
        const resposta = await fetch(assinada)
        if (!resposta.ok) throw new Error(`Falha ao carregar o arquivo (${resposta.status}).`)
        const blob = await resposta.blob()
        if (!ativo) return
        blobUrl = URL.createObjectURL(blob)
        // `#toolbar=0&navpanes=0`: esconde a barra do leitor nativo, onde ficam
        // os botões de baixar e imprimir.
        setUrl(`${blobUrl}#toolbar=0&navpanes=0`)
      })
      .catch((e: unknown) => {
        if (ativo) setErro(e instanceof Error ? e.message : 'Não foi possível carregar o documento.')
      })
      .finally(() => {
        if (ativo) setCarregandoUrl(false)
      })
    return () => {
      ativo = false
      if (blobUrl != null) URL.revokeObjectURL(blobUrl)
    }
  }, [doc?.id, doc?.arquivo_path])

  async function enviarPdf(file: File) {
    if (doc == null) return
    setErro('')
    setEnviando(true)
    try {
      // Multipart via FormData: o apiFetch NÃO define Content-Type nesse caso —
      // o browser define o boundary sozinho.
      const formData = new FormData()
      formData.append('arquivo', file)
      await apiFetch(`/api/cultura/documentos/${doc.id}`, { method: 'PUT', body: formData })
      avisar(temArquivo ? 'PDF substituído.' : 'PDF enviado.')
      await onEnviado()
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível enviar o PDF.')
    } finally {
      setEnviando(false)
      if (inputRef.current) inputRef.current.value = ''
    }
  }

  return (
    <Block
      number={<FileText size={15} />}
      title={doc?.titulo ?? label}
      subtitle={temArquivo ? (doc?.arquivo_nome ?? 'Documento institucional') : 'Documento institucional'}
      headerRight={
        <div className="act">
          {ehRh && doc != null && (
            <>
              <input
                ref={inputRef}
                type="file"
                accept="application/pdf"
                style={{ display: 'none' }}
                aria-label={`Enviar PDF de ${doc.titulo}`}
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  if (file) void enviarPdf(file)
                }}
              />
              <Button variant="pri" disabled={enviando} onClick={() => inputRef.current?.click()}>
                {enviando ? 'Enviando…' : temArquivo ? 'Substituir PDF' : 'Enviar PDF'}
              </Button>
            </>
          )}
          {!ehRh && <Tag>Leitura</Tag>}
        </div>
      }
    >
      {erro && (
        <p className="login-err" style={{ marginBottom: 12 }}>
          {erro}
        </p>
      )}
      {/* O que vem é um PDF numa moldura de altura fixa — o esqueleto tem a
          altura dela, senão o card cresce de 40px para meia tela de uma vez. */}
      {carregando && (
        <EsqueletoDePilha quantidade={1} altura={420} rotulo="Carregando o documento…" />
      )}
      {!carregando && doc == null && (
        <p className="cult-empty">
          Documento não configurado. Aplique a migration 0015 (seed dos documentos institucionais).
        </p>
      )}
      {doc != null && !temArquivo && (
        <p className="cult-empty">
          Documento ainda não enviado.{ehRh ? ' Use “Enviar PDF” para publicá-lo.' : ''}
        </p>
      )}
      {temArquivo && carregandoUrl && (
        <EsqueletoDePilha quantidade={1} altura={420} rotulo="Carregando a visualização…" />
      )}
      {temArquivo && url != null && (
        <iframe className="docv-frame" src={url} title={doc?.titulo ?? label} />
      )}
      <p className="priv-note">
        Documento para leitura no portal: fica em bucket privado e é carregado por um link
        assinado de curta duração, que não é exibido nem fica disponível para cópia. Não há
        download nem impressão pela tela.{' '}
        {ehRh ? 'O envio e a substituição do PDF são restritos ao RH.' : 'O envio do PDF é feito pelo RH.'}
      </p>
    </Block>
  )
}

/**
 * Campo da bandeira: miniatura do que está no ar, botão para anexar e botão
 * para remover.
 *
 * Antes era um <input type="file"> solto — dava para TROCAR a bandeira, nunca
 * remover, e não se via qual imagem estava valendo sem fechar o modal.
 */
function CampoBandeira({
  squad,
  arquivo,
  onArquivo,
  onRemovida,
  onErro,
}: {
  squad: Squad | null
  arquivo: File | null
  onArquivo: (f: File | null) => void
  onRemovida: () => Promise<void>
  onErro: (msg: string) => void
}) {
  const [atual, setAtual] = useState<string | null>(null)
  const [removendo, setRemovendo] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  // Miniatura da bandeira já publicada (signed URL de 300s).
  useEffect(() => {
    let ativo = true
    setAtual(null)
    if (squad?.bandeira_path == null) return
    apiFetch<{ url: string }>(`/api/cultura/squads/${squad.id}/bandeira`)
      .then(({ url }) => {
        if (ativo) setAtual(url)
      })
      .catch(() => {
        /* sem miniatura: o cartão cai no gradiente da cor */
      })
    return () => {
      ativo = false
    }
  }, [squad?.id, squad?.bandeira_path])

  // Prévia do arquivo ESCOLHIDO agora, antes de salvar.
  const previa = useMemo(() => (arquivo ? URL.createObjectURL(arquivo) : null), [arquivo])
  useEffect(() => {
    return () => {
      if (previa != null) URL.revokeObjectURL(previa)
    }
  }, [previa])

  const mostrada = previa ?? atual
  const temPublicada = squad?.bandeira_path != null

  async function remover() {
    if (squad == null) return
    if (!window.confirm('Remover a bandeira desta squad? O cartão volta a usar a cor.')) return
    setRemovendo(true)
    try {
      await apiFetch(`/api/cultura/squads/${squad.id}/bandeira`, { method: 'DELETE' })
      setAtual(null)
      onArquivo(null)
      if (inputRef.current) inputRef.current.value = ''
      await onRemovida()
    } catch (e) {
      onErro(e instanceof Error ? e.message : 'Não foi possível remover a bandeira.')
    } finally {
      setRemovendo(false)
    }
  }

  return (
    <div className="f full" style={{ marginTop: 12 }}>
      <label htmlFor="squadBandeira">
        Bandeira
        <span className="hint">· imagem, até 5 MB</span>
      </label>
      <div className="squad-bandeira">
        {mostrada != null ? (
          <img className="squad-bandeira-mini" src={mostrada} alt="Prévia da bandeira da squad" />
        ) : (
          <div className="squad-bandeira-mini vazia">
            <ImageIcon size={18} />
          </div>
        )}
        <div className="squad-bandeira-acoes">
          <input
            ref={inputRef}
            id="squadBandeira"
            type="file"
            accept="image/*"
            style={{ display: 'none' }}
            onChange={(e) => onArquivo(e.target.files?.[0] ?? null)}
          />
          <Button variant="sec" onClick={() => inputRef.current?.click()}>
            {mostrada != null ? 'Trocar imagem' : 'Anexar imagem'}
          </Button>
          {arquivo != null && (
            <Button
              variant="ghost"
              onClick={() => {
                onArquivo(null)
                if (inputRef.current) inputRef.current.value = ''
              }}
            >
              Descartar escolha
            </Button>
          )}
          {temPublicada && arquivo == null && (
            <Button variant="ghost" disabled={removendo} onClick={() => void remover()}>
              {removendo ? 'Removendo…' : 'Remover'}
            </Button>
          )}
          <span className="squad-bandeira-nota">
            {arquivo != null
              ? `${arquivo.name} — será enviada ao salvar`
              : temPublicada
                ? 'Bandeira publicada'
                : 'Sem bandeira: o cartão usa a cor da squad'}
          </span>
        </div>
      </div>
    </div>
  )
}

/**
 * O projeto de squads, expansível. O PDF pede que "ao clicar em projeto deve
 * abrir toda a orientação de como o projeto será".
 *
 * É um <button aria-expanded> e não um <div> com listener: não existia nenhum
 * acordeão no projeto para copiar, e o cabeçalho precisa funcionar no teclado e
 * anunciar o estado para quem usa leitor de tela.
 */
function ProjetoDeSquads() {
  const [aberto, setAberto] = useState(false)

  return (
    <>
      <button
        type="button"
        className="squad-intro"
        aria-expanded={aberto}
        aria-controls="projeto-squads"
        onClick={() => setAberto((v) => !v)}
      >
        <span className="squad-intro-ic">
          <Flag size={18} />
        </span>
        <div>
          <h3>Projeto de Squads por Setor</h3>
          <p>
            Cada setor vira uma squad, com identidade, bandeira e avaliação mensal.{' '}
            {aberto ? 'Toque para fechar.' : 'Toque para ler o projeto completo.'}
          </p>
        </div>
        <ChevronRight className="chev" size={20} />
      </button>
      {aberto && (
        <div className="squad-proj-body" id="projeto-squads">
          <div className="squad-proj-grid">
            {PROJETO_SQUADS.map((secao) => (
              <div key={secao.numero} className="squad-proj-sec">
                <h4>
                  {secao.numero} · {secao.titulo}
                </h4>
                {secao.paragrafos?.map((texto) => (
                  <p key={texto}>{texto}</p>
                ))}
                {secao.itens != null && (
                  <ul>
                    {secao.itens.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </>
  )
}

/* ───────────────────── Seções da trilha de onboarding ─────────────────────── */

/** Linhas não vazias do texto (itens da lista / parágrafos). */
function linhasDe(texto: string | null): string[] {
  return (texto ?? '')
    .split('\n')
    .map((linha) => linha.trim())
    .filter((linha) => linha !== '')
}

/** Renderiza UMA seção da trilha conforme o `tipo` (capa/texto/lista/time). */
function SecaoView({ secao, setor }: { secao: Secao; setor: string | null }) {
  if (secao.tipo === 'capa') {
    return (
      <section className="onb-capa">
        {secao.titulo && <h2>{secao.titulo}</h2>}
        {secao.texto && <p>{secao.texto}</p>}
      </section>
    )
  }
  if (secao.tipo === 'time') {
    return (
      <section className="onb-sec">
        <h3>
          <Users size={15} /> {secao.titulo ?? 'Nosso time'}
        </h3>
        <EquipeCards setor={setor} />
      </section>
    )
  }
  return (
    <section className="onb-sec">
      {secao.titulo && <h3>{secao.titulo}</h3>}
      {secao.tipo === 'lista' ? (
        <ul className="onb-list">
          {linhasDe(secao.texto).map((item, i) => (
            <li key={i}>{item}</li>
          ))}
        </ul>
      ) : (
        linhasDe(secao.texto).map((paragrafo, i) => <p key={i}>{paragrafo}</p>)
      )}
    </section>
  )
}

/* ──────────────── Avaliação mensal da squad (modal) ───────────────────────── */

/**
 * Os nove indicadores de 0 a 10, a média ao vivo e os três campos de texto.
 * A média é recalculada aqui e NÃO é enviada: quem a calcula na leitura é o
 * mesmo `mediaDaAvaliacao` do card, a partir das notas. Mandar a média junto
 * criaria uma segunda versão da mesma verdade.
 */
function ModalAvaliacaoSquad({
  squad,
  avaliacao,
  onFechar,
  onSalvo,
}: {
  squad: Squad
  avaliacao: AvaliacaoSquad | undefined
  onFechar: () => void
  onSalvo: (mensagem: string) => Promise<void>
}) {
  const [notas, setNotas] = useState<number[]>(
    avaliacao?.notas ?? INDICADORES_SQUAD.map(() => 0),
  )
  const [destaque, setDestaque] = useState(avaliacao?.destaque ?? '')
  const [conquistas, setConquistas] = useState(avaliacao?.conquistas ?? '')
  const [dificuldades, setDificuldades] = useState(avaliacao?.dificuldades ?? '')
  const [erro, setErro] = useState('')
  const [salvando, setSalvando] = useState(false)

  const media = mediaDaAvaliacao(notas)

  async function salvar() {
    setErro('')
    setSalvando(true)
    try {
      await apiFetch(`/api/cultura/squads/${squad.id}/avaliacao`, {
        method: 'PUT',
        body: JSON.stringify({
          notas,
          destaque: destaque.trim() || null,
          conquistas: conquistas.trim() || null,
          dificuldades: dificuldades.trim() || null,
        }),
      })
      await onSalvo(`Avaliação de ${squad.nome} salva.`)
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível salvar a avaliação.')
    } finally {
      setSalvando(false)
    }
  }

  return (
    <Modal
      open
      title="Avaliação mensal da Squad"
      subtitle={`${squad.nome} · ${squad.setor} · ${mesPorExtenso(new Date())}`}
      onClose={onFechar}
    >
      <p className="sqd-aval-note">
        Prazo até {formatarData(prazoDaAvaliacao(new Date()))} — o último dia útil do mês.
      </p>

      <h4 style={{ margin: '16px 0 8px' }}>Indicadores da squad (0 a 10)</h4>
      {INDICADORES_SQUAD.map((rotulo, i) => (
        <div key={rotulo} className="sqd-aval-ind">
          <span>{rotulo}</span>
          <input
            type="range"
            min={0}
            max={10}
            step={1}
            value={notas[i]}
            aria-label={rotulo}
            onChange={(e) => {
              const copia = [...notas]
              copia[i] = Number(e.target.value)
              setNotas(copia)
            }}
          />
          <b>{notas[i]}</b>
        </div>
      ))}

      <div className="sqd-aval-media">
        Média da squad no mês: <b>{media != null ? media.toFixed(1).replace('.', ',') : '—'}</b>
      </div>

      <div className="f full" style={{ marginTop: 14 }}>
        <label>Destaque da squad no mês</label>
        <input
          type="text"
          placeholder="Quem ou o que se destacou"
          value={destaque}
          onChange={(e) => setDestaque(e.target.value)}
        />
      </div>
      <div className="f full" style={{ marginTop: 12 }}>
        <label>Principais conquistas</label>
        <textarea
          rows={3}
          placeholder="O que a squad entregou e evoluiu no mês"
          value={conquistas}
          onChange={(e) => setConquistas(e.target.value)}
        />
      </div>
      <div className="f full" style={{ marginTop: 12 }}>
        <label>Dificuldades e melhorias</label>
        <textarea
          rows={3}
          placeholder="Gargalos, aprendizados e próximos passos"
          value={dificuldades}
          onChange={(e) => setDificuldades(e.target.value)}
        />
      </div>

      {erro && <p className="login-err">{erro}</p>}

      <div style={{ marginTop: 16, display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
        <Button variant="sec" onClick={onFechar}>
          Cancelar
        </Button>
        <Button variant="pri" disabled={salvando} onClick={() => void salvar()}>
          {salvando ? 'Salvando…' : 'Salvar avaliação'}
        </Button>
      </div>
    </Modal>
  )
}

/* ──────────────────────────── Card de squad ───────────────────────────────── */

/** Escurece um hex #rrggbb (−45 por canal) para o gradiente da capa, como no protótipo. */
function corSombra(hex: string): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex)
  if (!m) return '#26356e'
  const n = parseInt(m[1], 16)
  const escura = (canal: number) => Math.max(0, canal - 45)
  return `rgb(${escura((n >> 16) & 255)}, ${escura((n >> 8) & 255)}, ${escura(n & 255)})`
}

/** Cinza da capa do setor SEM squad definida (mesmo fallback do protótipo). */
const COR_SETOR_INDEFINIDO = '#5b5f6b'

/**
 * Card de UM setor no grid de squads, fiel ao protótipo (.sqd-card):
 * capa = bandeira (signed URL) ou gradiente da `cor`, com o setor (uppercase)
 * e o nome da squad sobrepostos no rodapé; abaixo, slogan/grito em itálico e
 * as linhas Líder/Integrantes. Setor sem squad vira o card "squad a definir".
 * A identidade completa (missão, valores, postura, DNA) fica no Modal do RH.
 */
function SquadCard({
  setor,
  squad,
  integrantes,
  ehRh,
  avaliacao,
  metas,
  podeAvaliar,
  onVer,
  onAvaliar,
  onEditar,
  onCriar,
}: {
  setor: string
  squad: Squad | undefined
  integrantes: number
  ehRh: boolean
  avaliacao: AvaliacaoSquad | undefined
  /** A composição das metas do setor, ou `null` quando ele não tem meta. */
  metas: ResumoMetasSetor | null
  podeAvaliar: boolean
  onVer: () => void
  onAvaliar: () => void
  onEditar: () => void
  onCriar: () => void
}) {
  const media = mediaDaAvaliacao(avaliacao?.notas)
  const [bandeiraUrl, setBandeiraUrl] = useState<string | null>(null)

  // Bandeira: signed URL de 300s gerada pelo backend (bucket privado).
  useEffect(() => {
    let ativo = true
    setBandeiraUrl(null)
    if (squad?.bandeira_path) {
      apiFetch<{ url: string }>(`/api/cultura/squads/${squad.id}/bandeira`)
        .then(({ url }) => {
          if (ativo) setBandeiraUrl(url)
        })
        .catch(() => {
          /* sem bandeira: fica o gradiente da cor */
        })
    }
    return () => {
      ativo = false
    }
  }, [squad?.id, squad?.bandeira_path])

  const cor =
    squad != null && /^#[0-9a-f]{6}$/i.test(squad.cor?.trim() ?? '')
      ? (squad.cor as string).trim()
      : squad != null
        ? '#26356e'
        : COR_SETOR_INDEFINIDO
  const capa: CSSProperties =
    bandeiraUrl != null
      ? { backgroundImage: `url('${bandeiraUrl}')` }
      : { background: `linear-gradient(135deg, ${cor}, ${corSombra(cor)})` }
  const lema = squad?.slogan?.trim() || squad?.grito?.trim() || ''

  return (
    <section className="squad-card">
      <div className={`squad-flag ${squad == null ? 'empty' : ''}`.trim()} style={capa}>
        {squad != null ? (
          <>
            <div className="setor">{setor}</div>
            <div className="nome">{squad.nome}</div>
          </>
        ) : (
          <div className="indef">{setor} · squad a definir</div>
        )}
      </div>
      <div className="squad-body">
        {lema !== '' && <div className="squad-grito">{lema}</div>}
        <div className="squad-meta">
          <div className="r">
            <span>Líder</span>
            <b>{squad?.lider?.trim() || '—'}</b>
          </div>
          <div className="r">
            <span>Integrantes</span>
            <b>{integrantes}</b>
          </div>
          <div className="r">
            <span>Média do mês</span>
            <b>
              {media != null ? media.toFixed(1).replace('.', ',') : '—'}
              {media == null && <small> não avaliada</small>}
            </b>
          </div>
        </div>

        {/*
          A ROSCA DAS METAS DO SETOR, no próprio card (0114).
          Ela já existia no modal "Ver squad", atrás de um clique — e atrás de
          duas condições que a faziam não existir na prática: só havia gráfico se
          o RH tivesse fechado alguma folha, e só para setor com 5+ metas. As
          duas saíram na 0114, e aqui ela fica à vista na grade.

          DEPOIS do `squad-meta` e ANTES dos botões, de propósito: o bloco de
          cima responde "quem é esta squad" (líder, integrantes, nota) e a rosca
          responde "como ela está indo". Invertido, o gráfico separaria o nome da
          squad dos dados dela.

          `metas` nulo — setor sem meta nenhuma — não rende nada: nem moldura,
          nem anel vazio. Mesma régua da composição da NF.
        */}
        {metas != null && <RoscaDeMetas resumo={metas} compacto />}
      </div>
      <div className="squad-acts">
        {/* Ver squad é de TODO MUNDO: o projeto de squads existe para as áreas
            se conhecerem. Avaliar é do líder do setor (ou do RH), e lançar a
            identidade é só do RH. */}
        {/* As variantes são as do original: `sec` para ver, `pri` para a ação do
            mês, `ghost` para a edição do RH. */}
        {squad != null && (
          <Button variant="sec" onClick={onVer}>
            Ver squad
          </Button>
        )}
        {squad != null && podeAvaliar && (
          <Button variant="pri" onClick={onAvaliar}>
            {avaliacao ? 'Rever avaliação' : 'Avaliação'}
          </Button>
        )}
        {ehRh &&
          (squad != null ? (
            <Button variant="ghost" onClick={onEditar}>
              Lançar informações
            </Button>
          ) : (
            <Button variant="pri" onClick={onCriar}>
              Criar squad
            </Button>
          ))}
      </div>
    </section>
  )
}

/* ──────────────────────────── Organograma ───────────────────────────────── */

/**
 * O desenho do original: CEO no topo, três colunas e um cartão por área, com a
 * cor da área no cabeçalho e o líder destacado.
 *
 * A coluna do CRO é a larga (`oc-col-wide`) e recebe as áreas em duas colunas:
 * empilhá-las deixaria a página com um metro de altura e duas colunas vazias
 * ao lado.
 *
 * Área cujo setor não está no mapa de C-level NÃO é desenhada — o original
 * também não a desenhava. `montarOrganograma` continua devolvendo essas áreas
 * em `avulsas`, e há teste garantindo que ninguém é descartado do modelo; o que
 * esta tela decide é só não desenhá-las.
 */
function Organograma({ pessoas }: { pessoas: PessoaOrganograma[] }) {
  const org = useMemo(() => montarOrganograma(pessoas), [pessoas])
  const total = useMemo(() => totalDePessoas(org), [org])

  return (
    <div className="oc-wrap">
      <div className="oc-cabeca">
        <div className="oc-total">
          <b>{total}</b>
          <span>{total === 1 ? 'colaborador' : 'colaboradores'}</span>
        </div>
        {org.ceo != null && (
          <>
            <div className="oc-ceo">
              <div className="oc-r">CEO</div>
              <div className="oc-n">{org.ceo.nome ?? 'Sem nome'}</div>
            </div>
            <div className="oc-trunk" />
          </>
        )}
      </div>

      <div className="oc-cols">
        {org.colunas.map((coluna) => (
          <div
            key={coluna.chave}
            className={coluna.chave === 'cro' ? 'oc-col oc-col-wide' : 'oc-col'}
          >
            <div className="oc-cl">
              <div className="oc-r">{coluna.rotulo}</div>
              <div className="oc-n">{coluna.nome}</div>
            </div>
            <div className={coluna.chave === 'cro' ? 'oc-grid2' : undefined}>
              {coluna.areas.map((area) => (
                <OrgArea key={area.setor} area={area} />
              ))}
            </div>
          </div>
        ))}
      </div>

    </div>
  )
}

function OrgArea({ area }: { area: AreaOrganograma }) {
  return (
    <div className="oc-area">
      <div className="oc-area-h" style={{ background: area.cor }}>
        {area.setor} <b>{area.total}</b>
      </div>
      {area.lider != null && (
        <div className="oc-lead">
          <b>{area.lider.nome ?? 'Sem nome'}</b>
          <span>{area.lider.cargo ?? ''}</span>
        </div>
      )}
      {area.membros.length > 0 && (
        <div className="oc-mem">
          {area.membros.map((m) => (
            <div key={m.id}>
              {m.nome ?? 'Sem nome'}
              {m.cargo != null && m.cargo !== '' && <span> · {m.cargo}</span>}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
