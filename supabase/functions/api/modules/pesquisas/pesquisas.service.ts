import { rhIrrestrito } from '../../_shared/rhIrrestrito.ts'
import { supabaseAdmin } from '../../_shared/supabaseAdmin.ts'
import { AppError } from '../../_shared/errors.ts'
import { URL_DO_PORTAL, enviarEmail } from '../../_shared/email.ts'
import type { StatusDoEnvio } from '../../_shared/email.ts'
import {
  assuntoDoConviteDePesquisa,
  linkDoFormulario,
  montarEmailDoConviteDePesquisa,
} from './pesquisaEmail.ts'
import type { AuthUser } from '../../_shared/types.ts'
import { BUCKET_FOTOS } from '../../_shared/fotoPerfil.ts'
import { urlDeImagem } from '../../_shared/imagem.ts'

/**
 * Service do módulo Pesquisas.
 *
 * ATENÇÃO: o client supabaseAdmin usa a service_role key e IGNORA o RLS.
 * Toda autorização (público-alvo, resposta única, papel) é REVALIDADA aqui,
 * manualmente, a partir do usuário autenticado — nunca confie no frontend.
 *
 * Regras: o RH cria/edita/exclui pesquisas (requireRole nas rotas); qualquer
 * autenticado responde para SI MESMO, desde que a pesquisa esteja ativa, não
 * expirada, ele esteja no público-alvo e ainda não tenha respondido.
 */

/** Erro de domínio com status HTTP — o controller traduz em `{ error }`. */
export class PesquisasError extends AppError {
  constructor(status: number, message: string) {
    super(status, message)
    this.name = 'PesquisasError'
  }
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

export const ALVOS_PESQUISA = ['empresa', 'setor'] as const
export type AlvoPesquisa = (typeof ALVOS_PESQUISA)[number]

export const STATUS_PESQUISA = ['ativa', 'encerrada'] as const
export type StatusPesquisa = (typeof STATUS_PESQUISA)[number]

/**
 * Os nove tipos do portal anterior. Três deles (`escala`, `multipla_escolha`,
 * `texto`) já existiam aqui com a mesma chave — as perguntas gravadas antes
 * continuam válidas sem conversão.
 *
 * `TIPOS_DE_ESCOLHA` é o que separa quem precisa de `opcoes` de quem não
 * precisa; a lista existe uma vez só porque a validação, o registro da resposta
 * e a apuração fazem a mesma pergunta e não podem discordar.
 */
export const TIPOS_PERGUNTA = [
  'texto',
  'numero',
  'resposta_curta',
  'resposta_longa',
  'multipla_escolha',
  'selecao',
  'escala',
  'lista_opcao',
  'data',
  'selecao_multipla',
  'colaborador',
] as const

/** Tipos que respondem escolhendo UMA opção de uma lista — a de `valor_opcao`. */
export const TIPOS_DE_ESCOLHA = ['multipla_escolha', 'selecao', 'lista_opcao'] as const
export type TipoPergunta = (typeof TIPOS_PERGUNTA)[number]

/**
 * MÚLTIPLA SELEÇÃO (0113): marca quantas opções quiser ("pode marcar mais de
 * uma", na entrevista de desligamento). As marcadas vão em `valor_opcoes`, e
 * não em `valor_opcao` — a escolha única segue no formato de sempre.
 */
export const TIPO_MULTIPLA = 'selecao_multipla'

/** Os tipos que precisam de `opcoes` cadastradas: os de escolha única e a múltipla. */
const TIPOS_COM_OPCOES: readonly string[] = [...TIPOS_DE_ESCOLHA, TIPO_MULTIPLA]

/**
 * COLABORADORES (0142): a resposta é um colaborador ATIVO, escolhido de uma
 * lista. Vai em `valor_opcao` com o ID do perfil — não o nome: nome repetido não
 * se confunde e mudar de setor não quebra a apuração. Sem `opcoes`: a lista é a
 * dos ativos no momento da resposta (`colaboradoresDaPesquisa`).
 */
export const TIPO_COLABORADOR = 'colaborador'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export type PesquisasBody = Record<string, unknown>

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
    throw new PesquisasError(400, `${rotulo} inválida. Use o formato AAAA-MM-DD.`)
  }
  return data
}

/** Hoje em AAAA-MM-DD (comparação lexicográfica com data_expiracao). */
function hojeIso(): string {
  return new Date().toISOString().slice(0, 10)
}

/* ─────────────────────────── Tipos do domínio ──────────────────────────── */

interface Pesquisa {
  id: string
  nome: string
  descricao: string | null
  alvo: AlvoPesquisa
  setor: string | null
  data_expiracao: string | null
  status: StatusPesquisa
  /** O que se lê ANTES da primeira pergunta; null = sem tela de abertura (0103). */
  mensagem_inicial: string | null
  /** O que se lê DEPOIS da última; null = vale a despedida padrão da página (0103). */
  mensagem_final: string | null
  criado_por: string | null
  created_at: string
}

interface Pergunta {
  id: string
  pesquisa_id: string
  ordem: number
  texto: string
  tipo: TipoPergunta
  escala_min: number | null
  escala_max: number | null
  opcoes: string[] | null
  /** Precisa de resposta para o envio ser aceito (0113). */
  obrigatoria: boolean
}

/**
 * Uma pergunta como sai do corpo do editor. `idExistente` é o id da pergunta
 * já gravada que este card representa — é o que deixa a edição atualizar a
 * pergunta NO LUGAR, em vez de apagá-la junto com as respostas (ver
 * `atualizarPesquisa`). null = pergunta nova.
 */
type PerguntaDoCorpo = Omit<Pergunta, 'id' | 'pesquisa_id'> & { idExistente: string | null }

interface PesquisaCompleta {
  pesquisa: Pesquisa
  perguntas: Pergunta[]
}

interface Resposta {
  id: string
  pesquisa_id: string
  user_id: string
  created_at: string
}

interface RespostaItem {
  id: string
  resposta_id: string
  pergunta_id: string
  valor_num: number | null
  valor_texto: string | null
  valor_opcao: string | null
  /** As opções marcadas na múltipla seleção (0113); null nos outros tipos. */
  valor_opcoes: string[] | null
  /** Comentário livre e opcional, em qualquer tipo de pergunta (0081). */
  comentario: string | null
}

/* ──────────────────────── Validação do cabeçalho ───────────────────────── */

/**
 * Campos do cabeçalho da pesquisa aceitos no body (inclui status).
 *
 * ⚠️ QUEM CHAMA MANDA O CABEÇALHO INTEIRO. O que não vier no body volta ao
 * default daqui — e, nas duas mensagens, isso é NULL. Por isso toda tela que dá
 * PUT precisa reenviar o que não edita (ver `cabecalhoPreservado` no editor e
 * `alternarStatus` na página): omitir um campo aqui não é "não mexer nele", é
 * apagá-lo sem aviso e sem log.
 */
function extrairCabecalho(body: PesquisasBody): {
  nome: string
  descricao: string | null
  alvo: AlvoPesquisa
  setor: string | null
  data_expiracao: string | null
  status: StatusPesquisa
  mensagem_inicial: string | null
  mensagem_final: string | null
} {
  const nome = textoOuNull(body.nome)
  if (!nome) throw new PesquisasError(400, 'Informe o nome da pesquisa.')

  const alvo = textoOuNull(body.alvo) ?? 'empresa'
  if (!(ALVOS_PESQUISA as readonly string[]).includes(alvo)) {
    throw new PesquisasError(400, 'Alvo da pesquisa inválido. Use empresa ou setor.')
  }

  const setor = textoOuNull(body.setor)
  if (alvo === 'setor' && !setor) {
    throw new PesquisasError(400, 'Informe o setor alvo quando a pesquisa for por setor.')
  }

  const status = textoOuNull(body.status) ?? 'ativa'
  if (!(STATUS_PESQUISA as readonly string[]).includes(status)) {
    throw new PesquisasError(400, 'Status da pesquisa inválido. Use ativa ou encerrada.')
  }

  return {
    nome,
    descricao: textoOuNull(body.descricao),
    alvo: alvo as AlvoPesquisa,
    setor: alvo === 'setor' ? setor : null,
    data_expiracao: dataOuNull(body.data_expiracao, 'Data de expiração'),
    status: status as StatusPesquisa,
    /*
     * Texto vazio e só-espaços viram NULL, como o resto do cabeçalho: apagar o
     * campo no editor precisa SUMIR com a tela de abertura, não trocá-la por um
     * parágrafo em branco. Sem limite de tamanho — a coluna é `text` e quem
     * escreve é o RH, não o público.
     */
    mensagem_inicial: textoOuNull(body.mensagem_inicial),
    mensagem_final: textoOuNull(body.mensagem_final),
  }
}

