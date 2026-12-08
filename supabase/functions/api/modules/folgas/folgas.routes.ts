import { Hono } from 'hono'
import { requireAuth } from '../../_shared/auth.ts'
import { requireRole } from '../../_shared/requireRole.ts'
import type { AppEnv } from '../../_shared/types.ts'
import {
  deleteAusenciaDoCalendario,
  deleteEventoAgenda,
  deleteOcultarAniversario,
  deleteRetroativo,
  getRecessos,
  getSaldo,
  patchEventoAgenda,
  postAprovar,
  postCancelar,
  postEventoAgenda,
  postOcultarAniversario,
  postRecusar,
  postRetroativo,
  postSolicitacao,
} from './folgas.controller.ts'

/**
 * Rotas do módulo Folgas & recessos (montado em /api/folgas).
 * Todas exigem autenticação; o retroativo exige papel RH. Quem pode aprovar ou
 * recusar é revalidado no service, pela regra de `decisao.ts` — o líder do setor
 * decide, e o RH só quando não há líder ou quando o pedido é de liderança.
 */
export const folgasRoutes = new Hono<AppEnv>()

folgasRoutes.use('*', requireAuth)

folgasRoutes.post('/', postSolicitacao)
folgasRoutes.get('/saldo', getSaldo)
// `/recessos` antes de qualquer `/:id`: registrada depois, o Hono casaria
// "recessos" como um id e a rota nunca seria alcançada.
folgasRoutes.get('/recessos', getRecessos)
// Agenda do mapa do time: só o RH edita. Vem ANTES de qualquer `/:id` — o
// roteador casaria "agenda" como id e estas rotas nunca seriam alcançadas.
folgasRoutes.post('/agenda', requireRole('rh'), postEventoAgenda)
folgasRoutes.patch('/agenda/:id', requireRole('rh'), patchEventoAgenda)
folgasRoutes.delete('/agenda/:id', requireRole('rh'), deleteEventoAgenda)
// Os outros dois chips do dia. Mesma razão de vir aqui: `ausencia` e
// `aniversario` seriam lidos como id pelas rotas de `/:id` registradas abaixo.
folgasRoutes.delete('/ausencia/:id', requireRole('rh'), deleteAusenciaDoCalendario)
folgasRoutes.post('/aniversario/:id/ocultar', requireRole('rh'), postOcultarAniversario)
folgasRoutes.delete('/aniversario/:id/ocultar', requireRole('rh'), deleteOcultarAniversario)
folgasRoutes.post('/retroativo', requireRole('rh'), postRetroativo)
folgasRoutes.delete('/retroativo/:id', requireRole('rh'), deleteRetroativo)
folgasRoutes.post('/:id/aprovar', postAprovar)
folgasRoutes.post('/:id/recusar', postRecusar)
folgasRoutes.post('/:id/cancelar', postCancelar)
