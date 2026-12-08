import { rhIrrestrito } from '../../_shared/rhIrrestrito.ts'
import { randomUUID } from 'node:crypto'
import { supabaseAdmin } from '../../_shared/supabaseAdmin.ts'
import { BUCKET_FOTOS } from '../../_shared/fotoPerfil.ts'
import { urlDeImagem, urlsDeImagens } from '../../_shared/imagem.ts'
import { AppError } from '../../_shared/errors.ts'
import type { ArquivoUpload } from '../../_shared/multipart.ts'
import type { AuthUser } from '../../_shared/types.ts'

/**
 * Service do módulo Cultura organizacional: documentos institucionais no
 * Storage (tabela genérica `documentos`, segmentada por `categoria`), o
 * organograma DERIVADO de `profiles` (sem tabela própria), as trilhas de
 * onboarding (onboarding_trilhas + onboarding_secoes) e a equipe (recorte
 * público de `profiles` para as seções 'time' do onboarding).
 *
 * ATENÇÃO: o client supabaseAdmin usa a service_role key e IGNORA o RLS.
 * A autorização das rotas de escrita é garantida pelos middlewares
 * (requireAuth + requireRole('rh')); aqui validamos a FORMA dos campos —
 * nunca confie no frontend. O organograma expõe SOMENTE id/nome/cargo/setor
 * e a equipe SOMENTE nome/cargo/setor mais a foto de rosto já assinada (nada
 * de papel, data de contrato, gestor ou outros dados do profile).
 */

/** Erro de domínio com status HTTP — o controller traduz em `{ error }`. */
export class CulturaError extends AppError {
  constructor(status: number, message: string) {
    super(status, message)
    this.name = 'CulturaError'
  }
}

export type CulturaBody = Record<string, unknown>

/** Arquivo de upload (buffer: Uint8Array) — reexporta o tipo compartilhado. */
export type { ArquivoUpload }

const BUCKET_DOCUMENTOS = 'documentos'
const CATEGORIA_PADRAO = 'cultura'
const ARQUIVO_TAMANHO_MAX = 10 * 1024 * 1024 // 10 MB
const SIGNED_URL_SEGUNDOS = 300

interface Documento {
  id: string
  titulo: string
  descricao: string | null
  categoria: string
  arquivo_path: string | null
  arquivo_nome: string | null
  ordem: number
  criado_por: string | null
  created_at: string
}

/**
 * O recorte PÚBLICO de um profile no organograma: nome, cargo e setor.
 *
 * Nada de papel, gestor, data de contrato ou e-mail — a tela é visível a toda a
 * empresa, e o organograma responde "como a empresa se organiza", não "quem tem
 * acesso a quê".
 */
export interface PessoaOrganograma {
  id: string
  nome: string | null
  cargo: string | null
  setor: string | null
}

/** '' e undefined viram null; strings são aparadas. */
function textoOuNull(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const aparado = value.trim()
  return aparado === '' ? null : aparado
}

/** Nome de arquivo seguro para a key do Storage (sem acentos/caracteres especiais). */
function sanitizarNomeArquivo(nome: string): string {
  const limpo = nome
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '') // remove acentos (marcas combinantes do NFD)
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/_{2,}/g, '_')
    .slice(-80) // preserva o fim (extensão)
  return limpo === '' ? 'documento' : limpo
}

/** Valida o arquivo enviado: PDF ou imagem, até 10 MB. */
function validarArquivo(file: ArquivoUpload): void {
  const mimetypeAceito = file.mimetype === 'application/pdf' || file.mimetype.startsWith('image/')
  if (!mimetypeAceito) {
    throw new CulturaError(400, 'Formato de arquivo inválido. Envie PDF ou imagem.')
  }
  if (file.size > ARQUIVO_TAMANHO_MAX) {
    throw new CulturaError(400, 'Arquivo muito grande. O tamanho máximo é 10 MB.')
  }
}

/** Sobe o arquivo no bucket privado e devolve a key gerada. */
async function uploadArquivo(categoria: string, file: ArquivoUpload): Promise<string> {
  const key = `${categoria}/${randomUUID()}-${sanitizarNomeArquivo(file.originalname)}`
  const { error } = await supabaseAdmin.storage
    .from(BUCKET_DOCUMENTOS)
    .upload(key, file.buffer, { contentType: file.mimetype })
  if (error) throw error
  return key
}

/** Campo `ordem` do body ('' e ausência viram undefined; valida inteiro ≥ 0). */
function ordemOuUndefined(value: unknown): number | undefined {
  if (value == null || value === '') return undefined
  const numero = Number(value)
  if (!Number.isInteger(numero) || numero < 0) {
    throw new CulturaError(400, 'Ordem deve ser um número inteiro não negativo.')
  }
  return numero
}

/** Busca o documento ou lança 404. */
async function buscarDocumento(id: string): Promise<Documento> {
  const { data, error } = await supabaseAdmin
    .from('documentos')
    .select('*')
    .eq('id', id)
    .maybeSingle()
  if (error) throw error
  if (!data) throw new CulturaError(404, 'Documento não encontrado.')
  return data as Documento
}

