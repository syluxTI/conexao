/**
 * O SELETOR DE MÊS da tabela "Histórico de PDIs".
 *
 * A tabela mostrava só os ciclos do colaborador escolhido no formulário acima —
 * e, sem escolha feita, não aparecia. Quem abria a aba via um card vazio e
 * concluía que o módulo estava quebrado. Agora ela lista os PDIs que o usuário
 * ALCANÇA (a RLS de `pdi_planos` já escopa: o dono, o gestor dele, RH e CFO), o
 * que a faz crescer com a empresa — e é por isso que precisa de corte.
 *
 * O corte é o MÊS DE REGISTRO (`created_at`) e não o início do ciclo:
 * `data_inicio` entrou na migration 0027 e é NULL em todo PDI anterior a ela,
 * de modo que filtrar por ele faria o histórico antigo sumir de qualquer mês
 * escolhido — sem erro e sem log, que é exatamente o modo de falhar que esta
 * base já pagou caro para evitar.
 *
 * Tudo aqui é texto 'AAAA-MM', cortado do ISO por `slice`: nenhum `Date` no
 * caminho do dado, logo nenhum fuso para empurrar o dia 1º para o mês anterior.
 * Mesma regra (e mesmo motivo) do seletor de competência das Diárias, em
 * `modules/financeiro/competenciaDoHistorico.ts`.
 */

import type { PdiPlano } from './lib'

/** 'AAAA-MM' — o mês de UM PDI, pela data em que ele foi registrado. */
export function mesDoPdi(plano: PdiPlano): string {
  return plano.created_at.slice(0, 7)
}

/**
 * 'Setembro de 2026' — o rótulo da opção, como se lê em voz alta.
 *
 * Os nomes vêm de `shared/lib/meses`, e não de
 * `toLocaleString('pt-BR', { month: 'long' })`: aquilo exige montar um `Date`
 * (fuso no caminho de novo), devolve o nome em minúscula e depende do ICU do
 * navegador. Doze strings resolvem e não variam de máquina para máquina.
 */
export { rotuloDoMes } from '../../shared/lib/meses'

/** O mês corrente pelo relógio LOCAL de quem está olhando. */
export function mesCorrente(hoje: Date = new Date()): string {
  return `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}`
}

/**
 * O mês em que o histórico ABRE, pelo alcance de quem olha.
 *
 * O corte existe porque a lista do RH e do C-Level é a empresa inteira: sem
 * ele, a tabela cresce até ficar ilegível. Para o líder, a lista é o time — e
 * abrir no mês corrente escondia o PDI de todo liderado registrado em outro
 * mês, mesmo o atualizado ontem. O líder lia isso como liderado faltando. Quem
 * não vê a empresa inteira abre em "Todos os meses" ('').
 */
export function mesInicialDoHistorico(visao: string | null, hoje: Date = new Date()): string {
  return visao === 'rh' || visao === 'cfo' ? mesCorrente(hoje) : ''
}

/** O mês seguinte a 'AAAA-MM'. Dezembro vira janeiro do ano que vem, não mês 13. */
function proximoMes(mes: string): string {
  const [ano, m] = mes.split('-').map(Number)
  return m === 12 ? `${ano + 1}-01` : `${ano}-${String(m + 1).padStart(2, '0')}`
}

/**
 * Os meses que o seletor oferece: do PDI mais antigo até HOJE, o mais recente
 * primeiro.
 *
 * CONTÍNUOS, mês vazio incluído. Listar só os meses que têm PDI deixaria
 * buracos, e um seletor que pula de julho para setembro lê-se como defeito, não
 * como "agosto não teve ciclo nenhum".
 *
 * O fim é o mês de hoje OU o do PDI mais recente, o que for maior: um registro
 * com data à frente existe na tabela, e sem esticar o fim até ele nenhum mês do
 * seletor o alcançaria.
 */
export function mesesDoHistorico(planos: readonly PdiPlano[], hoje: Date): string[] {
  if (planos.length === 0) return []
  const meses = planos.map(mesDoPdi)
  const primeiro = meses.reduce((a, b) => (a < b ? a : b))
  const ultimo = meses.reduce((a, b) => (a > b ? a : b))
  const agora = mesCorrente(hoje)
  const fim = ultimo > agora ? ultimo : agora

  const lista: string[] = []
  for (let m = primeiro; m <= fim; m = proximoMes(m)) lista.push(m)
  return lista.reverse()
}

/**
 * Os PDIs do mês escolhido, na ordem em que vieram. Mês vazio devolve tudo — o
 * seletor em "Todos os meses" não é filtro, é a ausência dele.
 */
export function filtrarPdisPorMes(planos: readonly PdiPlano[], mes: string): PdiPlano[] {
  if (mes === '') return [...planos]
  return planos.filter((p) => mesDoPdi(p) === mes)
}
