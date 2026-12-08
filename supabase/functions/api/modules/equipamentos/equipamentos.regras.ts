/**
 * AS REGRAS DO CONTROLE DE EQUIPAMENTOS (0109) — o que entra no banco.
 *
 * SEM IMPORT NENHUM, de propósito: este arquivo é IDÊNTICO byte a byte em
 *
 *   backend/src/modules/equipamentos/equipamentos.regras.ts
 *   supabase/functions/api/modules/equipamentos/equipamentos.regras.ts  ← produção
 *
 * e `frontend/src/modules/equipamentos/__tests__/copias-gemeas.test.ts` prova a
 * igualdade. Mudou um, copie para o outro.
 *
 * As funções não lançam: devolvem `{ ok, valor }` ou `{ ok: false, erro }`, e o
 * service traduz o erro na classe dele (que difere entre os dois runtimes).
 */

export const STATUS_EQUIPAMENTO = ['em_uso', 'devolvido', 'nao_devolvido'] as const
export const ESTADOS_EQUIPAMENTO = ['novo', 'bom', 'regular', 'avariado'] as const

export const TERMO_MAX = 10 * 1024 * 1024
const EXTENSOES_TERMO = ['.pdf', '.png', '.jpg', '.jpeg', '.webp']

export type Resultado<T> = { ok: true; valor: T } | { ok: false; erro: string }

export type Corpo = Record<string, unknown>

export interface CamposEntrega {
  user_id: string
  descricao: string
  quantidade: number
  numero_serie: string | null
  valor: number | null
  entregue_em: string | null
  estado_entrega: string | null
  observacao: string | null
}

/** Sinaliza um campo inválido de dentro dos leitores; vira `{ ok: false }`. */
class CampoInvalido extends Error {}

function textoOuNull(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const limpo = value.trim()
  return limpo === '' ? null : limpo
}

/** 'AAAA-MM-DD' que existe no calendário, ou null quando vazio. */
function dataOuNull(value: unknown, campo: string): string | null {
  const texto = textoOuNull(value)
  if (texto == null) return null
  const partes = /^(\d{4})-(\d{2})-(\d{2})$/.exec(texto)
  if (partes) {
    const [ano, mes, dia] = [Number(partes[1]), Number(partes[2]), Number(partes[3])]
    const d = new Date(Date.UTC(ano, mes - 1, dia))
    // 2026-02-30 vira 2 de março no Date: a volta não bate, e a data é recusada.
    if (d.getUTCFullYear() === ano && d.getUTCMonth() === mes - 1 && d.getUTCDate() === dia) {
      return texto
    }
  }
  throw new CampoInvalido(`${campo} inválida. Use uma data real, no formato AAAA-MM-DD.`)
}

/** Reais com até dois decimais, sem negativo. Vazio é "não informado", não zero. */
function valorOuNull(value: unknown): number | null {
  if (value == null) return null
  const texto = typeof value === 'number' ? String(value) : textoOuNull(value)
  if (texto == null) return null
  if (!/^\d+(\.\d{1,2})?$/.test(texto)) {
    throw new CampoInvalido('Valor inválido. Informe reais com até dois decimais, sem sinal.')
  }
  return Number(texto)
}

function quantidadeDe(value: unknown): number {
  if (value == null || textoOuNull(String(value)) == null) return 1
  const texto = String(value).trim()
  if (!/^\d+$/.test(texto) || Number(texto) < 1) {
    throw new CampoInvalido('A quantidade precisa ser um número inteiro maior que zero.')
  }
  return Number(texto)
}

function daLista(value: unknown, lista: readonly string[], campo: string): string {
  const texto = textoOuNull(value)
  if (texto == null || !lista.includes(texto)) {
    throw new CampoInvalido(`${campo} inválido. Use: ${lista.join(', ')}.`)
  }
  return texto
}

function estadoOuNull(value: unknown, campo: string): string | null {
  return textoOuNull(value) == null ? null : daLista(value, ESTADOS_EQUIPAMENTO, campo)
}

function descricaoDe(value: unknown): string {
  const descricao = textoOuNull(value)
  if (descricao == null) throw new CampoInvalido('Descreva o equipamento.')
  return descricao
}

function resultado<T>(ler: () => T): Resultado<T> {
  try {
    return { ok: true, valor: ler() }
  } catch (err) {
    if (err instanceof CampoInvalido) return { ok: false, erro: err.message }
    throw err
  }
}

