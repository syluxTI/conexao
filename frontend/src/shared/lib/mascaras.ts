/**
 * Máscaras de documentos e contatos brasileiros.
 *
 * Contrato do portal: o ARMAZENAMENTO é sempre canônico (só dígitos); a máscara
 * existe só para digitação e exibição. Por isso há duas famílias de função:
 *
 * · `formatarMascara` formata PARCIALMENTE, a cada tecla — é a de digitar.
 * · `formatarSeCompleto` só formata quando o valor tem a quantidade certa de
 *   dígitos; senão devolve o texto como está. É a versão segura para telas de
 *   leitura, porque não desfigura o dado legado em texto livre que já existe nas
 *   fichas ('a combinar' continua 'a combinar').
 */

export type Mascara =
  | 'cpf'
  | 'cnpj'
  | 'cep'
  | 'telefone'
  | 'rg'
  | 'digitos'
  | 'milhar'
  | 'moeda'
  | 'nenhuma'

/**
 * Quantos dígitos cada máscara aceita (o input trunca aí).
 * 'digitos' = só-dígitos sem separador (tam. calça, nº calçado): o limite vem do
 * campo, via `CampoFicha.digitos`. 'nenhuma' = texto livre, sem filtro nenhum.
 */
export const MAX_DIGITOS: Record<Mascara, number> = {
  cpf: 11,
  cnpj: 14,
  cep: 8,
  telefone: 11,
  rg: 9,
  digitos: Number.MAX_SAFE_INTEGER,
  // valor_mensal é numeric(12,2): sobram 10 dígitos para a parte inteira.
  milhar: 10,
  // A mesma coluna, contando os centavos: 10 inteiros + 2 decimais.
  moeda: 12,
  nenhuma: Number.MAX_SAFE_INTEGER,
}

/** Remove tudo que não é dígito. */
export function somenteDigitos(texto: string | null | undefined): string {
  return (texto ?? '').replace(/\D/g, '')
}

/**
 * RG: dígitos e, opcionalmente, um X final.
 * O X é dígito verificador legítimo em São Paulo ('12.345.678-X'), então um
 * filtro só-dígitos apagaria dado real. Letras de órgão emissor caem fora.
 */
export function somenteRg(texto: string | null | undefined): string {
  const bruto = (texto ?? '').toUpperCase()
  const digitos = bruto.replace(/[^0-9X]/g, '').replace(/X/g, '')
  const terminaEmX = /X$/.test(bruto.replace(/[^0-9X]/g, ''))
  return digitos.slice(0, MAX_DIGITOS.rg) + (terminaEmX ? 'X' : '')
}

/** '12345678901' → '123.456.789-01' (formata parcial, para digitação). */
export function formatarCpf(valor: string | null | undefined): string {
  const d = somenteDigitos(valor).slice(0, 11)
  if (d.length <= 3) return d
  if (d.length <= 6) return `${d.slice(0, 3)}.${d.slice(3)}`
  if (d.length <= 9) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6)}`
  return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`
}