/** POST /api/cultura/documentos (RH, multipart) — sobe o arquivo e insere a linha. */
export async function criarDocumento(
  user: AuthUser,
  body: CulturaBody,
  file: ArquivoUpload | undefined,
): Promise<Documento> {
  const titulo = textoOuNull(body.titulo)
  if (titulo == null) throw new CulturaError(400, 'Informe o título do documento.')
  if (!file) throw new CulturaError(400, 'Anexe o arquivo do documento (campo "arquivo").')
  validarArquivo(file)

  const categoria = textoOuNull(body.categoria) ?? CATEGORIA_PADRAO
  const key = await uploadArquivo(categoria, file)

  const { data, error } = await supabaseAdmin
    .from('documentos')
    .insert({
      titulo,
      descricao: textoOuNull(body.descricao),
      categoria,
      arquivo_path: key,
      arquivo_nome: file.originalname,
      ordem: ordemOuUndefined(body.ordem) ?? 0,
      criado_por: user.id,
    })
    .select('*')
    .single()
  if (error) throw error
  return data as Documento
}

/**
 * PUT /api/cultura/documentos/:id (RH) — edita título/descrição/ordem/categoria;
 * se vier um novo arquivo, sobe o novo e remove o antigo do Storage.
 */
export async function editarDocumento(
  id: string,
  body: CulturaBody,
  file: ArquivoUpload | undefined,
): Promise<Documento> {
  const existente = await buscarDocumento(id)

  const campos: Record<string, unknown> = {}
  if ('titulo' in body) {
    const titulo = textoOuNull(body.titulo)
    if (titulo == null) throw new CulturaError(400, 'Informe o título do documento.')
    campos.titulo = titulo
  }
  if ('descricao' in body) campos.descricao = textoOuNull(body.descricao)
  if ('categoria' in body) {
    campos.categoria = textoOuNull(body.categoria) ?? CATEGORIA_PADRAO
  }
  if ('ordem' in body) {
    const ordem = ordemOuUndefined(body.ordem)
    if (ordem != null) campos.ordem = ordem
  }

  if (file) {
    validarArquivo(file)
    const categoria = (campos.categoria as string | undefined) ?? existente.categoria
    campos.arquivo_path = await uploadArquivo(categoria, file)
    campos.arquivo_nome = file.originalname
  }

  if (Object.keys(campos).length === 0) {
    throw new CulturaError(400, 'Informe ao menos um campo para atualizar.')
  }

  const { data, error } = await supabaseAdmin
    .from('documentos')
    .update(campos)
    .eq('id', id)
    .select('*')
    .single()
  if (error) throw error

  // Troca de arquivo: remove o antigo do Storage só depois do update dar certo.
  if (file && existente.arquivo_path) {
    const { error: erroStorage } = await supabaseAdmin.storage
      .from(BUCKET_DOCUMENTOS)
      .remove([existente.arquivo_path])
    if (erroStorage) throw erroStorage
  }

  return data as Documento
}

/** DELETE /api/cultura/documentos/:id (RH) — apaga o arquivo do Storage e a linha. */
export async function removerDocumento(id: string): Promise<void> {
  const documento = await buscarDocumento(id)

  if (documento.arquivo_path) {
    const { error: erroStorage } = await supabaseAdmin.storage
      .from(BUCKET_DOCUMENTOS)
      .remove([documento.arquivo_path])
    if (erroStorage) throw erroStorage
  }

  const { error } = await supabaseAdmin.from('documentos').delete().eq('id', id)
  if (error) throw error
}

/**
 * GET /api/cultura/documentos/:id/arquivo (todos) — signed URL de 300s.
 * Este endpoint serve os documentos de CULTURA; os das demais categorias
 * pertencem ao cofre do módulo Documentos (restrito ao RH/C-Level). Para quem
 * não é RH/C-Level, um doc do cofre vira 404 aqui — nem revelamos que existe.
 */
export async function arquivoSignedUrl(user: AuthUser, id: string): Promise<{ url: string }> {
  const documento = await buscarDocumento(id)
  const ehRhOuCfo = user.papel === 'rh' || user.papel === 'cfo'
  if (documento.categoria !== CATEGORIA_PADRAO && !ehRhOuCfo) {
    throw new CulturaError(404, 'Documento não encontrado.')
  }
  if (!documento.arquivo_path) {
    throw new CulturaError(404, 'Este documento não tem arquivo anexado.')
  }

  const { data, error } = await supabaseAdmin.storage
    .from(BUCKET_DOCUMENTOS)
    .createSignedUrl(documento.arquivo_path, SIGNED_URL_SEGUNDOS)
  if (error) throw error
  return { url: data.signedUrl }
}

/**
 * GET /api/cultura/organograma (todos) — a lista de pessoas que a tela agrupa.
 *
 * NÃO É MAIS UMA ÁRVORE DE `gestor_id`, e a troca foi deliberada: o organograma
 * do original agrupa por SETOR, com um cartão por área sob três colunas de
 * C-level. São perguntas diferentes — "como a empresa se organiza" contra "quem
 * responde a quem" — e é a primeira que esta tela responde.
 *
 * A árvore por gestor também não sobrevivia ao dado real: 23 das 44 pessoas não
 * têm gestor apontado, então ela desenhava 23 troncos soltos em vez de uma
 * estrutura.
 *
 * O agrupamento fica no frontend (`modules/cultura/organograma.ts`), onde é
 * função pura e testada. Aqui só sai o recorte público, ordenado por nome.
 */
