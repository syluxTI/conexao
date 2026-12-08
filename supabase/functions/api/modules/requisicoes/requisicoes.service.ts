import { rhIrrestrito } from '../../_shared/rhIrrestrito.ts'
import { supabaseAdmin } from '../../_shared/supabaseAdmin.ts'
import { AppError } from '../../_shared/errors.ts'
import type { AuthUser } from '../../_shared/types.ts'

/**
 * Service da Requisição de Pessoal (o módulo Vagas do portal antigo).
 *
 * ATENÇÃO: o client supabaseAdmin usa a service_role key e IGNORA o RLS.
 * Toda autorização é REVALIDADA aqui a partir do req.user autenticado.
 *
 * A VAGA SÓ NASCE NA APROVAÇÃO FINAL — é a frase do original, e aqui ela é
 * verificável: `criarVagaDaRequisicao` só roda quando a cadeia acaba, e grava
 * `vaga_id` de volta na requisição.
 */

export class RequisicoesError extends AppError {
  constructor(
    status: number,
    message: string,
    /** Pendências do formulário, quando há mais de uma. */
    public readonly problemas?: string[],
  ) {
    super(status, message)
    this.name = 'RequisicoesError'
  }
}

export type RequisicoesBody = Record<string, unknown>

const TIPOS = ['reposicao', 'aumento', 'nova'] as const
type TipoMovimentacao = (typeof TIPOS)[number]

const DISCS = ['Executor', 'Comunicador', 'Planejador', 'Analista'] as const
const ETAPAS = ['rh', 'cfo', 'ceo'] as const
type Etapa = (typeof ETAPAS)[number]

/** Quantos dias a fila dá para cada alçada decidir — os "2 dias" do original. */
export const PRAZO_DA_FILA_DIAS = 2

export interface Requisicao {
  id: string
  numero: string
  solicitante_id: string
  area: string | null
  sla_dias: number | null
  cargo: string
  faixa_min: number | null
  faixa_max: number | null
  tipo_movimentacao: TipoMovimentacao
  substituido: string | null
  data_desligamento: string | null
  posicoes: number
  data_inicio: string | null
  regime: string | null
  modelo_trabalho: string | null
  disc: string | null
  requisitos: string | null
  responsabilidades: string | null
  justificativa: string | null
  meta: string | null
  impacto: string | null
  risco: string | null
  excecao: boolean
  nova_funcao: string | null
  salario_pretendido: number | null
  justificativa_excecao: string | null
  status: 'rascunho' | 'em_aprovacao' | 'aprovada' | 'reprovada' | 'descartada'
  etapa_atual: Etapa | null
  enviada_em: string | null
  decidida_em: string | null
  decidida_por: string | null
  justificativa_decisao: string | null
  vaga_id: string | null
  created_at: string
}

/* ─────────────────────────── A cadeia de alçadas ────────────────────────── */

/**
 * As alçadas desta requisição, na ordem — só as que DECIDEM.
 *
 * O gestor e o Sólides ficam de fora: um abre e o outro recebe, nenhum dos dois
 * assina. A tela mostra os cinco passos; a fila percorre estes.
 *
 * A MESMA regra vive em `frontend/src/modules/vagas/requisicao.ts`, que é onde
 * ela tem teste (este backend não tem suíte) — o arranjo de sempre. E ela é a
 * autoridade: a tela desenha a cadeia, mas quem move a requisição é isto aqui.
 */
export function alcadasDa(tipo: TipoMovimentacao, excecao: boolean): Etapa[] {
  const alcadas: Etapa[] = ['rh']
  // Exceção salarial passa pelo CFO. Quando o tipo TAMBÉM exigiria o CFO (aumento
  // ou vaga nova), ele entra uma vez só — cada aparição é uma assinatura a
  // cobrar de alguém, e cobrar duas vezes a mesma pessoa trava a fila.
  if (excecao) alcadas.push('cfo')
  if (tipo === 'aumento' || tipo === 'nova') {
    if (!excecao) alcadas.push('cfo')
    alcadas.push('ceo')
  } else {
    // Reposição: o CEO toma ciência. É etapa da cadeia mesmo assim — ciência
    // que ninguém registra não é ciência.
    alcadas.push('ceo')
  }
  return alcadas
}

