import { Hono } from 'hono'
import { requireAuth } from '../../_shared/auth.ts'
import { requireRole } from '../../_shared/requireRole.ts'
import type { AppEnv } from '../../_shared/types.ts'
import {
  deletePlano,
  getAgregado,
  postCiclo,
  postPlano,
  postResponder,
  putCiclo,
  putPlano,
} from './nr1.controller.ts'

/**
 * Rotas do módulo NR-1 · Saúde & riscos psicossociais (montado em /api/nr1).
 *
 * No POST /responder o requireAuth é APENAS porteiro: garante que quem envia
 * é funcionário e ainda não respondeu o ciclo, mas a resposta é gravada SEM
 * identidade — o anonimato é arquitetural (ver nr1.service). Agregados são
 * restritos a líder/RH/C-Level (e só saem do banco com k-anonimato, n >= 5);
 * ciclos e plano de ação são geridos pelo RH.
 */
export const nr1Routes = new Hono<AppEnv>()

nr1Routes.use('*', requireAuth)

nr1Routes.post('/responder', postResponder)
nr1Routes.get('/agregado', requireRole('rh', 'cfo', 'lider'), getAgregado)

nr1Routes.post('/ciclos', requireRole('rh'), postCiclo)
nr1Routes.put('/ciclos/:id', requireRole('rh'), putCiclo)

nr1Routes.post('/plano', requireRole('rh'), postPlano)
nr1Routes.put('/plano/:id', requireRole('rh'), putPlano)
nr1Routes.delete('/plano/:id', requireRole('rh'), deletePlano)
