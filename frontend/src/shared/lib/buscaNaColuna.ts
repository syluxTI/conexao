/**
 * O CATÁLOGO DE COLUNAS de uma tabela — uma lista, dois usos.
 *
 * Mora no shared porque as 53 tabelas do portal estão em 17 arquivos de 13
 * módulos diferentes, e nenhum deles pode importar de um módulo irmão. Nasceu
 * dentro de `modules/financeiro` (onde a pílula de busca foi feita primeiro) e
 * veio para cá no dia em que a segunda aba precisou dele.
 *
 * O MESMO CATÁLOGO alimenta a pílula de busca (`BuscaNaColuna`) e o cabeçalho
 * ordenável (`CabecalhoOrdenavel`). É isso que impede o cabeçalho de oferecer
 * ordenar por uma coluna que a busca não conhece, e vice-versa — e é o que faz
 * caber, numa lista por tabela, o que de outro modo seriam duas.
 *
 * ⚠️ A BUSCA PROCURA O QUE A CÉLULA MOSTRA, e é por isso que cada coluna traz
 *    uma função `texto` em vez de um nome de campo. Quem digita está lendo a
 *    tela: procura "125" olhando para "R$ 125,00", "10/08" olhando para
 *    "10/08/2026" e "Ana" olhando para um nome que no banco é um UUID. Buscar
 *    no dado cru não acharia nenhum dos três.
 *
 * ⚠️ O `label` TEM QUE SER O MESMO TEXTO DO `<th>`, e é o catálogo que garante
 *    isso: o cabeçalho é desenhado a partir dele. Duas grafias para a mesma
 *    coluna ("Área" no cabeçalho, "Setor" no dropdown) fariam quem procura
 *    duvidar se está no lugar certo.
 */

import { filtrarPorTexto } from './ordenacaoDeTabela'
/* `comoData` já reconhece o `dd/mm/aaaa` que o portal escreve e devolve ISO.
   Reaproveitá-la é o que impede o recorte de data de ter uma segunda ideia de
   "o que é uma data" — foi ela que o `ordenarPorCatalogo` já usa para não
   ordenar 01/12/2025 depois de 02/01/2026. */
import { comoData } from './ordenarPorCatalogo'
import { rotuloDoMes } from './meses'

export interface ColunaBuscavel<L> {
  chave: string
  label: string
  /** O texto que aquela célula mostra — é nele que a busca procura. */
  texto: (linha: L) => string
  /**
   * A grandeza de ORDENAÇÃO, quando o texto da célula não serve para ordenar.
   *
   * Quase sempre serve: `grandezaDoTexto` reconhece o dinheiro e a data que o
   * portal escreve e devolve número e ISO. Isto é o escape para o que ela não
   * alcança — a coluna cujo texto é COMPOSTO (o valor mais a linha de apoio, o
   * status mais a justificativa) e a que se lê melhor fora da ordem alfabética.
   *
   * `null` = esta linha não tem o dado, e vai para o fim nas duas direções.
   */
  ordenarPor?: (linha: L) => string | number | null
  /** A coluna não ordena: o cabeçalho dela não vira botão. */
  semOrdem?: boolean
}

/** O travessão que as células usam no lugar do vazio — a busca vê o mesmo. */
export const VAZIO = '—'

/**
 * As linhas em que a coluna escolhida contém o texto buscado.
 *
 * CHAVE DESCONHECIDA NÃO FILTRA NADA, e devolve tudo em vez de lista vazia:
 * várias dessas tabelas mudam de colunas conforme o papel de quem olha (a
 * coluna Motivo da gestão de adiantamentos só existe para quem decide), e uma
 * chave que sobrou de antes da troca de papel esconderia a tabela inteira sem
 * nada na tela explicando por quê. Esconder é o erro caro; não filtrar é o
 * barato.
 */
export function filtrarNaColuna<L>(
  linhas: readonly L[],
  colunas: readonly ColunaBuscavel<L>[],
  chave: string,
  busca: string,
): L[] {
  const coluna = colunas.find((c) => c.chave === chave)
  if (coluna == null) return [...linhas]
  return filtrarPorTexto(linhas, coluna, busca, (l, c) => c.texto(l))
}

