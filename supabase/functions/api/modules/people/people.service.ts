import { supabaseAdmin } from '../../_shared/supabaseAdmin.ts'
import { AppError } from '../../_shared/errors.ts'
import type { AuthUser } from '../../_shared/types.ts'
import {
  ENTREVISTA_DESLIGAMENTO_ID,
  agregarPeople,
  hojeIso,
  type AnotacaoSaidaRow,
  type ConviteSaidaRow,
  type ItemSaidaRow,
  type PeopleFontes,
  type PeopleModelo,
  type PerguntaSaidaRow,
  type RespostaSaidaRow,
  type SaidaFontes,
} from './agregacao.ts'

export class PeopleError extends AppError {
  constructor(status: number, message: string) {
    super(status, message)
    this.name = 'PeopleError'
  }
}

/** As catorze fontes do relatório, com as colunas que a agregação consome. */
const FONTES = [
  ['profiles', 'id, nome, papel, setor, cargo, gestor_id, data_contrato, protegido'],
  ['fichas', 'user_id, nascimento, genero, tipo_contrato, valor_mensal'],
  ['desligamentos', 'user_id, motivo, data'],
  ['vagas', 'id, cargo, status, etapa, abertura, preenchimento'],
  ['candidaturas', 'id, vaga_id, created_at'],
  ['solides_perfil', 'user_id, perfil'],
  ['teste_resultados', 'user_id, teste, updated_at'],
  ['metas', 'id, user_id, status, data_venc'],
  ['pdi_planos', 'id, user_id, status'],
  ['pdi_metas', 'id, pdi_id, status'],
  ['pesquisas', 'id, nome, status, alvo'],
  ['pesquisa_perguntas', 'id, pesquisa_id, tipo, escala_min, escala_max'],
  ['pesquisa_respostas', 'id, pesquisa_id, user_id, created_at'],
  ['pesquisa_resposta_itens', 'resposta_id, pergunta_id, valor_num'],
] as const

/** O teto do PostgREST por leitura (`max_rows` do config.toml). */
const PAGINA = 1000

/**
 * Lê TODAS as linhas de uma consulta, de mil em mil. Uma leitura só para em
 * 1000 linhas sem avisar, e as pizzas sairiam faltando gente. `consulta`
 * recebe o intervalo e precisa de ordem estável (`.order('id')`).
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

/** `.in()` com centenas de ids estoura o tamanho da URL: vai em lotes. */
function emLotes<T>(lista: T[], tamanho = 200): T[][] {
  const lotes: T[][] = []
  for (let i = 0; i < lista.length; i += tamanho) lotes.push(lista.slice(i, i + tamanho))
  return lotes
}

/**
 * A entrevista de desligamento (0081 + 0113) — só o que as pizzas usam: os
 * links RESPONDIDOS, as respostas e perguntas da Entrevista de Desligamento,
 * os itens dessas respostas e as anotações do RH. Tudo paginado.
 */
async function lerSaida(): Promise<SaidaFontes> {
  const [convites, respostas, perguntas, anotacoes] = await Promise.all([
    lerTudo<ConviteSaidaRow>((de, ate) =>
      supabaseAdmin
        .from('convites_saida')
        .select('id, pesquisa_id, user_id, respondido_em')
        .not('respondido_em', 'is', null)
        .order('id')
        .range(de, ate),
    ),
    lerTudo<RespostaSaidaRow>((de, ate) =>
      supabaseAdmin
        .from('pesquisa_respostas')
        .select('id, pesquisa_id, user_id')
        .eq('pesquisa_id', ENTREVISTA_DESLIGAMENTO_ID)
        .order('id')
        .range(de, ate),
    ),
    lerTudo<PerguntaSaidaRow>((de, ate) =>
      supabaseAdmin
        .from('pesquisa_perguntas')
        .select('id, pesquisa_id, texto, ordem, tipo, opcoes, escala_min, escala_max')
        .eq('pesquisa_id', ENTREVISTA_DESLIGAMENTO_ID)
        .order('id')
        .range(de, ate),
    ),
    lerTudo<AnotacaoSaidaRow>((de, ate) =>
      supabaseAdmin
        .from('desligamento_anotacoes')
        .select(
          'convite_id, motivo_classificado, evitavel, recontratacao, risco_conhecimento, risco_trabalhista, encaminhar_para',
        )
        .order('convite_id')
        .range(de, ate),
    ),
  ])

  // Só as respostas que vieram por um link — as demais não entram nas pizzas
  // e não precisam ter os itens lidos.
  const pelosLinks = new Set(convites.map((c) => `${c.pesquisa_id}|${c.user_id}`))
  const ids = respostas.filter((r) => pelosLinks.has(`${r.pesquisa_id}|${r.user_id}`)).map((r) => r.id)
  const itens = (
    await Promise.all(
      emLotes(ids).map((lote) =>
        lerTudo<ItemSaidaRow>((de, ate) =>
          supabaseAdmin
            .from('pesquisa_resposta_itens')
            .select('id, resposta_id, pergunta_id, valor_num, valor_opcao, valor_opcoes')
            .in('resposta_id', lote)
            .order('id')
            .range(de, ate),
        ),
      ),
    )
  ).flat()

  return { convites, respostas, perguntas, itens, anotacoes }
}

