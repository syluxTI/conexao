import { Router } from 'express'
import { requireAuth } from '../../middlewares/auth'
import { requireRole } from '../../middlewares/requireRole'
import { getRelatorio } from './people.controller'

/**
 * Rotas do módulo People Analytics (montado em /api/people).
 *
 * A leitura passa pelo backend, e não direto pelo Supabase, porque o relatório
 * é da empresa inteira e as fontes são escopadas por RLS — quem não é RH leria
 * um recorte e receberia números errados sem perceber. Aqui a leitura é
 * service_role.
 *
 * Acesso restrito a RH e C-Level, como no original (`data-roles="rh,cfo"`). O
 * líder acompanha o próprio time pelos módulos dele — Folgas, Feedback & PDI,
 * Destaques —, não por um relatório da empresa inteira.
 *
 * Saem daqui os agregados e, nos gráficos que contam gente, a lista de nomes de
 * cada fatia — o tooltip da tela. Só nome: nenhum id, e-mail ou dado de ficha.
 * Ver `relatorioPeople` para o recorte por papel.
 */
export const peopleRoutes = Router()

peopleRoutes.use(requireAuth)

peopleRoutes.get('/relatorio', requireRole('rh', 'cfo'), getRelatorio)
