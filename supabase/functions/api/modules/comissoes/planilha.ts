import * as XLSX from '@e965/xlsx'

/**
 * Leitura da planilha de comissão (§5) — cópia da regra testada em
 * `frontend/src/shared/lib/planilhaComissao.ts`, mais a abertura do arquivo.
 *
 * A divisão é de propósito: ABRIR o arquivo (xlsx/csv → matriz) precisa de
 * biblioteca e não é testável sem fixture binária; INTERPRETAR a matriz é
 * regra de negócio pura, e é ela que tem teste. Só o frontend tem suíte, então
 * a versão medida é a de lá — esta acompanha.
 */

/** Uma linha aproveitável: quem recebe (por identificador) e quanto. */
export interface LinhaComissao {
  /** Número da linha COMO O EXCEL MOSTRA (cabeçalho = 1), para o usuário achar. */
  linha: number
  nome: string | null
  cpf: string | null
  email: string | null
  valor: number
}

export interface ErroDeLinha {
  linha: number
  problema: string
}

export interface LeituraComissao {
  linhas: LinhaComissao[]
  erros: ErroDeLinha[]
  /** Problema que invalida a planilha inteira (cabeçalho ausente, arquivo vazio). */
  erroGeral: string | null
}

/** Célula como o leitor entrega: texto, número, ou nada. */
export type Celula = string | number | null | undefined

/** Sem acento, sem caixa, sem pontuação — para comparar cabeçalho. */
function canon(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
}

function texto(c: Celula): string {
  return c == null ? '' : String(c).trim()
}

/**
 * Valor monetário de uma célula, ou null se não for um número positivo.
 *
 * O Excel brasileiro entrega '1.234,56' quando a célula é texto e `1234.56`
 * quando é número — e o mesmo arquivo mistura os dois. A regra:
 *
 *   tem vírgula  → ponto é milhar, vírgula é decimal (pt-BR)
 *   só ponto     → ponto é decimal, EXCETO quando parece milhar ('1.234')
 *
 * `0` e negativo viram null de propósito: comissão é crédito. Um zero na
 * planilha é linha esquecida, não pagamento de nada.
 */
export function valorDaPlanilha(c: Celula): number | null {
  if (typeof c === 'number') return Number.isFinite(c) && c > 0 ? arred2(c) : null

  const bruto = texto(c).replace(/[R$\s ]/gi, '')
  if (bruto === '') return null

  let normalizado: string
  if (bruto.includes(',')) {
    normalizado = bruto.replace(/\./g, '').replace(',', '.')
  } else if (/^-?\d{1,3}(\.\d{3})+$/.test(bruto)) {
    // '1.234' e '1.234.567': grupos de três depois de cada ponto = milhar.
    normalizado = bruto.replace(/\./g, '')
  } else {
    normalizado = bruto
  }

  const n = Number(normalizado)
  return Number.isFinite(n) && n > 0 ? arred2(n) : null
}

function arred2(n: number): number {
  return Math.round(n * 100) / 100
}

/**
 * CPF só com dígitos, ou null.
 *
 * O `.0` no fim é o estrago do Excel ao tratar CPF como número — o mesmo que
 * `shared/lib/documento.ts` já documenta. Comprimento não é validado aqui: quem
 * decide se o CPF existe é o casamento contra a ficha, e recusar por tamanho
 * esconderia o motivo real ("não achei ninguém com este CPF").
 */
function cpfDaPlanilha(c: Celula): string | null {
  const digitos = texto(c).replace(/\.0$/, '').replace(/\D/g, '')
  return digitos === '' ? null : digitos
}

function emailDaPlanilha(c: Celula): string | null {
  const t = texto(c).toLowerCase()
  return t.includes('@') ? t : null
}

/** Os cabeçalhos que reconhecemos, por coluna. */
const COLUNAS = {
  nome: ['nome', 'colaborador', 'prestador', 'nomedoprestador', 'nomecompleto'],
  cpf: ['cpf', 'documento', 'cpfcnpj', 'cnpj'],
  email: ['email', 'emailpessoal', 'ecorporativo', 'emailcorporativo'],
  valor: ['valor', 'valordacomissao', 'comissao', 'valorcomissao', 'valorr'],
}

/** Índice da primeira coluna cujo cabeçalho casa, ou -1. */
function acharColuna(cabecalho: string[], nomes: string[]): number {
  return cabecalho.findIndex((h) => nomes.includes(h))
}