/** A alçada seguinte, ou null quando a atual era a última. */
function proximaAlcada(r: Requisicao): Etapa | null {
  const alcadas = alcadasDa(r.tipo_movimentacao, r.excecao)
  const i = alcadas.indexOf(r.etapa_atual as Etapa)
  if (i === -1) return null
  return alcadas[i + 1] ?? null
}

/**
 * Esta pessoa pode decidir a etapa em que a requisição está?
 *
 * `rh` é o papel; `cfo` é a FUNÇÃO específica de aprovador financeiro, e não o
 * papel `cfo` — que no portal significa C-Level inteiro, e o C-Level inteiro
 * não assina orçamento. A função Financeiro decide a mesma etapa: tem os mesmos
 * acessos do CFO (0101). `ceo` é hoje o papel `cfo` (C-Level): o portal não tem
 * um papel de CEO, e criar um só para esta tela seria um vocabulário novo para
 * uma pessoa.
 */
function podeDecidir(user: AuthUser, etapa: Etapa): boolean {
  if (etapa === 'rh') return user.papel === 'rh'
  if (etapa === 'cfo') return user.funcao === 'aprovador_financeiro' || user.funcao === 'financeiro'
  return user.papel === 'cfo'
}

/* ────────────────────────────── Normalização ────────────────────────────── */

function textoOuNull(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const aparado = value.trim()
  return aparado === '' ? null : aparado
}

function daLista<T extends string>(value: unknown, lista: readonly T[], campo: string): T {
  const texto = textoOuNull(value)
  if (texto == null) throw new RequisicoesError(400, `Informe ${campo}.`)
  if (!(lista as readonly string[]).includes(texto)) {
    throw new RequisicoesError(400, `${campo} inválido. Use um de: ${lista.join(', ')}.`)
  }
  return texto as T
}

function numeroOuNull(value: unknown): number | null {
  if (value == null || value === '') return null
  const n = typeof value === 'number' ? value : Number(String(value).replace(',', '.'))
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null
}

/**
 * O próximo número no formato do original: RP-AAAA-NNNN.
 *
 * Conta as requisições do ano e soma um. Há uma corrida teórica entre duas
 * aberturas simultâneas, e ela é resolvida pelo `unique` da coluna: a segunda
 * falha e o gestor tenta de novo. Uma sequence resolveria sem corrida, mas
 * reiniciar por ano exigiria manutenção anual — e o volume aqui é de dezenas
 * por ano, não de milhares por minuto.
 */
async function proximoNumero(): Promise<string> {
  const ano = new Date().getFullYear()
  const { count, error } = await supabaseAdmin
    .from('requisicoes_vaga')
    .select('id', { count: 'exact', head: true })
    .like('numero', `RP-${ano}-%`)
  if (error) throw error
  return `RP-${ano}-${String((count ?? 0) + 1).padStart(4, '0')}`
}

/** Os campos do formulário, validados. */
function camposDoBody(body: RequisicoesBody): Record<string, unknown> {
  const cargo = textoOuNull(body.cargo)
  if (cargo == null) throw new RequisicoesError(400, 'Escolha o cargo.')

  const sla = body.sla_dias == null || body.sla_dias === '' ? null : Number(body.sla_dias)
  if (sla != null && sla !== 15 && sla !== 30) {
    throw new RequisicoesError(400, 'O SLA deve ser de 15 ou 30 dias corridos.')
  }

  const posicoes = body.posicoes == null || body.posicoes === '' ? 1 : Number(body.posicoes)
  if (!Number.isInteger(posicoes) || posicoes < 1) {
    throw new RequisicoesError(400, 'O número de posições deve ser um inteiro maior que zero.')
  }

  return {
    cargo,
    area: textoOuNull(body.area),
    sla_dias: sla,
    faixa_min: numeroOuNull(body.faixa_min),
    faixa_max: numeroOuNull(body.faixa_max),
    tipo_movimentacao: daLista(body.tipo_movimentacao, TIPOS, 'o tipo de movimentação'),
    substituido: textoOuNull(body.substituido),
    data_desligamento: textoOuNull(body.data_desligamento),
    posicoes,
    data_inicio: textoOuNull(body.data_inicio),
    regime: textoOuNull(body.regime),
    modelo_trabalho: textoOuNull(body.modelo_trabalho),
    disc: body.disc == null || body.disc === '' ? null : daLista(body.disc, DISCS, 'o perfil DISC'),
    requisitos: textoOuNull(body.requisitos),
    responsabilidades: textoOuNull(body.responsabilidades),
    justificativa: textoOuNull(body.justificativa),
    meta: textoOuNull(body.meta),
    impacto: textoOuNull(body.impacto),
    risco: textoOuNull(body.risco),
    excecao: body.excecao === true,
    nova_funcao: textoOuNull(body.nova_funcao),
    salario_pretendido: numeroOuNull(body.salario_pretendido),
    justificativa_excecao: textoOuNull(body.justificativa_excecao),
  }
}

