/**
 * Requisição de Pessoal — as regras da tela, transcritas do portal antigo.
 *
 * A cadeia de alçadas sai do `renderFlow` de lá, que é onde ela realmente mora:
 * o cabeçalho da fila diz só "Reposição aprova o RH; nova vaga aprova o CFO e
 * depois o RH", e a cadeia de verdade tem CEO e um ramo próprio para exceção
 * salarial. Quando os dois divergem, vale o código, que é o que rodava.
 */

import { acharCargo } from './planoDeCargos'

export type TipoMovimentacao = 'reposicao' | 'aumento' | 'nova' | ''

export interface RequisicaoForm {
  cargo: string
  tipo: TipoMovimentacao
  sla_dias: number | null
  posicoes: number
  data_inicio: string
  regime: string
  modelo: string
  /* Só na reposição */
  substituido: string
  data_desligamento: string
  /* Perfil */
  disc: string
  requisitos: string
  responsabilidades: string
  /* Business case */
  justificativa: string
  meta: string
  impacto: string
  risco: string
  /* Exceção */
  excecao: boolean
  nova_funcao: string
  salario_pretendido: string
  justificativa_excecao: string
}

/** Quem assina cada etapa. `gestor` e `solides` são as pontas, não alçadas. */
export type PapelDaCadeia = 'gestor' | 'rh' | 'cfo' | 'ceo' | 'solides'

export interface EtapaDaCadeia {
  papel: PapelDaCadeia
  titulo: string
  detalhe: string
  /** Etapa que existe por causa da exceção — o original a pinta diferente. */
  daExcecao?: boolean
}

export const TIPO_MOVIMENTACAO_LABEL: Record<Exclude<TipoMovimentacao, ''>, string> = {
  reposicao: 'Reposição',
  aumento: 'Aumento de quadro',
  nova: 'Vaga nova / projeto',
}

/**
 * A cadeia de alçadas desta requisição.
 *
 * O ponto sutil, e o motivo de haver teste: quando a requisição é de aumento de
 * quadro E tem exceção salarial, o CFO aparece UMA vez só. No original isso sai
 * de um `if(!state.exc)` antes do aval orçamentário — sem ele, o CFO entraria
 * duas vezes na mesma cadeia, uma pela exceção e outra pelo orçamento.
 */
export function cadeiaDeAprovacao(f: RequisicaoForm): EtapaDaCadeia[] {
  const etapas: EtapaDaCadeia[] = [
    { papel: 'gestor', titulo: 'Gestor solicitante', detalhe: 'abre a requisição' },
    { papel: 'rh', titulo: 'RH', detalhe: 'triagem e validação' },
  ]

  if (f.excecao) {
    etapas.push({
      papel: 'rh',
      titulo: 'RH valida exceção',
      detalhe: f.nova_funcao.trim() !== '' ? 'nova função' : 'salário fora da faixa',
      daExcecao: true,
    })
    etapas.push({
      papel: 'cfo',
      titulo: 'CFO',
      detalhe: 'aprova a exceção',
      daExcecao: true,
    })
  }

  if (f.tipo === 'aumento' || f.tipo === 'nova') {
    // O CFO já entrou pela exceção; não entra de novo pelo orçamento.
    if (!f.excecao) {
      etapas.push({ papel: 'cfo', titulo: 'CFO', detalhe: 'aval orçamentário' })
    }
    etapas.push({ papel: 'ceo', titulo: 'CEO', detalhe: 'aprovação final' })
  } else if (f.tipo === 'reposicao') {
    // Ciência, não aprovação: a reposição não abre quadro novo, então o CEO
    // fica sabendo sem precisar assinar.
    etapas.push({ papel: 'ceo', titulo: 'CEO', detalhe: 'ciência' })
  }

  etapas.push({ papel: 'solides', titulo: 'Sólides · R&S', detalhe: 'vaga entra no pipeline' })
  return etapas
}

/** As frases que explicam a cadeia, abaixo dela — as do original. */
export function notasDaCadeia(f: RequisicaoForm): string[] {
  if (f.tipo === '' && !f.excecao) {
    return ['Selecione o tipo de movimentação para ver a cadeia de alçadas.']
  }
  const notas: string[] = []
  if (f.tipo === 'reposicao') {
    notas.push('Reposição: fluxo ágil, sem novo aval orçamentário. O CEO apenas toma ciência.')
  }
  if (f.tipo === 'aumento' || f.tipo === 'nova') {
    notas.push('Aumento de quadro: exige aval do CFO e aprovação do CEO.')
  }
  if (f.excecao) {
    notas.push(
      'Exceção: validação do RH e do CFO antes de seguir. Não altera o plano automaticamente.',
    )
  }
  return notas
}

/**
 * A data prevista de entrega: a solicitação mais o SLA em dias CORRIDOS.
 *
 * Corridos e não úteis — é o que os dois rótulos do original dizem ("15 dias
 * corridos", "30 dias corridos"), e contar úteis mudaria a promessa feita ao
 * gestor sem que a tela avisasse.
 */
