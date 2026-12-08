/**
 * OS VALORES QUE ENTRAM NO CONTRATO E NO NDA.
 *
 * Tudo puro: recebe prestador + ficha + descrições de cargo e devolve o mapa de
 * marcadores. Quem escreve o arquivo é `shared/lib/docx.ts`.
 *
 * A separação existe porque isto é DOCUMENTO ASSINADO. Um valor por extenso
 * errado, um CPF sem máscara ou uma atribuição em branco não são detalhe de
 * tela — vão para o papel e ficam. Aqui dá para testar cada regra sem gerar
 * binário nenhum.
 */

import { formatarSeCompleto, somenteDigitos } from '../../shared/lib/mascaras'
import type { ListaDeItens } from '../../shared/lib/docx'
import { formatarData } from './lib'
import type { Desligamento, Ficha, Prestador } from './lib'

/** Uma linha de `job_descriptions`, no recorte que o contrato usa. */
export interface JobDescription {
  cargo: string
  dia_a_dia: string[]
}

export type TipoDocumento = 'nda' | 'contrato' | 'distrato' | 'minimo' | 'recesso'

/**
 * O que separa uma atribuição da seguinte, DENTRO do `{{FUNCOES}}`.
 *
 * Fecha o parágrafo e abre outro — não é um `<w:br/>`. No modelo, o parágrafo
 * das atribuições é JUSTIFICADO (`<w:jc w:val="both"/>`), e uma quebra de linha
 * dentro de um parágrafo justificado faz o Word esticar a linha até a margem:
 * "• Gravar as aulas" saía com o bullet à esquerda e o texto colado na direita.
 * O sistema antigo tem esse defeito até hoje; conferi no PDF gerado.
 *
 * Com um parágrafo por item, cada um é a última linha do próprio parágrafo — e
 * a justificação não estica a última linha.
 */
export const SEPARADOR_ITEM =
  '</w:t></w:r></w:p><w:p><w:pPr><w:jc w:val="both"/></w:pPr><w:r><w:t xml:space="preserve">'

/* ────────────────────────── Valor por extenso ───────────────────────────── */

const UNIDADES = [
  '', 'um', 'dois', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove', 'dez',
  'onze', 'doze', 'treze', 'quatorze', 'quinze', 'dezesseis', 'dezessete', 'dezoito', 'dezenove',
]
const DEZENAS = ['', '', 'vinte', 'trinta', 'quarenta', 'cinquenta', 'sessenta', 'setenta', 'oitenta', 'noventa']
const CENTENAS = [
  '', 'cento', 'duzentos', 'trezentos', 'quatrocentos', 'quinhentos',
  'seiscentos', 'setecentos', 'oitocentos', 'novecentos',
]

/** 1 a 999 por extenso. */
function ateNovecentos(n: number): string {
  if (n === 100) return 'cem'
  const centena = Math.floor(n / 100)
  const resto = n % 100
  const partes: string[] = []
  if (centena > 0) partes.push(CENTENAS[centena])
  if (resto > 0) {
    if (resto < 20) partes.push(UNIDADES[resto])
    else {
      const dezena = Math.floor(resto / 10)
      const unidade = resto % 10
      partes.push(DEZENAS[dezena] + (unidade > 0 ? ` e ${UNIDADES[unidade]}` : ''))
    }
  }
  return partes.join(' e ')
}

/**
 * Inteiro por extenso.
 *
 * A REGRA DO "E" QUE O SISTEMA ANTIGO ERRAVA: ele colava ' e ' entre o milhar e
 * o resto sempre, e 2350 saía "dois mil E trezentos e cinquenta". Em português
 * o "e" só entra quando o resto é menor que cem ou é centena redonda — "dois
 * mil e cinquenta", "dois mil e trezentos", mas "dois mil trezentos e
 * cinquenta". Num contrato assinado isso é o valor da remuneração.
 */
function inteiroPorExtenso(n: number): string {
  if (n === 0) return 'zero'
  const milhoes = Math.floor(n / 1_000_000)
  const milhares = Math.floor((n % 1_000_000) / 1000)
  const centenas = n % 1000

  const partes: string[] = []
  if (milhoes > 0) {
    partes.push(milhoes === 1 ? 'um milhão' : `${inteiroPorExtenso(milhoes)} milhões`)
  }
  // 'mil', e não 'um mil'.
  if (milhares > 0) partes.push(milhares === 1 ? 'mil' : `${ateNovecentos(milhares)} mil`)
  if (partes.length === 0) return ateNovecentos(centenas)
  if (centenas === 0) return partes.join(' e ')

  const conectivo = centenas < 100 || centenas % 100 === 0 ? ' e ' : ' '
  return partes.join(' e ') + conectivo + ateNovecentos(centenas)
}

