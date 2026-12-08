/**
 * Aritmética de datas em 'AAAA-MM-DD', sem passar por `Date`.
 *
 * Partir a string em vez de construir um `Date` é regra da casa e tem motivo:
 * `new Date('2026-03-01')` é meia-noite UTC, e em fuso negativo o dia 1º vira
 * 28 de fevereiro. O `formatarData` do Cadastro já carrega essa cicatriz.
 */

/**
 * Meses COMPLETOS entre duas datas: o dia do mês precisa ter passado.
 *
 * De 10/01 a 09/07 são cinco meses, não seis — o sexto fecha no dia 10. É o que
 * define quando vence um ciclo de recesso.
 *
 * Vivia em `modules/cadastro/lib.ts` como `mesesEntre`, e subiu para cá quando
 * a rescisão passou a precisar da mesma conta. O Cadastro segue reexportando o
 * nome antigo, como já faz com `somenteDigitos`.
 */
export function mesesCompletos(inicioIso: string, fimIso: string): number {
  const [y1, m1, d1] = inicioIso.split('-').map(Number)
  const [y2, m2, d2] = fimIso.split('-').map(Number)
  let meses = (y2 - y1) * 12 + (m2 - m1)
  if (d2 < d1) meses -= 1
  return Math.max(0, meses)
}

/**
 * A data N DIAS CORRIDOS depois — a moeda do vencimento do distrato (0080).
 *
 * Corridos, não úteis: 11/09 + 3 é 14/09 mesmo caindo num fim de semana. Dias
 * úteis exigiriam um calendário de feriados que este portal não tem, e não é
 * nessa moeda que o acerto com quem sai é combinado.
 *
 * ⚠️ ESTA É A EXCEÇÃO À REGRA DO TOPO DO ARQUIVO, e ela é segura: o problema de
 * `new Date(iso)` é o PARSE em hora local, e aqui os componentes entram já
 * separados em `Date.UTC`. Sem hora local envolvida, nem o fuso nem a virada do
 * horário de verão têm por onde comer um dia. Fazer a conta na mão exigiria
 * reimplementar meses de 28, 30 e 31 dias mais o ano bissexto — três regras
 * para errar onde o `Date` já acerta.
 */
export function somarDiasCorridos(iso: string, dias: number): string {
  const [ano, mes, dia] = iso.split('-').map(Number)
  const d = new Date(Date.UTC(ano, mes - 1, dia + dias))
  return d.toISOString().slice(0, 10)
}