/* ──────────────────────── Validação das perguntas ──────────────────────── */

/** Valida e normaliza as perguntas do body (`perguntas: []`); `ordem` = posição. */
function extrairPerguntas(body: PesquisasBody): PerguntaDoCorpo[] {
  const brutas = body.perguntas
  if (!Array.isArray(brutas) || brutas.length === 0) {
    throw new PesquisasError(400, 'A pesquisa precisa de pelo menos uma pergunta.')
  }
  return brutas.map((bruta, indice) => {
    const pergunta = (bruta ?? {}) as PesquisasBody

    const texto = textoOuNull(pergunta.texto)
    if (!texto) {
      throw new PesquisasError(400, `Informe o texto da pergunta ${indice + 1}.`)
    }

    const tipo = textoOuNull(pergunta.tipo)
    if (tipo == null || !(TIPOS_PERGUNTA as readonly string[]).includes(tipo)) {
      throw new PesquisasError(
        400,
        `Tipo inválido na pergunta ${indice + 1}. Use um de: ${TIPOS_PERGUNTA.join(', ')}.`,
      )
    }

    let escalaMin: number | null = null
    let escalaMax: number | null = null
    if (tipo === 'escala') {
      const min = Number(pergunta.escala_min)
      const max = Number(pergunta.escala_max)
      if (!Number.isInteger(min) || !Number.isInteger(max) || min >= max) {
        throw new PesquisasError(
          400,
          `Escala inválida na pergunta ${indice + 1}. Informe mínimo e máximo inteiros, com mínimo menor que máximo.`,
        )
      }
      escalaMin = min
      escalaMax = max
    }

    let opcoes: string[] | null = null
    if (TIPOS_COM_OPCOES.includes(tipo)) {
      const brutasOpcoes = Array.isArray(pergunta.opcoes) ? pergunta.opcoes : null
      const limpas = (brutasOpcoes ?? [])
        .map((o) => textoOuNull(o))
        .filter((o): o is string => o != null)
      if (limpas.length === 0) {
        throw new PesquisasError(
          400,
          `Informe as opções de resposta da pergunta ${indice + 1}.`,
        )
      }
      opcoes = limpas
    }

    return {
      ordem: indice,
      texto,
      tipo: tipo as TipoPergunta,
      escala_min: escalaMin,
      escala_max: escalaMax,
      opcoes,
      obrigatoria: pergunta.obrigatoria === true,
      idExistente: textoOuNull(pergunta.id),
    }
  })
}

/** A pergunta do corpo sem o vínculo com a gravada — o que vai para o banco. */
function semVinculo({ idExistente: _ignorado, ...campos }: PerguntaDoCorpo) {
  return campos
}

/** O teto do PostgREST por leitura (`max_rows` do config.toml). */
const PAGINA = 1000

/**
 * Lê TODAS as linhas de uma consulta, de mil em mil. Uma leitura só para em
 * 1000 linhas sem avisar — e uma entrevista de 27 perguntas passa disso em
 * menos de quarenta respostas. `consulta` precisa de ordem estável.
 */
async function lerTudo<T>(
  consulta: (de: number, ate: number) => PromiseLike<{ data: unknown; error: unknown }>,
): Promise<T[]> {
  const linhas: T[] = []
  for (let de = 0; ; de += PAGINA) {
    const { data, error } = await consulta(de, de + PAGINA - 1)
    if (error) throw error
    const pagina = (data ?? []) as T[]
    linhas.push(...pagina)
    if (pagina.length < PAGINA) return linhas
  }
}

/* ─────────────────────────────── Buscas ────────────────────────────────── */

/** Busca a pesquisa; 404 se não existir. */
export async function buscarPesquisa(id: string): Promise<Pesquisa> {
  const { data, error } = await supabaseAdmin
    .from('pesquisas')
    .select('*')
    .eq('id', id)
    .maybeSingle()
  if (error) throw error
  if (!data) throw new PesquisasError(404, 'Pesquisa não encontrada.')
  return data as Pesquisa
}

/** Perguntas da pesquisa, na ordem do questionário. */
export async function buscarPerguntas(pesquisaId: string): Promise<Pergunta[]> {
  const { data, error } = await supabaseAdmin
    .from('pesquisa_perguntas')
    .select('*')
    .eq('pesquisa_id', pesquisaId)
    .order('ordem', { ascending: true })
  if (error) throw error
  return (data ?? []) as Pergunta[]
}

/** Insere as perguntas de uma pesquisa e as devolve na ordem. */
async function inserirPerguntas(
  pesquisaId: string,
  perguntas: Omit<Pergunta, 'id' | 'pesquisa_id' | 'obrigatoria'>[] | ReturnType<typeof semVinculo>[],
): Promise<Pergunta[]> {
  const { data, error } = await supabaseAdmin
    .from('pesquisa_perguntas')
    .insert(perguntas.map((p) => ({ ...p, pesquisa_id: pesquisaId })))
    .select('*')
    .order('ordem', { ascending: true })
  if (error) throw error
  return (data ?? []) as Pergunta[]
}

/* ─────────────────────────── CRUD da pesquisa ──────────────────────────── */

/**
 * POST /api/pesquisas — RH cria a pesquisa com as perguntas no mesmo body.
 */
export async function criarPesquisa(
  user: AuthUser,
  body: PesquisasBody,
): Promise<PesquisaCompleta> {
  const perguntas = extrairPerguntas(body)

  const { data, error } = await supabaseAdmin
    .from('pesquisas')
    .insert({ ...extrairCabecalho(body), criado_por: user.id })
    .select('*')
    .single()
  if (error) throw error
  const pesquisa = data as Pesquisa

  return { pesquisa, perguntas: await inserirPerguntas(pesquisa.id, perguntas.map(semVinculo)) }
}

/**
 * PUT /api/pesquisas/:id — RH edita o cabeçalho (inclui status) e, quando o
 * body traz `perguntas`, o questionário.
 *
 * AS PERGUNTAS SÃO ATUALIZADAS NO LUGAR (0113), pelo id que o editor manda.
 * Antes era delete + insert de TODAS — e o delete cascateia os itens
 * respondidos: salvar só a mensagem de abertura da pesquisa de desligamento
 * apagava todas as respostas dela. Agora:
 *   • pergunta com id da gravada e o MESMO tipo → atualizada, respostas ficam;
 *   • pergunta sem id, ou que trocou de tipo → inserida como nova (trocar o
 *     tipo muda o formato da resposta: as antigas saem com a pergunta velha);
 *   • pergunta gravada que não veio no corpo → apagada, com as respostas dela.
 * Sem `perguntas` no body (ex.: encerrar/reabrir), nada no questionário muda.
 */
