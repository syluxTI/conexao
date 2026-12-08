import { rhIrrestrito } from '../../_shared/rhIrrestrito.ts'
import { supabaseAdmin } from '../../_shared/supabaseAdmin.ts'
import type { AuthUser } from '../../_shared/types.ts'
import { FeedbackPdiError } from './feedbackPdi.service.ts'

/**
 * Avaliação 360 — a quinta aba do módulo.
 *
 * Cada pessoa preenche a PRÓPRIA avaliação, em cinco blocos: autoavaliação,
 * liderança (pode avaliar mais de um líder), empresa (com eNPS), pares e o
 * time (trabalho em equipe no setor de quem responde, 0087).
 *
 * O que este service protege, e o RLS não conseguiria:
 *   o líder avaliado NÃO tem acesso às linhas de `a360_lideres` que falam dele
 *   — a policy de propósito não inclui `lider_id = auth.uid()`. O consolidado
 *   dele sai daqui, já agregado e com mínimo de respostas. Devolver nota a nota
 *   entregaria quem disse o quê, e numa 360 identificada isso encerra a
 *   franqueza no primeiro ciclo.
 */

/** Abaixo disso não se divulga média: com 1 ou 2 respostas dá para deduzir quem falou. */
const MINIMO_PARA_DIVULGAR = 3

/** Quantidade de perguntas de cada bloco — o banco também trava isso (0033). */
const TAMANHOS = { auto: 6, empresa: 6, lider: 6, par: 4, equipe: 6 } as const

export interface Ciclo {
  id: string
  titulo: string
  aberto: boolean
  created_at: string
}

function texto(valor: unknown): string {
  return typeof valor === 'string' ? valor.trim() : ''
}

/**
 * Valida um bloco de notas: tamanho exato e cada valor de 1 a 5.
 *
 * O banco tem check equivalente; aqui a checagem existe para devolver uma
 * mensagem que a pessoa entende, em vez do erro cru do Postgres.
 */
function notas(valor: unknown, esperado: number, rotulo: string): number[] {
  if (!Array.isArray(valor) || valor.length !== esperado) {
    throw new FeedbackPdiError(400, `Responda todas as ${esperado} perguntas de ${rotulo}.`)
  }
  return valor.map((v) => {
    const n = Number(v)
    if (!Number.isInteger(n) || n < 1 || n > 5) {
      throw new FeedbackPdiError(400, `Nota inválida em ${rotulo}. Use de 1 a 5.`)
    }
    return n
  })
}

/**
 * Esta pessoa lidera de verdade?
 *
 * É o gate de UM caso só: escolher A SI MESMA no bloco de liderança, que a
 * 0083 passou a permitir na tela. Avaliar a si mesmo como líder sem liderar
 * ninguém joga nota no consolidado de liderança de quem não tem liderança
 * nenhuma, e a autoavaliação já é o bloco 1.
 *
 * Os três caminhos são os mesmos de `ehAvaliavelComoLider`, no frontend — papel
 * de líder, gestora de alguém ATIVO, ou C-Level (que lidera por posição: o CEO
 * não tem ninguém apontando para ele em `gestor_id`). Se mudar um, mude o
 * outro: a tela não decide permissão, só evita oferecer o que seria recusado.
 *
 * `user.papel` vem de `profiles` pelo middleware de auth, nunca do corpo.
 */
async function lideraDeVerdade(user: AuthUser): Promise<boolean> {
  if (user.papel === 'lider' || user.papel === 'cfo') return true

  const { data, error } = await supabaseAdmin
    .from('profiles')
    .select('id')
    .eq('gestor_id', user.id)
  if (error) throw error
  const liderados = ((data ?? []) as { id: string }[]).map((p) => p.id)
  if (liderados.length === 0) return false

  // Liderado desligado não conta — senão quem só liderava gente que já saiu
  // continuaria se avaliando como líder para sempre. Mesma régua da 0083.
  const { data: saidas, error: erroSaidas } = await supabaseAdmin
    .from('desligamentos')
    .select('user_id')
    .in('user_id', liderados)
  if (erroSaidas) throw erroSaidas
  const desligados = new Set(((saidas ?? []) as { user_id: string }[]).map((d) => d.user_id))
  return liderados.some((id) => !desligados.has(id))
}

/** GET /api/feedback-pdi/a360/ciclo — o ciclo aberto, se houver. */
export async function cicloAberto(): Promise<Ciclo | null> {
  const { data, error } = await supabaseAdmin
    .from('a360_ciclos')
    .select('*')
    .eq('aberto', true)
    .maybeSingle()
  if (error) throw error
  return (data as Ciclo | null) ?? null
}