/**
 * As pendências que impedem ENVIAR — a mesma lista de
 * `problemasDaRequisicao` no frontend, revalidada aqui.
 *
 * Revalidar não é desconfiança do formulário: é que o `check` do banco recusa a
 * linha com uma mensagem de constraint, e o gestor precisa saber QUAL campo
 * falta, em português, todos de uma vez.
 */
function pendenciasParaEnviar(c: Record<string, unknown>): string[] {
  const p: string[] = []
  const vazio = (k: string) => c[k] == null || String(c[k]).trim() === ''

  if (vazio('justificativa')) p.push('Escreva a justificativa.')
  if (c.tipo_movimentacao === 'aumento' || c.tipo_movimentacao === 'nova') {
    if (vazio('meta')) p.push('Informe a meta ou OKR que sustenta a vaga.')
    if (vazio('impacto')) p.push('Informe o impacto esperado.')
  }
  if (c.excecao === true) {
    if (c.salario_pretendido == null) p.push('Informe o salário pretendido.')
    if (vazio('justificativa_excecao')) p.push('Justifique a exceção.')
  }
  return p
}

async function registrarEvento(campos: {
  requisicao_id: string
  autor_id: string
  // Espelha o check de `requisicao_eventos.acao` (0062 + 0065).
  acao: 'criada' | 'editada' | 'enviada' | 'aprovada' | 'reprovada' | 'descartada' | 'vaga_criada'
  etapa?: string | null
  status_anterior?: string | null
  status_novo?: string | null
  observacao?: string | null
}): Promise<void> {
  const { error } = await supabaseAdmin.from('requisicao_eventos').insert({
    etapa: null,
    status_anterior: null,
    status_novo: null,
    observacao: null,
    ...campos,
  })
  if (error) throw error
}

/* ──────────────────────────────── Operações ─────────────────────────────── */

/**
 * POST /api/requisicoes — abre a requisição.
 *
 * `enviar: true` no corpo manda direto para a fila; sem ele, fica rascunho. O
 * original tem os dois botões ("Salvar rascunho" e "Enviar para aprovação") e
 * um caminho só faria o gestor perder o preenchido ao sair da tela.
 */
export async function criarRequisicao(
  user: AuthUser,
  body: RequisicoesBody,
): Promise<Requisicao> {
  const campos = camposDoBody(body)
  const enviar = body.enviar === true

  if (enviar) {
    const pendencias = pendenciasParaEnviar(campos)
    if (pendencias.length > 0) {
      throw new RequisicoesError(
        400,
        `Faltam ${pendencias.length} ${pendencias.length === 1 ? 'informação' : 'informações'} para enviar.`,
        pendencias,
      )
    }
  }

  const alcadas = alcadasDa(campos.tipo_movimentacao as TipoMovimentacao, campos.excecao === true)

  const { data, error } = await supabaseAdmin
    .from('requisicoes_vaga')
    .insert({
      ...campos,
      numero: await proximoNumero(),
      solicitante_id: user.id,
      status: enviar ? 'em_aprovacao' : 'rascunho',
      etapa_atual: enviar ? alcadas[0] : null,
      enviada_em: enviar ? new Date().toISOString() : null,
    })
    .select('*')
    .single()
  if (error) throw error

  const requisicao = data as Requisicao
  await registrarEvento({
    requisicao_id: requisicao.id,
    autor_id: user.id,
    acao: enviar ? 'enviada' : 'criada',
    etapa: requisicao.etapa_atual,
    status_novo: requisicao.status,
  })
  return requisicao
}

