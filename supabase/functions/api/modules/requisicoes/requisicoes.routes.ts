import { Hono } from 'hono'
import { requireAuth } from '../../_shared/auth.ts'
import { requireRole } from '../../_shared/requireRole.ts'
import type { AppEnv } from '../../_shared/types.ts'
import {
  postAprovar,
  postEnviar,
  postReprovar,
  postRequisicao,
  putRequisicao,
  postDescartar,
} from './requisicoes.controller.ts'

/**
 * Rotas da Requisição de Pessoal (montado em /api/requisicoes).
 *
 * QUEM ABRE é a liderança — o original diz "abertura formal de vaga pela
 * liderança", e o colaborador não pede a própria vaga.
 *
 * QUEM DECIDE não está aqui: as alçadas são condicionais (RH, CFO, CEO,
 * conforme o tipo e a exceção), e um `requireRole` fixo na rota diria menos do
 * que a verdade. O service confere a alçada DA ETAPA em que a requisição está
 * — e é lá que a regra pode ser lida inteira, num lugar só.
 *
 * As leituras vão direto ao Supabase, escopadas pelo RLS da 0062.
 */
export const requisicoesRoutes = new Hono<AppEnv>()

requisicoesRoutes.use('*', requireAuth)

requisicoesRoutes.post('/', requireRole('lider', 'rh', 'cfo'), postRequisicao)
// Rascunho é para ser terminado depois: dá para reescrever, enviar e
// descartar. Quem pode é o dono, e só enquanto for rascunho — o service cobra.
requisicoesRoutes.put('/:id', putRequisicao)
requisicoesRoutes.post('/:id/descartar', postDescartar)
requisicoesRoutes.post('/:id/enviar', postEnviar)
requisicoesRoutes.post('/:id/aprovar', postAprovar)
requisicoesRoutes.post('/:id/reprovar', postReprovar)