export async function atualizarPesquisa(
  _user: AuthUser,
  id: string,
  body: PesquisasBody,
): Promise<PesquisaCompleta> {
  await buscarPesquisa(id)

  const substituir = body.perguntas != null
  const perguntas = substituir ? extrairPerguntas(body) : null

  const { data, error } = await supabaseAdmin
    .from('pesquisas')
    .update(extrairCabecalho(body))
    .eq('id', id)
    .select('*')
    .single()
  if (error) throw error
  const pesquisa = data as Pesquisa

  if (perguntas == null) {
    return { pesquisa, perguntas: await buscarPerguntas(id) }
  }

  const gravadas = new Map((await buscarPerguntas(id)).map((p) => [p.id, p]))
  const mantidas = new Set<string>()
  const novas: ReturnType<typeof semVinculo>[] = []
  const atualizacoes: PromiseLike<{ error: unknown }>[] = []
  for (const p of perguntas) {
    const gravada = p.idExistente != null ? gravadas.get(p.idExistente) : undefined
    if (gravada != null && gravada.tipo === p.tipo && !mantidas.has(gravada.id)) {
      mantidas.add(gravada.id)
      atualizacoes.push(
        supabaseAdmin.from('pesquisa_perguntas').update(semVinculo(p)).eq('id', gravada.id),
      )
    } else {
      novas.push(semVinculo(p))
    }
  }

  const removidas = [...gravadas.keys()].filter((g) => !mantidas.has(g))
  if (removidas.length > 0) {
    const { error: delError } = await supabaseAdmin
      .from('pesquisa_perguntas')
      .delete()
      .in('id', removidas)
    if (delError) throw delError
  }
  for (const r of await Promise.all(atualizacoes)) if (r.error) throw r.error
  if (novas.length > 0) await inserirPerguntas(id, novas)

  return { pesquisa, perguntas: await buscarPerguntas(id) }
}

/**
 * DELETE /api/pesquisas/:id — RH exclui a pesquisa (perguntas, respostas e
 * itens caem por cascade).
 */
export async function excluirPesquisa(_user: AuthUser, id: string): Promise<void> {
  await buscarPesquisa(id)
  const { error } = await supabaseAdmin.from('pesquisas').delete().eq('id', id)
  if (error) throw error
}

/* ─────────────────────────────── Responder ─────────────────────────────── */

/** Como a rota cobra as respostas que faltam. */
export interface ExigenciaDaResposta {
  /**
   * TODA pergunta exige resposta, e não só as marcadas como obrigatórias.
   *
   * É o que o FORMULÁRIO DE SAÍDA manda (ver `responderConvite`): a entrevista
   * de desligamento é respondida uma vez só na vida da pessoa, e o acesso dela
   * cai no clique seguinte — pergunta pulada ali não tem segunda chance. A
   * pesquisa de clima continua como era, cobrando só o que o RH marcou.
   */
  todasObrigatorias?: boolean
}

/**
 * Pergunta de escolha que chegou SEM opções cadastradas: não há o que marcar.
 *
 * Três perguntas importadas do portal anterior estão nesse estado. Elas ficam
 * fora da cobrança de "toda pergunta é obrigatória" porque exigir resposta de
 * uma pergunta sem alternativas prenderia no formulário alguém que já está
 * desligado — sem RH do outro lado e sem outra tela para ir. A tela do
 * formulário avisa e deixa seguir (`respondivel`, no frontend).
 */
function semOpcoesCadastradas(p: Pergunta): boolean {
  // A pergunta de colaborador entra aqui também: na entrevista de saída quem
  // responde é um desligado, que não recebe a lista de colegas — a tela a pula
  // com aviso, e o servidor não pode cobrá-la.
  return TIPOS_COM_OPCOES.includes(p.tipo) && (p.opcoes ?? []).length === 0 || p.tipo === TIPO_COLABORADOR
}

/**
 * Valida os itens do corpo contra as perguntas da pesquisa e devolve as linhas
 * prontas para `pesquisa_resposta_itens`.
 *
 * Saiu de dentro de `responderPesquisa` quando o formulário de saída passou a
 * gravar resposta por outro caminho (o link de uso único, em `saida.service`).
 * As duas rotas precisam da MESMA leitura do que é um valor válido: se uma
 * afrouxasse, a apuração passaria a somar valores que a outra recusa.
 */
export function montarItensDaResposta(
  perguntas: Pergunta[],
  brutos: unknown,
  { todasObrigatorias = false }: ExigenciaDaResposta = {},
): Omit<RespostaItem, 'id' | 'resposta_id'>[] {
  /*
   * Envio vazio é recusado — menos quando não há NADA respondível no
   * formulário. Esse caso só existe no formulário de saída, e é o mesmo motivo
   * de `semOpcoesCadastradas`: recusar ali seria trancar a pessoa num
   * formulário que ela não tem como preencher.
   */
  const vazioAceitavel = todasObrigatorias && perguntas.every(semOpcoesCadastradas)
  if (!Array.isArray(brutos) || (brutos.length === 0 && !vazioAceitavel)) {
    throw new PesquisasError(400, 'Envie as respostas das perguntas da pesquisa.')
  }
  const porId = new Map(perguntas.map((p) => [p.id, p]))

  const itens = brutos.map((bruto) => {
    const item = (bruto ?? {}) as PesquisasBody
    const perguntaId = textoOuNull(item.pergunta_id)
    const pergunta = perguntaId != null ? porId.get(perguntaId) : undefined
    if (!pergunta) {
      throw new PesquisasError(400, 'Resposta enviada para uma pergunta que não é desta pesquisa.')
    }

    let valorNum: number | null = null
    let valorTexto: string | null = null
    let valorOpcao: string | null = null
    let valorOpcoes: string[] | null = null

    if (pergunta.tipo === 'escala') {
      const num = Number(item.valor_num)
      if (
        !Number.isFinite(num) ||
        (pergunta.escala_min != null && num < pergunta.escala_min) ||
        (pergunta.escala_max != null && num > pergunta.escala_max)
      ) {
        throw new PesquisasError(400, `Valor fora da escala na pergunta “${pergunta.texto}”.`)
      }
      valorNum = num
    } else if (pergunta.tipo === 'numero') {
      const num = Number(item.valor_num)
      if (!Number.isFinite(num)) {
        throw new PesquisasError(400, `Informe um número na pergunta “${pergunta.texto}”.`)
      }
      valorNum = num
    } else if ((TIPOS_DE_ESCOLHA as readonly string[]).includes(pergunta.tipo)) {
      const opcao = textoOuNull(item.valor_opcao)
      /**
       * Pergunta de escolha SEM opções cadastradas não é respondível, e o erro
       * diz isso em vez de acusar a resposta. Três perguntas importadas do
       * portal anterior estão nesse estado: as opções não existiam na fonte, e
       * inventá-las mudaria o que se está perguntando às pessoas.
       */
      if ((pergunta.opcoes ?? []).length === 0) {
        throw new PesquisasError(
          400,
          `A pergunta “${pergunta.texto}” ainda não tem opções de resposta cadastradas. Peça ao RH para completá-la.`,
        )
      }
      if (opcao == null || !(pergunta.opcoes ?? []).includes(opcao)) {
        throw new PesquisasError(400, `Opção inválida na pergunta “${pergunta.texto}”.`)
      }
      valorOpcao = opcao
    } else if (pergunta.tipo === TIPO_COLABORADOR) {
      // O ID do perfil escolhido. Que ele é de um colaborador ATIVO, quem
      // confere é `conferirColaboradoresEscolhidos`, que precisa do banco.
      const escolhido = textoOuNull(item.valor_opcao)
      if (escolhido != null && !UUID_RE.test(escolhido)) {
        throw new PesquisasError(400, `Colaborador inválido na pergunta “${pergunta.texto}”.`)
      }
      valorOpcao = escolhido
    } else if (pergunta.tipo === TIPO_MULTIPLA) {
      if ((pergunta.opcoes ?? []).length === 0) {
        throw new PesquisasError(
          400,
          `A pergunta “${pergunta.texto}” ainda não tem opções de resposta cadastradas. Peça ao RH para completá-la.`,
        )
      }
      const marcadas = Array.isArray(item.valor_opcoes)
        ? [...new Set(item.valor_opcoes.map((o) => textoOuNull(o)).filter((o): o is string => o != null))]
        : []
      if (marcadas.some((o) => !(pergunta.opcoes ?? []).includes(o))) {
        throw new PesquisasError(400, `Opção inválida na pergunta “${pergunta.texto}”.`)
      }
      // Nenhuma marcada é o mesmo que não ter respondido: vale o null, e a
      // checagem de obrigatória abaixo decide se isso pode.
      valorOpcoes = marcadas.length > 0 ? marcadas : null
    } else {
      // texto, resposta_curta, resposta_longa e data: tudo texto livre. A data
      // vem como 'AAAA-MM-DD' do <input type="date">, e guardar como texto
      // preserva o que a pessoa mandou sem impor fuso a uma resposta anônima.
      valorTexto = textoOuNull(item.valor_texto)
    }

    /*
     * O COMENTÁRIO é sempre opcional e independe do tipo: ele acompanha a
     * resposta, não a substitui. Guardá-lo em `valor_texto` faria a apuração
     * confundir "o que a pessoa escolheu e comentou" com "o que ela escreveu
     * como resposta" nos tipos de texto — ver o rodapé da migration 0081.
     */
    return {
      pergunta_id: pergunta.id,
      valor_num: valorNum,
      valor_texto: valorTexto,
      valor_opcao: valorOpcao,
      valor_opcoes: valorOpcoes,
      comentario: textoOuNull(item.comentario),
    }
  })

  /*
   * AS OBRIGATÓRIAS (0113). A tela do formulário já não deixa avançar sem
   * resposta; esta é a checagem que vale, porque o corpo pode vir de qualquer
   * lugar. Comentário sozinho não é resposta.
   */
  const comResposta = new Set(
    itens
      .filter(
        (i) =>
          i.valor_num != null || i.valor_texto != null || i.valor_opcao != null || i.valor_opcoes != null,
      )
      .map((i) => i.pergunta_id),
  )
  const faltando = perguntas.filter((p) => {
    if (comResposta.has(p.id)) return false
    if (p.obrigatoria) return true
    // `todasObrigatorias` é o formulário de saída: lá não se pula pergunta. A
    // que não tem como ser respondida fica fora (ver `semOpcoesCadastradas`).
    return todasObrigatorias && !semOpcoesCadastradas(p)
  })
  if (faltando.length > 0) {
    throw new PesquisasError(
      400,
      faltando.length === 1
        ? `Responda a pergunta obrigatória “${faltando[0].texto}”.`
        : `Faltam ${faltando.length} perguntas obrigatórias, começando por “${faltando[0].texto}”.`,
    )
  }
  return itens
}