/** Chaves de `PeopleFontes`, na mesma ordem de FONTES. */
const CHAVES: (keyof PeopleFontes)[] = [
  'perfis',
  'fichas',
  'desligamentos',
  'vagas',
  'candidaturas',
  'solides',
  'testes',
  'metas',
  'pdiPlanos',
  'pdiMetas',
  'pesquisas',
  'perguntas',
  'respostas',
  'itens',
]

/**
 * GET /api/people/relatorio — modelo agregado do relatório.
 *
 * A leitura é service_role porque o relatório é da EMPRESA INTEIRA e as fontes
 * são escopadas por RLS. Um líder, lendo direto do Supabase, enxerga só o
 * próprio perfil, os liderados diretos e a própria ficha: o relatório sairia
 * com headcount menor e turnover zerado, sem nenhum aviso de que está parcial.
 *
 * A rota só admite rh e cfo, e os dois recebem tudo. O recorte por papel abaixo
 * ficou como SEGUNDA barreira: se um dia alguém afrouxar o `requireRole`, o
 * líder que entrar ainda não vê número de dinheiro nem lista de nome. Barreira
 * que só tira dado não custa nada para manter, e some sem alarde se for
 * apagada.
 *
 * O QUE SAI DAQUI: agregados e, nos gráficos que contam gente, a LISTA DE NOMES
 * de cada fatia — é o que a tela mostra no tooltip ("quem são esses líderes?").
 * Nome e nada mais: nenhum id, e-mail, salário ou dado de ficha acompanha a
 * lista. Para o RH e o C-Level, que são quem chega aqui, é a mesma gente que o
 * Cadastro já lista; para qualquer outro papel, `semNomes` abaixo esvazia tudo.
 */
/**
 * Tira as CONTAS PROTEGIDAS do relatório.
 *
 * `profiles.protegido` (0074) marca a conta que administra o portal. Ela é uma
 * pessoa de verdade, mas não é o quadro da empresa — deixá-la aqui somaria uma
 * cabeça a mais no headcount, uma idade na média e um salário na folha.
 *
 * O filtro toca as fontes que são por pessoa. As demais não são: `vagas`,
 * `candidaturas`, `pesquisas` e `perguntas` não têm dono, e `testes` já é
 * recortado pelos ativos derivados de `perfis`.
 *
 * `pdi_metas` não tem dono: ela pendura no `pdi_id`. Sai o PLANO da conta, e a
 * agregação só conta meta de plano presente e ativo — as metas dela vão junto.
 */
