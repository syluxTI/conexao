/** Tipos e helpers do módulo Vagas (espelham as tabelas `vagas` e `candidaturas`). */

export type TipoContrato = 'clt' | 'pj' | 'estagio' | 'temporario'
export type ModeloTrabalho = 'presencial' | 'hibrido' | 'remoto'
export type EtapaVaga =
  | 'divulgacao'
  | 'triagem'
  | 'entrevistas'
  | 'testes'
  | 'proposta'
  | 'pausada'
  | 'cancelada'
export type StatusVaga = 'aberta' | 'fechada'
export type VisibilidadeVaga = 'visivel' | 'sigilosa'

/**
 * Interna: contratação da própria BRL. Externa: recrutamento vendido a um
 * cliente da BRL Talentos, que gera receita — e que a policy da 0061 esconde
 * do líder.
 */
export type TipoVaga = 'interna' | 'externa'

export interface Vaga {
  id: string
  cargo: string
  setor: string | null
  descricao: string | null
  requisitos: string | null
  responsabilidades: string | null
  tipo_contrato: TipoContrato | null
  modelo_trabalho: ModeloTrabalho | null
  faixa_salarial: string | null
  lider_responsavel: string | null
  sla_dias: number | null
  etapa: EtapaVaga
  status: StatusVaga
  visibilidade: VisibilidadeVaga
  abertura: string | null
  preenchimento: string | null
  /**
   * Quem assumiu a posição (0082). Texto livre: a vaga fecha na aceitação da
   * proposta, antes de existir profile, e nem todo contratado veio por
   * candidatura. Nulo nas abertas e nas fechadas antes da 0082.
   */
  preenchido_por: string | null
  criado_por: string | null
  created_at: string
  /* O eixo da BRL Talentos (0061) */
  tipo: TipoVaga
  cliente: string | null
  valor_abertura: number | null
  valor_fechamento: number | null
  prioridade: boolean
}

export interface Candidatura {
  id: string
  vaga_id: string
  nome: string
  email: string | null
  whatsapp: string | null
  area: string | null
  cv_path: string | null
  cv_nome: string | null
  created_at: string
}

/** Recorte público da vaga devolvido por GET /api/public/vagas/:id. */
export interface VagaPublica {
  cargo: string
  setor: string | null
  descricao: string | null
  requisitos: string | null
  responsabilidades: string | null
  tipo_contrato: TipoContrato | null
  modelo_trabalho: ModeloTrabalho | null
}

/**
 * Os rótulos do portal antigo, por extenso.
 *
 * Eram abreviados aqui ("Triagem", "Testes"); lá são "Triagem de currículos" e
 * "Testes e fit cultural". A abreviação perde a informação que distingue a
 * etapa — "Testes" sozinho não diz que o fit cultural entra nela.
 */
export const ETAPA_LABEL: Record<EtapaVaga, string> = {
  divulgacao: 'Divulgação',
  triagem: 'Triagem de currículos',
  entrevistas: 'Entrevistas',
  testes: 'Testes e fit cultural',
  proposta: 'Proposta',
  pausada: 'Vaga pausada',
  cancelada: 'Vaga cancelada',
}

/**
 * A cor de cada etapa — `[fundo, texto]`, transcritas do `ETAPA_COL` do portal
 * antigo. Ficam aqui e não no CSS porque são sete pares de valor arbitrário: um
 * mapa é mais fácil de conferir contra a origem do que sete regras soltas.
 */
export const ETAPA_COR: Record<EtapaVaga, [string, string]> = {
  divulgacao: ['var(--info-bg, #E6EEF9)', 'var(--info-ink, #2A4E8C)'],
  triagem: ['var(--aviso-bg, #FDEBD6)', 'var(--aviso-ink, #9a5510)'],
  entrevistas: ['var(--roxo-bg, #EDE3F5)', 'var(--roxo-ink, #8E44AD)'],
  testes: ['var(--teal-bg, #DCEFEA)', 'var(--teal-ink, #166b57)'],
  proposta: ['var(--ok-bg, #E8F2DC)', 'var(--ok-ink, #4d7a1e)'],
  pausada: ['var(--neutro-bg, #EAECF1)', 'var(--biz, #5b6472)'],
  cancelada: ['var(--erro-bg, #FCE9E7)', 'var(--erro-ink, #C0392B)'],
}