/**
 * POST /api/pesquisas/:id/responder — qualquer autenticado responde para SI.
 * Valida: pesquisa ativa e não expirada; usuário no público-alvo (setor do
 * profile); resposta única por usuário; e cada item apontando a uma pergunta
 * da pesquisa, com o valor no formato do tipo.
 */
export async function responderPesquisa(
  user: AuthUser,
  id: string,
  body: PesquisasBody,
): Promise<{ resposta: Resposta; itens: RespostaItem[] }> {
  const pesquisa = await buscarPesquisa(id)

  if (pesquisa.status !== 'ativa') {
    throw new PesquisasError(400, 'Esta pesquisa está encerrada e não aceita mais respostas.')
  }
  if (pesquisa.data_expiracao != null && pesquisa.data_expiracao < hojeIso()) {
    throw new PesquisasError(400, 'Esta pesquisa expirou e não aceita mais respostas.')
  }

  // Público-alvo: o setor vem do profile no banco (nunca de input do usuário).
  const { data: perfil, error: perfilError } = await supabaseAdmin
    .from('profiles')
    .select('setor')
    .eq('id', user.id)
    .maybeSingle()
  if (perfilError) throw perfilError
  if (pesquisa.alvo === 'setor' && pesquisa.setor !== (perfil?.setor ?? null)) {
    if (!rhIrrestrito(user)) {
      throw new PesquisasError(403, 'Esta pesquisa é destinada a outro setor.')
    }
  }

  // Resposta única por usuário.
  const { data: jaRespondeu, error: jaError } = await supabaseAdmin
    .from('pesquisa_respostas')
    .select('id')
    .eq('pesquisa_id', id)
    .eq('user_id', user.id)
    .maybeSingle()
  if (jaError) throw jaError
  if (jaRespondeu) throw new PesquisasError(409, 'Você já respondeu esta pesquisa.')

  const perguntas = await buscarPerguntas(id)
  const itens = montarItensDaResposta(perguntas, body.itens)
  await conferirColaboradoresEscolhidos(perguntas, itens)

  const { data: dataResposta, error: respostaError } = await supabaseAdmin
    .from('pesquisa_respostas')
    .insert({ pesquisa_id: id, user_id: user.id })
    .select('*')
    .single()
  if (respostaError) throw respostaError
  const resposta = dataResposta as Resposta

  const { data: dataItens, error: itensError } = await supabaseAdmin
    .from('pesquisa_resposta_itens')
    .insert(itens.map((i) => ({ ...i, resposta_id: resposta.id })))
    .select('*')
  if (itensError) throw itensError

  return { resposta, itens: (dataItens ?? []) as RespostaItem[] }
}

/* ──────────────── A PERGUNTA "COLABORADORES" (0142) ───────────────────── */

/** Um colaborador como a lista da pergunta o mostra. */
export interface ColaboradorDaPesquisa {
  id: string
  nome: string | null
  setor: string | null
}

/**
 * Os colaboradores ATIVOS: perfil sem linha em `desligamentos` e fora da conta
 * de administração protegida (0074). Pelo servidor, e não pela tela, porque o
 * RLS de `profiles` mostra a um colaborador só ele e o próprio time.
 */
async function colaboradoresAtivos(): Promise<ColaboradorDaPesquisa[]> {
  const [{ data: perfis, error: perfisError }, { data: desligados, error: desligError }] = await Promise.all([
    supabaseAdmin.from('profiles').select('id, nome, setor, protegido'),
    supabaseAdmin.from('desligamentos').select('user_id'),
  ])
  if (perfisError) throw perfisError
  if (desligError) throw desligError
  const fora = new Set((desligados ?? []).map((d) => d.user_id as string))
  return ((perfis ?? []) as (ColaboradorDaPesquisa & { protegido?: boolean | null })[])
    .filter((p) => !fora.has(p.id) && p.protegido !== true)
    .map((p) => ({ id: p.id, nome: p.nome, setor: p.setor }))
    .sort((a, b) => (a.nome ?? '').localeCompare(b.nome ?? '', 'pt-BR'))
}

/**
 * GET /api/pesquisas/:id/colaboradores — a lista da pergunta "Colaboradores".
 *
 * Só para pesquisa que TEM essa pergunta: sem ela, a rota não serve a lista de
 * pessoas da empresa a quem pedir. E a pesquisa precisa estar ativa (o RH, que
 * edita, vê sempre).
 */
export async function colaboradoresDaPesquisa(
  user: AuthUser,
  id: string,
): Promise<ColaboradorDaPesquisa[]> {
  const pesquisa = await buscarPesquisa(id)
  if (pesquisa.status !== 'ativa' && user.papel !== 'rh') {
    throw new PesquisasError(400, 'Esta pesquisa está encerrada.')
  }
  const perguntas = await buscarPerguntas(id)
  if (!perguntas.some((p) => p.tipo === TIPO_COLABORADOR)) {
    throw new PesquisasError(404, 'Esta pesquisa não tem pergunta de colaborador.')
  }
  return colaboradoresAtivos()
}

/**
 * Quem foi escolhido numa pergunta "Colaboradores" é um colaborador ATIVO?
 * A tela só oferece ativos; esta é a conferência que vale, porque o corpo pode
 * vir de qualquer lugar.
 */