/**
 * POST — a entrega de um item a uma pessoa.
 *
 * Sem `entregue_em`, o item nasce como "não registrado na entrada": é o caso
 * do item acrescentado só na saída, pela aba Saída do Cadastro.
 */
export function lerEntrega(body: Corpo): Resultado<CamposEntrega> {
  return resultado(() => {
    const userId = textoOuNull(body.user_id)
    if (userId == null) throw new CampoInvalido('Escolha a pessoa que recebeu o equipamento.')
    return {
      user_id: userId,
      descricao: descricaoDe(body.descricao),
      quantidade: quantidadeDe(body.quantidade),
      numero_serie: textoOuNull(body.numero_serie),
      valor: valorOuNull(body.valor),
      entregue_em: dataOuNull(body.entregue_em, 'Data de entrega'),
      estado_entrega: estadoOuNull(body.estado_entrega, 'Estado na entrega'),
      observacao: textoOuNull(body.observacao),
    }
  })
}

/**
 * PATCH — edição dos dados e a BAIXA (devolução).
 *
 * Data e estado da devolução só existem no item devolvido: mudar para outro
 * status os apaga, e informá-los sozinhos num item que não está devolvido é
 * recusado. O banco tem a mesma trava (`equipamentos_devolucao_coerente`).
 */
export function lerAtualizacao(
  body: Corpo,
  atual: { status: string },
  hoje: string,
): Resultado<Record<string, unknown>> {
  return resultado(() => {
    const campos: Record<string, unknown> = {}

    if ('descricao' in body) campos.descricao = descricaoDe(body.descricao)
    if ('quantidade' in body) campos.quantidade = quantidadeDe(body.quantidade)
    if ('numero_serie' in body) campos.numero_serie = textoOuNull(body.numero_serie)
    if ('valor' in body) campos.valor = valorOuNull(body.valor)
    if ('entregue_em' in body) campos.entregue_em = dataOuNull(body.entregue_em, 'Data de entrega')
    if ('estado_entrega' in body) {
      campos.estado_entrega = estadoOuNull(body.estado_entrega, 'Estado na entrega')
    }
    if ('observacao' in body) campos.observacao = textoOuNull(body.observacao)

    if ('status' in body) {
      const status = daLista(body.status, STATUS_EQUIPAMENTO, 'Status do equipamento')
      campos.status = status
      if (status === 'devolvido') {
        campos.devolvido_em = dataOuNull(body.devolvido_em, 'Data de devolução') ?? hoje
        campos.estado_devolucao = estadoOuNull(body.estado_devolucao, 'Estado na devolução')
      } else {
        campos.devolvido_em = null
        campos.estado_devolucao = null
      }
    } else if ('devolvido_em' in body || 'estado_devolucao' in body) {
      if (atual.status !== 'devolvido') {
        throw new CampoInvalido('Data e estado da devolução só valem para item devolvido.')
      }
      if ('devolvido_em' in body) {
        const data = dataOuNull(body.devolvido_em, 'Data de devolução')
        if (data == null) throw new CampoInvalido('Informe a data da devolução.')
        campos.devolvido_em = data
      }
      if ('estado_devolucao' in body) {
        campos.estado_devolucao = estadoOuNull(body.estado_devolucao, 'Estado na devolução')
      }
    }

    if (Object.keys(campos).length === 0) {
      throw new CampoInvalido('Informe ao menos um campo para atualizar.')
    }
    return campos
  })
}

/** O termo de entrega: PDF ou imagem, até 10 MB. Devolve o erro, ou null. */
export function validarTermo(file: { originalname: string; mimetype: string; size: number }): string | null {
  const nome = file.originalname.toLowerCase()
  const formatoOk =
    file.mimetype === 'application/pdf' ||
    file.mimetype.startsWith('image/') ||
    EXTENSOES_TERMO.some((ext) => nome.endsWith(ext))
  if (!formatoOk) return 'Formato não aceito. Envie o termo em PDF ou imagem.'
  if (file.size === 0) return 'O arquivo chegou vazio. Envie o termo de novo.'
  if (file.size > TERMO_MAX) return 'Arquivo muito grande. O tamanho máximo é 10 MB.'
  return null
}

/** Nome seguro para a key do Storage: sem acento, sem espaço, até 80 caracteres. */
export function sanitizarNomeArquivo(nome: string): string {
  const limpo = nome
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/_{2,}/g, '_')
    .slice(-80)
  return limpo === '' ? 'termo' : limpo
}