async function buscar(id: string): Promise<Requisicao> {
  const { data, error } = await supabaseAdmin
    .from('requisicoes_vaga')
    .select('*')
    .eq('id', id)
    .maybeSingle()
  if (error) throw error
  if (!data) throw new RequisicoesError(404, 'Requisição não encontrada.')
  return data as Requisicao
}

/**
 * PUT /api/requisicoes/:id — reescreve um rascunho.
 *
 * Rascunho existe para ser terminado depois; sem isto, salvá-lo era um beco
 * sem saída — a requisição ficava na lista sem jeito de continuar.
 *
 * Só o DONO edita, e só enquanto é rascunho. Depois de enviada, mexer no
 * conteúdo mudaria por baixo do pano aquilo que alguém já aprovou — inclusive
 * o tipo de movimentação, que é o que define a cadeia de alçadas. Requisição
 * enviada se corrige reprovando e abrindo outra, que é o que a trilha registra.
 */
export async function editarRascunho(
  user: AuthUser,
  id: string,
  body: RequisicoesBody,
): Promise<Requisicao> {
  const atual = await buscar(id)
  if (atual.solicitante_id !== user.id) {
    if (!rhIrrestrito(user)) {
      throw new RequisicoesError(403, 'Só quem abriu a requisição pode editá-la.')
    }
  }
  if (atual.status !== 'rascunho') {
    throw new RequisicoesError(409, 'Só rascunho pode ser editado.')
  }

  const campos = camposDoBody(body)
  const enviar = body.enviar === true
  if (enviar) {
    const pendencias = pendenciasParaEnviar(campos)
    if (pendencias.length > 0) {
      throw new RequisicoesError(
        400,
        `Faltam ${pendencias.length} ${pendencias.length === 1 ? 'informação' : 'informações'} para enviar.`,
        pendencias,
      )
    }
  }

  const alcadas = alcadasDa(campos.tipo_movimentacao as TipoMovimentacao, campos.excecao === true)
  const { data, error } = await supabaseAdmin
    .from('requisicoes_vaga')
    .update({
      ...campos,
      status: enviar ? 'em_aprovacao' : 'rascunho',
      etapa_atual: enviar ? alcadas[0] : null,
      enviada_em: enviar ? new Date().toISOString() : null,
    })
    // O status entra no WHERE, e não só na conferência acima: entre ler e
    // escrever, a mesma pessoa pode ter enviado o rascunho em outra aba.
    .eq('id', id)
    .eq('status', 'rascunho')
    .select('*')
    .single()
  if (error) throw error

  const requisicao = data as Requisicao
  await registrarEvento({
    requisicao_id: id,
    autor_id: user.id,
    acao: enviar ? 'enviada' : 'editada',
    etapa: requisicao.etapa_atual,
    status_anterior: 'rascunho',
    status_novo: requisicao.status,
  })
  return requisicao
}

/**
 * POST /api/requisicoes/:id/descartar — joga fora um rascunho.
 *
 * DESCARTAR NÃO É APAGAR, e não por preciosismo: `requisicao_eventos` tem
 * `on delete cascade` para cá e um trigger de imutabilidade (0062), então o
 * DELETE sempre falha — o cascade tenta apagar os eventos e o trigger recusa.
 * A requisição vira 'descartada' (0065), some da fila e mantém a trilha.
 *
 * Só rascunho, e só do dono. Requisição enviada não se descarta: ela já foi
 * vista por quem decide, e o caminho de desfazer é reprovar, que fica escrito.
 */
