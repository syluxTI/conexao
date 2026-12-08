import { Router } from 'express'
import { requireAuth } from '../../middlewares/auth'
import { requireRole } from '../../middlewares/requireRole'
import { getCronograma } from './tempoDeCasa.controller'

export const tempoDeCasaRoutes = Router()

tempoDeCasaRoutes.get('/cronograma', requireAuth, requireRole('rh'), getCronograma)
