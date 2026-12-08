import { Hono } from 'hono'
import { requireAuth, requireAuthPrimeiroAcesso } from '../../_shared/auth.ts'
import type { AppEnv } from '../../_shared/types.ts'
import { getFoto, postFoto, postPrimeiraSenha, postSenha } from './conta.controller.ts'

/**
 * Rotas do módulo Conta (montado em /api/conta).
 * Exige autenticação e NÃO tem restrição de papel: toda pessoa com login
 * administra a própria conta. Não há `:id` em rota nenhuma — o usuário sai
 * sempre do token, então não existe forma de mexer na conta de outra pessoa.
 */
export const contaRoutes = new Hono<AppEnv>()

// O middleware é por rota, e não um `use('*')` global: o global rodaria antes de
// tudo e bloquearia justamente a rota que tira a pessoa do gate.
contaRoutes.post('/primeira-senha', requireAuthPrimeiroAcesso, postPrimeiraSenha)
contaRoutes.post('/senha', requireAuth, postSenha)

// A foto sobe por multipart; quem lê o corpo é o controller, com
// `lerCorpoComArquivo` (não há multer aqui). Formato e limite são conferidos
// no service, pelas mesmas regras do Express.
contaRoutes.get('/foto', requireAuth, getFoto)
contaRoutes.post('/foto', requireAuth, postFoto)