export async function descartarRascunho(user: AuthUser, id: string): Promise<Requisicao> {
  const atual = await buscar(id)
  if (atual.solicitante_id !== user.id) {
    if (!rhIrrestrito(user)) {
      throw new RequisicoesError(403, 'Só quem abriu a requisição pode descartá-la.')
    }
  }
  if (atual.status !== 'rascunho') {
    throw new RequisicoesError(409, 'Só rascunho pode ser descartado.')
  }

  const { data, error } = await supabaseAdmin
    .from('requisicoes_vaga')
    .update({ status: 'descartada' })
    .eq('id', id)
    .eq('status', 'rascunho')
    .select('*')
    .single()
  if (error) throw error

  await registrarEvento({
    requisicao_id: id,
    autor_id: user.id,
    acao: 'descartada',
    status_anterior: 'rascunho',
    status_novo: 'descartada',
  })
  return data as Requisicao
}

/** POST /api/requisicoes/:id/enviar — tira do rascunho e põe na fila. */
export async function enviarRequisicao(user: AuthUser, id: string): Promise<Requisicao> {
  const atual = await buscar(id)
  if (atual.solicitante_id !== user.id && user.papel !== 'rh') {
    if (!rhIrrestrito(user)) {
      throw new RequisicoesError(403, 'Só quem abriu a requisição pode enviá-la.')
    }
  }
  if (atual.status !== 'rascunho') {
    throw new RequisicoesError(409, 'Esta requisição já foi enviada.')
  }

  const pendencias = pendenciasParaEnviar(atual as unknown as Record<string, unknown>)
  if (pendencias.length > 0) {
    throw new RequisicoesError(
      400,
      `Faltam ${pendencias.length} ${pendencias.length === 1 ? 'informação' : 'informações'} para enviar.`,
      pendencias,
    )
  }

  const alcadas = alcadasDa(atual.tipo_movimentacao, atual.excecao)
  const { data, error } = await supabaseAdmin
    .from('requisicoes_vaga')
    .update({
      status: 'em_aprovacao',
      etapa_atual: alcadas[0],
      enviada_em: new Date().toISOString(),
    })
    .eq('id', id)
    .eq('status', 'rascunho')
    .select('*')
    .single()
  if (error) throw error

  const requisicao = data as Requisicao
  await registrarEvento({
    requisicao_id: id,
    autor_id: user.id,
    acao: 'enviada',
    etapa: requisicao.etapa_atual,
    status_anterior: 'rascunho',
    status_novo: 'em_aprovacao',
  })
  return requisicao
}

/**
 * Cria a vaga a partir da requisição aprovada.
 *
 * É AQUI que "a vaga só nasce na aprovação final" deixa de ser uma frase da
 * tela. A vaga entra em `divulgacao`, aberta, com o SLA que a requisição
 * negociou — e com `abertura` de hoje, porque agora ela realmente abriu.
 */
async function criarVagaDaRequisicao(r: Requisicao): Promise<string> {
  const { data, error } = await supabaseAdmin
    .from('vagas')
    .insert({
      cargo: r.nova_funcao ?? r.cargo,
      // A área do plano vem como "Marketing · CC-MKT"; a vaga guarda só o setor.
      setor: (r.area ?? '').split('·')[0].trim() || null,
      requisitos: r.requisitos,
      responsabilidades: r.responsabilidades,
      tipo_contrato: (r.regime ?? '').toLowerCase() || null,
      modelo_trabalho: (r.modelo_trabalho ?? '').toLowerCase() || null,
      sla_dias: r.sla_dias,
      etapa: 'divulgacao',
      status: 'aberta',
      tipo: 'interna',
      abertura: new Date().toISOString().slice(0, 10),
    })
    .select('id')
    .single()
  if (error) throw error
  return (data as { id: string }).id
}

/**
 * POST /api/requisicoes/:id/aprovar — a alçada da vez assina.
 *
 * Aprovar NÃO é aprovar a requisição inteira: é vencer uma etapa. Enquanto
 * houver alçada adiante, a requisição segue `em_aprovacao` e muda de dono.
 */