/** '12345678000195' → '12.345.678/0001-95'. */
export function formatarCnpj(valor: string | null | undefined): string {
  const d = somenteDigitos(valor).slice(0, 14)
  if (d.length <= 2) return d
  if (d.length <= 5) return `${d.slice(0, 2)}.${d.slice(2)}`
  if (d.length <= 8) return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5)}`
  if (d.length <= 12) return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8)}`
  return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`
}

/** '01310930' → '01310-930'. */
export function formatarCep(valor: string | null | undefined): string {
  const d = somenteDigitos(valor).slice(0, 8)
  return d.length <= 5 ? d : `${d.slice(0, 5)}-${d.slice(5)}`
}

/** 10 dígitos → '(11) 3456-7890'; 11 dígitos → '(11) 93456-7890'. */
export function formatarTelefone(valor: string | null | undefined): string {
  const d = somenteDigitos(valor).slice(0, 11)
  if (d.length === 0) return ''
  if (d.length <= 2) return `(${d}`
  const ddd = d.slice(0, 2)
  const resto = d.slice(2)
  if (resto.length <= 4) return `(${ddd}) ${resto}`
  const corte = resto.length > 8 ? 5 : 4 // celular (9 dígitos) x fixo (8)
  return `(${ddd}) ${resto.slice(0, corte)}-${resto.slice(corte)}`
}

/** '12345678X' → '12.345.678-X'. */
export function formatarRg(valor: string | null | undefined): string {
  const bruto = somenteRg(valor)
  const d = bruto.replace(/X$/, '')
  const sufixo = bruto.endsWith('X') ? 'X' : ''
  if (d.length <= 2) return d + (sufixo && d.length === 2 ? `-${sufixo}` : sufixo)
  if (d.length <= 5) return `${d.slice(0, 2)}.${d.slice(2)}${sufixo ? `-${sufixo}` : ''}`
  if (d.length <= 8) return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5)}${sufixo ? `-${sufixo}` : ''}`
  return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}-${d.slice(8)}${sufixo}`
}

/**
 * '1000' → '1.000'. Separador de milhar da parte INTEIRA de um valor em reais.
 * Zeros à esquerda somem ('007' → '7') para não gravar '0007' no banco.
 */
export function formatarMilhar(valor: string | null | undefined): string {
  const d = somenteDigitos(valor).slice(0, MAX_DIGITOS.milhar).replace(/^0+(?=\d)/, '')
  return d.replace(/\B(?=(\d{3})+(?!\d))/g, '.')
}

/**
 * '350050' → '3.500,50'. Os dígitos são CENTAVOS, e é essa a diferença para o
 * `formatarMilhar`.
 *
 * Dinheiro se digita da direita para a esquerda: o primeiro dígito cai na casa
 * dos centavos e cada tecla seguinte empurra o número uma casa. É como a
 * calculadora, a maquininha e todo campo de dinheiro se comportam — e é o que
 * torna R$ 3.500,50 digitável, coisa que o campo de reais inteiros não permitia.
 *
 * Vazio devolve vazio, e não '0,00': senão o campo nasce preenchido, some o
 * placeholder e o RH não sabe se aquele zero é dado ou enfeite.
 */
export function formatarMoeda(valor: string | null | undefined): string {
  const d = somenteDigitos(valor).slice(0, MAX_DIGITOS.moeda)
  if (d === '') return ''
  const centavos = d.slice(-2).padStart(2, '0')
  // Zeros à esquerda somem, senão digitar 0,0,1,2,3 gravaria '00123' no banco.
  const reais = d.slice(0, -2).replace(/^0+(?=\d)/, '') || '0'
  return `${reais.replace(/\B(?=(\d{3})+(?!\d))/g, '.')},${centavos}`
}

/** Despacha para a máscara pedida. 'nenhuma' devolve o texto como veio. */
export function formatarMascara(mascara: Mascara, valor: string | null | undefined): string {
  switch (mascara) {
    case 'cpf':
      return formatarCpf(valor)
    case 'cnpj':
      return formatarCnpj(valor)
    case 'cep':
      return formatarCep(valor)
    case 'telefone':
      return formatarTelefone(valor)
    case 'rg':
      return formatarRg(valor)
    case 'digitos':
      return somenteDigitos(valor)
    case 'milhar':
      return formatarMilhar(valor)
    case 'moeda':
      return formatarMoeda(valor)
    default:
      return valor ?? ''
  }
}

/**
 * O valor cabe na máscara?
 *
 * Existe para NÃO apagar dado legado: as fichas antigas eram texto livre e
 * guardam coisas como 'a combinar' num campo de telefone ou 'MG14523698' num
 * RG. Normalizar isso devolveria string vazia e o próximo save gravaria NULL —
 * perda silenciosa. Quando não cabe, o formulário mantém o texto como está e só
 * converte quando o RH efetivamente reescrever o campo.
 */
export function cabeNaMascara(mascara: Mascara, valor: string | null | undefined): boolean {
  const bruto = (valor ?? '').trim()
  if (bruto === '' || mascara === 'nenhuma') return true
  if (mascara === 'rg') return /^[0-9.\-/() ]*[0-9Xx]?$/.test(bruto)
  return /^[0-9.\-/() ]+$/.test(bruto)
}

/** Normaliza para o formato de ARMAZENAMENTO (o que o input guarda no estado). */
export function normalizarMascara(mascara: Mascara, valor: string | null | undefined): string {
  if (mascara === 'nenhuma') return valor ?? ''
  if (mascara === 'rg') return somenteRg(valor)
  if (mascara === 'digitos') return somenteDigitos(valor)
  if (mascara === 'milhar') {
    return somenteDigitos(valor).slice(0, MAX_DIGITOS.milhar).replace(/^0+(?=\d)/, '')
  }
  // Sem tirar zero à esquerda aqui: em moeda o zero da frente É significativo
  // enquanto se digita ('0' + '5' precisa virar 5 centavos, não 5 reais). Quem
  // limpa a sobra é o `formatarMoeda`, depois de separar os centavos.
  if (mascara === 'moeda') return somenteDigitos(valor).slice(0, MAX_DIGITOS.moeda)
  return somenteDigitos(valor).slice(0, MAX_DIGITOS[mascara])
}

/**
 * Formata SÓ quando o valor está completo; caso contrário devolve o bruto.
 * É o que protege dado legado nas telas de leitura: '123.456.789-01' volta
 * canônico e 'a combinar' continua 'a combinar'.
 */
export function formatarSeCompleto(mascara: Mascara, valor: string | null | undefined): string {
  const bruto = (valor ?? '').trim()
  if (bruto === '' || mascara === 'nenhuma' || mascara === 'digitos') return bruto
  if (mascara === 'rg') return bruto
  // Passa por cabeNaMascara como os demais ramos: sem isso, `formatarMilhar`
  // rodava direto e devolvia '' para texto livre — apagando dado legado, o
  // oposto do que esta função promete no docstring acima.
  if (mascara === 'milhar') return cabeNaMascara('milhar', bruto) ? formatarMilhar(bruto) : bruto
  if (mascara === 'moeda') return cabeNaMascara('moeda', bruto) ? formatarMoeda(bruto) : bruto
  const d = somenteDigitos(bruto)
  if (mascara === 'telefone') {
    return d.length === 10 || d.length === 11 ? formatarTelefone(d) : bruto
  }
  return d.length === MAX_DIGITOS[mascara] ? formatarMascara(mascara, d) : bruto
}

/**
 * Índice do caret logo depois do N-ésimo caractere significativo do texto
 * formatado (dígito ou o X do RG). Usado para reposicionar o cursor quando a
 * máscara reescreve o valor — sem isso, editar no meio do campo joga o cursor
 * para o fim a cada tecla.
 */
export function posicaoAposDigitos(formatado: string, nDigitos: number): number {
  if (nDigitos <= 0) return 0
  let vistos = 0
  for (let i = 0; i < formatado.length; i++) {
    const c = formatado[i]
    if ((c >= '0' && c <= '9') || c === 'X') {
      vistos++
      if (vistos === nDigitos) return i + 1
    }
  }
  return formatado.length
}

/**
 * Caractere que o teclado pode inserir num campo mascarado.
 * Mora aqui, e não junto do componente, por ser pura — e porque exportar função
 * não-componente ao lado de um componente dispara o `react/only-export-components`
 * do oxlint.
 */
export function aceitaCaractere(mascara: Mascara, c: string | undefined): boolean {
  if (c == null) return false
  if (mascara === 'nenhuma') return true
  if (c >= '0' && c <= '9') return true
  // O X do RG é dígito verificador legítimo em São Paulo.
  return mascara === 'rg' && (c === 'X' || c === 'x')
}

/** Conta os caracteres significativos (dígitos + X do RG) de um texto. */
export function contarSignificativos(texto: string): number {
  return (texto.match(/[0-9X]/g) ?? []).length
}