export async function montarOrganograma(): Promise<{ pessoas: PessoaOrganograma[] }> {
  const { data, error } = await supabaseAdmin
    .from('profiles')
    .select('id, nome, cargo, setor')
    .order('nome', { ascending: true })
  if (error) throw error

  /*
   * DESLIGADO NÃO APARECE no organograma. Ativo é quem não tem linha em
   * `desligamentos` — a mesma régua de `aniversarios_visiveis` (0034) e de
   * `a360_pessoas_avaliaveis` (0042).
   *
   * Sem isto, quem saiu continua desenhado como líder da própria área, e a tela
   * que responde "como a empresa se organiza hoje" responde sobre ontem.
   */
  const { data: saidas, error: erroSaidas } = await supabaseAdmin
    .from('desligamentos')
    .select('user_id')
  if (erroSaidas) throw erroSaidas
  const desligados = new Set((saidas ?? []).map((s) => (s as { user_id: string }).user_id))

  const pessoas = ((data ?? []) as PessoaOrganograma[]).filter((p) => !desligados.has(p.id))
  return { pessoas }
}

/* ───────────────────────── Trilhas de onboarding ───────────────────────── */

export const TIPOS_SECAO = ['capa', 'texto', 'lista', 'time'] as const
export type TipoSecao = (typeof TIPOS_SECAO)[number]

interface OnboardingTrilha {
  id: string
  nome: string
  setor: string | null
  ordem: number
  criado_por: string | null
  created_at: string
}

interface OnboardingSecao {
  id: string
  trilha_id: string
  tipo: TipoSecao
  titulo: string | null
  texto: string | null
  ordem: number
}

interface TrilhaComSecoes {
  trilha: OnboardingTrilha
  secoes: OnboardingSecao[]
}

/** Valida e normaliza as seções do body (`secoes: []`); `ordem` segue a posição. */
function extrairSecoes(body: CulturaBody): Omit<OnboardingSecao, 'id' | 'trilha_id'>[] {
  const brutas = body.secoes
  if (brutas == null) return []
  if (!Array.isArray(brutas)) {
    throw new CulturaError(400, 'Formato inválido: secoes deve ser uma lista.')
  }
  return brutas.map((bruta, indice) => {
    const secao = (bruta ?? {}) as CulturaBody
    const tipo = textoOuNull(secao.tipo)
    if (tipo == null || !(TIPOS_SECAO as readonly string[]).includes(tipo)) {
      throw new CulturaError(400, 'Tipo de seção inválido. Use capa, texto, lista ou time.')
    }
    return {
      tipo: tipo as TipoSecao,
      titulo: textoOuNull(secao.titulo),
      texto: textoOuNull(secao.texto),
      ordem: indice,
    }
  })
}

/** Busca a trilha ou lança 404. */
async function buscarTrilha(id: string): Promise<OnboardingTrilha> {
  const { data, error } = await supabaseAdmin
    .from('onboarding_trilhas')
    .select('*')
    .eq('id', id)
    .maybeSingle()
  if (error) throw error
  if (!data) throw new CulturaError(404, 'Trilha de onboarding não encontrada.')
  return data as OnboardingTrilha
}

/** Insere as seções de uma trilha e as devolve (em ordem). */
async function inserirSecoes(
  trilhaId: string,
  secoes: Omit<OnboardingSecao, 'id' | 'trilha_id'>[],
): Promise<OnboardingSecao[]> {
  if (secoes.length === 0) return []
  const { data, error } = await supabaseAdmin
    .from('onboarding_secoes')
    .insert(secoes.map((s) => ({ ...s, trilha_id: trilhaId })))
    .select('*')
    .order('ordem', { ascending: true })
  if (error) throw error
  return (data ?? []) as OnboardingSecao[]
}

/** POST /api/cultura/onboarding/trilhas (RH) — cria a trilha com as seções. */
export async function criarTrilha(user: AuthUser, body: CulturaBody): Promise<TrilhaComSecoes> {
  const nome = textoOuNull(body.nome)
  if (nome == null) throw new CulturaError(400, 'Informe o nome da trilha de onboarding.')
  const secoes = extrairSecoes(body)

  const { data, error } = await supabaseAdmin
    .from('onboarding_trilhas')
    .insert({
      nome,
      setor: textoOuNull(body.setor),
      ordem: ordemOuUndefined(body.ordem) ?? 0,
      criado_por: user.id,
    })
    .select('*')
    .single()
  if (error) throw error
  const trilha = data as OnboardingTrilha

  return { trilha, secoes: await inserirSecoes(trilha.id, secoes) }
}

/**
 * PUT /api/cultura/onboarding/trilhas/:id (RH) — edita nome/setor/ordem e
 * SUBSTITUI as seções (delete + insert, no escopo da trilha). 404 se não existir.
 */