async function conferirColaboradoresEscolhidos(
  perguntas: Pergunta[],
  itens: { pergunta_id: string; valor_opcao: string | null }[],
): Promise<void> {
  const daPergunta = new Set(perguntas.filter((p) => p.tipo === TIPO_COLABORADOR).map((p) => p.id))
  const escolhidos = itens.filter((i) => daPergunta.has(i.pergunta_id) && i.valor_opcao != null)
  if (escolhidos.length === 0) return
  const ativos = new Set((await colaboradoresAtivos()).map((c) => c.id))
  const invalido = escolhidos.find((i) => !ativos.has(i.valor_opcao as string))
  if (invalido) {
    const pergunta = perguntas.find((p) => p.id === invalido.pergunta_id)
    throw new PesquisasError(400, `Escolha um colaborador ativo na pergunta “${pergunta?.texto ?? ''}”.`)
  }
}

/** "Nome · Setor" — como o colaborador aparece na lista e nos resultados. */
function rotuloDoColaborador(c: { nome: string | null; setor: string | null } | undefined): string {
  const nome = c?.nome?.trim() || 'Colaborador removido'
  const setor = c?.setor?.trim()
  return setor ? `${nome} · ${setor}` : nome
}

/* ─────────────── AS RESPOSTAS UMA A UMA, E A EXCLUSÃO (RH) ─────────────── */

/** Uma resposta inteira, com quem respondeu — a aba Resultados as lista. */
export interface RespostaIndividual {
  id: string
  user_id: string
  nome: string | null
  setor: string | null
  created_at: string
  itens: Omit<RespostaItem, 'id' | 'resposta_id'>[]
}

/**
 * GET /api/pesquisas/:id/respostas — RH. As respostas desta pesquisa, uma por
 * pessoa, da mais recente para a mais antiga.
 *
 * As pesquisas do portal são IDENTIFICADAS (o convite por e-mail não promete
 * anonimato, e os resultados já mostram o nome nas respostas abertas); aqui o
 * RH só passa a ler cada formulário inteiro em vez do agregado.
 *
 * `colaboradores` traduz o ID gravado nas perguntas "Colaboradores" (0142) em
 * "Nome · Setor" — inclusive de quem já saiu, porque a resposta é da época.
 */
export async function respostasIndividuais(
  _user: AuthUser,
  id: string,
): Promise<{ respostas: RespostaIndividual[]; colaboradores: Record<string, string> }> {
  await buscarPesquisa(id)
  const perguntas = await buscarPerguntas(id)

  const { data: dataRespostas, error: respostasError } = await supabaseAdmin
    .from('pesquisa_respostas')
    .select('id, pesquisa_id, user_id, created_at')
    .eq('pesquisa_id', id)
    .order('created_at', { ascending: false })
  if (respostasError) throw respostasError
  const respostas = (dataRespostas ?? []) as Resposta[]
  if (respostas.length === 0) return { respostas: [], colaboradores: {} }

  const ids = respostas.map((r) => r.id)
  const lotes: string[][] = []
  for (let i = 0; i < ids.length; i += 200) lotes.push(ids.slice(i, i + 200))
  const itens = (
    await Promise.all(
      lotes.map((lote) =>
        lerTudo<RespostaItem>((de, ate) =>
          supabaseAdmin
            .from('pesquisa_resposta_itens')
            .select('*')
            .in('resposta_id', lote)
            .order('id')
            .range(de, ate),
        ),
      ),
    )
  ).flat()

  const idsColaborador = new Set(perguntas.filter((p) => p.tipo === TIPO_COLABORADOR).map((p) => p.id))
  const escolhidos = itens
    .filter((i) => idsColaborador.has(i.pergunta_id) && i.valor_opcao != null)
    .map((i) => i.valor_opcao as string)
  const pessoas = [...new Set([...respostas.map((r) => r.user_id), ...escolhidos])]

  const perfis = new Map<string, { nome: string | null; setor: string | null }>()
  for (let i = 0; i < pessoas.length; i += 200) {
    const { data, error } = await supabaseAdmin
      .from('profiles')
      .select('id, nome, setor')
      .in('id', pessoas.slice(i, i + 200))
    if (error) throw error
    for (const p of (data ?? []) as ColaboradorDaPesquisa[]) {
      perfis.set(p.id, { nome: p.nome, setor: p.setor })
    }
  }

  const porResposta = new Map<string, Omit<RespostaItem, 'id' | 'resposta_id'>[]>()
  for (const { id: _id, resposta_id, ...item } of itens) {
    const lista = porResposta.get(resposta_id) ?? []
    lista.push(item)
    porResposta.set(resposta_id, lista)
  }

  const colaboradores: Record<string, string> = {}
  for (const e of escolhidos) colaboradores[e] = rotuloDoColaborador(perfis.get(e))

  return {
    respostas: respostas.map((r) => ({
      id: r.id,
      user_id: r.user_id,
      nome: perfis.get(r.user_id)?.nome ?? null,
      setor: perfis.get(r.user_id)?.setor ?? null,
      created_at: r.created_at,
      itens: porResposta.get(r.id) ?? [],
    })),
    colaboradores,
  }
}

/**
 * DELETE /api/pesquisas/:id/respostas/:respostaId — RH. Apaga uma resposta
 * inteira; os itens vão junto pelo `on delete cascade` (0011).
 *
 * A resposta precisa ser DESTA pesquisa: o id da pesquisa na rota não é
 * enfeite, é a conferência de que o RH apagou o que estava vendo.
 *
 * Com a linha apagada, o `unique (pesquisa_id, user_id)` libera a pessoa para
 * responder de novo, se a pesquisa ainda estiver ativa.
 */
export async function excluirResposta(_user: AuthUser, id: string, respostaId: string): Promise<void> {
  const { data, error } = await supabaseAdmin
    .from('pesquisa_respostas')
    .delete()
    .eq('id', respostaId)
    .eq('pesquisa_id', id)
    .select('id')
  if (error) throw error
  if ((data ?? []).length === 0) {
    throw new PesquisasError(404, 'Resposta não encontrada nesta pesquisa.')
  }
}

/* ─────────────── O CONVITE DA PESQUISA, POR E-MAIL (RH) ────────────────── */

/**
 * O QUE ESTA SEÇÃO FAZ, e por que ela não é o "link de saída" com outro nome.
 *
 * O botão "Link de saída" aparecia em TODA pesquisa, e só serve a UMA: ele abre
 * a lista de DESLIGADOS e entrega o acesso de uso único de cada um. Nas demais
 * pesquisas da empresa ele oferecia ao RH exatamente a tela errada — gente que
 * já saiu, para um questionário que é de quem ficou.
 *
 * Aqui é o contrário, e por isso a mecânica é outra:
 *
 *   • O DESTINATÁRIO É ATIVO E JÁ TEM LOGIN. Não há token a gerar, senha a
 *     sortear nem acesso a revogar: o link abre uma tela que exige a sessão de
 *     sempre, e quem identifica a resposta é ela (ver `responderPesquisa`).
 *   • O LINK É UM SÓ, igual para os trinta destinatários — ele aponta para a
 *     PESQUISA, não para a pessoa.
 *   • REENVIAR É INÓCUO. Nada do que já foi mandado deixa de valer, e ninguém
 *     fica trancado do lado de fora por um segundo clique.
 *
 * ⚠️ NUNCA LANÇA POR CAUSA DE UMA PESSOA. O erro de domínio (pesquisa
 * encerrada, lista vazia) para tudo antes do primeiro envio; depois disso, cada
 * destinatário vira uma LINHA DE RESULTADO. Trinta e-mails num `for` em que o
 * décimo estoura deixariam vinte pessoas sem convite e o RH sem saber quais —
 * e clicar de novo remandaria para os dez primeiros.
 */

/**
 * O teto de destinatários por clique. É o tamanho da empresa com folga, e
 * existe para o caso de um `user_ids` vindo de qualquer lugar que não seja a
 * tela: trinta mil envios num request é um jeito de derrubar a função e de
 * queimar a cota do Resend de uma vez.
 */