export const TIPO_CONTRATO_LABEL: Record<TipoContrato, string> = {
  clt: 'CLT',
  pj: 'PJ',
  estagio: 'Estágio',
  temporario: 'Temporário',
}

export const MODELO_LABEL: Record<ModeloTrabalho, string> = {
  presencial: 'Presencial',
  hibrido: 'Híbrido',
  remoto: 'Remoto',
}

export const TIPO_VAGA_LABEL: Record<TipoVaga, string> = {
  interna: 'Interna',
  externa: 'Externa',
}

export const STATUS_LABEL: Record<StatusVaga, string> = {
  aberta: 'Aberta',
  fechada: 'Fechada',
}

export const VISIBILIDADE_LABEL: Record<VisibilidadeVaga, string> = {
  visivel: 'Visível à gestão',
  sigilosa: 'Sigilosa (só RH/C-Level)',
}

/** Mapeia a etapa para a variante visual do <Pill>. */
export const ETAPA_PILL: Record<EtapaVaga, 'draft' | 'rev' | 'info' | 'ok' | 'bad'> = {
  divulgacao: 'info',
  triagem: 'rev',
  entrevistas: 'rev',
  testes: 'rev',
  proposta: 'ok',
  pausada: 'draft',
  cancelada: 'bad',
}

/** '2026-07-24' (ou ISO com hora) → '24/07/2026' (sem passar por Date, evita fuso). */
export function formatarData(iso: string | null | undefined): string {
  if (!iso) return '—'
  const [y, m, d] = iso.slice(0, 10).split('-')
  return `${d}/${m}/${y}`
}

/* ──────────────────────────── SLA da vaga ──────────────────────────────── */

/**
 * Como o prazo da vaga está — o que colore a célula de SLA.
 *
 * `neutro` não é "tudo bem": é "não dá para dizer", e por isso não é verde. A
 * vaga sem SLA definido e a fechada sem data de preenchimento caem aí.
 */
export type SituacaoSla = 'ok' | 'atencao' | 'atrasada' | 'neutro'

/** Quantos dias corridos separam duas datas ISO. Sem passar por fuso. */
function diasEntre(de: string, ate: string): number {
  return Math.round((Date.parse(`${ate}T00:00:00Z`) - Date.parse(`${de}T00:00:00Z`)) / 86400000)
}

/**
 * A régua que decide as duas funções abaixo, num lugar só.
 *
 * VAGA FECHADA olha para trás: quantos dias levou, contra o SLA. Ela NÃO fica
 * mais atrasada com o passar do tempo — o prazo de quem já foi preenchido é
 * história, não contagem regressiva. Foi assim no portal antigo e é o que faz
 * sentido: reabrir a tela em 2030 não pode piorar a nota de um fechamento de
 * 2026.
 *
 * VAGA ABERTA olha para hoje, e é por isso que `hoje` entra por parâmetro:
 * sem ele a regra não teria como ser testada sem depender do relógio.
 */
function medir(v: Vaga, hoje: string): { situacao: SituacaoSla; texto: string } {
  if (v.sla_dias == null) return { situacao: 'neutro', texto: 'Sem SLA' }

  if (v.status === 'fechada') {
    if (v.abertura == null || v.preenchimento == null) {
      return { situacao: 'neutro', texto: '—' }
    }
    const levou = diasEntre(v.abertura, v.preenchimento)
    // `<=` e não `<`: entregar no trigésimo dia de um SLA de 30 é cumprir.
    return levou <= v.sla_dias
      ? { situacao: 'ok', texto: `Cumprido (${levou}d)` }
      : { situacao: 'atrasada', texto: `Estourado (${levou}d)` }
  }

  // Sem data de abertura não há contagem. É o estado em que as nove vagas
  // importadas do portal antigo nascem, e mostrar "30d restantes" ali seria
  // afirmar uma abertura que ninguém registrou.
  if (v.abertura == null) return { situacao: 'atencao', texto: 'Definir abertura' }

  const restam = v.sla_dias - diasEntre(v.abertura, hoje)
  if (restam < 0) return { situacao: 'atrasada', texto: `Atrasada ${-restam}d` }
  return { situacao: restam <= DIAS_DE_ALERTA ? 'atencao' : 'ok', texto: `${restam}d restantes` }
}

/** A partir de quantos dias restantes a célula fica amarela. */
const DIAS_DE_ALERTA = 5

