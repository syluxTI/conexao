import { Hono } from 'hono'
import { requireAuth } from '../../_shared/auth.ts'
import { requireRole } from '../../_shared/requireRole.ts'
import type { AppEnv } from '../../_shared/types.ts'
import {
  getAnexoDaMeta,
  patchComentario,
  patchMeta,
  postAnexoDaMeta,
  postFeedback,
  postMeta,
  postPdi,
  postRelatorioMetas,
  putPdi,
} from './feedbackPdi.controller.ts'
import { deleteAta, getTranscricao, postAta } from './atas.controller.ts'
import {
  getAutoavaliacoes,
  getCiclo,
  getConsolidado,
  postCiclo,
  postFecharCiclo,
  postResposta,
  getLideres,
  getOpinioesDoLider,
  getRelatorio,
  getRespondentes,
} from './a360.controller.ts'

/**
 * Rotas do módulo Feedback & PDI (montado em /api/feedback-pdi).
 * Todas exigem autenticação; as escritas exigem papel líder/RH/C-Level — e o
 * service revalida que o líder só registra para os próprios liderados.
 * Exceção: o comentário do colaborador no PDI é editado por QUALQUER
 * autenticado, mas o service exige que seja o dono do plano.
 */
export const feedbackPdiRoutes = new Hono<AppEnv>()

feedbackPdiRoutes.use('*', requireAuth)

feedbackPdiRoutes.post('/feedbacks', requireRole('lider', 'rh', 'cfo'), postFeedback)
feedbackPdiRoutes.post('/pdi', requireRole('lider', 'rh', 'cfo'), postPdi)
feedbackPdiRoutes.put('/pdi/:id', requireRole('lider', 'rh', 'cfo'), putPdi)
feedbackPdiRoutes.patch('/pdi/:id/comentario', patchComentario)
feedbackPdiRoutes.post('/metas', requireRole('lider', 'rh', 'cfo'), postMeta)
feedbackPdiRoutes.patch('/metas/:id', requireRole('lider', 'rh', 'cfo'), patchMeta)

/**
 * O anexo da meta (0086).
 *
 * No lugar do multer, o controller lê o multipart com `lerArquivo` (campo
 * `anexo`); extensões aceitas e limite de 10 MB são validados no service.
 *
 * O GET não passa por `requireRole`: quem baixa é quem LÊ a meta, e o dono dela
 * é um colaborador comum. A autorização está em `anexoDaMetaSignedUrl`.
 */
feedbackPdiRoutes.post('/metas/:id/anexo', requireRole('lider', 'rh', 'cfo'), postAnexoDaMeta)
feedbackPdiRoutes.get('/metas/:id/anexo', getAnexoDaMeta)
// Relatório de metas para a diretoria. POST porque a chamada gasta uma requisição
// paga à API da Anthropic — não é uma leitura que um proxy possa repetir à vontade.
feedbackPdiRoutes.post(
  '/metas/relatorio',
  requireRole('lider', 'rh', 'cfo'),
  postRelatorioMetas,
)

/**
 * Atas de reunião. Quem registra é a liderança e o RH; quem LÊ é definido pelo
 * setor da ata, na policy da 0032 — a listagem vem direto do Supabase.
 *
 * No lugar do multer, o controller lê o multipart com `lerCorpoComArquivo`
 * (campo `transcricao`); formato e limite de 10 MB são validados no service.
 */
feedbackPdiRoutes.post('/atas', requireRole('lider', 'rh', 'cfo'), postAta)
feedbackPdiRoutes.get('/atas/:id/transcricao', getTranscricao)
feedbackPdiRoutes.delete('/atas/:id', requireRole('lider', 'rh', 'cfo'), deleteAta)

/**
 * Avaliação 360. Cada pessoa envia a PRÓPRIA resposta — o `user_id` sai do
 * token, nunca do corpo. O consolidado é agregado no service: o líder avaliado
 * recebe médias com mínimo de respostas, e nunca as notas individuais (as
 * policies da 0033 também não lhe dão acesso a elas).
 */
feedbackPdiRoutes.get('/a360/ciclo', getCiclo)
feedbackPdiRoutes.post('/a360/ciclos', requireRole('rh', 'cfo'), postCiclo)
feedbackPdiRoutes.post('/a360/ciclos/fechar', requireRole('rh', 'cfo'), postFecharCiclo)
feedbackPdiRoutes.post('/a360/respostas', postResposta)
feedbackPdiRoutes.get('/a360/consolidado', getConsolidado)
// Os três relatórios do RH. O papel é revalidado no service, não só aqui.
feedbackPdiRoutes.get('/a360/auto', requireRole('rh', 'cfo'), getAutoavaliacoes)
feedbackPdiRoutes.get('/a360/lideres', requireRole('rh', 'cfo'), getLideres)
// O detalhe identificado do líder: mesma porta do agregado, e nada abaixo de
// RH/C-Level — o service revalida o papel.
feedbackPdiRoutes.get('/a360/lideres/:liderId/respostas', requireRole('rh', 'cfo'), getOpinioesDoLider)
feedbackPdiRoutes.get('/a360/respondentes', requireRole('rh', 'cfo'), getRespondentes)
feedbackPdiRoutes.get('/a360/relatorio', requireRole('rh', 'cfo'), getRelatorio)

