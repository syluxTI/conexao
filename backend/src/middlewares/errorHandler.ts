import type { NextFunction, Request, Response } from 'express'

/**
 * Handler central de erros. Loga o erro completo no servidor e devolve
 * uma mensagem genérica ao cliente — nunca vaze stack trace ou detalhes
 * internos em um portal com dados sigilosos.
 */
export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction): void {
  console.error(`[erro] ${req.method} ${req.originalUrl}:`, err)
  if (res.headersSent) return
  res.status(500).json({ error: 'Erro interno do servidor.' })
}

/** 404 padrão para rotas não mapeadas. */
export function notFoundHandler(_req: Request, res: Response): void {
  res.status(404).json({ error: 'Rota não encontrada.' })
}
