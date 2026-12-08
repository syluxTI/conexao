import { Router } from 'express'
import { requireAuth, requireAuthSaidaPendente } from '../../middlewares/auth'
import { requireRole } from '../../middlewares/requireRole'
import {
  deletePesquisa,
  deleteResposta,
  getColaboradores,
  getFotoDoRanking,
  getResultados,
  getRespostas,
  postConvites,
  postPesquisa,
  postResponder,
  putPesquisa,
} from './pesquisas.controller'
import {
  deleteConviteSaida,
  getEntrevista,
  getFormularioSaida,
  getMinhaSaida,
  getSaidaPublica,
  postConviteSaida,
  postEncerrarMinhaSaida,
  postEncerrarSaida,
  postResponderMinhaSaida,
  postResponderSaida,
  putAnotacoes,
} from './saida.controller'

/**
 * Rotas do módulo Pesquisas (montado em /api/pesquisas).
 * Todas exigem autenticação; criar/editar/excluir e ler resultado exigem papel
 * RH. Responder é aberto a qualquer autenticado —
 * o service revalida público-alvo, expiração e resposta única.
 */
export const pesquisasRoutes = Router()

pesquisasRoutes.use(requireAuth)

pesquisasRoutes.post('/', requireRole('rh'), postPesquisa)
pesquisasRoutes.put('/:id', requireRole('rh'), putPesquisa)
pesquisasRoutes.delete('/:id', requireRole('rh'), deletePesquisa)
pesquisasRoutes.post('/:id/responder', postResponder)
pesquisasRoutes.get('/:id/resultados', requireRole('rh'), getResultados)
// As respostas uma a uma e a exclusão de uma delas: só o RH.
pesquisasRoutes.get('/:id/respostas', requireRole('rh'), getRespostas)
pesquisasRoutes.delete('/:id/respostas/:respostaId', requireRole('rh'), deleteResposta)
// A lista da pergunta "Colaboradores" (0142): qualquer autenticado que responde a pesquisa.
pesquisasRoutes.get('/:id/colaboradores', getColaboradores)
pesquisasRoutes.get('/ranking/:id/foto', getFotoDoRanking)

/*
 * O LINK DO FORMULÁRIO, mandado por e-mail a quem está no quadro.
 *
 * SÓ O RH, como tudo que escreve neste módulo: disparar trinta e-mails em nome
 * da empresa é ato de RH.
 *
 * ⚠️ `'/:id/convites'` NÃO disputa com `'/:id/convites-saida'` logo abaixo: os
 * dois segundos segmentos são literais e diferentes. O que não pode acontecer é
 * alguém trocar um deles por um parâmetro — aí o primeiro registrado engoliria
 * o outro, e o convite da pesquisa cairia no gerador de link de desligamento.
 */
pesquisasRoutes.post('/:id/convites', requireRole('rh'), postConvites)

/*
 * O LINK DE SAÍDA — gerar e cancelar são do RH, e só. Gerar um link aqui é o
 * primeiro passo de um DESLIGAMENTO, não de uma pesquisa: por isso nem o
 * C-Level entra, como já não entra em `/desligar`.
 *
 * `convites-saida/:conviteId` não disputa com o `delete('/:id')` acima porque
 * são dois segmentos contra um. Escrever `/:id/convites-saida` no lugar, sim,
 * cairia na armadilha de ordem descrita em `saida.routes.ts`.
 */
pesquisasRoutes.post('/:id/convites-saida', requireRole('rh'), postConviteSaida)
pesquisasRoutes.delete('/convites-saida/:conviteId', requireRole('rh'), deleteConviteSaida)

/*
 * A ENTREVISTA RESPONDIDA E AS ANOTAÇÕES DO RH (0113). Ler e anotar são do RH,
 * que conduz o desligamento.
 */
pesquisasRoutes.get('/convites-saida/:conviteId/entrevista', requireRole('rh'), getEntrevista)
pesquisasRoutes.put('/convites-saida/:conviteId/anotacoes', requireRole('rh'), putAnotacoes)

/**
 * Rotas do formulário de saída (montado em /api/saida-form).
 *
 * Exigem LOGIN, mas nenhum papel: quem responde é quem está de saída, e o
 * service confere que o usuário logado é o dono do token. Fora do router de
 * pesquisas porque o recurso é o LINK, não a pesquisa — e porque `/:token`
 * aqui não pode disputar espaço com o `/:id` de lá.
 *
 * `requireAuthSaidaPendente`, e não `requireAuth`: são as ÚNICAS rotas que
 * quem foi desligado com a pesquisa em aberto consegue chamar (0117). Para
 * todo mundo mais, é o `requireAuth` de sempre.
 *
 * ⚠️ `/minha` VEM ANTES DE `/:token`: os dois casam um segmento, e no Express a
 * primeira rota registrada vence. Invertido, "minha" viraria um token que não
 * existe — 404 "link inválido" para quem está só tentando responder.
 */
export const saidaFormRoutes = Router()

saidaFormRoutes.use(requireAuthSaidaPendente)

saidaFormRoutes.get('/minha', getMinhaSaida)
saidaFormRoutes.post('/minha/responder', postResponderMinhaSaida)
saidaFormRoutes.post('/minha/encerrar', postEncerrarMinhaSaida)

saidaFormRoutes.get('/:token', getFormularioSaida)
saidaFormRoutes.post('/:token/responder', postResponderSaida)
saidaFormRoutes.post('/:token/encerrar', postEncerrarSaida)

/**
 * A única rota PÚBLICA do link (montada em /api/public).
 *
 * Devolve primeiro nome e nome do formulário — o suficiente para a tela de
 * login dizer de quem é o link, e nada além. As perguntas só saem depois do
 * login, em `/api/saida-form/:token`.
 */
export const saidaFormPublicRoutes = Router()

saidaFormPublicRoutes.get('/saida/:token', getSaidaPublica)
