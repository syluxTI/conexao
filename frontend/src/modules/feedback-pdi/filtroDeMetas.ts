/**
 * O FILTRO DE SETOR E DE MÊS da listagem da aba Metas.
 *
 * Os dois lados da listagem (individuais e de grupo) e os cinco blocos de
 * desfecho contavam a empresa inteira, de todos os meses: "35 não alcançadas"
 * não dizia de que área nem de quando. O filtro recorta as duas coisas, ANTES
 * de separar os lados — é por isso que a contagem dos botões acompanha.
 *
 * DUAS REGRAS, e é nelas que mora o risco:
 *
 *   · O SETOR de uma meta de grupo é o dela (`metas.setor`, 0105); o de uma
 *     meta individual é o da FICHA do dono. Meta individual não guarda setor,
 *     e não deve: quem muda de área leva as metas junto.
 *
 *   · O MÊS de uma meta é o do VENCIMENTO. A meta mensal do setor é do mês em
 *     que ela precisa estar entregue — aberta em outubro para fechar em
 *     novembro, é de novembro. Só a meta sem vencimento cai no mês da
 *     abertura, porque é a única data que ela tem.
 *
 * Sem imports do Supabase: as funções são puras e a suíte as executa direto.
 */

import { mesNoFusoDaEmpresa } from '../../shared/lib/meses'
import { statusDaMeta, type Meta, type PerfilResumo, type StatusMetaDerivado } from './lib'

/** 'Customer Success ' e 'customer success' são o mesmo setor. */
export function chaveDoSetor(setor: string | null | undefined): string {
  return (setor ?? '').trim().toLocaleLowerCase('pt-BR')
}

/**
 * 'AAAA-MM' — o mês a que a meta pertence.
 *
 * `data_venc` é `date` puro ('AAAA-MM-DD'): o corte por `slice` é exato, não
 * há hora para o fuso empurrar. `created_at` é `timestamptz` e vem em UTC — a
 * meta aberta às 22h do dia 31 em São Paulo chegaria como dia 1º do mês
 * seguinte, daí `mesNoFusoDaEmpresa`.
 */
export function mesDaMeta(meta: Meta): string {
  if (meta.data_venc != null && meta.data_venc !== '') return meta.data_venc.slice(0, 7)
  return mesNoFusoDaEmpresa(meta.created_at)
}

/**
 * O setor da meta, como está escrito — ou `null` quando não dá para saber.
 *
 * Não dá para saber quando o dono não tem setor na ficha, ou quando a ficha
 * dele não chegou a quem olha (a policy de `profiles` escopa a leitura). Essa
 * meta só aparece em "Todos os setores": jogá-la num "Sem setor" seria
 * inventar uma área.
 */
export function setorDaMeta(meta: Meta, perfis: Record<string, PerfilResumo>): string | null {
  const bruto = meta.setor ?? perfis[meta.user_id ?? '']?.setor ?? null
  const nome = (bruto ?? '').trim()
  return nome === '' ? null : nome
}

/** Uma opção do seletor de setor: a chave normalizada e a grafia que se lê. */
export interface OpcaoDeSetor {
  valor: string
  label: string
}

/**
 * Os setores que o seletor oferece: os que aparecem nas metas ao alcance de
 * quem olha, e só eles.
 *
 * Sai dos DADOS, e não de uma constante — os nomes de setor são texto que o
 * Cadastro grava. 'comercial ' e 'Comercial' são UMA opção: o valor é a chave
 * normalizada, e o rótulo é a primeira grafia encontrada.
 */
export function setoresDasMetas(
  metas: readonly Meta[],
  perfis: Record<string, PerfilResumo>,
): OpcaoDeSetor[] {
  const porChave = new Map<string, string>()
  for (const m of metas) {
    const nome = setorDaMeta(m, perfis)
    if (nome == null) continue
    const chave = chaveDoSetor(nome)
    if (!porChave.has(chave)) porChave.set(chave, nome)
  }
  return [...porChave.entries()]
    .map(([valor, label]) => ({ valor, label }))
    .sort((a, b) => a.label.localeCompare(b.label, 'pt-BR'))
}

/**
 * Os meses que o seletor oferece: os que TÊM meta, o mais recente primeiro.
 *
 * Diferente do histórico de PDIs, que lista meses contínuos: lá a data é a do
 * registro e nunca passa de hoje; aqui é o vencimento, e um prazo digitado
 * anos à frente encheria o seletor de centenas de meses vazios entre hoje e
 * ele.
 */
export function mesesDasMetas(metas: readonly Meta[]): string[] {
  return [...new Set(metas.map(mesDaMeta))].sort((a, b) => b.localeCompare(a))
}

/**
 * Os cinco desfechos que o filtro de status oferece, na ORDEM e com os NOMES
 * dos cinco blocos que a tabela substituiu — "Alcançadas", e não "Cumprida";
 * "Não alcançadas", e não "Vencida". É o vocabulário que quem usa a aba já
 * conhece.
 *
 * O valor é o status DERIVADO (`statusDaMeta`), e não o gravado: a meta em
 * andamento com o prazo vencido está gravada como 'andamento' e aparece como
 * não alcançada. Filtrar pelo gravado a esconderia de onde a tela a mostra.
 */
export const STATUS_DO_FILTRO: readonly { valor: StatusMetaDerivado; rotulo: string }[] = [
  { valor: 'andamento', rotulo: 'Em andamento' },
  { valor: 'cumprida', rotulo: 'Alcançadas' },
  { valor: 'atrasada', rotulo: 'Atrasadas' },
  { valor: 'inconclusa', rotulo: 'Inconclusas' },
  { valor: 'vencida', rotulo: 'Não alcançadas' },
]

/**
 * Quantas metas há em cada desfecho — os zerados inclusive.
 *
 * É o resumo que os cinco blocos davam no cabeçalho, e que agora vai em cada
 * opção do filtro de status: "Alcançadas (51)".
 */
export function contarPorStatus(metas: readonly Meta[]): Record<StatusMetaDerivado, number> {
  const contagem: Record<StatusMetaDerivado, number> = {
    andamento: 0,
    cumprida: 0,
    atrasada: 0,
    inconclusa: 0,
    vencida: 0,
  }
  for (const m of metas) contagem[statusDaMeta(m)] += 1
  return contagem
}

/** O recorte escolhido. String vazia é "todos" — a ausência de filtro. */
export interface FiltroDeMetas {
  /** A CHAVE do setor (`chaveDoSetor`), não a grafia. */
  setor: string
  /** 'AAAA-MM'. */
  mes: string
  /** O status DERIVADO — ver `STATUS_DO_FILTRO`. */
  status?: StatusMetaDerivado | ''
}

/** As metas que passam no setor, no mês E no status escolhidos, na ordem em que vieram. */
export function filtrarMetas(
  metas: readonly Meta[],
  perfis: Record<string, PerfilResumo>,
  filtro: FiltroDeMetas,
): Meta[] {
  const status = filtro.status ?? ''
  return metas.filter(
    (m) =>
      (filtro.setor === '' || chaveDoSetor(setorDaMeta(m, perfis)) === filtro.setor) &&
      (filtro.mes === '' || mesDaMeta(m) === filtro.mes) &&
      (status === '' || statusDaMeta(m) === status),
  )
}