/** POST /api/feedback-pdi/a360/ciclos (RH) — abre um ciclo, fechando o anterior. */
export async function abrirCiclo(user: AuthUser, body: Record<string, unknown>): Promise<Ciclo> {
  const titulo = texto(body.titulo)
  if (!titulo) throw new FeedbackPdiError(400, 'Informe o título do ciclo (ex.: "2º semestre de 2026").')

  // Fecha antes de abrir: o índice único parcial da 0033 recusaria dois abertos,
  // e é ele que garante que o time inteiro responda o mesmo ciclo.
  const { error: erroFechar } = await supabaseAdmin
    .from('a360_ciclos')
    .update({ aberto: false })
    .eq('aberto', true)
  if (erroFechar) throw erroFechar

  const { data, error } = await supabaseAdmin
    .from('a360_ciclos')
    .insert({ titulo, criado_por: user.id })
    .select('*')
    .single()
  if (error) throw error
  return data as Ciclo
}

/** POST /api/feedback-pdi/a360/ciclos/fechar (RH) — encerra o ciclo aberto. */
export async function fecharCiclo(): Promise<void> {
  const { error } = await supabaseAdmin
    .from('a360_ciclos')
    .update({ aberto: false })
    .eq('aberto', true)
  if (error) throw error
}

/**
 * POST /api/feedback-pdi/a360/respostas — envia a própria avaliação.
 *
 * O `user_id` sai do token, NUNCA do corpo: sem isso, alguém responderia no
 * lugar de outra pessoa, e o original é explícito em "ninguém responde pelos
 * colegas".
 *
 * O `equipe: true` do retorno é a confirmação de que o tópico 5 foi gravado, e
 * a tela exige vê-la. A função anterior ao bloco ignorava o campo e devolvia
 * só `{ ok: true }`: na janela em que a Netlify já publicou a tela nova e o
 * Actions ainda não subiu esta função, as seis notas do time se perderiam
 * com a mensagem de "enviada".
 */
