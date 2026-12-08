import { respostaErro } from '../../_shared/errors.ts'
import { lerJson } from '../../_shared/multipart.ts'
import type { AppContext, AuthUser } from '../../_shared/types.ts'
import {
  FolgasError,
  type NovaAusencia,
  aprovar,
  calcularSaldo,
  cancelar,
  criarRetroativo,
  criarSolicitacao,
  recusar,
  removerRetroativo,
  retirarDoCalendario,
  vencimentosRecesso,
} from './folgas.service.ts'
import {
  atualizarEvento,
  criarEvento,
  mostrarAniversario,
  ocultarAniversario,
  removerEvento,
} from './agenda.service.ts'

/**
 * Controller do módulo Folgas & recessos: traduz HTTP ⇄ domínio.
 * Valida a FORMA do input; a regra de negócio e a autorização ficam no service.
 */

/** c.get('user') garantido pelo requireAuth. */
function usuario(c: AppContext): AuthUser {
  return c.get('user')
}

/** Param :id da rota. */
function idParam(c: AppContext): string {
  return c.req.param('id') ?? ''
}

/** Erros de domínio viram `{ error }` com o status certo; o resto vai ao app.onError. */
function tratar(c: AppContext, err: unknown): Response {
  if (err instanceof FolgasError) return respostaErro(c, err)
  throw err
}

function extrairAusencia(body: Record<string, unknown>): NovaAusencia {
  return {
    tipo: body.tipo as NovaAusencia['tipo'],
    data_inicio: typeof body.data_inicio === 'string' ? body.data_inicio : '',
    data_fim: typeof body.data_fim === 'string' ? body.data_fim : '',
    periodo: (body.periodo as NovaAusencia['periodo']) ?? null,
    motivo: typeof body.motivo === 'string' && body.motivo.trim() !== '' ? body.motivo.trim() : null,
  }
}

/** POST /api/folgas */
export async function postSolicitacao(c: AppContext): Promise<Response> {
  try {
    const ausencia = await criarSolicitacao(usuario(c), extrairAusencia(await lerJson(c)))
    return c.json({ ausencia }, 201)
  } catch (err) {
    return tratar(c, err)
  }
}

/** POST /api/folgas/:id/aprovar */
export async function postAprovar(c: AppContext): Promise<Response> {
  try {
    const ausencia = await aprovar(usuario(c), idParam(c))
    return c.json({ ausencia }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** POST /api/folgas/:id/recusar */
export async function postRecusar(c: AppContext): Promise<Response> {
  try {
    const body = await lerJson(c)
    const justificativa =
      typeof body.justificativa === 'string' ? body.justificativa.trim() : ''
    if (!justificativa) {
      return c.json({ error: 'Informe a justificativa da recusa.' }, 400)
    }
    const ausencia = await recusar(usuario(c), idParam(c), justificativa)
    return c.json({ ausencia }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** POST /api/folgas/:id/cancelar */
export async function postCancelar(c: AppContext): Promise<Response> {
  try {
    const ausencia = await cancelar(usuario(c), idParam(c))
    return c.json({ ausencia }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** POST /api/folgas/retroativo (RH/C-Level) */
export async function postRetroativo(c: AppContext): Promise<Response> {
  try {
    // Aceita `user_id` (uma pessoa) ou `user_ids` (o "Todos os colaboradores"
    // do original). O formato antigo continua valendo: a rota já existia.
    const body = await lerJson(c)
    const lista = Array.isArray(body.user_ids)
      ? (body.user_ids as unknown[]).filter((v): v is string => typeof v === 'string')
      : typeof body.user_id === 'string'
        ? [body.user_id]
        : []
    if (lista.length === 0) {
      return c.json({ error: 'Informe o user_id do colaborador da ausência retroativa.' }, 400)
    }
    const ausencias = await criarRetroativo(usuario(c), lista, extrairAusencia(body))
    // `ausencia` no singular segue no corpo para não quebrar quem já consumia.
    return c.json({ ausencias, ausencia: ausencias[0] }, 201)
  } catch (err) {
    return tratar(c, err)
  }
}

/** DELETE /api/folgas/retroativo/:id */
export async function deleteRetroativo(c: AppContext): Promise<Response> {
  try {
    await removerRetroativo(idParam(c))
    // `{ ok: true }` e não 204: o `apiFetch` do frontend faz `res.json()` em
    // toda resposta de sucesso, e um corpo vazio o faz estourar
    // "Unexpected end of JSON input" DEPOIS de a exclusão já ter acontecido —
    // a linha some do banco e a tela acusa erro. Todas as outras rotas do
    // projeto devolvem JSON; esta acompanha.
    return c.json({ ok: true })
  } catch (err) {
    return tratar(c, err)
  }
}

/** GET /api/folgas/recessos */
export async function getRecessos(c: AppContext): Promise<Response> {
  try {
    return c.json({ recessos: await vencimentosRecesso(usuario(c)) })
  } catch (err) {
    return tratar(c, err)
  }
}

/** GET /api/folgas/saldo?userId= */
export async function getSaldo(c: AppContext): Promise<Response> {
  try {
    const user = usuario(c)
    const userId = c.req.query('userId')
    const alvoId = typeof userId === 'string' && userId !== '' ? userId : user.id
    const saldo = await calcularSaldo(user, alvoId)
    return c.json(saldo, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/* ─────────────────────── Agenda do mapa do time (RH) ───────────────────── */

/** POST /api/folgas/agenda (RH) — cria um evento do calendário. */
export async function postEventoAgenda(c: AppContext): Promise<Response> {
  try {
    const evento = await criarEvento(usuario(c), (await lerJson(c)) as Record<string, unknown>)
    return c.json({ evento }, 201)
  } catch (err) {
    return tratar(c, err)
  }
}

/** DELETE /api/folgas/agenda/:id (RH) — remove um evento do calendário. */
export async function deleteEventoAgenda(c: AppContext): Promise<Response> {
  try {
    return c.json(await removerEvento(idParam(c)), 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** PATCH /api/folgas/agenda/:id (RH) — edita um evento do calendário. */
export async function patchEventoAgenda(c: AppContext): Promise<Response> {
  try {
    const evento = await atualizarEvento(idParam(c), (await lerJson(c)) as Record<string, unknown>)
    return c.json({ evento }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/* ────────────── Os outros dois chips do dia, no mapa do time ───────────── */

/**
 * DELETE /api/folgas/ausencia/:id (RH) — tira uma ausência do mapa.
 *
 * Devolve o `modo` que o service escolheu ('removida' ou 'cancelada'): a tela
 * precisa dele para dizer o que aconteceu de verdade com a linha, porque o
 * desfecho depende da origem da ausência e não do que o RH clicou.
 */
export async function deleteAusenciaDoCalendario(c: AppContext): Promise<Response> {
  try {
    return c.json(await retirarDoCalendario(idParam(c)), 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** POST /api/folgas/aniversario/:id/ocultar (RH) — tira um aniversário do mapa. */
export async function postOcultarAniversario(c: AppContext): Promise<Response> {
  try {
    return c.json(await ocultarAniversario(usuario(c), idParam(c)), 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** DELETE /api/folgas/aniversario/:id/ocultar (RH) — devolve o aniversário ao mapa. */
export async function deleteOcultarAniversario(c: AppContext): Promise<Response> {
  try {
    return c.json(await mostrarAniversario(idParam(c)), 200)
  } catch (err) {
    return tratar(c, err)
  }
}
