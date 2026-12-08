/**
 * O NOME DO MÊS EM PORTUGUÊS, num lugar só.
 *
 * A mesma lista estava copiada em quatro arquivos — o calendário de Folgas, a
 * competência da folha, o histórico de Diárias — e ia ganhar a quinta cópia no
 * filtro por mês da 360. Copiada, ela diverge no primeiro acento que alguém
 * conserta, e "Marco" numa tela ao lado de "Março" noutra é a diferença que faz
 * duvidar das duas.
 */

export const MESES_LONGOS = [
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

/**
 * '2026-09' → 'Setembro de 2026'. Aceita a data inteira ('2026-09-01') também,
 * que é o formato da competência da folha.
 *
 * Entrada que não é mês volta como veio, e não como "undefined de ": um rótulo
 * quebrado na tela é mais fácil de rastrear do que um que mente com elegância.
 */
export function rotuloDoMes(iso: string): string {
  const [ano, mes] = iso.split('-')
  const nome = MESES_LONGOS[Number(mes) - 1]
  if (nome == null || ano == null || ano === '') return iso
  return `${nome} de ${ano}`
}

/** O fuso em que a empresa decide a que mês uma data pertence. */
export const FUSO_DA_EMPRESA = 'America/Sao_Paulo'

/**
 * 'AAAA-MM' de um `timestamptz`, no fuso da empresa.
 *
 * NÃO É `iso.slice(0, 7)`. O campo vem do Postgres normalizado em UTC, e quem
 * agiu às 22h do dia 30 em São Paulo chega como dia 1º do mês seguinte —
 * cortar a string jogaria essa linha no mês errado, sem erro e sem log. É o
 * mesmo cuidado de `formatarDataDecisao`, no módulo de Folgas.
 *
 * Use isto para timestamp (`timestamptz`); para uma data pura ('AAAA-MM-DD',
 * um `date` do banco) o corte é correto e mais barato — ali não há hora para
 * o fuso empurrar.
 *
 * ⚠️ CÓPIA GÊMEA, pelo arranjo que o `descontoDeFaltas` já usa: a regra roda
 * no servidor, e o backend não tem suíte. O original testado é este; as cópias
 * são `mesDaResposta`, em `backend/src/modules/feedbackPdi/a360.service.ts` e
 * na edge function. Mudou aqui, mude lá — e confira com o `diff` do CLAUDE.md.
 */
export function mesNoFusoDaEmpresa(iso: string): string {
  const partes = new Intl.DateTimeFormat('pt-BR', {
    timeZone: FUSO_DA_EMPRESA,
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(new Date(iso))
  const ano = partes.find((p) => p.type === 'year')?.value ?? ''
  const mes = partes.find((p) => p.type === 'month')?.value ?? ''
  return `${ano}-${mes}`
}