export async function enviarResposta(
  user: AuthUser,
  body: Record<string, unknown>,
): Promise<{ ok: true; equipe: true }> {
  const ciclo = await cicloAberto()
  if (ciclo == null) {
    throw new FeedbackPdiError(400, 'Não há ciclo de avaliação aberto no momento.')
  }

  const auto = notas(body.auto, TAMANHOS.auto, 'autoavaliação')
  const empresa = notas(body.empresa, TAMANHOS.empresa, 'avaliação da empresa')

  /*
   * TÓPICO 5, O TIME — obrigatório como a empresa.
   *
   * Corpo SEM o campo é a tela anterior ao bloco: a aba aberta antes do deploy
   * segue com o formulário antigo, e "responda todas as 6 perguntas" falaria de
   * um bloco que a pessoa não está vendo. O que resolve é recarregar.
   */
  if (body.equipe === undefined) {
    throw new FeedbackPdiError(
      400,
      'A avaliação ganhou o tópico "Avaliação do seu time". Recarregue a página para respondê-lo.',
    )
  }
  const equipe = notas(body.equipe, TAMANHOS.equipe, 'avaliação do seu time')

  const enpsBruto = body.enps
  let enps: number | null = null
  if (enpsBruto != null && enpsBruto !== '') {
    const n = Number(enpsBruto)
    if (!Number.isInteger(n) || n < 0 || n > 10) {
      throw new FeedbackPdiError(400, 'A nota de recomendação vai de 0 a 10.')
    }
    enps = n
  }

  const lideres = Array.isArray(body.lideres) ? body.lideres : []
  const pares = Array.isArray(body.pares) ? body.pares : []

  /*
   * AVALIAR A LIDERANÇA É OBRIGATÓRIO — a mesma regra do original.
   *
   * A checagem tem que estar aqui, e não só na tela: a rota aceita qualquer
   * corpo, e um POST sem `lideres` gravaria uma resposta que não diz nada sobre
   * nenhum líder. O consolidado só é divulgado a partir de `A360_MINIMO`
   * respostas, então bastavam algumas pessoas pulando o bloco para o líder
   * ficar sem ver nada — sem erro, sem log, sem explicação.
   */
  if (lideres.length === 0) {
    throw new FeedbackPdiError(400, 'Avalie ao menos um líder.')
  }

  /*
   * SE AVALIAR COMO LÍDER: só quem lidera.
   *
   * O próprio nome passou a aparecer no select de líder (0083), e é isso que
   * esta checagem acompanha — mas quem decide é o servidor: a tela monta a
   * lista com o que a RPC mandou, e um POST não passa por tela nenhuma. Para
   * quem não lidera ninguém, a atuação já está avaliada no bloco 1.
   *
   * A consulta fica FORA do `map`: uma ida ao banco por envio, e não uma por
   * bloco de liderança.
   */
  const seAvaliaComoLider = lideres.some(
    (l) => texto((l as Record<string, unknown>).lider_id) === user.id,
  )
  if (seAvaliaComoLider && !(await lideraDeVerdade(user))) {
    throw new FeedbackPdiError(400, 'A sua própria atuação já é avaliada na autoavaliação.')
  }

  /*
   * As linhas filhas são montadas ANTES de apagar a resposta anterior.
   *
   * A substituição não é transacional: o delete e os inserts são chamadas
   * separadas. Validar depois do delete deixaria quem errou o corpo sem a
   * resposta antiga E sem a nova.
   */
  const linhasLideres = lideres.map((l) => {
    const item = l as Record<string, unknown>
    const liderId = texto(item.lider_id)
    if (!liderId) throw new FeedbackPdiError(400, 'Escolha o líder que você está avaliando.')
    return {
      lider_id: liderId,
      notas: notas(item.notas, TAMANHOS.lider, 'avaliação da liderança'),
      comentario: texto(item.comentario) || null,
      manter: texto(item.manter) || null,
      melhorar: texto(item.melhorar) || null,
    }
  })

  const linhasPares = pares.map((p) => {
    const item = p as Record<string, unknown>
    const parId = texto(item.par_id)
    if (!parId) throw new FeedbackPdiError(400, 'Escolha o colega que você está avaliando.')
    if (parId === user.id) {
      throw new FeedbackPdiError(400, 'Você não entra na sua própria avaliação de pares.')
    }
    return { par_id: parId, notas: notas(item.notas, TAMANHOS.par, 'avaliação de pares') }
  })

  // Já respondeu? Substitui — a pessoa pode corrigir enquanto o ciclo estiver
  // aberto. O cascade das filhas limpa lideres/pares antigos.
  const { data: anterior, error: erroBusca } = await supabaseAdmin
    .from('a360_respostas')
    .select('id')
    .eq('ciclo_id', ciclo.id)
    .eq('user_id', user.id)
    .maybeSingle()
  if (erroBusca) throw erroBusca
  if (anterior) {
    const { error } = await supabaseAdmin
      .from('a360_respostas')
      .delete()
      .eq('id', (anterior as { id: string }).id)
    if (error) throw error
  }

  const { data: criada, error } = await supabaseAdmin
    .from('a360_respostas')
    .insert({
      ciclo_id: ciclo.id,
      user_id: user.id,
      auto,
      auto_fortes: texto(body.auto_fortes) || null,
      auto_desenvolver: texto(body.auto_desenvolver) || null,
      empresa,
      empresa_comentario: texto(body.empresa_comentario) || null,
      equipe,
      enps,
    })
    .select('id')
    .single()
  if (error) throw error
  const respostaId = (criada as { id: string }).id

  const { error: erroLid } = await supabaseAdmin
    .from('a360_lideres')
    .insert(linhasLideres.map((l) => ({ ...l, resposta_id: respostaId })))
  if (erroLid) throw erroLid

  if (linhasPares.length > 0) {
    const { error: erroPar } = await supabaseAdmin
      .from('a360_pares')
      .insert(linhasPares.map((p) => ({ ...p, resposta_id: respostaId })))
    if (erroPar) throw erroPar
  }

  return { ok: true, equipe: true }
}

/** Média de uma lista, arredondada a uma casa. null se vazia. */
function media(valores: number[]): number | null {
  if (valores.length === 0) return null
  return Math.round((valores.reduce((a, b) => a + b, 0) / valores.length) * 10) / 10
}

export interface Consolidado {
  ciclo: string
  respondentes: number
  /** Quantas pessoas do portal ainda não responderam (só para RH). */
  pendentes: number | null
  /** Médias por pergunta da autoavaliação, do time todo. Só RH. */
  auto: (number | null)[] | null
  /** Médias por pergunta da empresa + eNPS. Só RH. */
  empresa: (number | null)[] | null
  /**
   * Médias por pergunta do tópico 5 (trabalho em equipe). Só RH. Resposta
   * anterior ao bloco tem `equipe` nulo e fica fora da média, em vez de entrar
   * como zero.
   */
  equipe: (number | null)[] | null
  enps: number | null
  /** O que a pessoa recebeu COMO LÍDER — agregado, sem identificação. */
  minhaLideranca: { respostas: number; medias: (number | null)[] | null; liberado: boolean }
  /** O que a pessoa recebeu DOS PARES — agregado, sem identificação. */
  meusPares: { respostas: number; medias: (number | null)[] | null; liberado: boolean }
}

