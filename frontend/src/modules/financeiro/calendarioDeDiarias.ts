/**
 * O CALENDÁRIO DE DIÁRIAS (29/10/2026) — a tabela da aba Diárias como MATRIZ.
 *
 * Pedido do dono do sistema, com um modelo em mãos: colaboradores nas linhas,
 * agrupados por setor; os DIAS nas colunas, agrupados por EVENTO; o valor da
 * diária em cada célula, com a observação embaixo; o total por pessoa na
 * última coluna; a soma de cada setor na linha de cabeçalho do grupo; e, em
 * cima, os cards de resumo — o total do mês e um card por evento.
 *
 * O EVENTO É O MOTIVO. A tabela oficial de diárias já chama os motivos pelo
 * nome dos eventos (`MOTIVOS_DIARIA`: Turbo, Focus, Salus, Fechamento, Jantar,
 * Experience, Match, Outros) — são exatamente os grupos de colunas do modelo.
 * Não há um campo "evento" com nome: a marca `evento: true` só diz que a
 * diária passa pelo CRO.
 *
 * ⚠️ UM DIA PERTENCE A UM GRUPO SÓ. Se no mesmo dia houver diárias de dois
 *    motivos (o jantar do Match e um Fechamento), o dia vai para o motivo com
 *    MAIS diárias naquele dia — empate pela ordem da tabela oficial. É o que
 *    deixa o cabeçalho com uma faixa por dia, como no modelo; a diária do outro
 *    motivo continua na célula, com o valor dela.
 *
 * ⚠️ A REPROVADA FICA FORA. O calendário responde "quanto se deve, a quem, por
 *    dia" — a diária reprovada não é devida. As que ainda esperam decisão
 *    ENTRAM (são devidas se aprovadas) e saem marcadas como pendentes, para a
 *    célula poder desenhá-las diferente. Quem quer ver a reprovada e mexer no
 *    status tem a visão em lista, que continua inteira.
 *
 * Puro de propósito: recebe as diárias de um mês e o mapa de nomes e devolve a
 * estrutura pronta para desenhar. A página só itera.
 */

import type { Premiacao } from '../../shared/lib/premiacoes'
import { MOTIVOS_DIARIA, rotuloDaCategoria, rotuloDoMotivo } from '../../shared/lib/diarias'
import { formatarData } from './lib'

/** Uma coluna da matriz: um dia. */
export interface DiaDoCalendario {
  /** `aaaa-mm-dd`, a chave das células. */
  data: string
  /** `dd/mm`, o que o cabeçalho mostra. */
  rotulo: string
  /** "sex · dia 1" — o dia da semana e a posição dentro do grupo. */
  sub: string
  /** A chave do motivo (o evento) a que o dia pertence. */
  grupo: string
}

/** Um grupo de colunas: um evento, em dias consecutivos. */
export interface GrupoDeDias {
  motivo: string
  rotulo: string
  /** A posição na paleta — o `n`-ésimo grupo do mês, para a cor. */
  indice: number
  dias: DiaDoCalendario[]
  total: number
  quantidade: number
  /** "21 a 23/08", ou "27/08" quando é um dia só. */
  periodo: string
}

/** O que há de uma pessoa num dia — uma diária, ou a soma de mais de uma. */
export interface CelulaDoCalendario {
  valor: number
  /** As observações das diárias do dia, sem as vazias. */
  observacoes: string[]
  /** Alguma das diárias do dia ainda espera decisão. */
  pendente: boolean
  /** Os ids das diárias somadas — para quem quiser abrir o registro. */
  ids: string[]
}

export interface LinhaDoCalendario {
  beneficiarioId: string
  nome: string
  /** A categoria da tabela oficial ("Líderes", "Operação"…), como o modelo pede. */
  funcao: string
  celulas: Record<string, CelulaDoCalendario>
  total: number
  quantidade: number
}

export interface SetorDoCalendario {
  setor: string
  /** A posição na paleta do ponto colorido. */
  indice: number
  linhas: LinhaDoCalendario[]
  total: number
  quantidade: number
}

export interface Calendario {
  dias: DiaDoCalendario[]
  grupos: GrupoDeDias[]
  setores: SetorDoCalendario[]
  total: number
  quantidade: number
  colaboradores: number
}

