import { Router } from 'express'
import multer from 'multer'
import { requireAuth } from '../../middlewares/auth'
import { requireAcesso } from '../../middlewares/requireRole'
import {
  deleteEquipamento,
  getEquipamentos,
  getTermo,
  patchEquipamento,
  postEquipamento,
  postTermo,
} from './equipamentos.controller'
import { TERMO_MAX } from './equipamentos.regras'

/**
 * Rotas do Controle de equipamentos (montado em /api/equipamentos).
 *
 * RH, C-LEVEL E A FUNÇÃO FINANCEIRO, nas leituras E nas escritas — foi o
 * pedido: os três registram entrega e devolução. A policy de leitura da 0109
 * é o mesmo conjunto. A função CFO (`aprovador_financeiro`) fica de fora.
 *
 * O multer (memória) roda só nas duas rotas que recebem o termo, com o mesmo
 * teto de 10 MB das regras.
 */
export const equipamentosRoutes = Router()

equipamentosRoutes.use(requireAuth)

const doControle = requireAcesso({ papeis: ['rh', 'cfo'], funcoes: ['financeiro'] })
const uploadTermo = multer({ limits: { fileSize: TERMO_MAX } }).single('termo')

equipamentosRoutes.get('/', doControle, getEquipamentos)
equipamentosRoutes.post('/', doControle, uploadTermo, postEquipamento)
equipamentosRoutes.patch('/:id', doControle, patchEquipamento)
equipamentosRoutes.post('/:id/termo', doControle, uploadTermo, postTermo)
equipamentosRoutes.get('/:id/termo', doControle, getTermo)
equipamentosRoutes.delete('/:id', doControle, deleteEquipamento)
