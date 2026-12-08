import { supabaseAdmin } from '../../_shared/supabaseAdmin.ts'
import { AppError } from '../../_shared/errors.ts'
import type { AuthUser } from '../../_shared/types.ts'

/**
 * Service do módulo NR-1 · Saúde & riscos psicossociais (autoavaliação ANÔNIMA).
 *
 * ⚠️ ANONIMATO — as 6 regras inegociáveis deste módulo:
 *   1. `nr1_respostas` NÃO tem coluna de identidade e não tem NENHUMA policy
 *      de SELECT: ninguém (nem RH) lê linhas cruas — só as funções agregadas.
 *   2. A participação fica em `nr1_participacao` (user_id + ciclo), tabela
 *      SEPARADA, sem chave comum com a resposta. Só serve para impedir
 *      resposta dupla e contar participação.
 *   3. O requireAuth do POST /responder é APENAS porteiro: este service grava
 *      a resposta SEM user_id e a participação COM user_id, sem vínculo entre
 *      as duas. NUNCA logue o usuário autenticado, IP ou headers junto da resposta.
 *   4. `nr1_respostas.created_at` é DATE (sem hora) — anti-correlação por
 *      timestamp com a participação ou com logs de acesso.
 *   5. Agregados só via funções SECURITY DEFINER com k-anonimato: célula com
 *      n < 5 é SUPRIMIDA no banco.
 *   6. RH/C-Level/líder veem SÓ totais — nunca resposta individual nem a lista de
 *      quem respondeu.
 *
 * ⚠️ A EXCEÇÃO, desde a migration 0096 — leia junto com a regra 1:
 *   `nr1_meu_resultado` guarda as 18 respostas COM user_id, para a própria
 *   pessoa reler o resultado dela. Então a frase "o dado simplesmente não é
 *   gravado" deixou de valer para quem tem a service_role ou um dump.
 *
 *   O que continua valendo, e é o que as 6 regras acima protegem:
 *     • a tabela nova NÃO tem FK para `nr1_respostas` — o caminho
 *       resposta → pessoa continua fechado, e o agregado do RH continua saindo
 *       de uma tabela sem identidade;
 *     • a RLS dela tem UMA policy, de select, só para o dono. Não há policy
 *       para rh/cfo, e NENHUMA rota deste backend a lê — a tela busca direto
 *       com a anon key. Não crie uma: seria uma rota capaz de devolver o
 *       resultado de outra pessoa se alguém errasse o filtro.
 *
 * ATENÇÃO: o client supabaseAdmin usa a service_role key e IGNORA o RLS.
 * A autorização de papel é dos middlewares nas rotas; aqui validamos a FORMA
 * dos campos — nunca confie no frontend.
 */

/** Erro de domínio com status HTTP — o controller traduz em `{ error }`. */
export class Nr1Error extends AppError {
  constructor(status: number, message: string) {
    super(status, message)
    this.name = 'Nr1Error'
  }
}

export type Nr1Body = Record<string, unknown>

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

/** As 6 dimensões de risco psicossocial (chaves do jsonb `dims`). */
export const DIMENSOES = [
  'demanda',
  'controle',
  'apoio',
  'reconhecimento',
  'assedio',
  'equilibrio',
] as const
export type Dimensao = (typeof DIMENSOES)[number]

/**
 * A escala da tela, na ordem — e os MESMOS rótulos do enum `nr1_frequencia`
 * (migration 0091). O banco recusa qualquer coisa fora desta lista, então
 * mudar um rótulo aqui sem mudar o enum quebra o insert, não o silencia.
 */
export const FREQUENCIAS = ['Nunca', 'Raramente', 'Às vezes', 'Frequentemente', 'Sempre'] as const
export type Frequencia = (typeof FREQUENCIAS)[number]

/**
 * A dimensão de cada uma das 18 afirmações, na ordem em que aparecem na tela.
 *
 * É cópia do `PERGUNTAS` de `frontend/src/modules/nr1/lib.ts`, e a cópia é o
 * ponto: se a dimensão viesse no corpo do request, o cliente escolheria em
 * qual dimensão cada resposta entra — e o índice de assédio de um ciclo
 * inteiro passaria a depender do que o navegador mandou. Mudou a ordem das
 * afirmações lá, mude aqui e no gêmeo da edge function.
 */
export const DIMENSAO_DA_PERGUNTA: readonly Dimensao[] = [
  'demanda', 'demanda', 'demanda',
  'controle', 'controle', 'controle',
  'apoio', 'apoio', 'apoio',
  'reconhecimento', 'reconhecimento', 'reconhecimento',
  'assedio', 'assedio', 'assedio',
  'equilibrio', 'equilibrio', 'equilibrio',
]