/**
 * 4500 → 'quatro mil e quinhentos reais'. `null` quando não há valor — e é
 * `null` de propósito: um contrato impresso com "zero real" é pior do que um
 * que se recusa a existir.
 */
export function valorPorExtenso(valor: number | null | undefined): string | null {
  if (valor == null || !Number.isFinite(Number(valor))) return null
  const centavos = Math.round(Number(valor) * 100)
  const reais = Math.floor(centavos / 100)
  const resto = centavos % 100

  const partes: string[] = []
  if (reais > 0) {
    const porExtenso = inteiroPorExtenso(reais)
    // 'um milhão DE reais', mas 'um milhão e quinhentos mil reais'.
    const ligacao = /milh(ão|ões)$/.test(porExtenso) ? ' de reais' : reais === 1 ? ' real' : ' reais'
    partes.push(porExtenso + ligacao)
  }
  if (resto > 0) partes.push(`${ateNovecentos(resto)} ${resto === 1 ? 'centavo' : 'centavos'}`)
  return partes.length === 0 ? 'zero real' : partes.join(' e ')
}

/**
 * '4.500,00' — SEM o "R$", que já está escrito no modelo.
 *
 * Não usa o `formatarBRL` do `lib.ts` de propósito: ele passa por
 * `toLocaleString('pt-BR')`, que devolve ESPAÇO NÃO-QUEBRÁVEL entre o "R$" e o
 * número (o CLAUDE.md avisa disso). Dentro de um .docx esse caractere vira lixo
 * visível, e arrancá-lo depois seria mais frágil do que formatar direto.
 */
function valorSemCifrao(valor: number): string {
  const centavos = Math.round(valor * 100)
  const reais = Math.floor(centavos / 100)
  const resto = centavos % 100
  const comPontos = String(reais).replace(/\B(?=(\d{3})+(?!\d))/g, '.')
  return `${comPontos},${String(resto).padStart(2, '0')}`
}

/* ─────────────────────────── Data por extenso ───────────────────────────── */

const MESES = [
  'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
]

/**
 * A data do documento é a de ADMISSÃO, não a de hoje — regra herdada do sistema
 * antigo, que a diz por extenso na legenda da aba: "A data do documento é a data
 * de admissão." Sem admissão, cai para hoje, para o documento não sair em branco.
 *
 * Parte a string em vez de construir um `Date`, pelo mesmo motivo do
 * `formatarData` do `lib.ts`: com `Date`, o dia 1º vira dia 31 do mês anterior
 * em fuso negativo.
 */
export function dataPorExtenso(iso: string | null | undefined, hoje: string): string {
  const bruto = (iso ?? '').slice(0, 10)
  const alvo = /^\d{4}-\d{2}-\d{2}$/.test(bruto) ? bruto : hoje
  const [ano, mes, dia] = alvo.split('-')
  return `${Number(dia)} de ${MESES[Number(mes) - 1]} de ${ano}`
}

/** '2026-08-15' → 'agosto de 2026'. */
export function mesPorExtenso(iso: string): string {
  const [ano, mes] = iso.slice(0, 10).split('-')
  return `${MESES[Number(mes) - 1]} de ${ano}`
}

/* ───────────────────────────── Documento ────────────────────────────────── */

/**
 * O documento oficial do prestador, COM o rótulo. O NDA pede as duas coisas em
 * marcadores separados (`{{TIPO_DOCUMENTO}}: {{DOCUMENTO}}`).
 *
 * A regra é a mesma do `documentoDaFicha` do `lib.ts`, que ficou órfã: CNPJ
 * quando tem 12 dígitos ou mais, senão CPF. CNPJ pela metade (ficha legada) não
 * vence um CPF completo.
 */
export function documentoComTipo(ficha: Ficha | undefined): { tipo: 'CPF' | 'CNPJ'; valor: string } {
  if (somenteDigitos(ficha?.cnpj).length >= 12) {
    return { tipo: 'CNPJ', valor: formatarSeCompleto('cnpj', ficha?.cnpj) }
  }
  return { tipo: 'CPF', valor: formatarSeCompleto('cpf', ficha?.cpf) }
}

/* ────────────────────────── Atribuições do cargo ────────────────────────── */