const LIMITE_DE_CONVITES = 500

/** O que aconteceu com UM destinatário. O mesmo vocabulário de `lib/email`. */
export interface ConviteEnviado {
  user_id: string
  nome: string | null
  /** Para qual caixa foi, quando foi. */
  destino: string | null
  status: StatusDoEnvio
  /** O motivo de não ter ido: `sem_email`, `ja_respondeu`, erro do Resend… */
  error: string | null
}

export interface EnvioDosConvites {
  /** Quantos vieram no pedido. */
  total: number
  /** Quantos e-mails o Resend aceitou. */
  enviados: number
  /** O endereço que foi mandado — o mesmo para todos; a tela o exibe. */
  link: string
  /** Uma linha por destinatário, na ordem em que chegaram. */
  resultados: ConviteEnviado[]
}

/** O mesmo formato de `saida.service` — e-mail que não é e-mail não vale. */
const EMAIL_DE_CONTATO_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/**
 * Os ids do corpo, limpos: sem repetido, sem vazio e sem o que não é string.
 *
 * O REPETIDO SAI AQUI, e não na tela. A mesma pessoa duas vezes na lista seriam
 * dois e-mails idênticos na caixa dela, e o segundo chegaria depois de o
 * primeiro já ter sido contado como enviado.
 */
function extrairUserIds(body: PesquisasBody): string[] {
  const bruto = body.user_ids
  if (!Array.isArray(bruto)) {
    throw new PesquisasError(400, 'Escolha ao menos uma pessoa para receber o formulário.')
  }

  const ids: string[] = []
  const vistos = new Set<string>()
  for (const valor of bruto) {
    if (typeof valor !== 'string') continue
    const id = valor.trim()
    if (id === '' || vistos.has(id)) continue
    vistos.add(id)
    ids.push(id)
  }

  if (ids.length === 0) {
    throw new PesquisasError(400, 'Escolha ao menos uma pessoa para receber o formulário.')
  }
  if (ids.length > LIMITE_DE_CONVITES) {
    throw new PesquisasError(
      400,
      `São ${ids.length} destinatários de uma vez, e o limite é ${LIMITE_DE_CONVITES}. Envie em partes.`,
    )
  }
  return ids
}

/**
 * Para qual caixa o convite de cada pessoa vai — e a ordem é O CONTRÁRIO da do
 * acesso de saída, de propósito.
 *
 * Lá (`emailDeContato`, em `saida.service.ts`) o pessoal vem primeiro porque o
 * corporativo é a caixa que o TI desativa no dia do desligamento. AQUI quem
 * recebe está no quadro, trabalhando, e o e-mail da CONTA é literalmente o
 * login que o link vai pedir na outra ponta — mandar o convite para outro
 * endereço é convidar a pessoa a tentar entrar com a caixa errada.
 *
 * `fichas.email_pessoal` fica de reserva para quem não tem e-mail no Auth (é
 * possível: o login do portal também aceita CPF e CNPJ).
 *
 * Os e-mails do Auth vêm de UMA varredura paginada, e não de um `getUserById`
 * por pessoa: são até 500 destinatários, e 500 idas ao Auth estouram o
 * orçamento de uma Edge Function sozinhas. Mesmo padrão de
 * `solides.service.listarCandidatos`.
 */
async function emailsDeContato(userIds: string[]): Promise<Map<string, string>> {
  const porId = new Map<string, string>()
  const procurados = new Set(userIds)

  for (let pagina = 1; pagina <= 20; pagina += 1) {
    const { data, error } = await supabaseAdmin.auth.admin.listUsers({ page: pagina, perPage: 200 })
    if (error) throw error
    for (const u of data.users) {
      const email = (u.email ?? '').trim()
      if (procurados.has(u.id) && EMAIL_DE_CONTATO_RE.test(email)) porId.set(u.id, email)
    }
    if (data.users.length < 200) break
  }

  const faltam = userIds.filter((id) => !porId.has(id))
  if (faltam.length > 0) {
    const { data } = await supabaseAdmin
      .from('fichas')
      .select('user_id, email_pessoal')
      .in('user_id', faltam)
    for (const f of (data ?? []) as { user_id: string; email_pessoal?: string | null }[]) {
      const pessoal = (f.email_pessoal ?? '').trim()
      if (EMAIL_DE_CONTATO_RE.test(pessoal)) porId.set(f.user_id, pessoal)
    }
  }

  return porId
}

/** O perfil, só com o que a conferência de cada destinatário precisa. */
interface PerfilDoConvidado {
  nome: string | null
  setor: string | null
  protegido: boolean | null
}

/**
 * POST /api/pesquisas/:id/convites (RH) — manda o link do formulário para as
 * pessoas escolhidas na tela.
 *
 * A PESQUISA É CONFERIDA UMA VEZ, antes de tudo: encerrada ou expirada não
 * manda e-mail nenhum. É erro de domínio porque o problema é do pedido inteiro,
 * não de um destinatário — e porque um convite para um formulário que recusa
 * respostas é pior do que nenhum convite.
 *
 * CADA PESSOA É CONFERIDA DE NOVO AQUI, e não só na tela. As cinco recusas
 * abaixo são as mesmas que a lista do RH já aplica, e repeti-las não é
 * desconfiança do frontend: `user_ids` é input, e a tela pode estar olhando um
 * quadro de dez minutos atrás — alguém desligado nesse intervalo receberia um
 * convite para entrar num portal que não abre mais para ele.
 */
export async function enviarConvitesDaPesquisa(
  _user: AuthUser,
  id: string,
  body: PesquisasBody,
): Promise<EnvioDosConvites> {
  const pesquisa = await buscarPesquisa(id)

  if (pesquisa.status !== 'ativa') {
    throw new PesquisasError(400, 'Esta pesquisa está encerrada e não aceita mais respostas.')
  }
  if (pesquisa.data_expiracao != null && pesquisa.data_expiracao < hojeIso()) {
    throw new PesquisasError(400, 'Esta pesquisa expirou e não aceita mais respostas.')
  }

  const ids = extrairUserIds(body)

  const { data: perfisData, error: perfisError } = await supabaseAdmin
    .from('profiles')
    .select('id, nome, setor, protegido')
    .in('id', ids)
  if (perfisError) throw perfisError
  const perfilPorId = new Map<string, PerfilDoConvidado>()
  for (const p of (perfisData ?? []) as Record<string, unknown>[]) {
    perfilPorId.set(p.id as string, {
      nome: (p.nome as string | null) ?? null,
      setor: (p.setor as string | null) ?? null,
      protegido: (p.protegido as boolean | null) ?? null,
    })
  }

  const { data: desligadosData, error: desligadosError } = await supabaseAdmin
    .from('desligamentos')
    .select('user_id')
    .in('user_id', ids)
  if (desligadosError) throw desligadosError
  const desligados = new Set((desligadosData ?? []).map((d) => (d as { user_id: string }).user_id))

  const { data: respostasData, error: respostasError } = await supabaseAdmin
    .from('pesquisa_respostas')
    .select('user_id')
    .eq('pesquisa_id', id)
    .in('user_id', ids)
  if (respostasError) throw respostasError
  const jaResponderam = new Set(
    (respostasData ?? []).map((r) => (r as { user_id: string }).user_id),
  )

  const emails = await emailsDeContato(ids)
  const link = linkDoFormulario(URL_DO_PORTAL, pesquisa.id)

  const resultados: ConviteEnviado[] = []
  for (const userId of ids) {
    const perfil = perfilPorId.get(userId)
    const nome = perfil?.nome ?? null

    const parado = (error: string, destino: string | null = null): void => {
      resultados.push({ user_id: userId, nome, destino, status: 'skipped', error })
    }

    if (perfil == null) {
      parado('sem_perfil')
      continue
    }
    // A conta de administração do portal (0074) não recebe pesquisa: ela não é
    // uma pessoa, e o backend já a recusa em todo ato do Cadastro.
    if (perfil.protegido === true) {
      parado('conta_protegida')
      continue
    }
    if (desligados.has(userId)) {
      parado('desligado')
      continue
    }
    if (pesquisa.alvo === 'setor' && pesquisa.setor !== perfil.setor) {
      parado('fora_do_alvo')
      continue
    }
    // Quem já respondeu não recebe de novo: o link abriria uma tela que só diz
    // "você já respondeu", e um segundo e-mail lido como cobrança é pior do que
    // silêncio.
    if (jaResponderam.has(userId)) {
      parado('ja_respondeu')
      continue
    }

    const destino = emails.get(userId) ?? null
    if (destino == null) {
      parado('sem_email')
      continue
    }

    const envio = await enviarEmail(
      destino,
      assuntoDoConviteDePesquisa(nome ?? '', pesquisa.nome),
      montarEmailDoConviteDePesquisa({
        nome: nome ?? '',
        pesquisa: pesquisa.nome,
        descricao: pesquisa.descricao,
        link,
        expiraEm: pesquisa.data_expiracao,
      }),
    )
    resultados.push({ user_id: userId, nome, destino, status: envio.status, error: envio.error })
  }

  return {
    total: ids.length,
    enviados: resultados.filter((r) => r.status === 'sent').length,
    link,
    resultados,
  }
}

