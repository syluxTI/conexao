import { Hono } from 'hono'
import { requireAuth } from '../../_shared/auth.ts'
import { requireRole } from '../../_shared/requireRole.ts'
import type { AppEnv } from '../../_shared/types.ts'
import {
  deleteAnexo,
  deleteResultado,
  getAnexos,
  getCompilado,
  postAnexo,
  postRespostaPublica,
  postResultado,
} from './testes.controller.ts'
import {
  deleteImportacao,
  deleteSolides,
  getArquivoSolides,
  getCandidatos,
  getImportacoes,
  postAplicar,
  postRelatorioDe,
  postImportacao,
  postRecasar,
  putPessoa,
} from './solides.controller.ts'

/**
 * Rotas do módulo Testes comportamentais (montado em /api/testes).
 * Todas exigem autenticação. O próprio usuário salva o resultado dos testes
 * que responde (upsert por user_id + teste); a exclusão é autorizada no
 * service para o dono do resultado ou para RH/C-Level.
 *
 * O bloco /solides é a importação do Relatório Comportamental (Sólides
 * Profiler), aplicada pelo RH — não é autorrespondido.
 *
 * Sem multer: `lerArquivo` de `_shared/multipart.ts` já lê o multipart.
 */
export const testesRoutes = new Hono<AppEnv>()

testesRoutes.use('*', requireAuth)

testesRoutes.post('/resultado', postResultado)
testesRoutes.delete('/resultado/:id', deleteResultado)

/**
 * O compilado de todo mundo, para todo mundo (decisão de 28/09/2026). Sem
 * requireRole de propósito: o recorte do que sai está em `listarCompilado`.
 */
testesRoutes.get('/compilado', getCompilado)

/**
 * O RH anexa o relatório de um teste feito fora — só o arquivo, sem números
 * (0110). Um arquivo por requisição: várias imagens são vários envios.
 */
testesRoutes.post('/anexos', requireRole('rh'), postAnexo)
testesRoutes.delete('/anexos/:id', requireRole('rh'), deleteAnexo)

// Sem requireRole: dono, líder direto ou RH/C-Level — condicional que o
// middleware não expressa. Fica em `listarAnexos`.
testesRoutes.get('/anexos/:userId', getAnexos)

testesRoutes.get('/solides/candidatos', requireRole('rh'), getCandidatos)
testesRoutes.get('/solides/importacoes', requireRole('rh', 'cfo'), getImportacoes)
testesRoutes.post('/solides/importacoes', requireRole('rh'), postImportacao)
testesRoutes.post('/solides/importacoes/recasar', requireRole('rh'), postRecasar)
testesRoutes.post('/solides/importacoes/aplicar', requireRole('rh'), postAplicar)
testesRoutes.put('/solides/importacoes/:id/pessoa', requireRole('rh'), putPessoa)
testesRoutes.delete('/solides/importacoes/:id', requireRole('rh'), deleteImportacao)

// Sem requireRole: a autorização é "dono OU rh/cfo", condicional que o
// middleware não expressa. Fica revalidada no service, como em excluirResultado.
testesRoutes.get('/solides/:userId/arquivo', getArquivoSolides)

// O envio direto pela aba Feedback & PDI: o dono já está determinado pela tela,
// então não passa pela fila de conferência. Mesma rota do GET acima — ele lê o
// PDF guardado, este o substitui.
testesRoutes.post('/solides/:userId/arquivo', requireRole('rh'), postRelatorioDe)
testesRoutes.delete('/solides/:userId', requireRole('rh'), deleteSolides)

export const testesPublicRoutes = new Hono<AppEnv>()

testesPublicRoutes.post('/testes/:teste/respostas', postRespostaPublica)
