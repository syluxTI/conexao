import { Hono } from 'hono'
import { requireAuth } from '../../_shared/auth.ts'
import { requireRole } from '../../_shared/requireRole.ts'
import type { AppEnv } from '../../_shared/types.ts'
import { getCronograma } from './tempoDeCasa.controller.ts'

export const tempoDeCasaRoutes = new Hono<AppEnv>()

tempoDeCasaRoutes.get('/cronograma', requireAuth, requireRole('rh'), getCronograma)