export async function aprovarRequisicao(
  user: AuthUser,
  id: string,
  body: RequisicoesBody,
): Promise<Requisicao> {
  const atual = await buscar(id)
  if (atual.status !== 'em_aprovacao' || atual.etapa_atual == null) {
    throw new RequisicoesError(409, 'Só é possível decidir uma requisição em aprovação.')
  }
  if (!podeDecidir(user, atual.etapa_atual)) {
    if (!rhIrrestrito(user)) {
      throw new RequisicoesError(403, 'Esta etapa não é da sua alçada.')
    }
  }
  // Ninguém assina a própria requisição, nem sendo do RH — a mesma regra do
  // eixo financeiro e de `podeDecidirAusencia`.
  if (atual.solicitante_id === user.id) {
    if (!rhIrrestrito(user)) {
      throw new RequisicoesError(403, 'Você não pode decidir uma requisição que você mesmo abriu.')
    }
  }

  const proxima = proximaAlcada(atual)
  const agora = new Date().toISOString()
  const final = proxima == null

  const { data, error } = await supabaseAdmin
    .from('requisicoes_vaga')
    .update({
      etapa_atual: proxima,
      status: final ? 'aprovada' : 'em_aprovacao',
      decidida_em: final ? agora : null,
      decidida_por: final ? user.id : null,
      justificativa_decisao: textoOuNull(body.justificativa),
    })
    .eq('id', id)
    .eq('etapa_atual', atual.etapa_atual)
    .select('*')
    .single()
  if (error) throw error

  let requisicao = data as Requisicao
  await registrarEvento({
    requisicao_id: id,
    autor_id: user.id,
    acao: 'aprovada',
    etapa: atual.etapa_atual,
    status_anterior: atual.status,
    status_novo: requisicao.status,
    observacao: textoOuNull(body.justificativa),
  })

  if (final) {
    const vagaId = await criarVagaDaRequisicao(requisicao)
    const { data: comVaga, error: erroVaga } = await supabaseAdmin
      .from('requisicoes_vaga')
      .update({ vaga_id: vagaId })
      .eq('id', id)
      .select('*')
      .single()
    if (erroVaga) throw erroVaga
    requisicao = comVaga as Requisicao
    await registrarEvento({
      requisicao_id: id,
      autor_id: user.id,
      acao: 'vaga_criada',
      observacao: `Vaga ${vagaId} aberta a partir desta requisição.`,
    })
  }

  return requisicao
}

/** POST /api/requisicoes/:id/reprovar — encerra a requisição, com motivo. */
export async function reprovarRequisicao(
  user: AuthUser,
  id: string,
  body: RequisicoesBody,
): Promise<Requisicao> {
  const justificativa = textoOuNull(body.justificativa)
  if (justificativa == null) {
    throw new RequisicoesError(400, 'Explique o motivo da reprovação.')
  }

  const atual = await buscar(id)
  if (atual.status !== 'em_aprovacao' || atual.etapa_atual == null) {
    throw new RequisicoesError(409, 'Só é possível decidir uma requisição em aprovação.')
  }
  if (!podeDecidir(user, atual.etapa_atual)) {
    if (!rhIrrestrito(user)) {
      throw new RequisicoesError(403, 'Esta etapa não é da sua alçada.')
    }
  }
  if (atual.solicitante_id === user.id) {
    if (!rhIrrestrito(user)) {
      throw new RequisicoesError(403, 'Você não pode decidir uma requisição que você mesmo abriu.')
    }
  }

  const { data, error } = await supabaseAdmin
    .from('requisicoes_vaga')
    .update({
      status: 'reprovada',
      etapa_atual: null,
      decidida_em: new Date().toISOString(),
      decidida_por: user.id,
      justificativa_decisao: justificativa,
    })
    .eq('id', id)
    .eq('status', 'em_aprovacao')
    .select('*')
    .single()
  if (error) throw error

  await registrarEvento({
    requisicao_id: id,
    autor_id: user.id,
    acao: 'reprovada',
    etapa: atual.etapa_atual,
    status_anterior: 'em_aprovacao',
    status_novo: 'reprovada',
    observacao: justificativa,
  })
  return data as Requisicao
}
