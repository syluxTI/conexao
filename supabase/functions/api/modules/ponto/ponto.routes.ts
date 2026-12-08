import { Hono } from 'hono'
import { requireAuth } from '../../_shared/auth.ts'
import { requireRole } from '../../_shared/requireRole.ts'
import type { AppEnv } from '../../_shared/types.ts'
import {
  getAjustes,
  getClts,
  getEspelho,
  getMeuPonto,
  postAjuste,
  postBater,
  postCancelarAjuste,
  postDecidirAjuste,
  putConfig,
  putRegistro,
  putTipoContrato,
} from './ponto.controller.ts'

/**
 * Rotas do módulo Ponto eletrônico (montado em /api/ponto).
 * Todas exigem autenticação. A lista de CLTs é de RH/C-Level; tipo de
 * contrato e jornada são escritas exclusivas do RH. `PUT /registros` edita a
 * folha antiga de quatro colunas (0016) e não tem mais uso na tela: desde a
 * 0115 a correção do RH é um ajuste, que guarda a batida original.
 */
export const pontoRoutes = new Hono<AppEnv>()

pontoRoutes.use('*', requireAuth)

pontoRoutes.get('/clts', requireRole('rh', 'cfo'), getClts)
pontoRoutes.put('/tipo-contrato', requireRole('rh'), putTipoContrato)
pontoRoutes.put('/config', requireRole('rh'), putConfig)
pontoRoutes.put('/registros', requireRole('rh'), putRegistro)

/*
 * O PONTO DO PRÓPRIO COLABORADOR (0115). Sem requireRole: ser CLT é dado da
 * ficha, não papel, e quem confere é o service. O espelho e a lista de pedidos
 * respondem a cada um com o seu; RH e C-Level leem os de todos. Lançar ajuste
 * no ponto de outra pessoa é do RH, conferido no service.
 */
pontoRoutes.get('/meu', getMeuPonto)
pontoRoutes.post('/bater', postBater)
pontoRoutes.get('/espelho', getEspelho)
pontoRoutes.get('/ajustes', getAjustes)
pontoRoutes.post('/ajustes', postAjuste)
pontoRoutes.post('/ajustes/:id/cancelar', postCancelarAjuste)
// Decidir é do RH — o C-Level lê os pedidos, mas não aprova.
pontoRoutes.post('/ajustes/:id/decidir', requireRole('rh'), postDecidirAjuste)
