/**
 * LANÇAR COMISSÕES E DIÁRIAS POR PLANILHA.
 *
 * A planilha não tem rota própria: cada linha aproveitável vira o MESMO pedido
 * que o lançamento manual faz (`POST /api/solicitacoes/comissoes` ou
 * `/diarias`). Permissão, regra de valor e etapa de aprovação continuam sendo
 * do servidor, uma linha por vez — a planilha só poupa a digitação.
 *
 * Tudo aqui é puro, menos `lerArquivoDePlanilha`: recebe a matriz de células e
 * devolve, linha a linha, o que vai ser lançado ou por que não vai.
 *
 * QUEM RECEBE É CASADO PELO NOME, e isso tem preço. A tela do Financeiro só
 * conhece id, nome e setor (CPF e e-mail ficam fora do alcance dela), então o
 * casamento é por nome sem acento e sem caixa — e só vale quando dá UMA pessoa
 * ativa. Nome que não existe ou que existe duas vezes não sobe: a linha aparece
 * na conferência com o problema escrito, antes de qualquer envio. Casar "o mais
 * parecido" pagaria a pessoa errada sem ninguém ver.
 *
 * A PLANILHA PODE SUBIR DUAS VEZES — é o erro mais provável de quem lança em
 * lote. Linha igual a uma solicitação que já existe (mesma pessoa, mesma data e
 * mesmo valor na comissão; mesma pessoa, data e motivo na diária) é barrada, e
 * a reprovada não conta, porque relançá-la é justamente o conserto.
 */

import { dataDaPlanilha, dataPtBr } from '../../shared/lib/importacao'
import { valorDaPlanilha } from '../../shared/lib/planilhaComissao'
import type { Celula } from '../../shared/lib/planilhaComissao'
import {
  CONTEXTOS_DIARIA,
  MOTIVOS_DIARIA,
  categoriaDoSetor,
  exigeObservacao,
  valorDaDiaria,
} from '../../shared/lib/diarias'
import type { Premiacao } from '../../shared/lib/premiacoes'
import type { PerfilResumo } from './lib'

export type { Celula }

export type TipoDePlanilha = 'comissao' | 'diaria'

/** Mais do que isto não é lote, é migração — e pede outra conversa. */
export const MAX_LINHAS = 300

/* ───────────────────────────── Texto e célula ───────────────────────────── */

function texto(c: Celula): string {
  return c == null ? '' : String(c).trim()
}