const DIAS_DA_SEMANA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']

function diaDaSemana(data: string): string {
  const [ano, mes, dia] = data.split('-').map(Number)
  return DIAS_DA_SEMANA[new Date(ano, mes - 1, dia).getDay()]
}

/** `aaaa-mm-dd` → `dd/mm`. */
function diaEMes(data: string): string {
  return formatarData(data).slice(0, 5)
}

const ORDEM_DOS_MOTIVOS = MOTIVOS_DIARIA.map((m) => m.chave)

/**
 * O motivo que manda no dia: o de mais diárias, empate pela ordem da tabela.
 */
function motivoDoDia(diarias: readonly Premiacao[]): string {
  const contagem = new Map<string, number>()
  for (const d of diarias) contagem.set(d.motivo, (contagem.get(d.motivo) ?? 0) + 1)
  let melhor = ''
  let maior = -1
  for (const [motivo, n] of contagem) {
    const posicao = ORDEM_DOS_MOTIVOS.indexOf(motivo)
    const posicaoDoMelhor = ORDEM_DOS_MOTIVOS.indexOf(melhor)
    const ganha =
      n > maior ||
      (n === maior &&
        (posicao === -1 ? Number.MAX_SAFE_INTEGER : posicao) <
          (posicaoDoMelhor === -1 ? Number.MAX_SAFE_INTEGER : posicaoDoMelhor))
    if (ganha) {
      melhor = motivo
      maior = n
    }
  }
  return melhor
}

/** "21 a 23/08" para vários dias, "27/08" para um. */
function periodoDe(dias: readonly DiaDoCalendario[]): string {
  if (dias.length === 1) return dias[0].rotulo
  const primeiro = dias[0].rotulo
  const ultimo = dias[dias.length - 1].rotulo
  return `${primeiro.slice(0, 2)} a ${ultimo}`
}