export function situacaoDoSla(v: Vaga, hoje: string): SituacaoSla {
  return medir(v, hoje).situacao
}

export function textoDoSla(v: Vaga, hoje: string): string {
  return medir(v, hoje).texto
}

/** A classe da pílula de SLA, no vocabulário do portal antigo. */
export function classeDoSla(v: Vaga, hoje: string): string {
  const s = situacaoDoSla(v, hoje)
  if (s === 'ok') return 'sla sla-ok'
  if (s === 'atencao') return 'sla sla-warn'
  if (s === 'atrasada') return 'sla sla-bad'
  return 'sla'
}

/* ─────────────────── Receita da carteira BRL Talentos ──────────────────── */

export interface ReceitaCarteira {
  quantidade: number
  abertura: number
  fechamento: number
  total: number
}

/**
 * O que as vagas EXTERNAS já FECHADAS renderam.
 *
 * As duas condições importam: interna não fatura (a BRL não vende para si
 * mesma, e a 0061 nem deixa gravar valor ali), e externa ainda aberta é
 * previsão, não receita. Somar previsão num cartão chamado "Receita total"
 * seria contar dinheiro que ainda não entrou.
 *
 * Derivada a cada consulta, como a folha: não há tabela de totais que possa
 * divergir das vagas que a formam.
 */
export function receitaDaCarteira(vagas: Vaga[]): ReceitaCarteira {
  const fechadas = vagas.filter((v) => v.tipo === 'externa' && v.status === 'fechada')
  const abertura = fechadas.reduce((s, v) => s + (v.valor_abertura ?? 0), 0)
  const fechamento = fechadas.reduce((s, v) => s + (v.valor_fechamento ?? 0), 0)
  return {
    quantidade: fechadas.length,
    abertura: arred2(abertura),
    fechamento: arred2(fechamento),
    total: arred2(abertura + fechamento),
  }
}

function arred2(n: number): number {
  return Math.round(n * 100) / 100
}

/** 10000 → 'R$ 10.000,00'. Igual ao formato do módulo Financeiro. */
export function formatarBRL(valor: number | null | undefined): string {
  if (valor == null) return '—'
  return Number(valor).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
}

/* ────────────────── Relatório de vagas abertas (impressão) ─────────────── */

export type FiltroRelatorio = 'todas' | 'interna' | 'externa'

/** Quantos dias a vaga está aberta, ou null sem data de abertura. */
export function diasEmAberto(v: Vaga, hoje: string): number | null {
  if (v.abertura == null) return null
  return Math.round(
    (Date.parse(`${hoje}T00:00:00Z`) - Date.parse(`${v.abertura}T00:00:00Z`)) / 86400000,
  )
}

/** Média inteira de dias em aberto, ignorando quem não tem abertura. */
export function mediaEmAberto(vagas: Vaga[], hoje: string): number | null {
  const dias = vagas.map((v) => diasEmAberto(v, hoje)).filter((d): d is number => d != null)
  if (dias.length === 0) return null
  return Math.round(dias.reduce((s, d) => s + d, 0) / dias.length)
}

/**
 * O relatório de vagas abertas, agrupado por setor — o `gerarRelatorioVagas` do
 * portal antigo.
 *
 * Devolve HTML em vez de abrir a janela: assim a montagem é testável e a página
 * só cuida de `window.open`. É o mesmo arranjo de `construirRelatorioMetasHtml`
 * no módulo Feedback & PDI.
 *
 * Só vagas ABERTAS entram, como no original: o relatório serve para cobrar o
 * que está em andamento, e quem já fechou não é mais cobrança.
 */
