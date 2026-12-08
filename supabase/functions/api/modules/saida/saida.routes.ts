import { Hono } from 'hono'
import { requireAuth } from '../../_shared/auth.ts'
import { requireAcesso, requireRole } from '../../_shared/requireRole.ts'
import type { AppEnv } from '../../_shared/types.ts'
import {
  deleteModelo,
  getModelo,
  getSaida,
  patchItem,
  postAbrir,
  postItem,
  postModelo,
  putModelo,
} from './saida.controller.ts'

/**
 * Rotas do módulo Saída · offboarding (montado em /api/saida).
 *
 * QUEM ESCREVE É SÓ O RH, em todas as rotas. Conduzir um desligamento é
 * trabalho de gestão de pessoas, e a assimetria é a mesma que já vale em
 * `cadastro.routes.ts`: o C-Level LÊ tudo e não opera a ficha de ninguém.
 *
 * O FINANCEIRO E O CFO LEEM, e só. Quem assina o distrato precisa saber se
 * sobrou equipamento na mão de quem saiu — é o mesmo conjunto que enxerga
 * `rescisoes_pagas` (0072) e que a policy da 0079 libera.
 *
 * As leituras do frontend não passam por aqui: ele vai direto ao Supabase e o
 * RLS da 0079 escopa. O GET desta tabela existe para quem consome a API fora
 * da tela — e responde exatamente o que a policy responderia.
 */
export const saidaRoutes = new Hono<AppEnv>()

saidaRoutes.use('*', requireAuth)

const deLeitura = requireAcesso({
  papeis: ['rh', 'cfo'],
  funcoes: ['financeiro', 'aprovador_financeiro'],
})

/*
 * O MODELO é da gestão de pessoas, e o financeiro fica de fora da leitura dele:
 * o que interessa a quem paga é o checklist DE UMA SAÍDA, não a lista em
 * branco. É a mesma régua da policy da 0079.
 */
saidaRoutes.get('/modelo', requireRole('rh', 'cfo'), getModelo)
saidaRoutes.post('/modelo', requireRole('rh'), postModelo)
saidaRoutes.put('/modelo/:id', requireRole('rh'), putModelo)
// DELETE desativa (`ativo = false`). O verbo fica porque é o que a operação
// significa para quem chama; ver `desativarItemModelo`.
saidaRoutes.delete('/modelo/:id', requireRole('rh'), deleteModelo)

/*
 * ⚠️ ESTE GET VEM DEPOIS DO `/modelo`, e a ordem é o que separa os dois: os
 * dois casam um único segmento, e no Express a primeira rota registrada vence.
 * Invertido, `GET /api/saida/modelo` viraria "a saída da pessoa cujo id é
 * 'modelo'" — 200 com uma lista vazia, sem erro nenhum para denunciar.
 */
saidaRoutes.get('/:userId', deLeitura, getSaida)
saidaRoutes.post('/:userId/abrir', requireRole('rh'), postAbrir)
saidaRoutes.post('/:userId/itens', requireRole('rh'), postItem)

saidaRoutes.patch('/itens/:id', requireRole('rh'), patchItem)