export function semAsContasProtegidas(f: PeopleFontes): PeopleFontes {
  const protegidos = new Set(f.perfis.filter((p) => p.protegido === true).map((p) => p.id))
  if (protegidos.size === 0) return f

  // Só as respostas DELA saem; os itens penduram na resposta, não na pessoa, e
  // por isso saem por `resposta_id` — senão a média da pesquisa continuaria
  // contando notas de quem não está no relatório.
  const respostasRemovidas = new Set(
    f.respostas.filter((r) => protegidos.has(r.user_id)).map((r) => r.id),
  )

  return {
    ...f,
    perfis: f.perfis.filter((p) => !protegidos.has(p.id)),
    fichas: f.fichas.filter((x) => !protegidos.has(x.user_id)),
    desligamentos: f.desligamentos.filter((x) => !protegidos.has(x.user_id)),
    solides: f.solides.filter((x) => !protegidos.has(x.user_id)),
    testes: f.testes.filter((x) => !protegidos.has(x.user_id)),
    metas: f.metas.filter((x) => !protegidos.has(x.user_id)),
    pdiPlanos: f.pdiPlanos.filter((x) => !protegidos.has(x.user_id)),
    respostas: f.respostas.filter((r) => !protegidos.has(r.user_id)),
    itens: f.itens.filter((i) => !respostasRemovidas.has(i.resposta_id)),
  }
}

/**
 * O mês pedido pela tela (`?mes=AAAA-MM`), conferido. Ausente ou vazio é o mês
 * corrente. Mês futuro é 400, e não "o mês corrente": devolver outro mês que o
 * pedido faria a tela mostrar um período sob o rótulo de outro.
 */
function mesPedido(mes: unknown): string | undefined {
  if (mes == null || mes === '') return undefined
  if (typeof mes !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(mes)) {
    throw new PeopleError(400, 'Mês inválido. Use o formato AAAA-MM.')
  }
  if (mes > hojeIso().slice(0, 7)) {
    throw new PeopleError(400, 'O mês escolhido ainda não começou.')
  }
  return mes
}

export async function relatorioPeople(user: AuthUser, mes?: unknown): Promise<PeopleModelo> {
  const mesValido = mesPedido(mes)
  const [resultados, saida] = await Promise.all([
    Promise.all(FONTES.map(([tabela, colunas]) => supabaseAdmin.from(tabela).select(colunas))),
    lerSaida(),
  ])

  const falhas = resultados
    .map((r, i) => (r.error ? String(FONTES[i][0]) : ''))
    .filter((t) => t !== '')
  if (falhas.length > 0) {
    throw new PeopleError(500, `Falha ao ler as fontes do relatório: ${falhas.join(', ')}.`)
  }

  const fontes = {
    ...(Object.fromEntries(
      CHAVES.map((chave, i) => [chave, resultados[i].data ?? []]),
    ) as unknown as PeopleFontes),
    saida,
  }

  const modelo = agregarPeople(semAsContasProtegidas(fontes), hojeIso(), mesValido)
  return user.papel === 'lider' ? semNomes(semDinheiro(modelo)) : modelo
}

/**
 * Tira as listas de nome dos gráficos.
 *
 * Mesma ideia do `semDinheiro`: o dado não vem, em vez de vir com uma flag que
 * a tela precisa lembrar de conferir. Os números continuam inteiros — some só
 * quem está em cada fatia.
 */
function semNomes(m: PeopleModelo): PeopleModelo {
  const limpar = <T extends { pessoas?: string[] }>(itens: T[]): T[] =>
    itens.map(({ pessoas: _ignorado, ...resto }) => resto as T)
  return {
    ...m,
    setItems: limpar(m.setItems),
    perfItems: limpar(m.perfItems),
    genItems: limpar(m.genItems),
    leadItems: limpar(m.leadItems),
    turnMonths: limpar(m.turnMonths),
    // Cargo de vaga não é nome de gente, mas o líder não vê vaga externa nem
    // sigilosa no módulo de Vagas — a lista do pipeline sai junto.
    etapaItems: limpar(m.etapaItems),
  }
}

/**
 * Remove os números de folha do modelo do líder.
 *
 * `folhaTotal: null` é o sinal de "não autorizado", e é diferente de `0`, que
 * significa "autorizado, mas nenhuma ficha tem valor informado". O frontend
 * omite o KPI e a seção inteira quando é null — sem flag separada para alguém
 * esquecer de checar, porque o dado simplesmente não vem.
 */
function semDinheiro(m: PeopleModelo): PeopleModelo {
  return { ...m, folhaTotal: null, folhaN: 0, folhaSet: [] }
}