/**
 * GET /api/feedback-pdi/a360/consolidado — o que cada papel pode saber.
 *
 * RH e C-Level recebem o consolidado do time. Qualquer pessoa recebe o que
 * disseram DELA como líder e como par — sempre agregado, e só a partir de
 * MINIMO_PARA_DIVULGAR respostas. Abaixo disso devolve `liberado: false` e
 * nenhuma média: com uma ou duas respostas, a média entrega quem falou.
 */
export async function consolidado(user: AuthUser): Promise<Consolidado> {
  const ciclo = await cicloAberto()
  if (ciclo == null) throw new FeedbackPdiError(404, 'Não há ciclo de avaliação aberto.')

  const ehGestao = user.papel === 'rh' || user.papel === 'cfo'

  const [{ data: respostas, error: e1 }, { data: lideres, error: e2 }, { data: pares, error: e3 }] =
    await Promise.all([
      supabaseAdmin
        .from('a360_respostas')
        .select('id, user_id, auto, empresa, equipe, enps')
        .eq('ciclo_id', ciclo.id),
      supabaseAdmin.from('a360_lideres').select('resposta_id, lider_id, notas'),
      supabaseAdmin.from('a360_pares').select('resposta_id, par_id, notas'),
    ])
  if (e1) throw e1
  if (e2) throw e2
  if (e3) throw e3

  const respostasDoCiclo = (respostas ?? []) as {
    id: string
    auto: number[]
    empresa: number[]
    equipe: number[] | null
    enps: number | null
  }[]
  const idsDoCiclo = new Set(respostasDoCiclo.map((r) => r.id))

  /** Média por posição de pergunta. */
  const porPergunta = (listas: number[][], tamanho: number): (number | null)[] =>
    Array.from({ length: tamanho }, (_, i) => media(listas.map((l) => l[i]).filter((n) => n != null)))

  // Liderança recebida: só as linhas deste ciclo que apontam para mim.
  const sobreMimLider = ((lideres ?? []) as { resposta_id: string; lider_id: string; notas: number[] }[])
    .filter((l) => idsDoCiclo.has(l.resposta_id) && l.lider_id === user.id)
    .map((l) => l.notas)
  const sobreMimPar = ((pares ?? []) as { resposta_id: string; par_id: string; notas: number[] }[])
    .filter((p) => idsDoCiclo.has(p.resposta_id) && p.par_id === user.id)
    .map((p) => p.notas)

  let pendentes: number | null = null
  if (ehGestao) {
    const { count, error } = await supabaseAdmin
      .from('profiles')
      .select('id', { count: 'exact', head: true })
    if (error) throw error
    pendentes = Math.max((count ?? 0) - respostasDoCiclo.length, 0)
  }

  const enpsValidos = respostasDoCiclo.map((r) => r.enps).filter((n): n is number => n != null)

  return {
    ciclo: ciclo.titulo,
    respondentes: respostasDoCiclo.length,
    pendentes,
    auto: ehGestao ? porPergunta(respostasDoCiclo.map((r) => r.auto), TAMANHOS.auto) : null,
    empresa: ehGestao ? porPergunta(respostasDoCiclo.map((r) => r.empresa), TAMANHOS.empresa) : null,
    equipe: ehGestao
      ? porPergunta(
          respostasDoCiclo.map((r) => r.equipe).filter((e): e is number[] => e != null),
          TAMANHOS.equipe,
        )
      : null,
    enps: ehGestao ? media(enpsValidos) : null,
    minhaLideranca: {
      respostas: sobreMimLider.length,
      liberado: sobreMimLider.length >= MINIMO_PARA_DIVULGAR,
      medias:
        sobreMimLider.length >= MINIMO_PARA_DIVULGAR
          ? porPergunta(sobreMimLider, TAMANHOS.lider)
          : null,
    },
    meusPares: {
      respostas: sobreMimPar.length,
      liberado: sobreMimPar.length >= MINIMO_PARA_DIVULGAR,
      medias:
        sobreMimPar.length >= MINIMO_PARA_DIVULGAR ? porPergunta(sobreMimPar, TAMANHOS.par) : null,
    },
  }
}

/* ───────────────── Relatórios do RH (blocos que faltavam) ───────────────── */