/** Sem acento, sem caixa, um espaço só entre as palavras — para casar nomes. */
export function canonNome(valor: string | null | undefined): string {
  return String(valor ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

/** Só letras e dígitos — para reconhecer cabeçalho ("Valor (R$)" = "valorr"). */
function canonCabecalho(valor: Celula): string {
  return canonNome(texto(valor)).replace(/[^a-z0-9]/g, '')
}

/**
 * A data de uma célula, em 'AAAA-MM-DD'.
 *
 * Célula de data do Excel chega como NÚMERO (o serial), e texto chega como o
 * usuário digitou. Do texto aceita 'dd/mm/aaaa', 'dd/mm/aa' e o ISO — e nunca
 * 'mm/dd', que é o que o Excel em inglês escreveria: 05/10 aqui é 5 de outubro.
 */
export function dataDaCelula(c: Celula): string | null {
  if (typeof c === 'number') return dataDaPlanilha(c)
  const bruto = texto(c)
  if (bruto === '') return null
  const curta = /^(\d{1,2})\/(\d{1,2})\/(\d{2})$/.exec(bruto)
  if (curta) return dataPtBr(`${curta[1]}/${curta[2]}/20${curta[3]}`)
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(bruto)
  if (iso) return dataPtBr(`${iso[3]}/${iso[2]}/${iso[1]}`)
  return dataPtBr(bruto)
}

/* ───────────────────────────── Quem recebe ───────────────────────────── */

export type Casamento = { id: string; problema: null } | { id: null; problema: string }

/**
 * O id da pessoa com este nome — só se for UMA. Ver o cabeçalho do arquivo.
 *
 * `pessoas` já chega recortada por quem chama (ativos; na diária, sem o próprio
 * lançador quando ele não pode ser beneficiário), então "não encontrado" cobre
 * também quem saiu.
 */
export function casarNome(nome: string, pessoas: readonly PerfilResumo[]): Casamento {
  const alvo = canonNome(nome)
  if (alvo === '') return { id: null, problema: 'falta o nome do colaborador' }
  const achados = pessoas.filter((p) => canonNome(p.nome) === alvo)
  if (achados.length === 1) return { id: achados[0].id, problema: null }
  if (achados.length === 0) return { id: null, problema: 'nome não encontrado entre as pessoas ativas' }
  return {
    id: null,
    problema: `há ${achados.length} pessoas com este nome no cadastro — lance esta pela tela`,
  }
}

/* ───────────────────────────── Colunas ───────────────────────────── */

type Coluna = 'colaborador' | 'valor' | 'data' | 'observacao' | 'contexto' | 'motivo' | 'evento'

/** Reconhece o cabeçalho pelo começo: "Data da diária", "Valor (R$)", "Obs." servem. */
function colunaDoCabecalho(c: Celula): Coluna | null {
  const h = canonCabecalho(c)
  if (h === '') return null
  if (['colaborador', 'nome', 'nomecompleto', 'prestador', 'beneficiario', 'quemrecebe'].includes(h)) {
    return 'colaborador'
  }
  if (h.startsWith('valor') || h === 'comissao') return 'valor'
  if (h.startsWith('data')) return 'data'
  if (h.startsWith('obs')) return 'observacao'
  if (h.startsWith('contexto') || h === 'local') return 'contexto'
  if (h.startsWith('motivo')) return 'motivo'
  if (h.startsWith('evento')) return 'evento'
  return null
}

const OBRIGATORIAS: Record<TipoDePlanilha, Coluna[]> = {
  comissao: ['colaborador', 'valor', 'data'],
  diaria: ['colaborador', 'data', 'contexto', 'motivo'],
}

/** O cabeçalho de cada modelo, na ordem em que ele é baixado. */
export const CABECALHO_DO_MODELO: Record<TipoDePlanilha, string[]> = {
  comissao: ['Colaborador', 'Valor', 'Data', 'Observação'],
  diaria: ['Colaborador', 'Data', 'Contexto', 'Motivo', 'Evento', 'Observação'],
}

const ROTULO_DA_COLUNA: Record<Coluna, string> = {
  colaborador: 'Colaborador',
  valor: 'Valor',
  data: 'Data',
  observacao: 'Observação',
  contexto: 'Contexto',
  motivo: 'Motivo',
  evento: 'Evento',
}

/**
 * Acha o cabeçalho: a primeira linha (entre as dez primeiras) que tem a coluna
 * do colaborador. Planilha de verdade costuma ter título em cima.
 */
function acharCabecalho(matriz: Celula[][]): { indice: number; colunas: Map<Coluna, number> } | null {
  for (let i = 0; i < Math.min(matriz.length, 10); i++) {
    const colunas = new Map<Coluna, number>()
    ;(matriz[i] ?? []).forEach((celula, j) => {
      const coluna = colunaDoCabecalho(celula)
      // A primeira ocorrência vence: "Data" e "Data de pagamento" lado a lado
      // não podem trocar de lugar dependendo da ordem do arquivo.
      if (coluna != null && !colunas.has(coluna)) colunas.set(coluna, j)
    })
    if (colunas.has('colaborador')) return { indice: i, colunas }
  }
  return null
}

/* ───────────────────────────── As linhas ───────────────────────────── */

interface LinhaBase {
  /** Número da linha COMO O EXCEL MOSTRA, para o usuário achar. */
  linha: number
  nome: string
  beneficiarioId: string | null
  data: string | null
  observacao: string | null
  /** null = pronta para lançar. */
  problema: string | null
}

export interface LinhaDeComissao extends LinhaBase {
  valor: number | null
}

export interface LinhaDeDiaria extends LinhaBase {
  contexto: string | null
  motivo: string | null
  evento: boolean
  /** A categoria que o servidor vai usar, derivada do setor — vai no corpo. */
  categoria: string
  /** Só prévia: quem fixa o valor da diária é a tabela do servidor. */
  valor: number | null
}

export interface Leitura<L> {
  linhas: L[]
  /** Problema da planilha inteira: sem cabeçalho, sem coluna, vazia, grande demais. */
  erroGeral: string | null
}

export interface Contexto {
  /** Quem pode receber, já recortado (ativos; na diária, a regra de si mesmo). */
  pessoas: readonly PerfilResumo[]
  /** As solicitações que já existem, para barrar a planilha subida duas vezes. */
  existentes: readonly Premiacao[]
}

/** 'Fora de Brasília (viagem)', 'viagem', 'fds' — o texto da célula vira a chave. */
export function contextoDaCelula(c: Celula): string | null {
  const t = canonNome(texto(c))
  if (t === '') return null
  const porChave = CONTEXTOS_DIARIA.find((x) => x.chave === t || canonNome(x.label) === t)
  if (porChave) return porChave.chave
  // Do mais específico ao mais largo: o rótulo da viagem também diz "Brasília".
  if (t.includes('viagem') || t.includes('fora de brasilia')) return 'viagem'
  if (t.includes('extern') || t.includes('fora do espaco') || t.includes('fim de semana') || t === 'fds') {
    return 'externo_ou_fds'
  }
  if (t.includes('intern') || t.includes('dia util')) return 'interno_dia_util'
  return null
}

/** 'Salus' e 'sallus' (a chave antiga) são o mesmo motivo. */
export function motivoDaCelula(c: Celula): string | null {
  const t = canonNome(texto(c))
  if (t === '') return null
  return MOTIVOS_DIARIA.find((m) => m.chave === t || canonNome(m.label) === t)?.chave ?? null
}

/** Vazio é "não": é o caminho de sempre, como no formulário. */
function eventoDaCelula(c: Celula): boolean | null {
  const t = canonNome(texto(c))
  if (['', 'nao', 'n', '0', 'false', 'falso'].includes(t)) return false
  if (['sim', 's', 'x', '1', 'true', 'verdadeiro'].includes(t)) return true
  return null
}

function linhaVazia(linha: Celula[] | undefined): boolean {
  return (linha ?? []).every((c) => texto(c) === '')
}

/** O que torna duas solicitações "a mesma" para efeito de lote repetido. */
function chaveDaComissao(id: string, data: string, valor: number): string {
  return `${id}|${data}|${valor.toFixed(2)}`
}
function chaveDaDiaria(id: string, data: string, motivo: string): string {
  return `${id}|${data}|${motivo}`
}

function preparar(
  tipo: TipoDePlanilha,
  matriz: Celula[][],
): { erroGeral: string } | { inicio: number; colunas: Map<Coluna, number> } {
  if (matriz.every((l) => linhaVazia(l))) return { erroGeral: 'A planilha está vazia.' }
  const cabecalho = acharCabecalho(matriz)
  if (cabecalho == null) {
    return {
      erroGeral:
        'Não achei o cabeçalho. A primeira linha precisa ter a coluna "Colaborador" — use o modelo.',
    }
  }
  const faltam = OBRIGATORIAS[tipo].filter((c) => !cabecalho.colunas.has(c))
  if (faltam.length > 0) {
    return {
      erroGeral: `Faltam colunas na planilha: ${faltam.map((c) => `"${ROTULO_DA_COLUNA[c]}"`).join(', ')}.`,
    }
  }
  const dados = matriz.slice(cabecalho.indice + 1).filter((l) => !linhaVazia(l)).length
  if (dados === 0) return { erroGeral: 'A planilha não tem nenhuma linha além do cabeçalho.' }
  if (dados > MAX_LINHAS) {
    return { erroGeral: `São ${dados} linhas; o limite por planilha é ${MAX_LINHAS}. Divida o arquivo.` }
  }
  return { inicio: cabecalho.indice + 1, colunas: cabecalho.colunas }
}

export function lerComissoes(matriz: Celula[][], ctx: Contexto): Leitura<LinhaDeComissao> {
  const prep = preparar('comissao', matriz)
  if ('erroGeral' in prep) return { linhas: [], erroGeral: prep.erroGeral }
  const { inicio, colunas } = prep
  const celula = (l: Celula[], c: Coluna) => (colunas.has(c) ? l[colunas.get(c) as number] : undefined)

  const jaLancadas = new Set(
    ctx.existentes
      .filter((s) => s.tipo === 'comissao' && s.status !== 'reprovada')
      .filter((s) => s.beneficiario_id && s.data_ocorrencia && s.valor != null)
      .map((s) => chaveDaComissao(s.beneficiario_id as string, s.data_ocorrencia as string, Number(s.valor))),
  )
  const naPlanilha = new Map<string, number>()
  const linhas: LinhaDeComissao[] = []

  for (let i = inicio; i < matriz.length; i++) {
    const l = matriz[i] ?? []
    if (linhaVazia(l)) continue
    const nome = texto(celula(l, 'colaborador'))
    const casamento = casarNome(nome, ctx.pessoas)
    const valor = valorDaPlanilha(celula(l, 'valor'))
    const data = dataDaCelula(celula(l, 'data'))
    const observacao = texto(celula(l, 'observacao')) || null

    const problemas: string[] = []
    if (casamento.problema) problemas.push(casamento.problema)
    if (valor == null) problemas.push('valor ausente ou inválido (precisa ser maior que zero)')
    if (data == null) problemas.push('data ausente ou inválida (use dd/mm/aaaa)')

    if (problemas.length === 0 && casamento.id && data && valor != null) {
      const chave = chaveDaComissao(casamento.id, data, valor)
      if (jaLancadas.has(chave)) problemas.push('já existe uma comissão igual (pessoa, data e valor)')
      else if (naPlanilha.has(chave)) problemas.push(`repete a linha ${naPlanilha.get(chave)} da planilha`)
      else naPlanilha.set(chave, i + 1)
    }

    linhas.push({
      linha: i + 1,
      nome,
      beneficiarioId: casamento.id,
      valor,
      data,
      observacao,
      problema: problemas.length > 0 ? problemas.join('; ') : null,
    })
  }
  return { linhas, erroGeral: null }
}

export function lerDiarias(matriz: Celula[][], ctx: Contexto): Leitura<LinhaDeDiaria> {
  const prep = preparar('diaria', matriz)
  if ('erroGeral' in prep) return { linhas: [], erroGeral: prep.erroGeral }
  const { inicio, colunas } = prep
  const celula = (l: Celula[], c: Coluna) => (colunas.has(c) ? l[colunas.get(c) as number] : undefined)
  const setorDe = new Map(ctx.pessoas.map((p) => [p.id, p.setor]))

  const jaLancadas = new Set(
    ctx.existentes
      .filter((s) => s.tipo === 'diaria' && s.status !== 'reprovada')
      .filter((s) => s.beneficiario_id && s.data_ocorrencia)
      .map((s) => chaveDaDiaria(s.beneficiario_id as string, s.data_ocorrencia as string, s.motivo)),
  )
  const naPlanilha = new Map<string, number>()
  const linhas: LinhaDeDiaria[] = []

  for (let i = inicio; i < matriz.length; i++) {
    const l = matriz[i] ?? []
    if (linhaVazia(l)) continue
    const nome = texto(celula(l, 'colaborador'))
    const casamento = casarNome(nome, ctx.pessoas)
    const data = dataDaCelula(celula(l, 'data'))
    const contexto = contextoDaCelula(celula(l, 'contexto'))
    const motivo = motivoDaCelula(celula(l, 'motivo'))
    const evento = eventoDaCelula(celula(l, 'evento'))
    const observacao = texto(celula(l, 'observacao')) || null
    // A categoria sai do setor de quem recebe, como no formulário manual.
    const categoria = categoriaDoSetor(casamento.id ? setorDe.get(casamento.id) : null)
    const valor = contexto && data ? valorDaDiaria(categoria, contexto, data) : null

    const problemas: string[] = []
    if (casamento.problema) problemas.push(casamento.problema)
    if (data == null) problemas.push('data ausente ou inválida (use dd/mm/aaaa)')
    if (contexto == null) problemas.push('contexto não reconhecido (interno, externo/fim de semana ou viagem)')
    if (motivo == null) problemas.push('motivo não reconhecido')
    if (evento == null) problemas.push('evento precisa ser "Sim" ou "Não"')
    if (motivo != null && exigeObservacao(motivo) && observacao == null) {
      problemas.push('motivo "Outros" exige observação')
    }
    if (casamento.id && contexto && data && valor == null) {
      problemas.push('a tabela não tem valor para este contexto e setor')
    }

    if (problemas.length === 0 && casamento.id && data && motivo) {
      const chave = chaveDaDiaria(casamento.id, data, motivo)
      if (jaLancadas.has(chave)) problemas.push('já existe uma diária igual (pessoa, data e motivo)')
      else if (naPlanilha.has(chave)) problemas.push(`repete a linha ${naPlanilha.get(chave)} da planilha`)
      else naPlanilha.set(chave, i + 1)
    }

    linhas.push({
      linha: i + 1,
      nome,
      beneficiarioId: casamento.id,
      data,
      contexto,
      motivo,
      evento: evento ?? false,
      categoria,
      valor,
      observacao,
      problema: problemas.length > 0 ? problemas.join('; ') : null,
    })
  }
  return { linhas, erroGeral: null }
}

/* ───────────────────────────── O arquivo ───────────────────────────── */

/**
 * .xlsx, .xls ou .csv → matriz de células, linha 0 = linha 1 do Excel.
 *
 * `raw: true` nas duas pontas, e não é detalhe:
 *   - na LEITURA, impede o parser de CSV de "entender" 05/10/2026 como data
 *     americana (10 de maio) — o texto chega como foi escrito;
 *   - na CONVERSÃO, a célula de data do .xlsx chega como o serial e a de
 *     valor como número, sem passar pelo formato de exibição da máquina.
 * `range: 0` começa na linha 1 mesmo se o topo estiver vazio, para o número
 * da linha na conferência bater com o do Excel.
 *
 * O CSV É DECODIFICADO AQUI, e não pela biblioteca: sem BOM ela o lê como
 * Latin-1, e o "Não" de um CSV UTF-8 chegava como "NÃ£o" — a coluna Evento
 * recusava a linha. O Excel brasileiro salva CSV ora em UTF-8, ora em
 * Windows-1252; tenta-se o primeiro a sério e, se não for, o segundo.
 *
 * A biblioteca vem por import dinâmico: só pesa no bundle de quem sobe planilha.
 */
export async function lerArquivoDePlanilha(arquivo: File): Promise<Celula[][]> {
  const XLSX = await import('@e965/xlsx')
  const bytes = new Uint8Array(await arquivo.arrayBuffer())
  // .xlsx é ZIP ('PK') e .xls é OLE (D0 CF): esses a biblioteca abre direto.
  const binario = (bytes[0] === 0x50 && bytes[1] === 0x4b) || (bytes[0] === 0xd0 && bytes[1] === 0xcf)
  const livro = binario
    ? XLSX.read(bytes, { type: 'array', raw: true })
    : XLSX.read(textoDoCsv(bytes), { type: 'string', raw: true })
  const nome = livro.SheetNames[0]
  const aba = nome == null ? undefined : livro.Sheets[nome]
  if (aba == null) return []
  return XLSX.utils.sheet_to_json<Celula[]>(aba, { header: 1, raw: true, defval: '', range: 0 })
}

function textoDoCsv(bytes: Uint8Array): string {
  try {
    // `fatal`: byte que não é UTF-8 válido lança, em vez de virar "�" calado.
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes).replace(/^﻿/, '')
  } catch {
    return new TextDecoder('windows-1252').decode(bytes)
  }
}
