import { Hono } from 'hono'
import { requireAuth } from '../../_shared/auth.ts'
import { requireAcesso, requireRole } from '../../_shared/requireRole.ts'
import type { AppEnv } from '../../_shared/types.ts'
import {
  getFolha,
  getMinhaNf,
  postAdiantamento,
  postAprovarEtapa,
  postRetroceder,
  postFechar,
  postReabrir,
  getRescisoes,
  patchStatusDoAdiantamento,
  patchStatusDaRescisao,
  postAprovarRescisao,
  postReprovarRescisao,
  postPagarRescisao,
  postRecusar,
  putAjustes,
  postDesconsiderar,
  deleteDesconsiderar,
  putDesconto,
} from './financeiro.controller.ts'

/**
 * Rotas do módulo Financeiro (montado em /api/financeiro).
 * Todas exigem autenticação. Qualquer autenticado solicita adiantamento para
 * SI; as decisões (agendar/recusar) são do RH e do CFO, e a edição da folha
 * é do RH; a folha
 * computada pode ser lida por RH e C-Level. As leituras de adiantamentos vão
 * direto ao Supabase, escopadas pelo RLS (dono + RH).
 */
export const financeiroRoutes = new Hono<AppEnv>()

financeiroRoutes.use('*', requireAuth)

financeiroRoutes.post('/adiantamentos', postAdiantamento)

/*
 * AS TRÊS ETAPAS (0127) — e por que a guarda de ROTA é uma só, permissiva.
 *
 * O adiantamento passa pelo CRO, pelo CFO e pelo Financeiro, nessa ordem, e
 * cada etapa é de UM deles. Essa separação NÃO pode morar aqui: a 0101 deu à
 * função `financeiro` todos os acessos do CFO, e
 * `financeiro-com-acesso-do-cfo.test.ts` guarda isso como propriedade — toda
 * guarda que lista `aprovador_financeiro` tem de listar `financeiro` junto. Uma
 * guarda por etapa romperia uma regra que vale no portal inteiro.
 *
 * Então a rota diz quem PARTICIPA da fila, e o `podeDecidirEtapa` do service
 * diz de quem é cada etapa. A barreira fina fica a um lugar só de distância do
 * dado, que é onde ela tem de estar.
 *
 * O papel `rh` está na lista porque ele RETROCEDE (e porque `rhIrrestrito` o
 * admitiria de qualquer forma); decidir etapa ele não decide — quem recusa
 * isso é o service.
 *
 * `aprovador_cro` SAIU DA LISTA em 28/10/2026 (0129): o CRO lê a fila e não
 * tem ação nenhuma nela. A guarda de rota é a primeira porta que ele encontra.
 */
const naFilaDoAdiantamento = requireAcesso({
  papeis: ['rh'],
  funcoes: ['aprovador_financeiro', 'financeiro'],
})

financeiroRoutes.post('/adiantamentos/:id/aprovar', naFilaDoAdiantamento, postAprovarEtapa)
// `/agendar` é APELIDO de `/aprovar`: o frontend e a edge function sobem
// separados, e entre os dois deploys a tela antiga ainda chama o nome velho.
financeiroRoutes.post('/adiantamentos/:id/agendar', naFilaDoAdiantamento, postAprovarEtapa)
financeiroRoutes.post('/adiantamentos/:id/recusar', naFilaDoAdiantamento, postRecusar)
/*
 * ⚠️ `/retroceder` NÃO TEM MAIS BOTÃO NA TELA (26/10/2026), e continua aqui de
 * propósito. O "Retroceder" saiu da tabela com a coluna "Ação"; a capacidade
 * não foi revogada, só perdeu a porta — o mesmo arranjo de
 * `/rescisoes/:id/pagar`. Tirar a rota seria mudança de API que ninguém pediu,
 * e `podeRetroceder` tem teste em cima.
 */
financeiroRoutes.post('/adiantamentos/:id/retroceder', naFilaDoAdiantamento, postRetroceder)

/*
 * A REPROVADA QUE VOLTA A SER APROVADA — e SÓ PELO FINANCEIRO (28/10/2026).
 *
 * Uma guarda mais estreita que a da fila, e não o `naFilaDoAdiantamento`: esta
 * não é uma decisão de etapa. O CFO decide a etapa dele e para onde ela acaba;
 * voltar atrás numa reprovação é capacidade da função `financeiro`, que é quem
 * reprovou. Até a 0129 era do RH, nos dois sentidos — o pedido novo diz
 * "somente pelo perfil financeiro".
 *
 * Ela NÃO lista `aprovador_financeiro`, então não convoca a propriedade de
 * `financeiro-com-acesso-do-cfo.test.ts` — que exige `financeiro` junto de toda
 * guarda que liste o CFO. O papel `rh` está na lista porque `rhIrrestrito` o
 * admitiria de qualquer forma.
 *
 * "Reprovada POR ELE" é do SERVICE, não desta linha: é lá que o carimbo do CFO
 * diz se a reprovação aconteceu depois da assinatura de cima. Guarda de rota
 * não sabe em que etapa a linha estava.
 */
financeiroRoutes.patch(
  '/adiantamentos/:id/status',
  requireAcesso({ papeis: ['rh'], funcoes: ['financeiro'] }),
  patchStatusDoAdiantamento,
)