/**
 * Interpreta a matriz da planilha.
 *
 * Devolve as linhas boas E os erros por linha, em vez de parar no primeiro
 * problema: quem chama decide o que fazer (a tela mostra tudo de uma vez, e o
 * Financeiro corrige a planilha uma vez só em vez de descobrir um erro por
 * tentativa).
 */
export function lerLinhasDaComissao(matriz: Celula[][]): LeituraComissao {
  const vazio = { linhas: [], erros: [] }

  if (matriz.length === 0) {
    return { ...vazio, erroGeral: 'A planilha está vazia.' }
  }

  const cabecalho = (matriz[0] ?? []).map((c) => canon(texto(c)))
  const iNome = acharColuna(cabecalho, COLUNAS.nome)
  const iCpf = acharColuna(cabecalho, COLUNAS.cpf)
  const iEmail = acharColuna(cabecalho, COLUNAS.email)
  const iValor = acharColuna(cabecalho, COLUNAS.valor)

  if (iValor === -1) {
    return {
      ...vazio,
      erroGeral: 'A planilha precisa de uma coluna de valor (ex.: "Valor da comissão").',
    }
  }
  if (iCpf === -1 && iEmail === -1) {
    return {
      ...vazio,
      erroGeral:
        'A planilha precisa de uma coluna de CPF ou de e-mail — o nome sozinho não identifica quem recebe.',
    }
  }
  if (matriz.length < 2) {
    return { ...vazio, erroGeral: 'A planilha não tem nenhuma linha além do cabeçalho.' }
  }

  const linhas: LinhaComissao[] = []
  const erros: ErroDeLinha[] = []
  const jaVistos = new Map<string, number>()

  for (let i = 1; i < matriz.length; i++) {
    const celulas = matriz[i] ?? []
    // +1 porque o Excel numera a partir de 1 e o cabeçalho é a linha 1.
    const numeroDaLinha = i + 1

    // Linha inteiramente vazia: toda planilha real tem, e não é erro.
    if (celulas.every((c) => texto(c) === '')) continue

    const cpf = iCpf === -1 ? null : cpfDaPlanilha(celulas[iCpf])
    const email = iEmail === -1 ? null : emailDaPlanilha(celulas[iEmail])
    if (cpf == null && email == null) {
      erros.push({ linha: numeroDaLinha, problema: 'Sem CPF nem e-mail para identificar quem recebe.' })
      continue
    }

    const valor = valorDaPlanilha(celulas[iValor])
    if (valor == null) {
      erros.push({
        linha: numeroDaLinha,
        problema: `Valor inválido: "${texto(celulas[iValor])}". Informe um número maior que zero.`,
      })
      continue
    }

    // A mesma pessoa duas vezes é quase sempre engano de quem montou a
    // planilha. Se não for, somar antes de subir é decisão de quem monta — e
    // aqui a linha para, em vez de pagar dois valores sem ninguém notar.
    const chave = cpf ?? email ?? ''
    const anterior = jaVistos.get(chave)
    if (anterior != null) {
      erros.push({
        linha: numeroDaLinha,
        problema: `Pessoa repetida — já aparece na linha ${anterior}. Some os valores numa linha só.`,
      })
      continue
    }
    jaVistos.set(chave, numeroDaLinha)

    linhas.push({
      linha: numeroDaLinha,
      nome: iNome === -1 ? null : texto(celulas[iNome]) || null,
      cpf,
      email,
      valor,
    })
  }

  return { linhas, erros, erroGeral: null }
}

/**
 * Abre o arquivo enviado e devolve a matriz de células da PRIMEIRA aba.
 *
 * `raw: false` faz o xlsx entregar o texto FORMATADO da célula, e não o valor
 * bruto. É o que preserva '1.234,56' e o CPF com máscara, que é justamente o
 * que `lerLinhasDaComissao` sabe interpretar — com `raw: true` o CPF viraria
 * número e perderia o zero à esquerda.
 *
 * `defval: ''` mantém as células vazias na matriz, para os índices de coluna
 * não escorregarem quando uma linha tem buraco no meio.
 */
export function matrizDaPlanilha(arquivo: Uint8Array): Celula[][] {
  const wb = XLSX.read(arquivo, { type: 'array' })
  const primeira = wb.SheetNames[0]
  if (primeira == null) return []
  const aba = wb.Sheets[primeira]
  if (aba == null) return []
  return XLSX.utils.sheet_to_json(aba, { header: 1, raw: false, defval: '' }) as Celula[][]
}
