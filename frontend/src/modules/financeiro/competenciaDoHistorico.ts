/**
 * O SELETOR DE MÊS da tabela de Diárias (§8).
 *
 * Mora fora da tela pelo mesmo motivo que a ordenação: "de que mês é esta
 * linha" tem uma resposta certa e uma errada, e a errada é silenciosa.
 *
 * O mês sai de `data_ocorrencia`, com `created_at` só como recurso — é a MESMA
 * regra que a coluna "Data" já usa para exibir. Lido de `created_at`, a diária
 * do dia 31 de julho lançada em 2 de agosto cairia em "Agosto", e a tabela
 * mostraria 31/07 dentro de uma lista que diz o contrário. Ninguém abriria um
 * chamado por isso; simplesmente fecharia o mês errado.
 *
 * Tudo aqui é texto 'AAAA-MM'. A competência já vem assim do ISO por `slice`,
 * então não há `Date` no caminho do dado — e não há fuso para deslocar o dia 1º
 * para o mês anterior, que é o modo clássico de esta conta errar.
 */

import type { Premiacao } from '../../shared/lib/premiacoes'

/** 'AAAA-MM' — a competência de UMA linha, pela mesma data que a coluna mostra. */
export function competenciaDaLinha(s: Premiacao): string {
  return (s.data_ocorrencia ?? s.created_at).slice(0, 7)
}

/**
 * Os nomes dos meses, escritos.
 *
 * Não sai de `toLocaleString('pt-BR', { month: 'long' })` de propósito: aquilo
 * exige montar um `Date` (fuso no caminho de novo), devolve o nome em minúscula
 * e depende do ICU do navegador — três formas de a mesma opção aparecer
 * diferente em duas máquinas. Doze strings resolvem e não variam.
 */
const MESES = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
]

/** 'Setembro de 2026' — o rótulo da opção, como se lê em voz alta. */
export function rotuloDaCompetencia(competencia: string): string {
  const [ano, mes] = competencia.split('-')
  return `${MESES[Number(mes) - 1]} de ${ano}`
}

/** A competência do mês CORRENTE, pelo relógio local de quem está olhando. */
function competenciaDe(data: Date): string {
  return `${data.getFullYear()}-${String(data.getMonth() + 1).padStart(2, '0')}`
}

/** O mês seguinte a 'AAAA-MM'. Dezembro vira janeiro do ano que vem, não mês 13. */
function proximoMes(competencia: string): string {
  const [ano, mes] = competencia.split('-').map(Number)
  return mes === 12 ? `${ano + 1}-01` : `${ano}-${String(mes + 1).padStart(2, '0')}`
}

/**
 * Os meses que o seletor oferece: do mais antigo lançamento até HOJE.
 *
 * CONTÍNUOS, mês vazio incluído. Listar só os meses que têm diária deixaria
 * buracos na sequência — e um seletor que pula de junho para agosto lê-se como
 * defeito, não como "julho não teve lançamento". A lista contínua responde a
 * pergunta: escolhe-se julho e a tabela diz, com todas as letras, que não houve.
 *
 * O fim é o mês de hoje OU o do lançamento mais recente, o que for maior: uma
 * diária marcada para novembro precisa de novembro na lista, senão ela existe
 * na tabela e não tem como ser filtrada.
 *
 * Ordem do mais recente para o mais antigo, igual à da lista que o servidor
 * manda — o mês que se fecha é sempre o de cima.
 */
export function competenciasDoHistorico(
  solicitacoes: readonly Premiacao[],
  hoje: Date,
): string[] {
  if (solicitacoes.length === 0) return []
  const competencias = solicitacoes.map(competenciaDaLinha)
  const primeira = competencias.reduce((a, b) => (a < b ? a : b))
  const ultima = competencias.reduce((a, b) => (a > b ? a : b))
  const agora = competenciaDe(hoje)
  const fim = ultima > agora ? ultima : agora

  const meses: string[] = []
  for (let m = primeira; m <= fim; m = proximoMes(m)) meses.push(m)
  return meses.reverse()
}

/**
 * As linhas do mês escolhido. Competência vazia devolve tudo — o seletor em
 * "Todos os meses" não é filtro, é a ausência dele.
 */
export function filtrarPorCompetencia(
  solicitacoes: readonly Premiacao[],
  competencia: string,
): Premiacao[] {
  if (competencia === '') return [...solicitacoes]
  return solicitacoes.filter((s) => competenciaDaLinha(s) === competencia)
}