export async function editarTrilha(id: string, body: CulturaBody): Promise<TrilhaComSecoes> {
  await buscarTrilha(id)

  const nome = textoOuNull(body.nome)
  if (nome == null) throw new CulturaError(400, 'Informe o nome da trilha de onboarding.')
  const secoes = extrairSecoes(body)

  const campos: Record<string, unknown> = { nome, setor: textoOuNull(body.setor) }
  const ordem = ordemOuUndefined(body.ordem)
  if (ordem != null) campos.ordem = ordem

  const { data, error } = await supabaseAdmin
    .from('onboarding_trilhas')
    .update(campos)
    .eq('id', id)
    .select('*')
    .single()
  if (error) throw error
  const trilha = data as OnboardingTrilha

  const { error: delError } = await supabaseAdmin
    .from('onboarding_secoes')
    .delete()
    .eq('trilha_id', id)
  if (delError) throw delError

  return { trilha, secoes: await inserirSecoes(id, secoes) }
}

/** DELETE /api/cultura/onboarding/trilhas/:id (RH) — as seções caem em cascata. */
export async function removerTrilha(id: string): Promise<void> {
  await buscarTrilha(id)
  const { error } = await supabaseAdmin.from('onboarding_trilhas').delete().eq('id', id)
  if (error) throw error
}

/* ──────────────────────────────── Squads ───────────────────────────────── */

const BANDEIRA_TAMANHO_MAX = 5 * 1024 * 1024 // 5 MB

interface Squad {
  id: string
  setor: string
  nome: string
  slogan: string | null
  cor: string | null
  missao: string | null
  valores: string | null
  postura: string | null
  dna: string | null
  grito: string | null
  lider: string | null
  /** A PESSOA que lidera (0098) — é ela que decide quem enxerga o time. */
  lider_id: string | null
  vice: string | null
  bandeira_path: string | null
  ordem: number
  criado_por: string | null
  created_at: string
}

/** Campos de texto opcionais da identidade da squad (além de setor/nome/ordem). */
const SQUAD_CAMPOS_OPCIONAIS = [
  'slogan',
  'cor',
  'missao',
  'valores',
  'postura',
  'dna',
  'grito',
  'lider',
  'vice',
] as const

/** Valida a bandeira enviada: imagem, até 5 MB. */
function validarBandeira(file: ArquivoUpload): void {
  if (!file.mimetype.startsWith('image/')) {
    throw new CulturaError(400, 'Formato de arquivo inválido. Envie uma imagem.')
  }
  if (file.size > BANDEIRA_TAMANHO_MAX) {
    throw new CulturaError(400, 'Arquivo muito grande. O tamanho máximo é 5 MB.')
  }
}

/** Busca a squad ou lança 404. */
async function buscarSquad(id: string): Promise<Squad> {
  const { data, error } = await supabaseAdmin
    .from('squads')
    .select('*')
    .eq('id', id)
    .maybeSingle()
  if (error) throw error
  if (!data) throw new CulturaError(404, 'Squad não encontrada.')
  return data as Squad
}

/** 409 se já existir OUTRA squad com o mesmo setor (uma squad por setor). */
async function garantirSetorLivre(setor: string, ignorarId?: string): Promise<void> {
  let query = supabaseAdmin.from('squads').select('id').eq('setor', setor)
  if (ignorarId) query = query.neq('id', ignorarId)
  const { data, error } = await query.maybeSingle()
  if (error) throw error
  if (data) throw new CulturaError(409, 'Já existe uma squad para este setor.')
}

/**
 * Formato de UUID. Sem esta checagem, um texto qualquer na lista viraria erro
 * do Postgres (22P02) — um 500 no lugar de um 400 que o RH consegue ler.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * `integrantes` do corpo, validado na FORMA:
 *   ausente → undefined: não mexe na lista. O frontend só manda quando o RH
 *             mexeu no campo — abrir a squad para trocar o slogan não regrava
 *             quem faz parte dela;
 *   null    → a squad volta a seguir o setor;
 *   [ids]   → a lista fixa de quem é da squad.
 *
 * Lista VAZIA é recusada, e não lida como "ninguém": squad sem linha em
 * `squad_integrantes` é justamente como o banco guarda "segue o setor". Gravar
 * [] devolveria a squad ao setor inteiro — o contrário do que se pediu.
 */
function extrairIntegrantes(body: CulturaBody): string[] | null | undefined {
  const bruto = body.integrantes
  if (bruto === undefined) return undefined
  if (bruto === null) return null
  if (!Array.isArray(bruto)) {
    throw new CulturaError(400, 'Formato inválido: integrantes deve ser uma lista.')
  }
  if (bruto.some((id) => typeof id !== 'string' || !UUID.test(id))) {
    throw new CulturaError(400, 'Integrante inválido na lista.')
  }
  if (bruto.length === 0) {
    throw new CulturaError(
      400,
      'Marque ao menos um integrante — ou deixe a squad seguir todo o setor.',
    )
  }
  return [...new Set(bruto as string[])]
}