// A folha é LIDA pela função específica; ajustar, fechar e reabrir continuam
// `requireRole('rh')` — é este contraste que faz o financeiro ser somente
// leitura na folha, no servidor, e não só na tela.
financeiroRoutes.get(
  '/folha',
  requireAcesso({ papeis: ['rh', 'cfo'], funcoes: ['financeiro'] }),
  getFolha,
)
/*
 * Sem papel, como a rota da nota fiscal em Solicitações: todo prestador emite
 * NF, e o service devolve SÓ o líquido de quem pergunta, e SÓ depois de a
 * folha fechar. A folha inteira continua atrás do requireAcesso acima.
 */
financeiroRoutes.get('/minha-nf', getMinhaNf)

financeiroRoutes.put('/folha/ajustes', requireRole('rh'), putAjustes)
// Desconsiderar o desconto de um adiantamento na folha (0138) — edição da folha, então do RH.
financeiroRoutes.post('/folha/adiantamentos/:id/desconsiderar', requireRole('rh'), postDesconsiderar)
financeiroRoutes.delete('/folha/adiantamentos/:id/desconsiderar', requireRole('rh'), deleteDesconsiderar)
// Editar o valor descontado (0139).
financeiroRoutes.put('/folha/adiantamentos/:id/desconto', requireRole('rh'), putDesconto)
financeiroRoutes.post('/folha/fechar', requireRole('rh'), postFechar)
financeiroRoutes.post('/folha/reabrir', requireRole('rh'), postReabrir)

/*
 * RESCISÕES — a ordem de pagamento de quem saiu.
 *
 * Quem LÊ são os quatro que respondem pelo custo da saída: RH, C-Level e as
 * duas funções do financeiro. É mais gente do que a `/folha` alcança, porque
 * ali o CFO fica de fora de propósito (a folha não é assunto dele) e aqui é.
 *
 * Quem DÁ BAIXA é o Financeiro, e só ele. Mesmo argumento que move o "Marcar
 * recebida": quem executa o pagamento é quem vê o dinheiro sair e sabe que
 * saiu. O valor congelado é o que o servidor calcula, nunca o do corpo.
 *
 * ⚠️ `/rescisoes/:id/pagar` NÃO TEM MAIS TELA QUE A CHAME. O botão "Marcar
 * paga" saiu junto com a coluna "Ação" da tabela de Rescisões, pelo mesmo
 * argumento que tirou a "Ação" do Histórico de decisões: ela misturava ler a
 * conta com mexer nela, e era a única coluna que mudava de largura conforme
 * quem olhava. A rota e o `pagarRescisao` do service ficam — a capacidade não
 * foi revogada, só perdeu a porta —, e `rescisoes_pagas` continua sendo lida
 * para mostrar o chip "Pago" de quem já teve baixa. A capacidade de pagar
 * VOLTOU em 30/10/2026, mas por outra porta: a última etapa de `/aprovar`, no
 * menu da célula de STATUS — esta rota legada segue sem tela.
 */
financeiroRoutes.get(
  '/rescisoes',
  requireAcesso({ papeis: ['rh', 'cfo'], funcoes: ['financeiro', 'aprovador_financeiro'] }),
  getRescisoes,
)
financeiroRoutes.post(
  '/rescisoes/:id/pagar',
  requireAcesso({ funcoes: ['financeiro'] }),
  postPagarRescisao,
)
/*
 * AS ETAPAS DA RESCISÃO (30/10/2026) — as mesmas do adiantamento, e a guarda
 * de ROTA é uma só, permissiva, pelo mesmo motivo de `naFilaDoAdiantamento`:
 * a 0101 deu à função `financeiro` todos os acessos do CFO, e
 * `financeiro-com-acesso-do-cfo.test.ts` exige `financeiro` junto de toda
 * guarda que liste `aprovador_financeiro`. Então a rota diz quem PARTICIPA, e
 * o `podeDecidirEtapa` do service diz de quem é cada etapa: "Aguardando CFO" é
 * da função `aprovador_financeiro`, "Pagar" é da função `financeiro`.
 *
 * A lista continua a dos QUATRO que leem a aba (RH, C-Level e as duas funções
 * do financeiro), como já era: o papel `rh` atravessa pelo `rhIrrestrito`, e o
 * papel `cfo` (o C-Level inteiro) chega ao service e leva o 403 da etapa — a
 * tela não lhe oferece o botão, e a rota não precisa saber de etapa.
 *
 * O QUE *NÃO* MUDOU: a BAIXA antiga (`/pagar`) continua sendo só da função
 * `financeiro` e sem tela. Reprovar nasce decidido (ver `reprovarRescisao`).
 */
const decideRescisao = requireAcesso({
  papeis: ['rh', 'cfo'],
  funcoes: ['financeiro', 'aprovador_financeiro'],
})
financeiroRoutes.post('/rescisoes/:id/aprovar', decideRescisao, postAprovarRescisao)
financeiroRoutes.post('/rescisoes/:id/reprovar', decideRescisao, postReprovarRescisao)
/*
 * O FIM QUE SÓ O FINANCEIRO ALTERNA — o espelho de `/adiantamentos/:id/status`,
 * com a mesma guarda estreita e pelos mesmos motivos: não é decisão de etapa,
 * é a correção de "Pago" ⇄ "Reprovado" por quem vê o dinheiro sair. Não lista
 * `aprovador_financeiro`, então não convoca a propriedade do teste acima; o
 * papel `rh` está na lista porque `rhIrrestrito` o admitiria de qualquer
 * forma. "Reprovada POR ELE" é do service: é o carimbo do CFO na trilha do
 * distrato que diz se a reprovação veio depois da assinatura de cima.
 */
financeiroRoutes.patch(
  '/rescisoes/:id/status',
  requireAcesso({ papeis: ['rh'], funcoes: ['financeiro'] }),
  patchStatusDaRescisao,
)
