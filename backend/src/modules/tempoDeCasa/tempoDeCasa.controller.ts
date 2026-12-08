import type { NextFunction, Request, Response } from 'express'
import { TempoDeCasaError, listarCronograma } from './tempoDeCasa.service'

function tratar(res: Response, next: NextFunction, err: unknown): void {
  if (err instanceof TempoDeCasaError) {
    res.status(err.status).json({ error: err.message })
    return
  }
  next(err)
}

export async function getCronograma(
  _req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    res.status(200).json(await listarCronograma())
  } catch (err) {
    tratar(res, next, err)
  }
}