/* ════════════════ OS FILTROS DA PÍLULA — data, área e status ════════════════

   Pedido de 26/10/2026: além de escolher a coluna e digitar nela, a pílula
   recorta por data (dia, semana, mês), por área e por status, e ganha uma
   pastilha que inverte a ordem do valor.

   ⚠️ TUDO LÊ O MESMO CATÁLOGO ACIMA, e não um segundo extrator por filtro. A
      razão é a de sempre nesta pasta: são 53 tabelas, e duas maneiras de
      arrancar o dado de uma linha divergiriam na primeira coluna que alguém
      renomeasse. O recorte de data lê o texto da célula de data — que é
      `dd/mm/aaaa`, porque é o que a tela escreve — e os dropdowns leem o texto
      da célula de área e de status.

   ⚠️ FILTRO NENHUM É LIGADO POR PADRÃO. Quem decide se a tabela tem área, se
      tem status e qual coluna carrega a data é quem monta a tabela: a maioria
      das doze tabelas que usam a pílula não tem área nem status, e oferecer os
      quatro controles em todas seria oferecer perguntas que a tabela não sabe
      responder. Ver `FiltrosDaBusca` em `useBuscaNaColuna`.                   */

/** Uma linha de um dropdown de filtro: o valor comparado e o nome que se lê. */
export interface OpcaoDeFiltro {
  valor: string
  label: string
}

/** Os três recortes de data que a pílula oferece. */
export type RecorteDeData = 'dia' | 'semana' | 'mes'

/**
 * UM MÊS ESCOLHIDO, `aaaa-mm` — o quarto tipo de recorte (28/10/2026).
 *
 * "Este mês" só alcança o mês corrente, e a fila de adiantamentos guarda
 * pedidos de meses atrás: quem procura o de setembro em novembro não tinha
 * como recortar. O mês é o mesmo `aaaa-mm` da competência da folha e do
 * seletor do histórico, e o rótulo sai do mesmo `rotuloDoMes` — não há uma
 * segunda grafia de "Setembro de 2026" no portal.
 */
export type MesDoRecorte = `${number}-${number}`

/** `'2026-09'` é mês; `'mes'`, `'2026'` e `'2026-13'` não são. */
export function ehMesDoRecorte(valor: string): valor is MesDoRecorte {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(valor)
}

/**
 * Os recortes, DO MAIS ESTREITO PARA O MAIS LARGO.
 *
 * A ordem é a de quem afrouxa um filtro: começa em "hoje", não acha, abre para
 * a semana, abre para o mês. Invertida, a primeira linha da lista seria a que
 * filtra menos — e a lista inteira leria de trás para frente.
 *
 * Esta lista É fixa, ao contrário das de área e de status: dia, semana e mês
 * são recortes do calendário, iguais em qualquer tabela. Área e status são
 * vocabulário DAQUELA tabela e daquele papel, e por isso vêm de fora.
 */
export const RECORTES_DE_DATA: readonly { valor: RecorteDeData; label: string }[] = [
  { valor: 'dia', label: 'Hoje' },
  { valor: 'semana', label: 'Últimos 7 dias' },
  { valor: 'mes', label: 'Este mês' },
]

/**
 * `aaaa-mm-dd` de uma data, pelos componentes LOCAIS.
 *
 * `toISOString()` seria mais curto e estaria errado: ele converte para UTC, e
 * em fuso negativo (o nosso) a meia-noite de hoje volta para ontem. O recorte
 * de "hoje" perderia o dia inteiro, e só em parte do dia — o tipo de defeito
 * que aparece às 21h e desaparece de manhã.
 */