/**
 * 400 se alguém da lista não é da equipe ATIVA — perfil que não existe, ou
 * gente desligada. A tela só oferece quem está ativo; isto pega a aba aberta
 * desde antes de um desligamento, e o corpo montado à mão.
 *
 * A empresa inteira vem para a memória em vez de um `.in('id', ids)`, pelo
 * mesmo motivo de `fotosDaEquipe`: UUID em lista na URL cresce até o tamanho em
 * que proxy corta pedido.
 */
async function garantirEquipeAtiva(ids: string[]): Promise<void> {
  const [perfis, saidas] = await Promise.all([
    supabaseAdmin.from('profiles').select('id'),
    supabaseAdmin.from('desligamentos').select('user_id'),
  ])
  if (perfis.error) throw perfis.error
  if (saidas.error) throw saidas.error
  const existentes = new Set((perfis.data ?? []).map((p) => (p as { id: string }).id))
  const desligados = new Set((saidas.data ?? []).map((s) => (s as { user_id: string }).user_id))
  if (ids.some((id) => !existentes.has(id) || desligados.has(id))) {
    throw new CulturaError(
      400,
      'Alguém da lista não está mais na equipe. Recarregue a página e escolha de novo.',
    )
  }
}

/**
 * `lider_id` do corpo (0098): a PESSOA que lidera a squad.
 *
 * É ela, e não o texto `lider`, que decide quem enxerga o time da squad em PDI,
 * Feedback, testes e diárias (`public.lidera`). Por isso só entra gente ATIVA
 * do quadro, e o `lider` (texto, para exibir) é regravado com o nome dela — o
 * nome na tela nunca diverge de quem tem o acesso.
 *   ausente → undefined: não mexe;
 *   null/'' → a squad fica sem líder de acesso; o texto fica como veio.
 */
async function extrairLider(
  body: CulturaBody,
): Promise<{ lider_id: string | null; lider?: string | null } | undefined> {
  if (!('lider_id' in body)) return undefined
  const bruto = body.lider_id
  if (bruto == null || bruto === '') return { lider_id: null }
  if (typeof bruto !== 'string' || !UUID.test(bruto)) {
    throw new CulturaError(400, 'Líder da squad inválido.')
  }
  const [perfil, saida] = await Promise.all([
    supabaseAdmin.from('profiles').select('nome').eq('id', bruto).maybeSingle(),
    supabaseAdmin.from('desligamentos').select('user_id').eq('user_id', bruto).maybeSingle(),
  ])
  if (perfil.error) throw perfil.error
  if (saida.error) throw saida.error
  if (!perfil.data || saida.data) {
    throw new CulturaError(
      400,
      'O líder escolhido não está mais na equipe. Recarregue a página e escolha de novo.',
    )
  }
  return { lider_id: bruto, lider: (perfil.data as { nome: string | null }).nome }
}

/**
 * Grava a lista de integrantes da squad — ou a apaga (`null`), devolvendo a
 * squad ao setor.
 *
 * Por diferença, e QUEM ENTRA ANTES DE QUEM SAI: no meio do caminho a squad
 * nunca fica sem linha nenhuma, o que para a tela seria "segue o setor
 * inteiro". Se o segundo passo falhar, sobra gente a mais na lista — visível e
 * corrigível —, e não a squad inteira trocada em silêncio.
 */
async function gravarIntegrantes(squadId: string, ids: string[] | null): Promise<void> {
  if (ids == null) {
    const { error } = await supabaseAdmin.from('squad_integrantes').delete().eq('squad_id', squadId)
    if (error) throw error
    return
  }

  const { data, error } = await supabaseAdmin
    .from('squad_integrantes')
    .select('user_id')
    .eq('squad_id', squadId)
  if (error) throw error
  const atuais = new Set((data ?? []).map((l) => (l as { user_id: string }).user_id))
  const escolhidos = new Set(ids)

  const entram = ids.filter((id) => !atuais.has(id))
  if (entram.length > 0) {
    // `ignoreDuplicates`: dois RH salvando a mesma squad ao mesmo tempo não
    // viram erro de chave duplicada — a pessoa já estar lá é o resultado pedido.
    const { error: erroEntrada } = await supabaseAdmin
      .from('squad_integrantes')
      .upsert(
        entram.map((user_id) => ({ squad_id: squadId, user_id })),
        { onConflict: 'squad_id,user_id', ignoreDuplicates: true },
      )
    if (erroEntrada) throw erroEntrada
  }

  // Aqui o `.in` na URL é seguro: quem sai cabe numa squad, não é a empresa.
  const saem = [...atuais].filter((id) => !escolhidos.has(id))
  if (saem.length > 0) {
    const { error: erroSaida } = await supabaseAdmin
      .from('squad_integrantes')
      .delete()
      .eq('squad_id', squadId)
      .in('user_id', saem)
    if (erroSaida) throw erroSaida
  }
}

