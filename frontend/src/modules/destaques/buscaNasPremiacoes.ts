/**
 * O CATÁLOGO DE COLUNAS da relação "Premiações solicitadas" (04/11/2026) — a
 * aba Premiações do Financeiro.
 *
 * Mesma régua das tabelas de `financeiro/buscaNaTabela.ts`: uma lista por
 * tabela, e ela alimenta a pílula de busca, os filtros de data e status e o
 * cabeçalho ordenável. O `label` de cada coluna É o texto do `<th>`, porque o
 * cabeçalho é desenhado a partir daqui.
 *
 * Mora em `destaques`, e não em `financeiro`, porque a tabela é do
 * `PainelDestaques` — módulo irmão não importa de módulo irmão, e o painel é
 * montado por duas páginas (Folgas e Financeiro).
 */

import { VAZIO } from '../../shared/lib/buscaNaColuna'
import type { ColunaBuscavel } from '../../shared/lib/buscaNaColuna'
import { nomeDoPremio } from '../../shared/lib/premiacoes'
import type { Premiacao } from '../../shared/lib/premiacoes'
import { marcadorDeStatus, posicaoNoCaminho, rotuloDaEtapa } from './etapasDaPremiacao'
import type { PerfilResumo } from './lib'

export { opcoesDeStatusDasPremiacoes } from './etapasDaPremiacao'

/**
 * Quem recebe o prêmio, como a célula escreve: o nome da equipe, ou o nome do
 * beneficiário, ou travessão quando o id não tem perfil no mapa — o UUID cru
 * não diz nada a ninguém.
 */
export function beneficiarioDaPremiacao(
  p: Premiacao,
  perfis: Record<string, PerfilResumo>,
): string {
  return p.equipe ?? (p.beneficiario_id ? (perfis[p.beneficiario_id]?.nome ?? VAZIO) : VAZIO)
}

/** Quem PEDIU — a mesma resolução da coluna "Solicitante" da fila do CFO. */
export function solicitanteDaPremiacao(
  p: Premiacao,
  perfis: Record<string, PerfilResumo>,
): string {
  return perfis[p.solicitante_id]?.nome ?? VAZIO
}

/** `dd/mm/aaaa` do pedido — é o que a célula "Solicitado em" mostra. */
export function dataDoPedido(p: Premiacao): string {
  return new Date(p.created_at).toLocaleDateString('pt-BR')
}

/**
 * A relação DO MAIS RECENTE PARA O MAIS ANTIGO — a ordem de abertura.
 *
 * O servidor já devolve assim, e a ordem é refeita aqui mesmo assim: é a ordem
 * padrão pedida para a aba, e ela não pode depender de uma cláusula `order` a
 * três arquivos de distância. ISO com fuso `Z` ordena como texto; copia, nunca
 * reordena a lista que recebeu.
 */
export function maisRecentesPrimeiro(premiacoes: readonly Premiacao[]): Premiacao[] {
  return [...premiacoes].sort((a, b) => b.created_at.localeCompare(a.created_at))
}

/**
 * As sete colunas da relação, na ordem do `<thead>`.
 *
 * "Motivo" é a observação de quem pediu (a coluna `motivo` do banco é a chave
 * do PRÊMIO, e aparece em "Prêmio" pelo nome). O status fala o vocabulário das
 * etapas (`rotuloDaEtapa`) — o mesmo que o chip mostra — e ordena pela posição
 * no caminho, e não pelo alfabeto: lido de cima para baixo, é o pedido andando.
 */
export function colunasDasPremiacoes(
  perfis: Record<string, PerfilResumo>,
): readonly ColunaBuscavel<Premiacao>[] {
  return [
    {
      chave: 'beneficiario',
      label: 'Beneficiário',
      texto: (p) => `${beneficiarioDaPremiacao(p, perfis)}${p.equipe != null ? ' · time' : ''}`,
      ordenarPor: (p) => {
        const nome = beneficiarioDaPremiacao(p, perfis)
        return nome === VAZIO ? null : nome
      },
    },
    { chave: 'setor', label: 'Setor', texto: (p) => p.setor ?? VAZIO },
    { chave: 'premio', label: 'Prêmio', texto: (p) => nomeDoPremio(p.motivo, p.motivo_outro) },
    { chave: 'motivo', label: 'Motivo', texto: (p) => p.observacao ?? VAZIO },
    {
      chave: 'solicitante',
      label: 'Solicitante',
      texto: (p) => solicitanteDaPremiacao(p, perfis),
    },
    {
      chave: 'solicitado',
      label: 'Solicitado em',
      texto: dataDoPedido,
      /* O instante, e não o dia: dois pedidos do mesmo dia não empatam. */
      ordenarPor: (p) => p.created_at,
    },
    {
      chave: 'status',
      label: 'Status',
      texto: (p) => `${rotuloDaEtapa(p.status)} ${marcadorDeStatus(p.status)}`,
      ordenarPor: (p) => posicaoNoCaminho(p.status),
    },
  ]
}
