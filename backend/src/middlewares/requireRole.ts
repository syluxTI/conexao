import type { NextFunction, Request, Response } from 'express'
import { rhIrrestrito } from '../lib/rhIrrestrito'
import type { Funcao, Role } from '../types'

/**
 * Autorização por papel. Uso: `router.get('/x', requireAuth, requireRole('rh', 'cfo'), handler)`.
 * Exige que requireAuth tenha rodado antes (req.user populado).
 */
export function requireRole(...allowed: Role[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Não autenticado.' })
      return
    }
    /*
     * RH IRRESTRITO: a concessão entra ANTES da lista de papéis permitidos, e
     * é o que faz uma função só controlar as 169 guardas de rota do portal.
     * Ver `rhIrrestrito` para o que ela não alcança.
     */
    if (rhIrrestrito(req.user)) {
      next()
      return
    }
    if (!allowed.includes(req.user.papel)) {
      res.status(403).json({ error: 'Permissão insuficiente para este recurso.' })
      return
    }
    next()
  }
}

/**
 * Autorização por papel OU função específica. Uso:
 * `router.get('/x', requireAuth, requireAcesso({ papeis: ['rh','cfo'], funcoes: ['financeiro'] }), h)`.
 *
 * Duas listas nomeadas, e não uma lista solta ao lado dos papéis, de propósito.
 * Um `requireRole('rh','cfo','financeiro')` genérico funcionaria hoje só porque
 * nenhuma função se chama como um papel — e deixaria o `check` do banco como
 * único freio. Se algum dia esse check afrouxasse, TODA rota `requireRole('rh')`
 * abriria sozinha, sem uma linha de código mudando. Aqui a concessão por função
 * é visível na tabela de rotas e não tem como acontecer por descuido.
 */
export function requireAcesso(permitido: { papeis?: Role[]; funcoes?: Funcao[] }) {
  const papeis = permitido.papeis ?? []
  const funcoes = permitido.funcoes ?? []
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Não autenticado.' })
      return
    }
    /*
     * RH IRRESTRITO: a concessão entra ANTES da lista de papéis permitidos, e
     * é o que faz uma função só controlar as 169 guardas de rota do portal.
     * Ver `rhIrrestrito` para o que ela não alcança.
     */
    if (rhIrrestrito(req.user)) {
      next()
      return
    }
    const concede =
      papeis.includes(req.user.papel) ||
      (req.user.funcao != null && funcoes.includes(req.user.funcao))
    if (!concede) {
      res.status(403).json({ error: 'Permissão insuficiente para este recurso.' })
      return
    }
    next()
  }
}