/** POST /api/cultura/squads (RH, JSON) — cria a squad (uma por setor). */
export async function criarSquad(user: AuthUser, body: CulturaBody): Promise<Squad> {
  const setor = textoOuNull(body.setor)
  if (setor == null) throw new CulturaError(400, 'Informe o setor da squad.')
  const nome = textoOuNull(body.nome)
  if (nome == null) throw new CulturaError(400, 'Informe o nome da squad.')
  await garantirSetorLivre(setor)
  // Na criação, `null` é o padrão (seguir o setor): só a lista pede gravação.
  const integrantes = extrairIntegrantes(body)
  if (integrantes != null) await garantirEquipeAtiva(integrantes)
  const lider = await extrairLider(body)

  const linha: Record<string, unknown> = {
    setor,
    nome,
    ordem: ordemOuUndefined(body.ordem) ?? 0,
    criado_por: user.id,
  }
  for (const campo of SQUAD_CAMPOS_OPCIONAIS) {
    linha[campo] = textoOuNull(body[campo])
  }
  // Depois dos textos: o nome da pessoa escolhida vence o que veio digitado.
  if (lider) Object.assign(linha, lider)

  const { data, error } = await supabaseAdmin
    .from('squads')
    .insert(linha)
    .select('*')
    .single()
  if (error) throw error
  const squad = data as Squad
  if (integrantes != null) await gravarIntegrantes(squad.id, integrantes)
  return squad
}

/**
 * PUT /api/cultura/squads/:id (RH, JSON) — edita a identidade e, quando vier
 * `integrantes`, quem faz parte da squad. 404 se não existir.
 */
export async function editarSquad(id: string, body: CulturaBody): Promise<Squad> {
  const atual = await buscarSquad(id)
  // A lista é validada antes da primeira escrita: um integrante inválido não
  // pode deixar a identidade salva e a lista para trás.
  const integrantes = extrairIntegrantes(body)
  if (integrantes != null) await garantirEquipeAtiva(integrantes)
  const lider = await extrairLider(body)

  const campos: Record<string, unknown> = {}
  if ('setor' in body) {
    const setor = textoOuNull(body.setor)
    if (setor == null) throw new CulturaError(400, 'Informe o setor da squad.')
    await garantirSetorLivre(setor, id)
    campos.setor = setor
  }
  if ('nome' in body) {
    const nome = textoOuNull(body.nome)
    if (nome == null) throw new CulturaError(400, 'Informe o nome da squad.')
    campos.nome = nome
  }
  for (const campo of SQUAD_CAMPOS_OPCIONAIS) {
    if (campo in body) campos[campo] = textoOuNull(body[campo])
  }
  if (lider) Object.assign(campos, lider)
  if ('ordem' in body) {
    const ordem = ordemOuUndefined(body.ordem)
    if (ordem != null) campos.ordem = ordem
  }

  if (Object.keys(campos).length === 0 && integrantes === undefined) {
    throw new CulturaError(400, 'Informe ao menos um campo para atualizar.')
  }

  let squad = atual
  if (Object.keys(campos).length > 0) {
    const { data, error } = await supabaseAdmin
      .from('squads')
      .update(campos)
      .eq('id', id)
      .select('*')
      .single()
    if (error) throw error
    squad = data as Squad
  }
  if (integrantes !== undefined) await gravarIntegrantes(id, integrantes)
  return squad
}

/** DELETE /api/cultura/squads/:id (RH) — apaga a bandeira do Storage e a linha. */
export async function removerSquad(id: string): Promise<void> {
  const squad = await buscarSquad(id)

  if (squad.bandeira_path) {
    const { error: erroStorage } = await supabaseAdmin.storage
      .from(BUCKET_DOCUMENTOS)
      .remove([squad.bandeira_path])
    if (erroStorage) throw erroStorage
  }

  const { error } = await supabaseAdmin.from('squads').delete().eq('id', id)
  if (error) throw error
}

/**
 * PUT /api/cultura/squads/:id/bandeira (RH, multipart) — sobe a nova bandeira
 * no bucket privado, grava `bandeira_path` e remove a anterior do Storage.
 */
export async function atualizarBandeira(id: string, file: ArquivoUpload | undefined): Promise<Squad> {
  const squad = await buscarSquad(id)
  if (!file) throw new CulturaError(400, 'Anexe a imagem da bandeira (campo "bandeira").')
  validarBandeira(file)

  const key = `squads/${id}/${randomUUID()}-${sanitizarNomeArquivo(file.originalname)}`
  const { error: erroUpload } = await supabaseAdmin.storage
    .from(BUCKET_DOCUMENTOS)
    .upload(key, file.buffer, { contentType: file.mimetype })
  if (erroUpload) throw erroUpload

  const { data, error } = await supabaseAdmin
    .from('squads')
    .update({ bandeira_path: key })
    .eq('id', id)
    .select('*')
    .single()
  if (error) throw error

  // Troca de bandeira: remove a antiga do Storage só depois do update dar certo.
  if (squad.bandeira_path) {
    const { error: erroStorage } = await supabaseAdmin.storage
      .from(BUCKET_DOCUMENTOS)
      .remove([squad.bandeira_path])
    if (erroStorage) throw erroStorage
  }

  return data as Squad
}

/**
 * DELETE /api/cultura/squads/:id/bandeira (RH) — tira a bandeira da squad.
 *
 * Até aqui só dava para TROCAR a bandeira, nunca remover: uma imagem errada
 * ficava no cartão até alguém subir outra por cima. O cartão volta ao gradiente
 * da cor da squad.
 */