function iso(d: Date): string {
  const mes = String(d.getMonth() + 1).padStart(2, '0')
  const dia = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${mes}-${dia}`
}

/**
 * O intervalo `[de, ate]` daquele recorte, em ISO e FECHADO nas duas pontas.
 *
 * ISO porque ISO com zeros à esquerda se compara como TEXTO — é o mesmo atalho
 * de `comoData`, e evita construir um `Date` por linha da tabela (o que
 * arrastaria fuso para dentro da comparação).
 *
 * ⚠️ A REFERÊNCIA É PARÂMETRO, não `new Date()`. Com o relógio real dentro da
 *    regra, "hoje" é o dia em que o teste roda: a suíte passa hoje e fica
 *    vermelha dia 1º, no CI, sem ninguém ter mexido em nada. Quem chama põe o
 *    relógio — ver `agora` em `FiltrosDaBusca`.
 *
 * ⚠️ "ÚLTIMOS 7 DIAS" CONTA HOJE COMO UM DELES, daí o `- 6`. Sete dias a partir
 *    de hoje para trás é 20 a 26, não 19 a 26.
 *
 * ⚠️ "ESTE MÊS" É O MÊS CIVIL, inclusive os dias dele que ainda não chegaram.
 *    Nestas tabelas há dinheiro AGENDADO (o adiantamento com data de pagamento,
 *    a diária marcada), e um recorte que parasse em hoje esconderia justamente
 *    o que a pergunta "o que cai este mês?" quer ver.
 */
export function intervaloDoRecorte(
  recorte: RecorteDeData | MesDoRecorte,
  referencia: Date,
): { de: string; ate: string } {
  /* O mês escolhido NÃO olha a referência: é aquele mês civil inteiro, em
     qualquer ano. O dia 0 do mês seguinte é o último dele — a mesma conta de
     "este mês", logo abaixo. */
  if (ehMesDoRecorte(recorte)) {
    const [ano, mes] = recorte.split('-').map(Number)
    const primeiro = new Date(ano, mes - 1, 1)
    const ultimo = new Date(ano, mes, 0)
    return { de: iso(primeiro), ate: iso(ultimo) }
  }
  if (recorte === 'dia') {
    const hoje = iso(referencia)
    return { de: hoje, ate: hoje }
  }
  if (recorte === 'semana') {
    const inicio = new Date(
      referencia.getFullYear(),
      referencia.getMonth(),
      referencia.getDate() - 6,
    )
    return { de: iso(inicio), ate: iso(referencia) }
  }
  /* O dia 0 do mês SEGUINTE é o último do atual — é assim que fevereiro
     bissexto termina em 29 sem uma tabela de 30/31 escrita à mão. */
  const primeiro = new Date(referencia.getFullYear(), referencia.getMonth(), 1)
  const ultimo = new Date(referencia.getFullYear(), referencia.getMonth() + 1, 0)
  return { de: iso(primeiro), ate: iso(ultimo) }
}

/**
 * As linhas cuja data, na coluna indicada, cai dentro do recorte.
 *
 * Recorte vazio não filtra nada: o dropdown em "Qualquer data" é o estado de
 * abertura, não um filtro.
 *
 * ⚠️ A LINHA SEM DATA FICA FORA de qualquer recorte. O travessão é ausência,
 *    não uma data antiga: a linha não responde à pergunta "quando?". Mantê-la
 *    faria o recorte de "hoje" devolver linhas que não são de hoje, e quem
 *    acabou de conferir o dia não teria como saber por quê. É a mesma leitura
 *    do '—' que `ordenarPorCatalogo` faz, com a diferença de que ali a linha
 *    vai para o fim e aqui ela sai.
 *
 * Coluna desconhecida devolve tudo, pela mesma régua de `filtrarNaColuna`:
 * estas tabelas perdem colunas quando o papel de quem olha muda, e esconder é
 * o erro caro.
 */
export function filtrarPorRecorteDeData<L>(
  linhas: readonly L[],
  colunas: readonly ColunaBuscavel<L>[],
  chave: string,
  recorte: RecorteDeData | MesDoRecorte | '',
  referencia: Date,
): L[] {
  if (recorte === '') return [...linhas]
  const coluna = colunas.find((c) => c.chave === chave)
  if (coluna == null) return [...linhas]
  const { de, ate } = intervaloDoRecorte(recorte, referencia)
  return linhas.filter((l) => {
    const quando = comoData(coluna.texto(l))
    if (quando == null) return false
    return quando >= de && quando <= ate
  })
}

/**
 * OS MESES QUE ESTÃO NAS LINHAS, prontos para o dropdown de data.
 *
 * Saem das linhas, e não de um intervalo fixo ("últimos 12 meses"), pela mesma
 * razão da área e do status: oferecer "Junho de 2026" numa fila sem pedido de
 * junho é filtro que zera a tabela sem explicar por quê. Um mês por linha que
 * o tem, sem repetir, do MAIS RECENTE para o mais antigo — é a ordem em que a
 * fila se lê, e o mês que se procura primeiro é o último.
 *
 * Lê o texto da célula pelo MESMO catálogo do recorte: o `dd/mm/aaaa` que a
 * tela escreve, via `comoData`. Linha sem data (travessão) não vira mês.
 */
export function mesesDasLinhas<L>(
  linhas: readonly L[],
  colunas: readonly ColunaBuscavel<L>[],
  chave: string,
): OpcaoDeFiltro[] {
  const coluna = colunas.find((c) => c.chave === chave)
  if (coluna == null) return []
  const vistos = new Set<string>()
  for (const l of linhas) {
    const quando = comoData(coluna.texto(l))
    if (quando != null) vistos.add(quando.slice(0, 7))
  }
  /* ISO com zeros à esquerda ordena como texto — `'2026-01' > '2025-12'`. */
  return [...vistos]
    .sort((x, y) => y.localeCompare(x))
    .map((mes) => ({ valor: mes, label: rotuloDoMes(mes) }))
}

/**
 * As linhas cuja coluna indicada contém a opção escolhida.
 *
 * Opção vazia não filtra nada — "Qualquer área" é o estado de abertura.
 *
 * ⚠️ POR PEDAÇO, E NÃO POR IGUALDADE. A célula de status destas tabelas não tem
 *    só o status: ela carrega a justificativa da decisão ("Recusado · Fora da
 *    política."), a data do pagamento, a competência da folha. Igualdade exata
 *    não acharia nada em metade das tabelas. É a mesma comparação da busca por
 *    texto, com a mesma normalização de acento e caixa — o preço é que uma área
 *    cujo nome é pedaço de outra ("Comercial" dentro de "Comercial Interno")
 *    traz as duas, e o jeito de evitar isso é a tabela dar nomes que não se
 *    contêm.
 */
export function filtrarPorOpcao<L>(
  linhas: readonly L[],
  colunas: readonly ColunaBuscavel<L>[],
  chave: string,
  valor: string,
): L[] {
  if (valor.trim() === '') return [...linhas]
  const coluna = colunas.find((c) => c.chave === chave)
  if (coluna == null) return [...linhas]
  return filtrarPorTexto(linhas, coluna, valor, (l, c) => c.texto(l))
}

/* ═══════════════════ O PERÍODO (DE – ATÉ) DO FILTRO DE DATA ═══════════════════

   29/10/2026. "Hoje", "últimos 7 dias", "este mês" e os meses por extenso são
   recortes PRONTOS. Quem precisava de "do dia 5 ao dia 20" não tinha como
   pedir. O período é o quinto recorte do dropdown de data: escolhido, a pílula
   abre duas pontas — "de" e "até" — e cada ponta são TRÊS dropdowns, dia, mês
   e ano. Não é um `<input type="date">`: o pedido foi explícito em querer os
   três seletores, e eles são o mesmo `Select` dos outros filtros.

   ⚠️ PONTA INCOMPLETA É PONTA ABERTA. Enquanto falta uma das três partes a
      ponta vale `null`, e `null` não recorta daquele lado: só o início recorta
      "dali em diante", só o fim recorta "até ali". Uma data pela metade que
      recortasse alguma coisa esvaziaria a tabela no meio da escolha.

   ⚠️ O DIA TEM DE EXISTIR NO MÊS. `new Date(2026, 1, 31)` é 3 de março, sem
      erro — e o recorte apontaria para um dia que ninguém pediu. Por isso
      `dataDasPartes` devolve `null` para 31 de fevereiro, e `diasDoMes` é o que
      o dropdown de dia usa para nem oferecer o 31 quando o mês não o tem. */

/** O valor do período no dropdown de data. Não é recorte nem `aaaa-mm`. */
export const PERIODO = 'periodo' as const
export type PeriodoDoRecorte = typeof PERIODO

export const OPCAO_DE_PERIODO: OpcaoDeFiltro = { valor: PERIODO, label: 'Período (de – até)' }

/**
 * Uma ponta do período, como os três dropdowns a guardam: texto, `''` = não
 * escolhido. `dia` é '1'..'31', `mes` é '1'..'12' e `ano` são os quatro dígitos.
 */
export interface PartesDeData {
  dia: string
  mes: string
  ano: string
}

export const PARTES_VAZIAS: PartesDeData = { dia: '', mes: '', ano: '' }

/**
 * Os doze meses do dropdown, numerados de '1' a '12'.
 *
 * Lista própria porque `shared/` não importa de `modules/`, e as seis cópias
 * que o portal já tem moram todas lá. Por extenso, e não '01'..'12': o dropdown
 * é para quem lê, e "Fevereiro" responde mais rápido que "02".
 */
export const MESES_DO_PERIODO: readonly OpcaoDeFiltro[] = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
].map((label, i) => ({ valor: String(i + 1), label }))

/**
 * Quantos dias o dropdown de dia oferece para aquele mês e ano.
 *
 * Sem mês, 31 — o máximo que algum mês tem, para não esconder dia nenhum antes
 * de a pessoa dizer o mês. Fevereiro sem ano oferece 29, porque o ano ainda pode
 * ser bissexto; com o ano, decide. O dia 0 do mês seguinte é o último do mês,
 * a mesma conta de `intervaloDoRecorte`.
 */
export function diasDoMes(mes: string, ano: string): number {
  if (mes === '') return 31
  const m = Number(mes)
  if (!Number.isInteger(m) || m < 1 || m > 12) return 31
  if (ano === '') return m === 2 ? 29 : new Date(2001, m, 0).getDate()
  return new Date(Number(ano), m, 0).getDate()
}

/**
 * A ponta em ISO (`aaaa-mm-dd`), ou `null` enquanto falta parte ou o dia não
 * existe naquele mês. ISO porque é o que `comoData` devolve para a célula, e
 * ISO com zeros à esquerda se compara como texto — ver `intervaloDoRecorte`.
 */
export function dataDasPartes(partes: PartesDeData): string | null {
  if (partes.dia === '' || partes.mes === '' || partes.ano === '') return null
  const dia = Number(partes.dia)
  const mes = Number(partes.mes)
  const ano = Number(partes.ano)
  if (![dia, mes, ano].every(Number.isInteger)) return null
  if (mes < 1 || mes > 12) return null
  if (dia < 1 || dia > diasDoMes(partes.mes, partes.ano)) return null
  return `${ano}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`
}

/**
 * As linhas cuja data, na coluna indicada, cai entre `de` e `ate` — fechado
 * nas duas pontas, cada uma aberta quando `null`.
 *
 * ⚠️ INÍCIO DEPOIS DO FIM vale como o intervalo invertido, e não como lista
 *    vazia. Quem escolhe "de 22 até 2" quis os dias entre os dois; devolver
 *    nada faria a tabela sumir sem dizer por quê.
 *
 * A linha sem data fica fora de qualquer período com ponta, e a coluna
 * desconhecida devolve tudo — as mesmas duas réguas de `filtrarPorRecorteDeData`.
 */
export function filtrarPorPeriodo<L>(
  linhas: readonly L[],
  colunas: readonly ColunaBuscavel<L>[],
  chave: string,
  de: string | null,
  ate: string | null,
): L[] {
  if (de == null && ate == null) return [...linhas]
  const coluna = colunas.find((c) => c.chave === chave)
  if (coluna == null) return [...linhas]
  const [inicio, fim] = de != null && ate != null && de > ate ? [ate, de] : [de, ate]
  return linhas.filter((l) => {
    const quando = comoData(coluna.texto(l))
    if (quando == null) return false
    if (inicio != null && quando < inicio) return false
    if (fim != null && quando > fim) return false
    return true
  })
}
