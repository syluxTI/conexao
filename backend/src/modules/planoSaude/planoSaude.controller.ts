import type { NextFunction, Request, Response } from 'express'
import type { AuthUser } from '../../types'
import {
  PlanoSaudeError,
  definirStatusAdesao,
  removerAdesao,
  salvarAdesao,
} from './planoSaude.service'

/**
 * Controller do módulo Plano de saúde: traduz HTTP ⇄ domínio.
 * Valida a FORMA do input; a regra de negócio fica no service.
 */

/** req.user garantido pelo requireAuth — helper para o TypeScript. */
function usuario(req: Request): AuthUser {
  return req.user as AuthUser
}

/** Param :id da rota (o Express tipa como string | string[]). */
function idParam(req: Request): string {
  const { id } = req.params
  return Array.isArray(id) ? id[0] : id
}

/** Erros de domínio viram `{ error }` com o status certo; o resto vai ao errorHandler. */
function tratar(res: Response, next: NextFunction, err: unknown): void {
  if (err instanceof PlanoSaudeError) {
    res.status(err.status).json({ error: err.message })
    return
  }
  next(err)
}

/**
 * POST /api/plano-saude/adesao — o PRÓPRIO colaborador envia/atualiza a adesão.
 * O user_id do body é IGNORADO: o dono é sempre req.user.id.
 */
export async function postAdesao(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const body = req.body ?? {}
    const resultado = await salvarAdesao(usuario(req), {
      email: body.email,
      nascimento: body.nascimento,
      celular: body.celular,
      vinculo: body.vinculo,
      vinculo_outro: body.vinculo_outro,
      abertura_cnpj: body.abertura_cnpj,
      cnpj: body.cnpj,
      estado_civil: body.estado_civil,
      produto: body.produto,
      produto_outro: body.produto_outro,
      confirmado: body.confirmado,
      dependentes: body.dependentes,
    })
    res.status(200).json(resultado)
  } catch (err) {
    tratar(res, next, err)
  }
}

/** PUT /api/plano-saude/adesao/:id/status (RH/C-Level) */
export async function putStatus(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const adesao = await definirStatusAdesao(usuario(req), idParam(req), req.body ?? {})
    res.status(200).json({ adesao })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** DELETE /api/plano-saude/adesao/:id — dono OU RH/C-Level. */
export async function deleteAdesao(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    await removerAdesao(usuario(req), idParam(req))
    res.status(200).json({ ok: true })
  } catch (err) {
    tratar(res, next, err)
  }
}