export async function removerBandeira(id: string): Promise<Squad> {
  const squad = await buscarSquad(id)
  if (!squad.bandeira_path) {
    // Sem bandeira já é o estado desejado — devolver 404 faria o botão parecer
    // quebrado num duplo clique.
    return squad
  }

  const { data, error } = await supabaseAdmin
    .from('squads')
    .update({ bandeira_path: null })
    .eq('id', id)
    .select('*')
    .single()
  if (error) throw error

  // Só apaga do Storage depois que a linha deixou de apontar para o arquivo:
  // na ordem inversa, uma falha no update deixaria o cartão apontando para um
  // arquivo que não existe mais.
  const { error: erroStorage } = await supabaseAdmin.storage
    .from(BUCKET_DOCUMENTOS)
    .remove([squad.bandeira_path])
  if (erroStorage) throw erroStorage

  return data as Squad
}

/** GET /api/cultura/squads/:id/bandeira (todos) — signed URL de 300s. */
export async function bandeiraSignedUrl(id: string): Promise<{ url: string }> {
  const squad = await buscarSquad(id)
  if (!squad.bandeira_path) {
    throw new CulturaError(404, 'Esta squad não tem bandeira.')
  }

  const url = await urlDeImagem(supabaseAdmin.storage, {
    bucket: BUCKET_DOCUMENTOS,
    path: squad.bandeira_path,
    medida: 'bandeira',
    segundos: SIGNED_URL_SEGUNDOS,
  })
  return { url }
}

/* ──────────────────────────────── Equipe ───────────────────────────────── */

/**
 * Recorte PÚBLICO do profile para os cards do time (nada de id/papel/datas).
 *
 * `fotoUrl` é URL ASSINADA e curta, não o caminho no Storage: o bucket
 * `fotos-prestadores` é PRIVADO, e devolver o caminho só empurraria para a tela
 * um dado que ela não teria como abrir.
 */
export interface MembroEquipe {
  nome: string | null
  cargo: string | null
  setor: string | null
  fotoUrl: string | null
}

/** Uma linha de `profiles` antes de virar recorte público. */
interface PerfilDaEquipe {
  id: string
  nome: string | null
  cargo: string | null
  setor: string | null
}

/**
 * As fotos de rosto de `ids`, assinadas de uma vez só: user_id → URL curta.
 *
 * A PERMISSÃO É DO ALVO, E NÃO DE QUEM PEDE — a mesma régua do mural do Início
 * (ver `estaNoMural`, em `mural.service.ts`): sai a foto de quem está NESTA
 * lista, que é a equipe ativa que a seção 'time' do onboarding exibe de
 * qualquer forma. Quem foi desligado nem chega aqui: é filtrado antes.
 *
 * ASSINADAS EM LOTE, e não por uma rota `/equipe/:id/foto` como no mural: a
 * lista já sai de uma consulta só, e uma rota por pessoa custaria N requisições
 * do navegador — e o `id` de cada um, que este recorte não expõe.
 *
 * Falhar ao assinar NÃO derruba a lista: quem ficar sem URL aparece com as
 * iniciais. Time sem foto ainda é time; time que não carrega, não.
 */
async function fotosDaEquipe(ids: string[]): Promise<Map<string, string>> {
  const porUsuario = new Map<string, string>()
  if (ids.length === 0) return porUsuario

  /*
   * TODAS as fichas com foto, e o recorte por pessoa feito AQUI, na memória.
   * Um `.in('user_id', ids)` com a empresa inteira viraria uma URL de milhares
   * de caracteres (são UUIDs), do tamanho em que proxy começa a cortar pedido
   * — e o corte apareceria como equipe sem foto, sem erro nenhum.
   */
  const { data, error } = await supabaseAdmin
    .from('fichas')
    .select('user_id, foto_path')
    .not('foto_path', 'is', null)
  if (error) throw error

  // Caminho → dono: o Storage devolve as URLs identificadas pelo `path`, e não
  // na ordem em que foram pedidas.
  const daEquipe = new Set(ids)
  const donoDoCaminho = new Map<string, string>()
  for (const f of (data ?? []) as Array<{ user_id: string; foto_path: string | null }>) {
    if (f.foto_path && daEquipe.has(f.user_id)) donoDoCaminho.set(f.foto_path, f.user_id)
  }
  if (donoDoCaminho.size === 0) return porUsuario

  const assinadas = await urlsDeImagens(
    supabaseAdmin.storage,
    BUCKET_FOTOS,
    [...donoDoCaminho.keys()],
    'rosto',
    SIGNED_URL_SEGUNDOS,
  )

  for (const [caminho, url] of assinadas) {
    const dono = donoDoCaminho.get(caminho)
    if (dono != null) porUsuario.set(dono, url)
  }
  return porUsuario
}

/**
 * GET /api/cultura/equipe (todos) — lista a equipe a partir de `profiles`,
 * expondo SOMENTE nome/cargo/setor e a foto de rosto já assinada. `setor`
 * (opcional) filtra sem diferenciar maiúsculas/minúsculas; % e _ são escapados
 * para o ilike não virar curinga.
 */
