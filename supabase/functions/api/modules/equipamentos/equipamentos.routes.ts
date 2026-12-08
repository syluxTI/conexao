import { Hono } from 'hono'
import { requireAuth } from '../../_shared/auth.ts'
import { requireAcesso } from '../../_shared/requireRole.ts'
import type { AppEnv } from '../../_shared/types.ts'
import {
  deleteEquipamento,
  getEquipamentos,
  getTermo,
  patchEquipamento,
  postEquipamento,
  postTermo,
} from './equipamentos.controller.ts'

/**
 * Rotas do Controle de equipamentos (montado em /api/equipamentos).
 *
 * RH, C-LEVEL E A FUNÇÃO FINANCEIRO, nas leituras E nas escritas — foi o
 * pedido: os três registram entrega e devolução. A policy de leitura da 0109
 * é o mesmo conjunto. A função CFO (`aprovador_financeiro`) fica de fora.
 *
 * O termo chega por multipart nas duas rotas de POST; formato e limite de
 * 10 MB são validados no service (`validarTermo`).
 */
export const equipamentosRoutes = new Hono<AppEnv>()

equipamentosRoutes.use('*', requireAuth)

const doControle = requireAcesso({ papeis: ['rh', 'cfo'], funcoes: ['financeiro'] })

equipamentosRoutes.get('/', doControle, getEquipamentos)
equipamentosRoutes.post('/', doControle, postEquipamento)
equipamentosRoutes.patch('/:id', doControle, patchEquipamento)
equipamentosRoutes.post('/:id/termo', doControle, postTermo)
equipamentosRoutes.get('/:id/termo', doControle, getTermo)
equipamentosRoutes.delete('/:id', doControle, deleteEquipamento)