export function previsaoDeEntrega(dataSolicitacao: string, sla: number | null): string | null {
  if (sla == null) return null
  const base = Date.parse(`${dataSolicitacao}T00:00:00Z`)
  if (!Number.isFinite(base)) return null
  return new Date(base + sla * 86400000).toISOString().slice(0, 10)
}

/**
 * Tudo que impede enviar a requisição, de uma vez.
 *
 * Lista e não primeiro-erro: o formulário tem cinco blocos, e devolver um
 * problema por tentativa faria o gestor reenviá-lo cinco vezes para descobrir
 * cinco pendências.
 */
export function problemasDaRequisicao(f: RequisicaoForm): string[] {
  const p: string[] = []

  if (f.cargo.trim() === '') p.push('Escolha o cargo.')
  if (f.tipo === '') p.push('Escolha o tipo de movimentação.')
  if (f.justificativa.trim() === '') p.push('Escreva a justificativa.')

  // "Aumento de quadro exige justificativa reforçada, impacto e meta são
  // obrigatórios" — o aviso do bloco 04. Vale para vaga nova pelo mesmo motivo:
  // as duas abrem headcount.
  if (f.tipo === 'aumento' || f.tipo === 'nova') {
    if (f.meta.trim() === '') p.push('Informe a meta ou OKR que sustenta a vaga.')
    if (f.impacto.trim() === '') p.push('Informe o impacto esperado.')
  }

  if (f.excecao) {
    // O cargo `__nova__` é a opção "Cargo não listado / nova função" do
    // original: aí o nome da função é o que a exceção está pedindo.
    if (f.cargo === '__nova__' && f.nova_funcao.trim() === '') {
      p.push('Informe a nova função pretendida.')
    }
    if (f.salario_pretendido.trim() === '') p.push('Informe o salário pretendido.')
    if (f.justificativa_excecao.trim() === '') p.push('Justifique a exceção.')
  }

  return p
}

/** Uma requisição em branco. */
export const FORM_VAZIO: RequisicaoForm = {
  cargo: '',
  tipo: '',
  sla_dias: null,
  posicoes: 1,
  data_inicio: '',
  regime: 'CLT',
  modelo: 'Presencial',
  substituido: '',
  data_desligamento: '',
  disc: '',
  requisitos: '',
  responsabilidades: '',
  justificativa: '',
  meta: '',
  impacto: '',
  risco: '',
  excecao: false,
  nova_funcao: '',
  salario_pretendido: '',
  justificativa_excecao: '',
}

/** A requisição como o banco a guarda — o recorte que o formulário reaproveita. */
export interface LinhaDeRequisicao {
  cargo: string
  tipo_movimentacao: string
  sla_dias: number | null
  posicoes: number | null
  data_inicio: string | null
  regime: string | null
  modelo_trabalho: string | null
  substituido: string | null
  data_desligamento: string | null
  disc: string | null
  requisitos: string | null
  responsabilidades: string | null
  justificativa: string | null
  meta: string | null
  impacto: string | null
  risco: string | null
  excecao: boolean
  nova_funcao: string | null
  salario_pretendido: string | null
  justificativa_excecao: string | null
}

/**
 * Traz um rascunho guardado de volta para o formulário.
 *
 * NULL do banco vira '' do formulário: o input controlado do React reclama de
 * `value={null}` e vira não-controlado no meio do caminho — o campo para de
 * responder ao que se digita, sem erro nenhum na tela.
 *
 * Cargo fora do Plano de Cargos volta como "nova função", que é como ele foi
 * escrito. Devolvê-lo ao <select> o transformaria em "Selecione…", apagando
 * calado o que a pessoa tinha pedido.
 */
export function formDaRequisicao(r: LinhaDeRequisicao): RequisicaoForm {
  const doPlano = acharCargo(r.cargo) != null
  const novaFuncao = r.nova_funcao ?? ''
  return {
    ...FORM_VAZIO,
    cargo: doPlano ? r.cargo : '__nova__',
    nova_funcao: doPlano ? '' : novaFuncao !== '' ? novaFuncao : r.cargo,
    tipo: (r.tipo_movimentacao ?? '') as TipoMovimentacao,
    sla_dias: r.sla_dias,
    posicoes: r.posicoes ?? 1,
    data_inicio: r.data_inicio ?? '',
    regime: r.regime ?? FORM_VAZIO.regime,
    modelo: r.modelo_trabalho ?? FORM_VAZIO.modelo,
    substituido: r.substituido ?? '',
    data_desligamento: r.data_desligamento ?? '',
    disc: r.disc ?? '',
    requisitos: r.requisitos ?? '',
    responsabilidades: r.responsabilidades ?? '',
    justificativa: r.justificativa ?? '',
    meta: r.meta ?? '',
    impacto: r.impacto ?? '',
    risco: r.risco ?? '',
    excecao: r.excecao,
    salario_pretendido: r.salario_pretendido ?? '',
    justificativa_excecao: r.justificativa_excecao ?? '',
  }
}
