/**
 * Conversões para importar dado que veio de planilha e do protótipo.
 *
 * Cada função nasceu de um formato REAL encontrado nas fontes da BRL — não de
 * suposição. Os casos estranhos (valor com texto junto, serial de Excel na
 * mesma coluna que um número) estão nos testes com o exemplo que os originou.
 */

/** Menor serial aceito como data: 01/01/1990. Abaixo disso é número, não data. */
const SERIAL_MINIMO = 32874
/** Maior serial aceito: 31/12/2100 — protege contra valor grande virar data. */
const SERIAL_MAXIMO = 73415

function iso(d: Date): string {
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0')
  const dd = String(d.getUTCDate()).padStart(2, '0')
  return `${d.getUTCFullYear()}-${mm}-${dd}`
}

/**
 * Serial de data do Excel → 'AAAA-MM-DD'.
 *
 * A época do Excel é 30/12/1899 (ele trata 1900 como bissexto, que não foi).
 *
 * ⚠️ Devolve `null` fora da faixa 1990–2100 de propósito. Na aba "Ativos" a
 * coluna "Contrato" mistura VALOR (3500) e DATA (46238) na mesma coluna — sem
 * essa faixa, um salário de 3.500 viraria "09/07/1909" sem erro nenhum.
 */
export function dataDaPlanilha(serial: number | string | null | undefined): string | null {
  const n = Number(String(serial ?? '').trim())
  if (!Number.isFinite(n) || n < SERIAL_MINIMO || n > SERIAL_MAXIMO) return null
  return iso(new Date(Date.UTC(1899, 11, 30) + Math.trunc(n) * 86400000))
}

/** 'dd/mm/aaaa' → 'AAAA-MM-DD'. Nulo se não for data de verdade. */
export function dataPtBr(texto: string | null | undefined): string | null {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(String(texto ?? '').trim())
  if (!m) return null
  const [, d, mes, ano] = m.map(Number)
  const data = new Date(Date.UTC(ano, mes - 1, d))
  // Rejeita 32/13: o Date transborda em silêncio para o mês seguinte.
  if (data.getUTCMonth() !== mes - 1 || data.getUTCDate() !== d) return null
  return iso(data)
}

export interface ValorMensal {
  /** O número para `fichas.valor_mensal`, que é `numeric`. */
  numero: number | null
  /**
   * O texto original, quando ele diz mais do que o número — "3.500 + comissão",
   * "Teste por (30 dias)". Guardar só o número apagaria a parte que importa,
   * sem erro e sem log, que é exatamente o que o `cabeNaMascara()` do projeto
   * existe para evitar.
   */
  observacao: string | null
}

/** Interpreta o valor do contrato nos formatos que as fichas realmente têm. */
export function valorMensal(bruto: string | number | null | undefined): ValorMensal {
  const texto = String(bruto ?? '').trim()
  if (texto === '') return { numero: null, observacao: null }

  // "7 mil" → 7000
  const mil = /^(\d+(?:[.,]\d+)?)\s*mil$/i.exec(texto)
  if (mil) {
    return { numero: Math.round(Number(mil[1].replace(',', '.')) * 1000), observacao: texto }
  }

  const numero = primeiroNumero(texto)
  // Sobrou letra depois de tirar o número, o R$ e a pontuação? Então o texto
  // carrega informação além do valor e volta inteiro como observação.
  const resto = texto.replace(/R\$/gi, '').replace(/[\d.,\s]/g, '')
  return { numero, observacao: resto === '' ? null : texto }
}

/** O primeiro número em formato pt-BR ou simples dentro do texto. */
function primeiroNumero(texto: string): number | null {
  const m = /(\d[\d.,]*)/.exec(texto.replace(/R\$/gi, ''))
  if (!m) return null
  let s = m[1]
  // '4.000,00' → '4000.00' · '4.500' → '4500' · '3500' → '3500'
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.')
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '')
  const n = Number(s)
  return Number.isFinite(n) ? n : null
}

/**
 * Abreviações de setor usadas na planilha do RH, expandidas para o nome que o
 * resto do portal usa.
 *
 * Só "CS" precisa disso hoje — e precisa muito: a squad Abelha é do setor
 * "Customer Success", e importar as 6 pessoas como "CS" as deixaria fora da
 * squad e sem gestor, sem erro nenhum aparecer na tela.
 *
 * "C-Level" e "Operacional" ficam como estão: são setores de verdade que
 * simplesmente não têm squad.
 */
const SETOR_EXPANDIDO: Record<string, string> = {
  cs: 'Customer Success',
}

export function setorCanonico(bruto: string | null | undefined): string | null {
  const texto = String(bruto ?? '').trim()
  if (texto === '') return null
  return SETOR_EXPANDIDO[texto.toLowerCase()] ?? texto
}

/**
 * O e-mail, se for e-mail. `null` para qualquer outra coisa.
 *
 * Não é preciosismo: na coluna "Email" da planilha há um `46356` — serial de
 * data digitado no campo errado. Sem esta checagem, o Supabase recusa a conta
 * no meio da importação, a pessoa fica de fora e o motivo só aparece no log.
 *
 * Apara espaço e quebra de linha (vários e-mails da planilha terminam em "\n")
 * e baixa a caixa, porque login não diferencia maiúscula.
 */
export function emailValido(bruto: string | null | undefined): string | null {
  const texto = String(bruto ?? '').trim().toLowerCase()
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(texto) ? texto : null
}