export const VINCULOS = ['pj', 'clt', 'estagio', 'nao_informar'] as const
export type Vinculo = (typeof VINCULOS)[number]

export const STATUS_CICLO = ['aberto', 'encerrado'] as const
export type StatusCiclo = (typeof STATUS_CICLO)[number]

export const STATUS_PLANO = ['pendente', 'em_andamento', 'concluido'] as const
export type StatusPlano = (typeof STATUS_PLANO)[number]

/** '' e undefined viram null; strings são aparadas. */
function textoOuNull(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const aparado = value.trim()
  return aparado === '' ? null : aparado
}

/** Data AAAA-MM-DD ou null; 400 com o rótulo do campo quando inválida. */
function dataOuNull(value: unknown, rotulo: string): string | null {
  const data = textoOuNull(value)
  if (data != null && !DATE_RE.test(data)) {
    throw new Nr1Error(400, `${rotulo} inválido. Use o formato AAAA-MM-DD.`)
  }
  return data
}

/** Hoje em AAAA-MM-DD. */
function hojeIso(): string {
  return new Date().toISOString().slice(0, 10)
}

/* ─────────────────────────── Tipos do domínio ──────────────────────────── */

interface Ciclo {
  id: string
  titulo: string
  status: StatusCiclo
  data_abertura: string
  data_fechamento: string | null
  criado_por: string | null
  created_at: string
}

interface PlanoAcao {
  id: string
  ciclo_id: string
  dimensao: Dimensao
  medida: string | null
  responsavel: string | null
  prazo: string | null
  status: StatusPlano
  created_at: string
  updated_at: string
}

interface AgregadoDimensao {
  dimensao: Dimensao
  media: number
  n: number
}

interface AgregadoSetor {
  setor: string
  dimensao: Dimensao
  media: number
  n: number
}

/** Uma linha de `nr1_agregado_pergunta` (migration 0094). */
interface AgregadoPergunta {
  pergunta: number
  dimensao: Dimensao
  positivas: number
  neutras: number
  negativas: number
  n: number
}

/** Uma linha de `nr1_agregado_pergunta_setor` (migration 0097). */
interface AgregadoPerguntaSetor {
  setor: string
  pergunta: number
  dimensao: Dimensao
  positivas: number
  neutras: number
  negativas: number
  n: number
}

interface Kpis {
  total: number
  indice_medio: number
  n_alto: number
  n_moderado: number
  n_baixo: number
  n_assedio: number
  total_participacao: number
}

/* ─────────────────────────────── Responder ─────────────────────────────── */

/**
 * POST /api/nr1/responder — registra a autoavaliação ANÔNIMA.
 *
 * Recebe o id do usuário APENAS para a tabela de participação (resposta dupla);
 * a resposta em si é gravada SEM user_id e sem nenhum dado que identifique o
 * autor. Nada de identidade é logado neste fluxo.
 */
