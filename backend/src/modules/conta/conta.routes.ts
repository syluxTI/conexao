import { Router } from 'express'
import multer from 'multer'
import { requireAuth, requireAuthPrimeiroAcesso } from '../../middlewares/auth'
import { FOTO_MAX } from '../../lib/fotoPerfil'
import { getFoto, postFoto, postPrimeiraSenha, postSenha } from './conta.controller'

/**
 * Rotas do módulo Conta (montado em /api/conta).
 * Exige autenticação e NÃO tem restrição de papel: toda pessoa com login
 * administra a própria conta. Não há `:id` em rota nenhuma — o usuário sai
 * sempre do token, então não existe forma de mexer na conta de outra pessoa.
 */
export const contaRoutes = Router()

// O middleware é por rota, e não um `.use()` global: o global rodaria antes de
// tudo e bloquearia justamente a rota que tira a pessoa do gate.
contaRoutes.post('/primeira-senha', requireAuthPrimeiroAcesso, postPrimeiraSenha)
contaRoutes.post('/senha', requireAuth, postSenha)

/**
 * Multer em memória, só na rota da foto — o corpo das outras é JSON. O limite
 * aqui é o mesmo de `FOTO_MAX`, para o arquivo grande morrer no upload e não
 * depois de já estar todo na memória do servidor.
 */
const uploadFoto = multer({ limits: { fileSize: FOTO_MAX } }).single('foto')

contaRoutes.get('/foto', requireAuth, getFoto)
contaRoutes.post('/foto', requireAuth, uploadFoto, postFoto)