/** Só RH e C-Level. Os dois relatórios abaixo mostram gente com nome. */
function exigirGestao(user: AuthUser): void {
  if (user.papel !== 'rh' && user.papel !== 'cfo') {
    if (!rhIrrestrito(user)) {
      throw new FeedbackPdiError(403, 'Apenas o RH e o C-Level acessam os relatórios da 360.')
    }
  }
}

/** Média por posição de pergunta, ignorando buraco. */
function porPergunta(listas: number[][], tamanho: number): (number | null)[] {
  return Array.from({ length: tamanho }, (_, i) =>
    media(listas.map((l) => l[i]).filter((n): n is number => n != null)),
  )
}

export interface LiderAvaliado {
  lider_id: string
  nome: string
  respostas: number
  media: number | null
}

/** O fuso em que o mês de uma resposta é decidido. */
const FUSO = 'America/Sao_Paulo'

/**
 * 'AAAA-MM' de um `timestamptz`, no fuso de São Paulo.
 *
 * NÃO é `created_at.slice(0, 7)`: o campo é normalizado em UTC, e quem
 * respondeu às 22h de 30 de setembro em São Paulo chega como 1º de outubro.
 * Cortar a string jogaria essa resposta no mês seguinte — e o filtro perderia
 * justamente quem deixou para o último dia do mês.
 *
 * ⚠️ CÓPIA GÊMEA de `mesNoFusoDaEmpresa`, em `frontend/src/shared/lib/meses.ts`
 * — a canônica, a que tem teste, pelo mesmo arranjo de `descontoDeFaltas`: a
 * regra roda aqui, mas o backend não tem suíte. São três cópias (esta, a edge
 * e a do frontend); mudou uma, mude as outras.
 */
export function mesDaResposta(createdAt: string): string {
  const partes = new Intl.DateTimeFormat('pt-BR', {
    timeZone: FUSO,
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(new Date(createdAt))
  const ano = partes.find((p) => p.type === 'year')?.value ?? ''
  const mes = partes.find((p) => p.type === 'month')?.value ?? ''
  return `${ano}-${mes}`
}

/**
 * `''` (o ciclo inteiro) ou 'AAAA-MM'. Qualquer outra coisa é erro de chamada.
 *
 * Recusar em vez de ignorar: um mês malformado tratado como "todos" devolveria
 * a lista cheia a uma tela que pediu um recorte, e ninguém desconfiaria.
 */
function exigirMes(mes: string): void {
  if (mes !== '' && !/^[0-9]{4}-[0-9]{2}$/.test(mes)) {
    throw new FeedbackPdiError(400, 'Mês inválido. Use o formato AAAA-MM.')
  }
}

export interface LiderancaPorLiderResposta {
  lideres: LiderAvaliado[]
  /**
   * Os meses do ciclo que têm avaliação de liderança, do mais recente para o
   * mais antigo — as opções do seletor.
   */
  meses: string[]
  /** Quantas PESSOAS avaliaram algum líder no recorte. */
  respondentes: number
}

/**
 * GET /api/feedback-pdi/a360/lideres[?mes=AAAA-MM] — "Liderança por líder".
 *
 * Média de cada líder avaliado. Sai daqui já agregado: mesmo para o RH, o valor
 * útil é a nota do líder, não quem deu cada uma.
 *
 * O MÊS SAI DA RESPOSTA-MÃE, e não da avaliação do líder: `a360_lideres` não
 * tem data própria (migration 0033), e nem precisaria — as avaliações de líder
 * de uma pessoa nascem todas no mesmo envio. O mês é, portanto, quando a pessoa
 * respondeu.
 *
 * Sem `mes`, o ciclo inteiro: é o que a tela mostrava antes de existir filtro,
 * e continua sendo o que se vê ao abrir o bloco.
 */
export async function liderancaPorLider(
  user: AuthUser,
  mes = '',
): Promise<LiderancaPorLiderResposta> {
  exigirGestao(user)
  exigirMes(mes)

  const ciclo = await cicloAberto()
  if (ciclo == null) throw new FeedbackPdiError(404, 'Não há ciclo de avaliação aberto.')

  const [{ data: respostas, error: e1 }, { data: lideres, error: e2 }] = await Promise.all([
    supabaseAdmin.from('a360_respostas').select('id, created_at').eq('ciclo_id', ciclo.id),
    supabaseAdmin.from('a360_lideres').select('resposta_id, lider_id, notas'),
  ])
  if (e1) throw e1
  if (e2) throw e2

  const mesDaLinha = new Map(
    ((respostas ?? []) as { id: string; created_at: string }[]).map((r) => [
      r.id,
      mesDaResposta(r.created_at),
    ]),
  )

  const doCiclo = (
    (lideres ?? []) as { resposta_id: string; lider_id: string; notas: number[] }[]
  ).filter((l) => mesDaLinha.has(l.resposta_id))

  /*
   * As opções do seletor saem do CICLO INTEIRO, nunca do recorte.
   *
   * Derivadas do que o filtro devolve, escolher setembro deixaria o seletor com
   * uma opção só — e sem caminho de volta para os outros meses a não ser
   * recarregar a página.
   */
  const meses = [...new Set(doCiclo.map((l) => mesDaLinha.get(l.resposta_id) as string))]
    .sort()
    .reverse()

  const noRecorte =
    mes === '' ? doCiclo : doCiclo.filter((l) => mesDaLinha.get(l.resposta_id) === mes)

  /*
   * Uma RESPOSTA é uma PESSOA: `a360_respostas` tem `unique (ciclo_id, user_id)`
   * (0033), então contar respostas distintas é contar gente. Contar as linhas
   * de `a360_lideres` diria outra coisa — quem avaliou três líderes valeria por
   * três pessoas, e o número no cabeçalho passaria do tamanho da empresa.
   */
  const respondentes = new Set(noRecorte.map((l) => l.resposta_id)).size

  const porLider = new Map<string, number[][]>()
  for (const l of noRecorte) {
    const atual = porLider.get(l.lider_id) ?? []
    atual.push(l.notas)
    porLider.set(l.lider_id, atual)
  }
  if (porLider.size === 0) return { lideres: [], meses, respondentes }

  const ids = [...porLider.keys()]
  const { data: perfis, error: e3 } = await supabaseAdmin
    .from('profiles')
    .select('id, nome')
    .in('id', ids)
  if (e3) throw e3
  const nomes = new Map(((perfis ?? []) as { id: string; nome: string | null }[]).map((p) => [p.id, p.nome]))

  const lista = ids
    .map((lider_id) => {
      const notas = porLider.get(lider_id) as number[][]
      // Média da média por pergunta, e não a média das notas soltas: assim uma
      // resposta com pergunta em branco não pesa menos que uma completa.
      const medias = porPergunta(notas, TAMANHOS.lider).filter((n): n is number => n != null)
      return {
        lider_id,
        nome: nomes.get(lider_id) ?? '—',
        respostas: notas.length,
        media: media(medias),
      }
    })
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))

  return { lideres: lista, meses, respondentes }
}

