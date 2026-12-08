/**
 * Validação de CPF/CNPJ e a senha derivada da data de nascimento.
 *
 * Existe porque o documento é a CHAVE DE LOGIN do prestador: ele digita CNPJ
 * (ou CPF, se CLT) para entrar. Um dígito trocado no autocadastro cria uma conta
 * que nunca mais consegue entrar, porque o número que ela usaria para logar não
 * é o que está gravado.
 *
 * Cópia literal de frontend/src/shared/lib/documento.ts, que é onde estas
 * funções são TESTADAS (a suíte do projeto roda só no frontend). Mudou uma,
 * mude as três:
 *   diff backend/src/lib/documento.ts supabase/functions/api/_shared/documento.ts
 */

/** Só os dígitos de um texto (cópia local de mascaras.ts, para não cruzar camadas). */
function somenteDigitos(texto: string | null | undefined): string {
  return (texto ?? '').replace(/\D/g, '')
}

/** Soma ponderada usada pelos dois dígitos verificadores. */
function digitoVerificador(digitos: string, pesoInicial: number): number {
  let soma = 0
  let peso = pesoInicial
  for (const char of digitos) {
    soma += Number(char) * peso
    peso -= 1
    if (peso < 2) peso = 9
  }
  const resto = soma % 11
  return resto < 2 ? 0 : 11 - resto
}

/**
 * CPF válido? Confere os dois dígitos verificadores.
 *
 * Recusa também os onze dígitos repetidos: '111.111.111-11' passa na conta do
 * DV mas não é CPF de ninguém, e é o valor que aparece quando alguém preenche
 * o campo só para se livrar dele.
 */
export function validarCpf(valor: string | null | undefined): boolean {
  const d = somenteDigitos(valor)
  if (d.length !== 11) return false
  if (/^(\d)\1{10}$/.test(d)) return false

  const dv1 = digitoVerificador(d.slice(0, 9), 10)
  const dv2 = digitoVerificador(d.slice(0, 10), 11)
  return dv1 === Number(d[9]) && dv2 === Number(d[10])
}

/** CNPJ válido? Mesma ideia, com os pesos de 14 dígitos. */
export function validarCnpj(valor: string | null | undefined): boolean {
  const d = somenteDigitos(valor)
  if (d.length !== 14) return false
  if (/^(\d)\1{13}$/.test(d)) return false

  const pesos1 = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]
  const pesos2 = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]
  const calcular = (base: string, pesos: number[]): number => {
    const soma = base.split('').reduce((acc, char, i) => acc + Number(char) * pesos[i], 0)
    const resto = soma % 11
    return resto < 2 ? 0 : 11 - resto
  }

  return (
    calcular(d.slice(0, 12), pesos1) === Number(d[12]) &&
    calcular(d.slice(0, 13), pesos2) === Number(d[13])
  )
}

/**
 * '1990-03-15' → '15031990'. A senha provisória do primeiro acesso.
 *
 * Sem data de nascimento não há credencial provisória — nesse caso quem define
 * a senha é o RH, pelo "Gerar nova senha".
 */
export function senhaDeNascimento(iso: string | null | undefined): string | null {
  if (!iso) return null
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso)
  if (!m) return null
  const [, ano, mes, dia] = m
  return `${dia}${mes}${ano}`
}

/* ─────────────── Login por documento (CNPJ do PJ, CPF do CLT) ──────────── */

export interface DocumentoNormalizado {
  /** Só dígitos, já com o zero à esquerda recuperado. */
  digitos: string
  tipo: 'cpf' | 'cnpj'
}

/**
 * Interpreta o documento digitado no login, ou lido da ficha.
 *
 * Precisa ser tolerante porque as fichas vieram de planilha e trazem de tudo:
 *   "65.867.249/0001-44"  pontuado normal
 *   "011.820.631.10"      ponto no lugar do traço
 *   "70437003108.0"       o Excel tratou como número e grudou ".0"
 *   "3475739160"          virou número e PERDEU o zero à esquerda
 *   "Não possuo."         texto livre de quem não tem CNPJ
 *
 * O ".0" some antes de tudo: mantê-lo daria 12 dígitos e o documento não casaria
 * com nada. E 10 ou 13 dígitos viram 11 ou 14 com zero à esquerda — é sempre
 * zero perdido em conversão para número, nunca um documento novo.
 */
export function normalizarDocumento(bruto: string | null | undefined): DocumentoNormalizado | null {
  const texto = String(bruto ?? '').trim().replace(/[.,]0$/, '')
  let digitos = texto.replace(/\D/g, '')
  if (digitos.length === 10 || digitos.length === 13) digitos = `0${digitos}`
  if (digitos.length === 11) return { digitos, tipo: 'cpf' }
  if (digitos.length === 14) return { digitos, tipo: 'cnpj' }
  return null
}

/** O que a pessoa digitou é um e-mail? Se não for, tratamos como documento. */
export function ehEmail(bruto: string | null | undefined): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(bruto ?? '').trim().toLowerCase())
}