export async function listarEquipe(setor: string | null): Promise<{ equipe: MembroEquipe[] }> {
  let query = supabaseAdmin
    .from('profiles')
    .select('id, nome, cargo, setor')
    .order('nome', { ascending: true })

  const filtro = setor?.trim()
  if (filtro) {
    query = query.ilike('setor', filtro.replace(/[\\%_]/g, '\\$&'))
  }

  const { data, error } = await query
  if (error) throw error

  /*
   * DESLIGADO NÃO É EQUIPE. A mesma régua do organograma e de
   * `aniversarios_visiveis` (0034): ativo é quem não tem linha em
   * `desligamentos`.
   *
   * Sem isto, quem saiu continua contado como integrante da squad e listado
   * entre os colegas na trilha de onboarding — que é onde um recém-chegado
   * decora nomes de gente que não trabalha mais aqui.
   */
  const { data: saidas, error: erroSaidas } = await supabaseAdmin
    .from('desligamentos')
    .select('user_id')
  if (erroSaidas) throw erroSaidas
  const desligados = new Set((saidas ?? []).map((s) => (s as { user_id: string }).user_id))

  const ativos = ((data ?? []) as PerfilDaEquipe[]).filter((p) => !desligados.has(p.id))
  const fotos = await fotosDaEquipe(ativos.map((p) => p.id))

  // O `id` serviu para o filtro e para casar a foto: o recorte público é
  // nome/cargo/setor mais a URL assinada.
  const equipe = ativos.map(({ id, nome, cargo, setor: s }) => ({
    nome,
    cargo,
    setor: s,
    fotoUrl: fotos.get(id) ?? null,
  }))
  return { equipe }
}

/* ─────────────────── Avaliação mensal da squad (0038) ──────────────────── */

/** Quantos indicadores a avaliação tem — o banco também trava isso (0038). */
const SQUAD_INDICADORES = 9
const NOTA_MAX = 10

export interface SquadAvaliacao {
  id: string
  squad_id: string
  competencia: string
  notas: number[]
  destaque: string | null
  conquistas: string | null
  dificuldades: string | null
  autor_id: string
  created_at: string
  updated_at: string
}

/** Hoje (ou a data dada) → 'AAAA-MM-01'. */
export function competenciaDoMes(date: Date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-01`
}

/**
 * Quem pode avaliar a squad: RH/C-Level, ou o LÍDER DAQUELE SETOR.
 *
 * A checagem é pelo `setor` do perfil, e não por `squads.lider` — aquele campo
 * é texto livre digitado pelo RH ("Matheus Santana Ramão Cavalcante"), útil para
 * exibir na tela e inútil como credencial: um nome escrito diferente, um
 * homônimo ou um espaço a mais decidiriam quem pode gravar.
 */
async function autorizarAvaliacao(user: AuthUser, squad: Squad): Promise<void> {
  if (user.papel === 'rh' || user.papel === 'cfo') return

  if (user.papel === 'lider') {
    const { data, error } = await supabaseAdmin
      .from('profiles')
      .select('setor')
      .eq('id', user.id)
      .maybeSingle()
    if (error) throw error
    if (data?.setor === squad.setor) return
  }

  if (!rhIrrestrito(user)) {
    throw new CulturaError(
      403,
      'Apenas o líder desta squad ou o RH podem preencher a avaliação do mês.',
    )
  }
}

/** Valida as nove notas vindas do corpo. */
function extrairNotas(valor: unknown): number[] {
  if (!Array.isArray(valor) || valor.length !== SQUAD_INDICADORES) {
    throw new CulturaError(400, `Informe as ${SQUAD_INDICADORES} notas da avaliação.`)
  }
  return valor.map((n) => {
    const nota = Number(n)
    if (!Number.isInteger(nota) || nota < 0 || nota > NOTA_MAX) {
      throw new CulturaError(400, `Cada indicador vai de 0 a ${NOTA_MAX}.`)
    }
    return nota
  })
}

/**
 * PUT /api/cultura/squads/:id/avaliacao — grava a avaliação do mês.
 *
 * Upsert por (squad_id, competencia): reabrir e salvar de novo no mesmo mês
 * corrige a avaliação, não cria uma segunda.
 */
export async function salvarAvaliacaoSquad(
  user: AuthUser,
  squadId: string,
  body: CulturaBody,
): Promise<SquadAvaliacao> {
  const squad = await buscarSquad(squadId)
  await autorizarAvaliacao(user, squad)

  const notas = extrairNotas(body.notas)
  const competencia = competenciaDoMes()

  const { data, error } = await supabaseAdmin
    .from('squad_avaliacoes')
    .upsert(
      {
        squad_id: squadId,
        competencia,
        notas,
        destaque: textoOuNull(body.destaque),
        conquistas: textoOuNull(body.conquistas),
        dificuldades: textoOuNull(body.dificuldades),
        autor_id: user.id,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'squad_id,competencia' },
    )
    .select('*')
    .single()
  if (error) throw error
  return data as SquadAvaliacao
}