export interface AutoavaliacaoDaPessoa {
  user_id: string
  nome: string
  notas: number[]
  media: number | null
  fortes: string | null
  desenvolver: string | null
}

/**
 * GET /api/feedback-pdi/a360/auto — a autoavaliação de cada respondente.
 *
 * É quem está por trás das barras do "Consolidado do ciclo": a média do time
 * diz que a competência está em 3,4, mas o PDI se faz com a pessoa, e para isso
 * o RH precisa saber de quem veio a nota.
 *
 * Não abre nada novo: a autoavaliação identificada já sai em
 * `relatorioColaborador`, uma pessoa por vez — o que muda aqui é não precisar
 * abrir o relatório de quarenta gente para descobrir quem puxou a média. E o
 * dado é o que a PRÓPRIA pessoa disse de si; nada do que os colegas ou o líder
 * disseram dela entra nesta lista, que continua agregada nas rotas de sempre.
 */
export async function autoavaliacoesDoCiclo(user: AuthUser): Promise<AutoavaliacaoDaPessoa[]> {
  exigirGestao(user)

  const ciclo = await cicloAberto()
  if (ciclo == null) throw new FeedbackPdiError(404, 'Não há ciclo de avaliação aberto.')

  const { data, error } = await supabaseAdmin
    .from('a360_respostas')
    .select('user_id, auto, auto_fortes, auto_desenvolver')
    .eq('ciclo_id', ciclo.id)
  if (error) throw error

  const respostas = (data ?? []) as {
    user_id: string
    auto: number[]
    auto_fortes: string | null
    auto_desenvolver: string | null
  }[]
  if (respostas.length === 0) return []

  const { data: perfis, error: e2 } = await supabaseAdmin
    .from('profiles')
    .select('id, nome')
    .in(
      'id',
      respostas.map((r) => r.user_id),
    )
  if (e2) throw e2
  const nomes = new Map(
    ((perfis ?? []) as { id: string; nome: string | null }[]).map((p) => [p.id, p.nome]),
  )

  return respostas
    .map((r) => ({
      user_id: r.user_id,
      nome: nomes.get(r.user_id) ?? '—',
      notas: r.auto,
      media: media(r.auto.filter((n): n is number => n != null)),
      fortes: r.auto_fortes,
      desenvolver: r.auto_desenvolver,
    }))
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
}