/* ─────────────────────────────── Resultados ────────────────────────────── */

interface Enps {
  promotores: number
  neutros: number
  detratores: number
  enps: number
}

interface ResultadoPergunta {
  id: string
  ordem: number
  texto: string
  tipo: TipoPergunta
  escala_min: number | null
  escala_max: number | null
  opcoes: string[] | null
  /** Quantidade de respostas recebidas nesta pergunta. */
  respostas: number
  /** escala: média dos valores respondidos. */
  media: number | null
  /** escala: contagem por valor (escala_min..escala_max). */
  distribuicao: { valor: number; quantidade: number }[] | null
  /** escala 0–10: recorte eNPS (promotores 9–10, neutros 7–8, detratores 0–6). */
  enps: Enps | null
  /** multipla_escolha: contagem por opção. */
  contagens: { opcao: string; quantidade: number }[] | null
  /** texto: respostas abertas com o nome do respondente (pesquisa identificada). */
  textos: { nome: string | null; texto: string }[] | null
  /**
   * Comentários livres que acompanham a resposta, em QUALQUER tipo de pergunta
   * (0081). Separado de `textos` de propósito: ali está a resposta, aqui está o
   * que a pessoa quis dizer além dela — e numa entrevista de desligamento é
   * justamente esse "além" que explica a contagem.
   */
  comentarios: { nome: string | null; texto: string }[] | null
}

/**
 * A apuração IMPORTADA de um sistema anterior — agregada, sem respostas
 * individuais por trás.
 *
 * Vem separada de `participacao` de propósito: aquilo é o que este portal
 * contou, isto é o que outro sistema informou. Somar os dois num número só
 * apagaria a diferença entre um dado que se pode auditar linha a linha e um
 * número que chegou pronto — e a tela precisa poder declarar a procedência.
 */
interface ApuracaoImportada {
  respostas: number
  fonte: string
  indicador: number | null
  indicador_rotulo: string | null
  promotores: number | null
  neutros: number | null
  detratores: number | null
  /** eNPS derivado do recorte, quando há recorte. Mesma fórmula da agregação. */
  enps: number | null
  itens: { rotulo: string; valor: number; natureza: 'media' | 'contagem' }[]
}

interface Resultados {
  pesquisa: Pesquisa
  participacao: { total: number }
  perguntas: ResultadoPergunta[]
  /** null quando a pesquisa nasceu neste portal e não tem histórico importado. */
  apuracaoImportada: ApuracaoImportada | null
}

/**
 * GET /api/pesquisas/:id/resultados — RH/C-Level. Agrega via supabaseAdmin:
 * total de respostas e, por pergunta, média/distribuição (escala, com eNPS
 * quando a escala é 0–10), contagem por opção (múltipla escolha) e a lista
 * de respostas abertas com o nome do respondente (texto).
 */