export async function responderNr1(
  userId: string,
  body: Nr1Body,
): Promise<{ ok: true }> {
  // Vínculo: obrigatório e dentro do enum.
  const vinculo = textoOuNull(body.vinculo)
  if (vinculo == null || !(VINCULOS as readonly string[]).includes(vinculo)) {
    throw new Nr1Error(400, 'Vínculo inválido. Use pj, clt, estagio ou nao_informar.')
  }

  // Setor: opcional ("Prefiro não informar" chega como null).
  const setor = textoOuNull(body.setor)

  // respostas: EXATAMENTE as 18 afirmações, na ordem da tela, cada uma com um
  // rótulo da escala. É o único conteúdo que o cliente manda — as médias saem
  // daqui, no servidor.
  const respostas = body.respostas
  if (!Array.isArray(respostas) || respostas.length !== DIMENSAO_DA_PERGUNTA.length) {
    throw new Nr1Error(
      400,
      `Envie as ${DIMENSAO_DA_PERGUNTA.length} respostas da autoavaliação em \`respostas\`.`,
    )
  }
  const valores = respostas.map((resposta, i) => {
    const posicao = (FREQUENCIAS as readonly string[]).indexOf(resposta as string)
    if (posicao < 0) {
      throw new Nr1Error(
        400,
        `Resposta inválida na afirmação ${i + 1}. Use uma opção da escala.`,
      )
    }
    // A posição na escala É a nota: 'Nunca' = 1 … 'Sempre' = 5.
    return posicao + 1
  })

  // Médias por dimensão e índice geral, calculados aqui — o cliente mostra o
  // resultado dele na hora, mas quem grava é este cálculo.
  const soma = {} as Record<Dimensao, number>
  const contagem = {} as Record<Dimensao, number>
  for (const chave of DIMENSOES) {
    soma[chave] = 0
    contagem[chave] = 0
  }
  DIMENSAO_DA_PERGUNTA.forEach((chave, i) => {
    soma[chave] += valores[i]
    contagem[chave] += 1
  })
  const dims = {} as Record<Dimensao, number>
  for (const chave of DIMENSOES) {
    dims[chave] = Math.round((soma[chave] / contagem[chave]) * 100) / 100
  }
  const overall =
    Math.round(
      (DIMENSOES.reduce((acc, chave) => acc + dims[chave], 0) / DIMENSOES.length) * 100,
    ) / 100

  // Ciclo com status 'aberto' (o mais recente, por segurança).
  const { data: ciclo, error: cicloError } = await supabaseAdmin
    .from('nr1_ciclos')
    .select('id')
    .eq('status', 'aberto')
    .order('data_abertura', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (cicloError) throw cicloError
  if (!ciclo) throw new Nr1Error(400, 'Nenhum ciclo aberto.')

  // Resposta única por ciclo — checada na tabela de PARTICIPAÇÃO (separada).
  const { data: jaParticipou, error: participacaoError } = await supabaseAdmin
    .from('nr1_participacao')
    .select('id')
    .eq('ciclo_id', ciclo.id)
    .eq('user_id', userId)
    .maybeSingle()
  if (participacaoError) throw participacaoError
  if (jaParticipou) throw new Nr1Error(409, 'Você já respondeu este ciclo.')

  // 1º insert: a cópia IDENTIFICADA, que a pessoa relê depois (migration 0096).
  //
  // DEPOIS do guard de resposta dupla, e antes das escritas anônimas. A ordem
  // tem duas razões:
  //
  //   • Depois do 409: sem isso, quem já respondeu levaria a recusa E teria o
  //     resultado salvo sobrescrito pelo novo envio — a resposta que conta
  //     continuaria sendo a primeira, e a que a pessoa leria seria a segunda.
  //   • Antes das anônimas: esta escrita não depende de nenhuma outra (a tabela
  //     não tem FK para `nr1_respostas`, e é isso que mantém a resposta anônima
  //     inalcançável a partir dela), então falhar aqui não deixa resposta órfã
  //     para trás. O `upsert` pela PK (user_id, ciclo_id) faz o retry de um
  //     envio interrompido ser idempotente em vez de estourar.
  //
  // ⚠️ Esta é a ÚNICA escrita deste service que liga pessoa a resposta. O
  // cabeçalho da 0096 explica o que isso passou a expor e o que continua
  // fechado; não replique o padrão nas outras tabelas do módulo.
  const { error: meuError } = await supabaseAdmin.from('nr1_meu_resultado').upsert(
    { user_id: userId, ciclo_id: ciclo.id, itens: valores },
    { onConflict: 'user_id,ciclo_id' },
  )
  if (meuError) throw meuError

  // 2º insert: a resposta ANÔNIMA — SEM user_id, sem chave ligável à participação.
  const { data: gravada, error: respostaError } = await supabaseAdmin
    .from('nr1_respostas')
    .insert({
      ciclo_id: ciclo.id,
      setor,
      vinculo,
      dims,
      overall,
    })
    .select('id')
    .single()
  if (respostaError) throw respostaError

  // 3º insert: as 18 respostas item a item, com o rótulo da escala (enum
  // `nr1_frequencia`). Também sem identidade: penduram na resposta anônima.
  const { error: itensError } = await supabaseAdmin.from('nr1_respostas_itens').insert(
    DIMENSAO_DA_PERGUNTA.map((dimensao, i) => ({
      resposta_id: gravada.id,
      pergunta: i + 1,
      dimensao,
      valor: FREQUENCIAS[valores[i] - 1],
    })),
  )
  if (itensError) {
    // Sem transação entre dois inserts do PostgREST, a resposta-mãe ficaria
    // gravada sem os itens — e, como a participação só entra depois, a pessoa
    // reenviaria e criaria uma segunda resposta parcial. Desfazemos a linha
    // que acabamos de criar para que o retry comece limpo.
    await supabaseAdmin.from('nr1_respostas').delete().eq('id', gravada.id)
    throw itensError
  }

  // 4º insert: a participação (user_id + ciclo) — tabela separada, sem vínculo
  // com a resposta. Serve só para impedir resposta dupla e contar participação.
  const { error: marcaError } = await supabaseAdmin.from('nr1_participacao').insert({
    ciclo_id: ciclo.id,
    user_id: userId,
  })
  if (marcaError) throw marcaError

  return { ok: true }
}

/* ─────────────────────────────── Agregados ─────────────────────────────── */

/**
 * GET /api/nr1/agregado?ciclo= — RH/C-Level/líder (requireRole na rota).
 * Chama as 5 funções SECURITY DEFINER; o k-anonimato (n < 5 suprimido) e o
 * guard de papel são aplicados DENTRO do banco — aqui só repassamos.
 */
export async function agregadoNr1(cicloId: unknown): Promise<{
  dimensao: AgregadoDimensao[]
  setor: AgregadoSetor[]
  pergunta: AgregadoPergunta[]
  perguntaSetor: AgregadoPerguntaSetor[]
  kpis: Kpis | null
}> {
  const ciclo = textoOuNull(cicloId)
  if (ciclo == null) throw new Nr1Error(400, 'Informe o ciclo (?ciclo=<id>).')

  const [dimensaoRes, setorRes, perguntaRes, perguntaSetorRes, kpisRes] = await Promise.all([
    supabaseAdmin.rpc('nr1_agregado_dimensao', { p_ciclo: ciclo }),
    supabaseAdmin.rpc('nr1_agregado_setor', { p_ciclo: ciclo }),
    // Positivas/neutras/negativas por afirmação (migration 0094), da empresa
    // inteira — é a fonte do recorte "Todos os setores".
    supabaseAdmin.rpc('nr1_agregado_pergunta', { p_ciclo: ciclo }),
    // A mesma contagem, quebrada por setor (migration 0097). Vem do banco em
    // vez de sair de uma soma no navegador: o consolidado acima e este recorte
    // precisam fechar, e duas contas em lugares diferentes divergem cedo ou
    // tarde.
    supabaseAdmin.rpc('nr1_agregado_pergunta_setor', { p_ciclo: ciclo }),
    supabaseAdmin.rpc('nr1_kpis', { p_ciclo: ciclo }),
  ])
  if (dimensaoRes.error) throw dimensaoRes.error
  if (setorRes.error) throw setorRes.error
  if (perguntaRes.error) throw perguntaRes.error
  if (perguntaSetorRes.error) throw perguntaSetorRes.error
  if (kpisRes.error) throw kpisRes.error

  const kpisLinhas = (kpisRes.data ?? []) as Kpis[]
  return {
    dimensao: (dimensaoRes.data ?? []) as AgregadoDimensao[],
    setor: (setorRes.data ?? []) as AgregadoSetor[],
    pergunta: (perguntaRes.data ?? []) as AgregadoPergunta[],
    perguntaSetor: (perguntaSetorRes.data ?? []) as AgregadoPerguntaSetor[],
    // Vazio = ciclo com menos de 5 respostas (suprimido pelo k-anonimato).
    kpis: kpisLinhas.length > 0 ? kpisLinhas[0] : null,
  }
}

/* ────────────────────────────── Ciclos (RH) ────────────────────────────── */

/** Busca o ciclo; 404 se não existir. */
async function buscarCiclo(id: string): Promise<Ciclo> {
  const { data, error } = await supabaseAdmin
    .from('nr1_ciclos')
    .select('*')
    .eq('id', id)
    .maybeSingle()
  if (error) throw error
  if (!data) throw new Nr1Error(404, 'Ciclo não encontrado.')
  return data as Ciclo
}

/** Existe algum OUTRO ciclo aberto além do informado? */
async function existeOutroCicloAberto(exceto?: string): Promise<boolean> {
  let query = supabaseAdmin.from('nr1_ciclos').select('id').eq('status', 'aberto').limit(1)
  if (exceto) query = query.neq('id', exceto)
  const { data, error } = await query
  if (error) throw error
  return (data ?? []).length > 0
}

/** POST /api/nr1/ciclos (RH) — abre um novo ciclo de autoavaliação. */
export async function criarCiclo(user: AuthUser, body: Nr1Body): Promise<{ ciclo: Ciclo }> {
  const titulo = textoOuNull(body.titulo)
  if (!titulo) throw new Nr1Error(400, 'Informe o título do ciclo.')

  if (await existeOutroCicloAberto()) {
    throw new Nr1Error(409, 'Já existe um ciclo aberto. Encerre-o antes de abrir outro.')
  }

  const { data, error } = await supabaseAdmin
    .from('nr1_ciclos')
    .insert({ titulo, status: 'aberto', criado_por: user.id })
    .select('*')
    .single()
  if (error) throw error
  return { ciclo: data as Ciclo }
}

/** PUT /api/nr1/ciclos/:id (RH) — encerra ou reabre o ciclo. */
export async function atualizarCiclo(id: string, body: Nr1Body): Promise<{ ciclo: Ciclo }> {
  await buscarCiclo(id)

  const status = textoOuNull(body.status)
  if (status == null || !(STATUS_CICLO as readonly string[]).includes(status)) {
    throw new Nr1Error(400, 'Status inválido. Use "aberto" ou "encerrado".')
  }
  if (status === 'aberto' && (await existeOutroCicloAberto(id))) {
    throw new Nr1Error(409, 'Já existe outro ciclo aberto. Encerre-o antes de reabrir este.')
  }

  const campos: Record<string, unknown> = {
    status,
    // Encerrar carimba a data de fechamento; reabrir limpa.
    data_fechamento: status === 'encerrado' ? hojeIso() : null,
  }

  const { data, error } = await supabaseAdmin
    .from('nr1_ciclos')
    .update(campos)
    .eq('id', id)
    .select('*')
    .single()
  if (error) throw error
  return { ciclo: data as Ciclo }
}

/* ─────────────────────────── Plano de ação (RH) ────────────────────────── */

/** Valida os campos do plano de ação vindos do body. */
function extrairPlano(body: Nr1Body, exigirTudo: boolean): Record<string, unknown> {
  const campos: Record<string, unknown> = {}

  if (exigirTudo || 'dimensao' in body) {
    const dimensao = textoOuNull(body.dimensao)
    if (dimensao == null || !(DIMENSOES as readonly string[]).includes(dimensao)) {
      throw new Nr1Error(400, 'Dimensão inválida. Use uma das 6 dimensões da avaliação.')
    }
    campos.dimensao = dimensao
  }
  if (exigirTudo || 'medida' in body) campos.medida = textoOuNull(body.medida)
  if (exigirTudo || 'responsavel' in body) campos.responsavel = textoOuNull(body.responsavel)
  if (exigirTudo || 'prazo' in body) campos.prazo = dataOuNull(body.prazo, 'Prazo')
  if ('status' in body) {
    const status = textoOuNull(body.status)
    if (status == null || !(STATUS_PLANO as readonly string[]).includes(status)) {
      throw new Nr1Error(400, 'Status inválido. Use "pendente", "em_andamento" ou "concluido".')
    }
    campos.status = status
  }
  return campos
}

/** POST /api/nr1/plano (RH) — cria uma medida do plano de ação. */
export async function criarPlano(body: Nr1Body): Promise<{ item: PlanoAcao }> {
  const cicloId = textoOuNull(body.ciclo_id)
  if (cicloId == null) throw new Nr1Error(400, 'Informe o ciclo da medida (ciclo_id).')
  await buscarCiclo(cicloId)

  const campos = extrairPlano(body, true)

  const { data, error } = await supabaseAdmin
    .from('nr1_plano_acao')
    .insert({ ...campos, ciclo_id: cicloId })
    .select('*')
    .single()
  if (error) throw error
  return { item: data as PlanoAcao }
}

/** PUT /api/nr1/plano/:id (RH) — atualiza medida/responsável/prazo/status. */
export async function atualizarPlano(id: string, body: Nr1Body): Promise<{ item: PlanoAcao }> {
  const campos = extrairPlano(body, false)
  if (Object.keys(campos).length === 0) {
    throw new Nr1Error(400, 'Informe ao menos um campo para atualizar.')
  }
  campos.updated_at = new Date().toISOString()

  const { data: existente, error: buscaError } = await supabaseAdmin
    .from('nr1_plano_acao')
    .select('id')
    .eq('id', id)
    .maybeSingle()
  if (buscaError) throw buscaError
  if (!existente) throw new Nr1Error(404, 'Medida do plano de ação não encontrada.')

  const { data, error } = await supabaseAdmin
    .from('nr1_plano_acao')
    .update(campos)
    .eq('id', id)
    .select('*')
    .single()
  if (error) throw error
  return { item: data as PlanoAcao }
}

/** DELETE /api/nr1/plano/:id (RH) — remove a medida do plano de ação. */
export async function excluirPlano(id: string): Promise<void> {
  const { data: existente, error: buscaError } = await supabaseAdmin
    .from('nr1_plano_acao')
    .select('id')
    .eq('id', id)
    .maybeSingle()
  if (buscaError) throw buscaError
  if (!existente) throw new Nr1Error(404, 'Medida do plano de ação não encontrada.')

  const { error } = await supabaseAdmin.from('nr1_plano_acao').delete().eq('id', id)
  if (error) throw error
}