export interface OpiniaoSobreLider {
  respondente_id: string
  nome: string
  notas: number[]
  media: number | null
  manter: string | null
  melhorar: string | null
  comentario: string | null
}

/**
 * GET /api/feedback-pdi/a360/lideres/:liderId/respostas — quem opinou sobre um
 * líder, nome a nome, com as notas e os textos.
 *
 * É a ÚNICA rota da 360 que devolve avaliação identificada, e existe porque
 * quem conduz a conversa de desenvolvimento com o líder é o RH: "a equipe pediu
 * mais clareza de prioridade" só vira plano quando se sabe quem disse e em que
 * contexto. As duas travas que sustentam o contrato com quem respondeu seguem
 * de pé:
 *   - só RH e C-Level passam por aqui (`exigirGestao`);
 *   - o LÍDER AVALIADO continua sem acesso, nem por esta rota nem pelo RLS —
 *     o que chega a ele é o `consolidado`, agregado e com piso de respostas.
 *
 * O piso de MINIMO_PARA_DIVULGAR não se aplica aqui, de propósito: ele existe
 * para impedir que se DEDUZA quem falou a partir de uma média, e neste
 * relatório o nome já vem escrito. Aplicá-lo esconderia justamente o líder com
 * uma ou duas avaliações — o caso em que o RH mais precisa ler o texto.
 */
export async function opinioesSobreLider(
  user: AuthUser,
  liderId: string,
  mes = '',
): Promise<OpiniaoSobreLider[]> {
  exigirGestao(user)
  exigirMes(mes)
  if (!liderId) throw new FeedbackPdiError(400, 'Informe o líder do relatório.')

  const ciclo = await cicloAberto()
  if (ciclo == null) throw new FeedbackPdiError(404, 'Não há ciclo de avaliação aberto.')

  const [{ data: respostas, error: e1 }, { data: linhas, error: e2 }] = await Promise.all([
    supabaseAdmin.from('a360_respostas').select('id, user_id, created_at').eq('ciclo_id', ciclo.id),
    supabaseAdmin
      .from('a360_lideres')
      .select('resposta_id, notas, manter, melhorar, comentario')
      .eq('lider_id', liderId),
  ])
  if (e1) throw e1
  if (e2) throw e2

  // `a360_lideres` não guarda o ciclo — ele vem da resposta-mãe. Sem este mapa,
  // o detalhe somaria os ciclos anteriores e o RH leria tudo como se fosse o
  // ciclo atual. É o mesmo cuidado de `relatorioColaborador`.
  //
  // E é dele que sai o MÊS também: o detalhe tem que obedecer ao mesmo recorte
  // da lista, senão abrir um líder que aparece com duas avaliações em setembro
  // mostraria as sete do ciclo inteiro.
  const donoDaResposta = new Map(
    ((respostas ?? []) as { id: string; user_id: string; created_at: string }[])
      .filter((r) => mes === '' || mesDaResposta(r.created_at) === mes)
      .map((r) => [r.id, r.user_id]),
  )

  const doCiclo = (
    (linhas ?? []) as {
      resposta_id: string
      notas: number[]
      manter: string | null
      melhorar: string | null
      comentario: string | null
    }[]
  ).filter((l) => donoDaResposta.has(l.resposta_id))
  if (doCiclo.length === 0) return []

  const ids = [...new Set(doCiclo.map((l) => donoDaResposta.get(l.resposta_id) as string))]
  const { data: perfis, error: e3 } = await supabaseAdmin
    .from('profiles')
    .select('id, nome')
    .in('id', ids)
  if (e3) throw e3
  const nomes = new Map(
    ((perfis ?? []) as { id: string; nome: string | null }[]).map((p) => [p.id, p.nome]),
  )

  return doCiclo
    .map((l) => {
      const respondenteId = donoDaResposta.get(l.resposta_id) as string
      return {
        respondente_id: respondenteId,
        nome: nomes.get(respondenteId) ?? '—',
        notas: l.notas,
        media: media(l.notas.filter((n): n is number => n != null)),
        manter: l.manter,
        melhorar: l.melhorar,
        comentario: l.comentario,
      }
    })
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
}

export interface RelatorioColaborador {
  user_id: string
  nome: string
  /** Notas da autoavaliação, na ordem das perguntas. */
  auto: number[]
  auto_media: number | null
  auto_fortes: string | null
  auto_desenvolver: string | null
  /** O que os pares disseram — agregado, e só a partir do mínimo. */
  pares: { respostas: number; medias: (number | null)[] | null; media: number | null; liberado: boolean }
}