export async function resultadosPesquisa(_user: AuthUser, id: string): Promise<Resultados> {
  const pesquisa = await buscarPesquisa(id)
  const perguntas = await buscarPerguntas(id)

  const { data: dataRespostas, error: respostasError } = await supabaseAdmin
    .from('pesquisa_respostas')
    .select('id, user_id')
    .eq('pesquisa_id', id)
  if (respostasError) throw respostasError
  const respostas = (dataRespostas ?? []) as { id: string; user_id: string }[]

  // Paginado e em lotes: uma leitura só parava em 1000 itens, e o `.in()` com
  // centenas de ids estoura o tamanho da URL.
  const ids = respostas.map((r) => r.id)
  const lotes: string[][] = []
  for (let i = 0; i < ids.length; i += 200) lotes.push(ids.slice(i, i + 200))
  const itens = (
    await Promise.all(
      lotes.map((lote) =>
        lerTudo<RespostaItem>((de, ate) =>
          supabaseAdmin
            .from('pesquisa_resposta_itens')
            .select('*')
            .in('resposta_id', lote)
            .order('id')
            .range(de, ate),
        ),
      ),
    )
  ).flat()

  // Nomes dos respondentes (para as respostas de texto — pesquisa identificada).
  const nomes = new Map<string, string | null>()
  if (respostas.length > 0) {
    const { data: dataPerfis, error: perfisError } = await supabaseAdmin
      .from('profiles')
      .select('id, nome')
      .in(
        'id',
        respostas.map((r) => r.user_id),
      )
    if (perfisError) throw perfisError
    for (const p of (dataPerfis ?? []) as { id: string; nome: string | null }[]) {
      nomes.set(p.id, p.nome)
    }
  }
  const donoDaResposta = new Map(respostas.map((r) => [r.id, r.user_id]))

  // Nome e setor de quem foi ESCOLHIDO nas perguntas "Colaboradores" (0142).
  // Inclui desligados: a apuração mostra quem foi escolhido na época.
  const idsColaborador = new Set(perguntas.filter((p) => p.tipo === TIPO_COLABORADOR).map((p) => p.id))
  const escolhidosIds = [
    ...new Set(
      itens
        .filter((i) => idsColaborador.has(i.pergunta_id) && i.valor_opcao != null)
        .map((i) => i.valor_opcao as string),
    ),
  ]
  const escolhidosPorId = new Map<string, { nome: string | null; setor: string | null }>()
  if (escolhidosIds.length > 0) {
    const { data: dataEscolhidos, error: escolhidosError } = await supabaseAdmin
      .from('profiles')
      .select('id, nome, setor')
      .in('id', escolhidosIds)
    if (escolhidosError) throw escolhidosError
    for (const p of (dataEscolhidos ?? []) as ColaboradorDaPesquisa[]) {
      escolhidosPorId.set(p.id, { nome: p.nome, setor: p.setor })
    }
  }

  const agregadas = perguntas.map((pergunta): ResultadoPergunta => {
    const daPergunta = itens.filter((i) => i.pergunta_id === pergunta.id)

    let media: number | null = null
    let distribuicao: { valor: number; quantidade: number }[] | null = null
    let enps: Enps | null = null
    let contagens: { opcao: string; quantidade: number }[] | null = null
    let textos: { nome: string | null; texto: string }[] | null = null
    let respondidas = 0

    if (pergunta.tipo === 'escala') {
      const valores = daPergunta
        .map((i) => (i.valor_num == null ? null : Number(i.valor_num)))
        .filter((v): v is number => v != null && Number.isFinite(v))
      respondidas = valores.length
      if (valores.length > 0) {
        media = Math.round((valores.reduce((s, v) => s + v, 0) / valores.length) * 10) / 10
      }
      const min = pergunta.escala_min ?? 0
      const max = pergunta.escala_max ?? 0
      distribuicao = []
      for (let v = min; v <= max; v++) {
        distribuicao.push({ valor: v, quantidade: valores.filter((x) => x === v).length })
      }
      if (min === 0 && max === 10 && valores.length > 0) {
        const promotores = valores.filter((v) => v >= 9).length
        const detratores = valores.filter((v) => v <= 6).length
        const neutros = valores.length - promotores - detratores
        enps = {
          promotores,
          neutros,
          detratores,
          enps: Math.round(((promotores - detratores) / valores.length) * 100),
        }
      }
    } else if (pergunta.tipo === 'numero') {
      // Número livre não tem escala nem opção: média e nada mais. Distribuição
      // por valor não faz sentido quando o domínio é aberto.
      const valores = daPergunta
        .map((i) => (i.valor_num == null ? null : Number(i.valor_num)))
        .filter((v): v is number => v != null && Number.isFinite(v))
      respondidas = valores.length
      if (valores.length > 0) {
        media = Math.round((valores.reduce((s, v) => s + v, 0) / valores.length) * 10) / 10
      }
    } else if ((TIPOS_DE_ESCOLHA as readonly string[]).includes(pergunta.tipo)) {
      const escolhas = daPergunta
        .map((i) => i.valor_opcao)
        .filter((o): o is string => o != null)
      respondidas = escolhas.length
      contagens = (pergunta.opcoes ?? []).map((opcao) => ({
        opcao,
        quantidade: escolhas.filter((e) => e === opcao).length,
      }))
    } else if (pergunta.tipo === TIPO_COLABORADOR) {
      // A contagem é por pessoa ESCOLHIDA, da mais votada para a menos; o ID
      // vira "Nome · Setor" aqui (ver `escolhidosPorId`).
      const escolhas = daPergunta.map((i) => i.valor_opcao).filter((o): o is string => o != null)
      respondidas = escolhas.length
      const porPessoa = new Map<string, number>()
      for (const e of escolhas) porPessoa.set(e, (porPessoa.get(e) ?? 0) + 1)
      contagens = [...porPessoa.entries()]
        .map(([pessoa, quantidade]) => ({ opcao: rotuloDoColaborador(escolhidosPorId.get(pessoa)), quantidade }))
        .sort((a, b) => b.quantidade - a.quantidade || a.opcao.localeCompare(b.opcao, 'pt-BR'))
    } else if (pergunta.tipo === TIPO_MULTIPLA) {
      // Cada opção marcada conta um; `respostas` é quantas pessoas marcaram
      // alguma — a soma das contagens passa disso, e é o esperado.
      const marcacoes = daPergunta
        .map((i) => (Array.isArray(i.valor_opcoes) ? i.valor_opcoes : []))
        .filter((m) => m.length > 0)
      respondidas = marcacoes.length
      contagens = (pergunta.opcoes ?? []).map((opcao) => ({
        opcao,
        quantidade: marcacoes.filter((m) => m.includes(opcao)).length,
      }))
    } else {
      textos = daPergunta
        .filter((i) => i.valor_texto != null && i.valor_texto.trim() !== '')
        .map((i) => ({
          nome: nomes.get(donoDaResposta.get(i.resposta_id) ?? '') ?? null,
          texto: i.valor_texto as string,
        }))
      respondidas = textos.length
    }

    // Comentário é de qualquer tipo de pergunta, então fica FORA do if/else
    // acima — que decide o formato da resposta, não o do comentário.
    const comentados = daPergunta
      .filter((i) => i.comentario != null && i.comentario.trim() !== '')
      .map((i) => ({
        nome: nomes.get(donoDaResposta.get(i.resposta_id) ?? '') ?? null,
        texto: i.comentario as string,
      }))

    return {
      id: pergunta.id,
      ordem: pergunta.ordem,
      texto: pergunta.texto,
      tipo: pergunta.tipo,
      escala_min: pergunta.escala_min,
      escala_max: pergunta.escala_max,
      opcoes: pergunta.opcoes,
      respostas: respondidas,
      media,
      distribuicao,
      enps,
      contagens,
      textos,
      comentarios: comentados.length > 0 ? comentados : null,
    }
  })

  return {
    pesquisa,
    participacao: { total: respostas.length },
    perguntas: agregadas,
    apuracaoImportada: await buscarApuracaoImportada(id),
  }
}

/** Lê a apuração agregada que veio de um sistema anterior, se houver. */
async function buscarApuracaoImportada(
  pesquisaId: string,
): Promise<ApuracaoImportada | null> {
  const [{ data: cabecalho, error: erroCabecalho }, { data: itens, error: erroItens }] =
    await Promise.all([
      supabaseAdmin
        .from('pesquisa_apuracao')
        .select('*')
        .eq('pesquisa_id', pesquisaId)
        .maybeSingle(),
      supabaseAdmin
        .from('pesquisa_apuracao_itens')
        .select('rotulo, valor, natureza')
        .eq('pesquisa_id', pesquisaId)
        .order('ordem', { ascending: true }),
    ])
  if (erroCabecalho) throw erroCabecalho
  if (erroItens) throw erroItens
  if (cabecalho == null) return null

  const a = cabecalho as Record<string, unknown>
  const promotores = a.promotores == null ? null : Number(a.promotores)
  const detratores = a.detratores == null ? null : Number(a.detratores)
  const respostas = Number(a.respostas)

  return {
    respostas,
    fonte: String(a.fonte),
    indicador: a.indicador == null ? null : Number(a.indicador),
    indicador_rotulo: (a.indicador_rotulo as string | null) ?? null,
    promotores,
    neutros: a.neutros == null ? null : Number(a.neutros),
    detratores,
    // Mesma fórmula do agregado calculado, para os dois números serem
    // comparáveis: (promotores − detratores) / total × 100.
    enps:
      promotores != null && detratores != null && respostas > 0
        ? Math.round(((promotores - detratores) / respostas) * 100)
        : null,
    itens: ((itens ?? []) as Record<string, unknown>[]).map((i) => ({
      rotulo: String(i.rotulo),
      valor: Number(i.valor),
      natureza: i.natureza as 'media' | 'contagem',
    })),
  }
}

const UUID_DO_VOTO = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

async function recebeuVoto(id: string): Promise<boolean> {
  if (!UUID_DO_VOTO.test(id)) return false

  const { data: saiu, error: erroSaiu } = await supabaseAdmin
    .from('desligamentos')
    .select('user_id')
    .eq('user_id', id)
    .maybeSingle()
  if (erroSaiu) throw erroSaiu
  if (saiu) return false

  const { data: perguntas, error: erroPerguntas } = await supabaseAdmin
    .from('pesquisa_perguntas')
    .select('id')
    .eq('tipo', TIPO_COLABORADOR)
  if (erroPerguntas) throw erroPerguntas
  const ids = (perguntas ?? []).map((p) => (p as { id: string }).id)
  if (ids.length === 0) return false

  const { data, error } = await supabaseAdmin
    .from('pesquisa_resposta_itens')
    .select('id')
    .eq('valor_opcao', id)
    .in('pergunta_id', ids)
    .limit(1)
  if (error) throw error
  return (data?.length ?? 0) > 0
}

export async function fotoDoRanking(id: string): Promise<{ url: string }> {
  if (!(await recebeuVoto(id))) {
    throw new PesquisasError(404, 'Esta pessoa não está no ranking das pesquisas.')
  }

  const { data, error } = await supabaseAdmin
    .from('fichas')
    .select('foto_path')
    .eq('user_id', id)
    .maybeSingle()
  if (error) throw error

  const fotoPath = (data?.foto_path as string | null | undefined) ?? null
  if (!fotoPath) throw new PesquisasError(404, 'Esta pessoa não tem foto anexada.')

  const url = await urlDeImagem(supabaseAdmin.storage, {
    bucket: BUCKET_FOTOS,
    path: fotoPath,
    medida: 'rosto',
    segundos: 300,
  })
  return { url }
}