export function construirRelatorioVagasHtml(
  vagas: Vaga[],
  filtro: FiltroRelatorio,
  hoje: string,
): string {
  const abertas = vagas.filter((v) => v.status === 'aberta')
  const lista = filtro === 'todas' ? abertas : abertas.filter((v) => v.tipo === filtro)

  const titulo =
    filtro === 'interna'
      ? 'vagas internas'
      : filtro === 'externa'
        ? 'vagas externas (BRL Talentos)'
        : 'todas as vagas abertas'

  // Agrupamento por setor, em ordem alfabética e com acento tratado.
  const porSetor = new Map<string, Vaga[]>()
  for (const v of lista) {
    const chave = (v.setor ?? '').trim() || 'Sem setor'
    porSetor.set(chave, [...(porSetor.get(chave) ?? []), v])
  }
  const setores = [...porSetor.keys()].sort((a, b) =>
    a.localeCompare(b, 'pt', { sensitivity: 'base' }),
  )

  const mostrarValor = filtro !== 'interna'
  const receita = lista.reduce(
    (s, v) => s + (v.tipo === 'externa' ? (v.valor_abertura ?? 0) + (v.valor_fechamento ?? 0) : 0),
    0,
  )
  const media = mediaEmAberto(lista, hoje)
  const sigilosas = lista.filter((v) => v.visibilidade === 'sigilosa').length

  const esc = (s: string) =>
    s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] ?? c)

  const linhas = setores
    .map((setor) => {
      const grupo = porSetor.get(setor) ?? []
      const mediaGrupo = mediaEmAberto(grupo, hoje)
      const cabecalho = `<tr class="grp"><td colspan="${mostrarValor ? 7 : 6}"><b>${esc(setor)}</b> · ${grupo.length} vaga${grupo.length > 1 ? 's' : ''}${mediaGrupo != null ? ` · média ${mediaGrupo} dias em aberto` : ''}</td></tr>`
      const itens = grupo
        .map((v) => {
          const dias = diasEmAberto(v, hoje)
          return (
            `<tr><td>${esc(v.cargo)}${v.visibilidade === 'sigilosa' ? ' 🔒' : ''}</td>` +
            `<td>${esc(v.lider_responsavel ?? 'A definir')}</td>` +
            `<td>${TIPO_VAGA_LABEL[v.tipo]}</td>` +
            `<td>${ETAPA_LABEL[v.etapa]}</td>` +
            `<td>${formatarData(v.abertura)}</td>` +
            `<td>${dias != null ? `${dias}d` : '—'}</td>` +
            (mostrarValor
              ? `<td>${v.tipo === 'externa' ? formatarBRL((v.valor_abertura ?? 0) + (v.valor_fechamento ?? 0)) : '—'}</td>`
              : '') +
            `</tr>`
          )
        })
        .join('')
      return cabecalho + itens
    })
    .join('')

  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
<title>Relatório de ${titulo}</title>
<style>
  body{font-family:system-ui,-apple-system,Segoe UI,sans-serif;color:#2b2b2b;margin:32px;font-size:13px}
  h1{font-size:20px;margin:0 0 4px}
  .sub{color:#5b6472;font-size:13px;margin:0 0 18px}
  .cards{display:flex;gap:12px;flex-wrap:wrap;margin-bottom:20px}
  .card{border:1px solid #dfe5ee;border-radius:10px;padding:10px 14px;min-width:130px}
  .card span{display:block;font-size:11px;color:#5b6472}
  .card b{font-size:17px}
  table{width:100%;border-collapse:collapse}
  th,td{text-align:left;padding:7px 8px;border-bottom:1px solid #eef1f6}
  th{font-size:11px;text-transform:uppercase;letter-spacing:.04em;color:#5b6472}
  tr.grp td{background:#f2f5fa;font-size:12.5px}
  .no-print{float:right;border:1px solid #dfe5ee;border-radius:10px;background:#fff;padding:8px 14px;font:inherit;font-weight:600;color:#2b2b2b;cursor:pointer}
  @media print{body{margin:0}.no-print{display:none}}
</style></head><body>
<button class="no-print" onclick="window.print()">Baixar em PDF</button>
<h1>Relatório de ${titulo}</h1>
<p class="sub">Conexão RH · BRL Educação — gerado em ${formatarData(hoje)}</p>
<div class="cards">
  <div class="card"><span>Vagas abertas</span><b>${lista.length}</b></div>
  <div class="card"><span>Sigilosas</span><b>${sigilosas}</b></div>
  <div class="card"><span>Média em aberto</span><b>${media != null ? `${media}d` : '—'}</b></div>
  ${mostrarValor ? `<div class="card"><span>Receita prevista</span><b>${formatarBRL(receita)}</b></div>` : ''}
</div>
<table>
  <thead><tr><th>Cargo</th><th>Líder</th><th>Tipo</th><th>Etapa</th><th>Abertura</th><th>Em aberto</th>${mostrarValor ? '<th>Receita</th>' : ''}</tr></thead>
  <tbody>${lista.length > 0 ? linhas : `<tr><td colspan="${mostrarValor ? 7 : 6}">Nenhuma vaga aberta neste recorte.</td></tr>`}</tbody>
</table>
</body></html>`
}