export function montarCalendario(
  diarias: readonly Premiacao[],
  nomeDe: (id: string) => string,
): Calendario {
  const devidas = diarias.filter(
    (d) => d.tipo === 'diaria' && d.status !== 'reprovada' && d.data_ocorrencia != null,
  )

  /* OS DIAS, em ordem — e o motivo que manda em cada um. */
  const porDia = new Map<string, Premiacao[]>()
  for (const d of devidas) {
    const lista = porDia.get(d.data_ocorrencia as string) ?? []
    lista.push(d)
    porDia.set(d.data_ocorrencia as string, lista)
  }
  const datas = [...porDia.keys()].sort()

  /* OS GRUPOS: dias consecutivos (na lista de dias com diária) do mesmo
     motivo. "Consecutivos" aqui é "vizinhos na lista", não "sem buraco no
     calendário": o Salus de sexta a domingo é um grupo mesmo que a sexta seja
     o único dia com diária antes do sábado. */
  const grupos: GrupoDeDias[] = []
  const dias: DiaDoCalendario[] = []
  for (const data of datas) {
    const motivo = motivoDoDia(porDia.get(data) ?? [])
    const ultimo = grupos[grupos.length - 1]
    const grupo =
      ultimo != null && ultimo.motivo === motivo
        ? ultimo
        : (() => {
            const novo: GrupoDeDias = {
              motivo,
              rotulo: rotuloDoMotivo(MOTIVOS_DIARIA, motivo),
              indice: grupos.length,
              dias: [],
              total: 0,
              quantidade: 0,
              periodo: '',
            }
            grupos.push(novo)
            return novo
          })()
    const dia: DiaDoCalendario = {
      data,
      rotulo: diaEMes(data),
      sub: `${diaDaSemana(data)} · dia ${grupo.dias.length + 1}`,
      grupo: motivo,
    }
    grupo.dias.push(dia)
    dias.push(dia)
    for (const d of porDia.get(data) ?? []) {
      grupo.total += d.valor ?? 0
      grupo.quantidade += 1
    }
  }
  for (const g of grupos) {
    g.periodo = periodoDe(g.dias)
    /* Um dia só não precisa de "dia 1": o modelo escreve só o dia da semana. */
    if (g.dias.length === 1) g.dias[0].sub = diaDaSemana(g.dias[0].data)
  }

  /* AS LINHAS, por pessoa, e os SETORES, por setor da diária (o setor gravado
     no pedido, que é o de quem recebe no dia em que pediu). */
  const porPessoa = new Map<string, LinhaDoCalendario>()
  const setorDe = new Map<string, string>()
  for (const d of devidas) {
    const id = d.beneficiario_id ?? d.solicitante_id
    let linha = porPessoa.get(id)
    if (linha == null) {
      linha = {
        beneficiarioId: id,
        nome: nomeDe(id),
        funcao: rotuloDaCategoria(d.categoria ?? ''),
        celulas: {},
        total: 0,
        quantidade: 0,
      }
      porPessoa.set(id, linha)
      setorDe.set(id, d.setor ?? '—')
    }
    const data = d.data_ocorrencia as string
    const celula = linha.celulas[data] ?? { valor: 0, observacoes: [], pendente: false, ids: [] }
    celula.valor += d.valor ?? 0
    if (d.observacao != null && d.observacao.trim() !== '') celula.observacoes.push(d.observacao.trim())
    if (d.status !== 'aprovada' && d.status !== 'paga' && d.status !== 'recebida') celula.pendente = true
    celula.ids.push(d.id)
    linha.celulas[data] = celula
    linha.total += d.valor ?? 0
    linha.quantidade += 1
  }

  const porSetor = new Map<string, SetorDoCalendario>()
  for (const linha of [...porPessoa.values()].sort((a, b) => a.nome.localeCompare(b.nome))) {
    const setor = setorDe.get(linha.beneficiarioId) ?? '—'
    let grupo = porSetor.get(setor)
    if (grupo == null) {
      grupo = { setor, indice: porSetor.size, linhas: [], total: 0, quantidade: 0 }
      porSetor.set(setor, grupo)
    }
    grupo.linhas.push(linha)
    grupo.total += linha.total
    grupo.quantidade += linha.quantidade
  }
  const setores = [...porSetor.values()].sort((a, b) => a.setor.localeCompare(b.setor))
  setores.forEach((s, i) => {
    s.indice = i
  })

  return {
    dias,
    grupos,
    setores,
    total: devidas.reduce((soma, d) => soma + (d.valor ?? 0), 0),
    quantidade: devidas.length,
    colaboradores: porPessoa.size,
  }
}

/**
 * A paleta dos grupos e dos setores — pares de etiqueta que já existem nos
 * tokens, para o escuro vir de graça. Cicla quando há mais grupos que cores.
 */
export const PALETA_DO_CALENDARIO = ['teal', 'info', 'roxo', 'aviso', 'rosa', 'ok'] as const

export function corDoIndice(indice: number): (typeof PALETA_DO_CALENDARIO)[number] {
  return PALETA_DO_CALENDARIO[indice % PALETA_DO_CALENDARIO.length]
}

/** "88 diárias · 22 colaboradores · 7 departamentos" — a linha de apoio do total. */
export function resumoDoTotal(c: Calendario): string {
  const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`
  return [
    plural(c.quantidade, 'diária', 'diárias'),
    plural(c.colaboradores, 'colaborador', 'colaboradores'),
    plural(c.setores.length, 'setor', 'setores'),
  ].join(' · ')
}

/** "3 colaboradores · 6 diárias" — a linha de apoio de um setor. */
export function resumoDoSetor(s: SetorDoCalendario): string {
  const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`
  return `${plural(s.linhas.length, 'colaborador', 'colaboradores')} · ${plural(s.quantidade, 'diária', 'diárias')}`
}

/** "26 diárias · sexta a domingo" — a linha de apoio de um evento. */
export function resumoDoGrupo(g: GrupoDeDias): string {
  const n = g.quantidade
  const diasDaSemana = g.dias.map((d) => diaDaSemana(d.data))
  const faixa =
    diasDaSemana.length === 1
      ? diasDaSemana[0]
      : `${diasDaSemana[0]} a ${diasDaSemana[diasDaSemana.length - 1]}`
  return `${n} ${n === 1 ? 'diária' : 'diárias'} · ${faixa}`
}