function normalizar(texto: string | null | undefined): string {
  return String(texto ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Palavras que não distinguem um cargo de outro. */
const IGNORADAS = new Set([
  'de', 'da', 'do', 'dos', 'das', 'e', 'em', 'a', 'o', 'para', 'com', 'por',
  'representante', 'executivo', 'desenvolvimento', 'vendas',
])
/** O DEGRAU não define as atribuições: um analista e um coordenador da mesma área fazem o mesmo. */
const HIERARQUIA = new Set([
  'gerente', 'coordenador', 'coordenadora', 'analista', 'assistente', 'consultor', 'consultora',
  'diretor', 'diretora', 'head', 'lider', 'auxiliar', 'gestor', 'gestora', 'produtor', 'promotor',
  'chief', 'officer', 'jr', 'junior', 'senior', 'pleno',
])
/** Grafias que o RH usa e o catálogo não. */
const APELIDOS: Record<string, string> = {
  customer: 'cs', costumer: 'cs', sucesso: 'cs', cliente: 'cs',
  filmaker: 'filmmaker', fullstack: 'full', automacao: 'ti', ia: 'dados', financeira: 'financeiro',
}

/** As palavras que sobram e realmente dizem de que área é o cargo. */
function palavrasDoCargo(cargo: string | null | undefined): string[] {
  return normalizar(cargo)
    .split(' ')
    .filter((p) => p.length > 1 && !IGNORADAS.has(p) && !HIERARQUIA.has(p))
    .map((p) => APELIDOS[p] ?? p)
}

/**
 * As atribuições que entram na Cláusula Primeira.
 *
 * `profiles.cargo` é texto livre e `job_descriptions.cargo` é um catálogo de 41
 * nomes canônicos — eles quase nunca batem letra a letra. O casamento é por
 * palavras da ÁREA, ignorando o degrau: 'Analista de Audiovisual' casa com
 * 'Coordenador de Audiovisual'.
 *
 * Sem casamento, devolve UMA frase genérica em vez de lista vazia. Um contrato
 * com a cláusula de atribuições em branco é um contrato sem objeto.
 */
export function atribuicoesDoCargo(cargo: string | null | undefined, jds: JobDescription[]): string[] {
  const desejadas = palavrasDoCargo(cargo)
  let melhor: JobDescription | null = null
  let melhorNota = 0

  if (desejadas.length > 0) {
    for (const jd of jds) {
      const doCatalogo = palavrasDoCargo(jd.cargo)
      if (doCatalogo.length === 0) continue
      const comuns = desejadas.filter((p) => doCatalogo.includes(p)).length
      // Nome idêntico ganha de qualquer parcial.
      const nota = normalizar(cargo) === normalizar(jd.cargo) ? 2 : comuns / desejadas.length
      if (nota > melhorNota) {
        melhorNota = nota
        melhor = jd
      }
    }
  }

  if (melhorNota >= 0.5 && melhor != null && melhor.dia_a_dia.length > 0) {
    return melhor.dia_a_dia.map((item) => `• ${item}`)
  }

  const nome = (cargo ?? '').trim() || 'prestador de serviços'
  return [
    `Executar as atividades técnicas, estratégicas e operacionais inerentes à função de ${nome}, ` +
      'em conformidade com o escopo, as metodologias, os prazos e os padrões de qualidade definidos ' +
      'pela CONTRATANTE, respondendo pela qualidade técnica das entregas e mantendo sigilo sobre as ' +
      'informações a que tiver acesso.',
  ]
}

/* ───────────────────────── Os mapas de marcador ─────────────────────────── */

/** Falta um dado sem o qual o documento não deve existir. */
export class DocumentoIncompletoError extends Error {}

function exigir(valor: string | null | undefined, oQue: string): string {
  const v = (valor ?? '').trim()
  if (v === '') throw new DocumentoIncompletoError(`Não dá para gerar: falta ${oQue} na ficha.`)
  return v
}

export function valoresDoContrato({
  prestador,
  ficha,
  jds,
  hoje,
}: {
  prestador: Prestador
  ficha: Ficha | undefined
  jds: JobDescription[]
  hoje: string
}): { valores: Record<string, string>; listas: Record<string, ListaDeItens> } {
  const doc = documentoComTipo(ficha)
  if (doc.valor === '') throw new DocumentoIncompletoError('Não dá para gerar: falta o CPF ou o CNPJ na ficha.')

  const porExtenso = valorPorExtenso(ficha?.valor_mensal)
  if (porExtenso == null) {
    throw new DocumentoIncompletoError('Não dá para gerar: falta o valor mensal na ficha.')
  }

  return {
    valores: {
      '{{NOME}}': exigir(prestador.nome, 'o nome'),
      // Os dois saem juntos: o modelo tem uma linha para cada, e a que a pessoa
      // não tem fica com travessão em vez de vazia.
      '{{CPF}}': formatarSeCompleto('cpf', ficha?.cpf) || '—',
      '{{CNPJ}}': formatarSeCompleto('cnpj', ficha?.cnpj) || '—',
      '{{ENDERECO}}': exigir(ficha?.endereco, 'o endereço'),
      '{{CEP}}': formatarSeCompleto('cep', ficha?.cep) || '—',
      '{{CARGO}}': exigir(prestador.cargo, 'o cargo'),
      '{{VALOR}}': valorSemCifrao(Number(ficha?.valor_mensal)),
      '{{VALOR_EXTENSO}}': porExtenso,
      '{{DATA_ATUAL}}': dataPorExtenso(prestador.data_contrato, hoje),
    },
    // Os itens vão SEPARADOS do separador: o texto sai de `job_descriptions`,
    // que é digitado, e quem escapa é o motor. Ver `ListaDeItens` em `docx.ts`.
    listas: {
      '{{FUNCOES}}': {
        itens: atribuicoesDoCargo(prestador.cargo, jds),
        separador: SEPARADOR_ITEM,
      },
    },
  }
}

/**
 * O marcador do número do NDA inclui o `/2026` que vem FIXO no modelo.
 *
 * O modelo escreve `Nº {{NUMERO}}/2026`. Trocando só o número, todo NDA emitido
 * em 2027 sairia dizendo 2026 — e o ano faz parte da identificação do
 * documento. Substituir o par inteiro conserta isso sem depender de alguém
 * lembrar de reeditar o .docx na virada do ano.
 */
export const MARCADOR_NUMERO_NDA = '{{NUMERO}}/2026'

export function valoresDoNda({
  prestador,
  ficha,
  numero,
  ano,
  hoje,
}: {
  prestador: Prestador
  ficha: Ficha | undefined
  numero: number
  ano: number
  hoje: string
}): { valores: Record<string, string> } {
  const doc = documentoComTipo(ficha)
  if (doc.valor === '') throw new DocumentoIncompletoError('Não dá para gerar: falta o CPF ou o CNPJ na ficha.')

  return {
    valores: {
      [MARCADOR_NUMERO_NDA]: `${String(numero).padStart(3, '0')}/${ano}`,
      '{{NOME}}': exigir(prestador.nome, 'o nome'),
      '{{TIPO_DOCUMENTO}}': doc.tipo,
      '{{DOCUMENTO}}': doc.valor,
      '{{ENDERECO}}': exigir(ficha?.endereco, 'o endereço'),
      '{{BAIRRO}}': (ficha?.bairro ?? '').trim(),
      '{{CIDADE}}': exigir(ficha?.cidade, 'a cidade'),
      // Vazio, e não 'DF': a coluna nasceu com esta funcionalidade e está em
      // branco nas fichas antigas. Inventar a UF de quem mora em Goiás seria
      // errar a qualificação da parte num termo assinado.
      '{{ESTADO}}': (ficha?.estado ?? '').trim(),
      '{{CEP}}': formatarSeCompleto('cep', ficha?.cep) || '—',
      '{{DATA_ATUAL}}': dataPorExtenso(prestador.data_contrato, hoje),
    },
  }
}

/**
 * O TERMO DE DISTRATO E QUITAÇÃO.
 *
 * Diferente dos outros dois: ele é de quem SAIU. Os dados vêm de três lugares —
 * o perfil (nome, cargo, admissão), a ficha (documento, endereço) e a linha de
 * `desligamentos` (a data da saída).
 */
export function valoresDoDistrato({
  prestador,
  ficha,
  desligamento,
}: {
  prestador: Prestador
  ficha: Ficha | undefined
  desligamento: Desligamento
  /** Aceito para a assinatura bater com a dos outros dois; aqui nada usa hoje. */
  hoje?: string
}): { valores: Record<string, string> } {
  const doc = documentoComTipo(ficha)
  if (doc.valor === '') throw new DocumentoIncompletoError('Não dá para gerar: falta o CPF ou o CNPJ na ficha.')

  /*
   * A admissão é EXIGIDA, e não passa pelo fallback do `dataPorExtenso`.
   *
   * Aquele fallback cai para hoje quando a data falta — o que serve para o
   * "Brasília, <data>" do contrato e é errado aqui: o distrato diria "contrato
   * datado de <hoje>", afirmando que o contrato foi assinado no mesmo dia em
   * que está sendo desfeito.
   */
  const admissao = exigir(prestador.data_contrato, 'a data de admissão (o contrato que se extingue)')
  const saida = exigir(desligamento.data, 'a data de saída')

  return {
    valores: {
      '{{NOME}}': exigir(prestador.nome, 'o nome'),
      '{{CPF}}': formatarSeCompleto('cpf', ficha?.cpf) || '—',
      '{{CNPJ}}': formatarSeCompleto('cnpj', ficha?.cnpj) || '—',
      '{{ENDERECO}}': exigir(ficha?.endereco, 'o endereço'),
      '{{CARGO}}': exigir(prestador.cargo, 'o cargo'),
      '{{DATA_CONTRATO}}': dataPorExtenso(admissao, admissao),
      '{{DATA_DISTRATO}}': dataPorExtenso(saida, saida),
      // "serviços efetivamente prestados durante o mês de X": X é o mês em que
      // a pessoa trabalhou, ou seja, o mês da saída.
      '{{MES_PAGAMENTO}}': mesPorExtenso(saida),
    },
  }
}

export function pendenciasDoDistrato({
  prestador,
  ficha,
  desligamento,
}: {
  prestador: Prestador
  ficha: Ficha | undefined
  desligamento: Desligamento | undefined
}): string[] {
  const vazio = (v: string | null | undefined) => (v ?? '').trim() === ''
  const faltam: string[] = []
  if (vazio(prestador.nome)) faltam.push('o nome')
  if (documentoComTipo(ficha).valor === '') faltam.push('o CPF ou o CNPJ')
  if (vazio(ficha?.endereco)) faltam.push('o endereço')
  if (vazio(prestador.cargo)) faltam.push('o cargo')
  if (vazio(prestador.data_contrato)) faltam.push('a data de admissão')
  if (vazio(desligamento?.data)) faltam.push('a data de saída')
  return faltam
}

/**
 * OS DOIS TERMOS DO RH: mínimo garantido e adiantamento de recesso.
 *
 * Os modelos têm o mesmo bloco de identificação e nada além dele para
 * preencher. O mínimo não imprime o valor nem a validade do acordo, e o de
 * recesso não imprime as datas: o texto fixa os "10 (dez) dias". O que cada
 * termo formaliza é uma regra de rescisão, e ela vale igual para qualquer
 * acordo.
 */
export function valoresDoTermo({
  prestador,
  ficha,
}: {
  prestador: Prestador
  ficha: Ficha | undefined
  /** Aceito para a assinatura bater com a dos outros; aqui nada usa hoje. */
  hoje?: string
}): { valores: Record<string, string> } {
  // CPF, e não o `documentoComTipo`: o modelo escreve "CPF:" e quem assina é a
  // pessoa, não a empresa dela. Um CNPJ ali qualificaria a parte errada.
  const cpf = formatarSeCompleto('cpf', ficha?.cpf)
  const admissao = exigir(prestador.data_contrato, 'a data de admissão')

  return {
    valores: {
      '{{NOME}}': exigir(prestador.nome, 'o nome'),
      '{{CPF}}': exigir(cpf, 'o CPF'),
      '{{CARGO}}': exigir(prestador.cargo, 'o cargo'),
      // Texto livre e opcional no perfil: vazio vira travessão, não bloqueia.
      '{{SETOR}}': (prestador.setor ?? '').trim() || '—',
      '{{DATA_ADMISSAO}}': formatarData(admissao),
    },
  }
}

/** `NDA - Ana Souza.docx`, como o RH já conhece do sistema antigo. */
const ROTULO: Record<TipoDocumento, string> = {
  nda: 'NDA',
  contrato: 'Contrato',
  distrato: 'Distrato',
  minimo: 'Termo de mínimo garantido',
  recesso: 'Termo de recesso antecipado',
}

export type FormatoDoDocumento = 'docx' | 'pdf'

export function nomeBaseDoArquivo(tipo: TipoDocumento, nome: string | null): string {
  const limpo = (nome ?? 'prestador').replace(/[\\/:*?"<>|]/g, ' ').trim()
  return `${ROTULO[tipo]} - ${limpo}`
}

export function nomeDoArquivo(
  tipo: TipoDocumento,
  nome: string | null,
  formato: FormatoDoDocumento = 'docx',
): string {
  return `${nomeBaseDoArquivo(tipo, nome)}.${formato}`
}
