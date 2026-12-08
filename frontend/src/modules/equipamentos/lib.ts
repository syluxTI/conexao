/**
 * CONTROLE DE EQUIPAMENTOS (0109) — tipos, rótulos e as contas da tela.
 *
 * Um item por linha, da entrega (`em_uso`) à devolução (`devolvido` ou
 * `nao_devolvido`). A aba Saída do Cadastro lê a mesma tabela. As regras do
 * que o servidor aceita moram em `equipamentos.regras.ts`, no backend.
 */

export const STATUS_EQUIPAMENTO = ['em_uso', 'devolvido', 'nao_devolvido'] as const
export type StatusEquipamento = (typeof STATUS_EQUIPAMENTO)[number]

export const STATUS_LABEL: Record<StatusEquipamento, string> = {
  em_uso: 'Com o colaborador',
  devolvido: 'Devolvido',
  nao_devolvido: 'Não devolvido',
}

export const ESTADOS_EQUIPAMENTO = ['novo', 'bom', 'regular', 'avariado'] as const
export type EstadoEquipamento = (typeof ESTADOS_EQUIPAMENTO)[number]

export const ESTADO_LABEL: Record<EstadoEquipamento, string> = {
  novo: 'Novo',
  bom: 'Bom',
  regular: 'Regular',
  avariado: 'Avariado',
}

export interface Equipamento {
  id: string
  user_id: string
  descricao: string
  quantidade: number
  numero_serie: string | null
  /** Valor UNITÁRIO, em reais. */
  valor: number | null
  /** Null = não registrado na entrada (acrescentado só na saída). */
  entregue_em: string | null
  estado_entrega: EstadoEquipamento | null
  termo_path: string | null
  termo_nome: string | null
  status: StatusEquipamento
  devolvido_em: string | null
  estado_devolucao: EstadoEquipamento | null
  observacao: string | null
  registrado_por: string | null
  baixa_por: string | null
  created_at: string
  updated_at: string
}

/** Quem pode receber equipamento — ativo ou desligado. Vem do backend. */
export interface PessoaDoControle {
  id: string
  nome: string | null
  cargo: string | null
  setor: string | null
  data_contrato: string | null
  /** Data da saída, ou null para quem está ativo. */
  desligado_em: string | null
}

export type FiltroStatus = 'todos' | StatusEquipamento

function paraBusca(texto: string | null | undefined): string {
  return (texto ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLocaleLowerCase('pt-BR')
}

/**
 * Filtra pela situação e pelo termo digitado.
 *
 * O termo olha o que a tabela MOSTRA — pessoa, setor, cargo, equipamento e nº
 * de série — e cada palavra é exigida em qualquer ordem, como a busca do
 * Cadastro: ninguém lembra se digitou "Ana Souza" ou "Souza, Ana".
 */
export function filtrarEquipamentos(
  lista: Equipamento[],
  pessoas: Map<string, PessoaDoControle>,
  filtro: { busca: string; status: FiltroStatus },
): Equipamento[] {
  const palavras = paraBusca(filtro.busca).split(/\s+/).filter((p) => p !== '')
  return lista.filter((e) => {
    if (filtro.status !== 'todos' && e.status !== filtro.status) return false
    if (palavras.length === 0) return true
    const p = pessoas.get(e.user_id)
    const alvo = [p?.nome, p?.setor, p?.cargo, e.descricao, e.numero_serie].map(paraBusca).join(' ')
    return palavras.every((palavra) => alvo.includes(palavra))
  })
}

export interface ResumoDosEquipamentos {
  emUso: number
  devolvidos: number
  naoDevolvidos: number
  /** Σ valor × quantidade do que não voltou. Item sem valor não soma. */
  valorNaoDevolvido: number
  /** Itens ainda "com o colaborador" de quem já saiu da empresa. */
  comQuemSaiu: number
}

export function resumoDosEquipamentos(
  lista: Equipamento[],
  pessoas: Map<string, PessoaDoControle>,
): ResumoDosEquipamentos {
  const r: ResumoDosEquipamentos = {
    emUso: 0,
    devolvidos: 0,
    naoDevolvidos: 0,
    valorNaoDevolvido: 0,
    comQuemSaiu: 0,
  }
  for (const e of lista) {
    if (e.status === 'em_uso') {
      r.emUso += 1
      if (pessoas.get(e.user_id)?.desligado_em != null) r.comQuemSaiu += 1
    } else if (e.status === 'devolvido') {
      r.devolvidos += 1
    } else {
      r.naoDevolvidos += 1
      // Em centavos, para a soma não acumular erro de ponto flutuante.
      r.valorNaoDevolvido += Math.round((e.valor ?? 0) * 100) * e.quantidade
    }
  }
  r.valorNaoDevolvido /= 100
  return r
}

/** Hoje, no fuso de quem está na tela — o valor inicial dos campos de data. */
export function hojeLocal(): string {
  const d = new Date()
  const mes = String(d.getMonth() + 1).padStart(2, '0')
  const dia = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${mes}-${dia}`
}

export function formatarBRL(valor: number | null | undefined): string {
  if (valor == null) return '—'
  return Number(valor).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
}

/** '2026-07-24' → '24/07/2026' (sem passar por Date, evita fuso). */
export function formatarData(iso: string | null | undefined): string {
  if (!iso) return '—'
  const [y, m, d] = iso.slice(0, 10).split('-')
  return `${d}/${m}/${y}`
}