/** Quem respondeu a 360 neste ciclo — alimenta o seletor do relatório. */
export async function respondentes(
  user: AuthUser,
): Promise<{ user_id: string; nome: string; setor: string | null }[]> {
  exigirGestao(user)

  const ciclo = await cicloAberto()
  if (ciclo == null) throw new FeedbackPdiError(404, 'Não há ciclo de avaliação aberto.')

  const { data, error } = await supabaseAdmin
    .from('a360_respostas')
    .select('user_id')
    .eq('ciclo_id', ciclo.id)
  if (error) throw error

  const ids = ((data ?? []) as { user_id: string }[]).map((r) => r.user_id)
  if (ids.length === 0) return []

  const { data: perfis, error: e2 } = await supabaseAdmin
    .from('profiles')
    .select('id, nome, setor')
    .in('id', ids)
  if (e2) throw e2

  return ((perfis ?? []) as { id: string; nome: string | null; setor: string | null }[])
    .map((p) => ({ user_id: p.id, nome: p.nome ?? '—', setor: p.setor }))
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
}

/**
 * GET /api/feedback-pdi/a360/relatorio?userId= — "Resultados por colaborador".
 *
 * A autoavaliação sai nota a nota: é o que a própria pessoa disse de si, e o
 * RH precisa dela para conduzir o PDI. O que os PARES disseram sai agregado e
 * só a partir do mínimo — mesmo aqui. O RH saber a nota que cada colega deu não
 * ajuda a desenvolver ninguém, e a chance de vazar de volta é o que faz a
 * próxima rodada de avaliação vir toda em 5.
 */
export async function relatorioColaborador(
  user: AuthUser,
  alvoId: string,
): Promise<RelatorioColaborador> {
  exigirGestao(user)
  if (!alvoId) throw new FeedbackPdiError(400, 'Informe o colaborador do relatório.')

  const ciclo = await cicloAberto()
  if (ciclo == null) throw new FeedbackPdiError(404, 'Não há ciclo de avaliação aberto.')

  const { data: resposta, error } = await supabaseAdmin
    .from('a360_respostas')
    .select('id, user_id, auto, auto_fortes, auto_desenvolver')
    .eq('ciclo_id', ciclo.id)
    .eq('user_id', alvoId)
    .maybeSingle()
  if (error) throw error
  if (!resposta) {
    throw new FeedbackPdiError(404, 'Esta pessoa ainda não respondeu a 360 neste ciclo.')
  }
  const r = resposta as {
    id: string
    user_id: string
    auto: number[]
    auto_fortes: string | null
    auto_desenvolver: string | null
  }

  const [{ data: perfil, error: e2 }, { data: pares, error: e3 }, { data: doCiclo, error: e4 }] =
    await Promise.all([
      supabaseAdmin.from('profiles').select('nome').eq('id', alvoId).maybeSingle(),
      supabaseAdmin.from('a360_pares').select('resposta_id, notas').eq('par_id', alvoId),
      supabaseAdmin.from('a360_respostas').select('id').eq('ciclo_id', ciclo.id),
    ])
  if (e2) throw e2
  if (e3) throw e3
  if (e4) throw e4

  // `a360_pares` não guarda o ciclo — ele vem da resposta-mãe. Sem este filtro,
  // a percepção dos pares somaria os ciclos anteriores e a nota só subiria ou
  // desceria por acúmulo, nunca refletindo o ciclo que o RH está lendo.
  const idsDoCiclo = new Set(((doCiclo ?? []) as { id: string }[]).map((x) => x.id))
  const notasDosPares = ((pares ?? []) as { resposta_id: string; notas: number[] }[])
    .filter((p) => idsDoCiclo.has(p.resposta_id))
    .map((p) => p.notas)
  const liberado = notasDosPares.length >= MINIMO_PARA_DIVULGAR
  const mediasPares = liberado ? porPergunta(notasDosPares, TAMANHOS.par) : null

  return {
    user_id: alvoId,
    nome: ((perfil as { nome: string | null } | null)?.nome) ?? '—',
    auto: r.auto,
    auto_media: media(r.auto.filter((n): n is number => n != null)),
    auto_fortes: r.auto_fortes,
    auto_desenvolver: r.auto_desenvolver,
    pares: {
      respostas: notasDosPares.length,
      liberado,
      medias: mediasPares,
      media: mediasPares ? media(mediasPares.filter((n): n is number => n != null)) : null,
    },
  }
}
