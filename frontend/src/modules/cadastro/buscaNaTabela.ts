import { VAZIO } from '../../shared/lib/buscaNaColuna'
import type { ColunaBuscavel, OpcaoDeFiltro } from '../../shared/lib/buscaNaColuna'
import { MOTIVO_LABEL, formatarData } from './lib'
import type { Desligamento, MotivoDesligamento, Prestador } from './lib'
import { resumoDasEtapas, textoDosEquipamentos } from './saida'
import type { EquipamentoSaida, ItemSaida } from './saida'

export interface LinhaDoOffboarding {
  prestador: Prestador
  itens: ItemSaida[]
  equipamentos: EquipamentoSaida[]
}

export const COLUNAS_DO_OFFBOARDING: readonly ColunaBuscavel<LinhaDoOffboarding>[] = [
  {
    chave: 'prestador',
    label: 'Prestador',
    texto: (l) => `${l.prestador.nome ?? VAZIO} ${l.prestador.cargo ?? ''}`.trim(),
    ordenarPor: (l) => l.prestador.nome ?? '',
  },
  { chave: 'etapas', label: 'Etapas', texto: (l) => resumoDasEtapas(l.itens) },
  { chave: 'equipamentos', label: 'Equipamentos', texto: (l) => textoDosEquipamentos(l.equipamentos) },
]

export const COLUNAS_DO_CONTRATO: readonly ColunaBuscavel<Prestador>[] = [
  { chave: 'prestador', label: 'Prestador', texto: (p) => p.nome ?? VAZIO },
  { chave: 'setor', label: 'Setor', texto: (p) => p.setor ?? VAZIO },
  { chave: 'admissao', label: 'Data de contrato', texto: (p) => formatarData(p.data_contrato) },
]

export interface LinhaDoDistrato {
  prestador: Prestador
  desligamento: Desligamento | undefined
}

export const COLUNAS_DO_DISTRATO: readonly ColunaBuscavel<LinhaDoDistrato>[] = [
  { chave: 'prestador', label: 'Prestador', texto: (l) => l.prestador.nome ?? VAZIO },
  { chave: 'cargo', label: 'Cargo', texto: (l) => l.prestador.cargo ?? VAZIO },
  { chave: 'admissao', label: 'Admissão', texto: (l) => formatarData(l.prestador.data_contrato) },
  { chave: 'saida', label: 'Saída', texto: (l) => formatarData(l.desligamento?.data ?? null) },
  {
    chave: 'motivo',
    label: 'Motivo',
    texto: (l) => (l.desligamento != null ? MOTIVO_LABEL[l.desligamento.motivo] : VAZIO),
  },
]

export function motivosDasLinhas(linhas: readonly LinhaDoDistrato[]): OpcaoDeFiltro[] {
  const presentes = new Set<MotivoDesligamento>()
  for (const l of linhas) {
    if (l.desligamento != null) presentes.add(l.desligamento.motivo)
  }
  return (Object.keys(MOTIVO_LABEL) as MotivoDesligamento[])
    .filter((motivo) => presentes.has(motivo))
    .map((motivo) => ({ valor: MOTIVO_LABEL[motivo], label: MOTIVO_LABEL[motivo] }))
}

export function setoresDosPrestadores(prestadores: readonly Prestador[]): OpcaoDeFiltro[] {
  const vistos = new Set<string>()
  for (const p of prestadores) {
    const setor = (p.setor ?? '').trim()
    if (setor !== '') vistos.add(setor)
  }
  return [...vistos]
    .sort((a, b) => a.localeCompare(b, 'pt-BR'))
    .map((setor) => ({ valor: setor, label: setor }))
}
