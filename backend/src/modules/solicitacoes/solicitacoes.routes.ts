import { Router } from 'express'
import multer from 'multer'
import { requireAuth } from '../../middlewares/auth'
import { requireAcesso, requireRole } from '../../middlewares/requireRole'
import {
  deleteSolicitacao,
  getComprovante,
  getComprovantePagamento,
  patchStatus,
  postComprovantePagamento,
  postAceitarCompra,
  postAprovar,
  postAprovarCro,
  postComissao,
  postCompra,
  patchDiaria,
  postDiaria,
  postDistrato,
  patchNotaFiscal,
  postNotaFiscal,
  postPremiacao,
  postRecebida,
  postReembolso,
  postReprovar,
  postReprovarCro,
  postReprovarCompra,
} from './solicitacoes.controller'

/**
 * Rotas do módulo Solicitações financeiras (montado em /api/solicitacoes).
 *
 * As leituras não estão aqui: o frontend vai direto ao Supabase e o RLS da 0056
 * escopa quem vê o quê (solicitante, beneficiário, líder do setor, RH/C-Level e
 * as duas funções específicas).
 *
 * DECIDIR É DA FUNÇÃO CFO — e da função Financeiro, que tem os mesmos acessos
 * dela (0101). Nem o RH nem o C-Level entram nas duas rotas de decisão — a §9
 * do pedido diz que toda solicitação passa pelo CFO, e `requireAcesso({ funcoes: [...] })`
 * deixa isso legível na tabela de rotas em vez de escondido num `if` do service.
 */
export const solicitacoesRoutes = Router()

solicitacoesRoutes.use(requireAuth)

/**
 * Quem ABRE solicitação é a liderança — nos três tipos. O colaborador não pede
 * o próprio reembolso nem lança a própria diária: quem responde pela despesa é
 * quem autorizou o gasto. O service ainda revalida que o líder só alcança os
 * próprios liderados.
 */
const daLideranca = requireRole('lider', 'rh', 'cfo')

/*
 * PREMIAÇÃO TEM GUARDA PRÓPRIA, e não `daLideranca`.
 *
 * O acesso do CFO (`aprovador_financeiro`) alcança Destaques do mês, e a aba de
 * Premiações de lá é quem chama esta rota. Mas ele NÃO entra em `daLideranca`:
 * reembolso e diária continuam fora do alcance dele, porque quem assina a
 * aprovação não abre a solicitação que vai assinar. Premiação é a exceção
 * pedida, e fica visível aqui em vez de diluída na constante compartilhada.
 *
 * O Financeiro entra junto: tem os mesmos acessos do CFO (0101).
 */
solicitacoesRoutes.post(
  '/premiacoes',
  requireAcesso({
    papeis: ['lider', 'rh', 'cfo'],
    funcoes: ['aprovador_financeiro', 'financeiro'],
  }),
  postPremiacao,
)

/*
 * O multer (memória) roda SÓ nesta rota, para receber os comprovantes — mesmo
 * arranjo do upload de foto e de anexo em Cadastro.
 *
 * `.array`, e não `.single`: o reembolso aceita QUANTOS anexos o líder tiver
 * (0104). Sem `maxCount`, porque o número de recibos de uma despesa não é
 * nosso para arbitrar — o teto que protege a função é o `fileSize`, que vale
 * por arquivo e é o mesmo 10 MB de sempre.
 */
const uploadComprovante = multer({ limits: { fileSize: 10 * 1024 * 1024 } }).array('comprovante')
solicitacoesRoutes.post('/reembolsos', daLideranca, uploadComprovante, postReembolso)

solicitacoesRoutes.post('/diarias', daLideranca, postDiaria)

/*
 * O DISTRATO É SÓ DO RH — nem `daLideranca`, nem o C-Level.
 *
 * Quem conduz um desligamento é a gestão de pessoas, e é a mesma guarda que
 * `POST /prestadores/:id/desligar` já usa em `cadastro.routes.ts`: o líder não
 * desliga ninguém, logo não acerta as contas de quem saiu. O C-Level fica de
 * fora pelo outro lado — ele APROVA na mesa lá embaixo, e quem assina não abre
 * a solicitação que vai assinar (a mesma regra que fez a premiação precisar de
 * uma guarda própria, algumas linhas acima).
 */
solicitacoesRoutes.post('/distratos', requireRole('rh'), postDistrato)

/*
 * A NOTA FISCAL É A EXCEÇÃO: não é `daLideranca`.
 *
 * Todo prestador emite a própria nota, então a rota é de qualquer autenticado
 * — e o service grava `beneficiario_id` a partir do TOKEN, nunca do corpo.
 * É o que impede alguém de emitir nota em nome de outra pessoa num formulário
 * cujo campo "nome" é o do próprio usuário.
 */
const uploadNota = multer({ limits: { fileSize: 10 * 1024 * 1024 } }).single('nota')
solicitacoesRoutes.post('/notas-fiscais', uploadNota, postNotaFiscal)

/*
 * EDITAR A NOTA também é de qualquer autenticado na rota: quem pode editar QUAL
 * nota depende dela — o próprio prestador enquanto não está paga; quem opera a
 * tabela de notas (`operaNotaFiscal`) sempre —, e saber isso exige buscá-la. Fica em
 * `editarNotaFiscal`. O arquivo é opcional: sem ele, a nota mantém o que tem.
 */
solicitacoesRoutes.patch('/notas-fiscais/:id', uploadNota, patchNotaFiscal)

// Sem requireRole: quem pode ver o comprovante é decidido no service, com as
// mesmas cinco regras da policy de leitura — inclusive o próprio beneficiário,
// que não cabe em nenhuma lista de papéis.
solicitacoesRoutes.get('/:id/comprovante', getComprovante)

/*
 * O COMPROVANTE DO PAGAMENTO (0107) — a aba "Comprovantes de pagamento".
 *
 * OUTRO ARQUIVO, OUTRA MÃO, OUTRA PORTA. A rota acima entrega o comprovante da
 * DESPESA — a nota que o líder anexou ao pedir — e o service dela libera cinco
 * papéis, o beneficiário incluído. Estas duas são do recibo de que o dinheiro
 * SAIU, e quem entra são os acessos que decidem ou operam pagamento, mais o RH
 * (ver `doComprovanteDePagamento`).
 *
 * O `requireAcesso` daqui é a barreira da porta; o `exigirAcessoAoPagamento` do
 * service repete a régua, e a repetição é deliberada — o que ela protege é a
 * leitura do ARQUIVO, que não pode depender de as duas rotas estarem decoradas
 * certo.
 *
 * O CFO E O C-LEVEL ENTRARAM DEPOIS, por pedido próprio, nos DOIS VERBOS.
 *
 * O recorte original deixava os dois de fora, com o argumento de que quem
 * ASSINA o pagamento não é quem guarda o recibo dele — a mesa decide, o
 * Financeiro paga e arquiva, e o RH acompanha. A separação continua real; ela
 * é que deixou de ser o recorte pedido.
 *
 * "CFO" são os dois nomes que este módulo usa, e entraram os dois: a função
 * `aprovador_financeiro` e o papel `cfo`. Quem segue fora é o CRO, o líder e o
 * colaborador — e o beneficiário, que lê a nota da PRÓPRIA despesa pela rota
 * acima mas não o recibo bancário com que a empresa pagou: ali aparece a conta
 * de quem pagou, que não é assunto de quem recebeu.
 */
const doComprovanteDePagamento = requireAcesso({
  papeis: ['rh', 'cfo'],
  funcoes: ['financeiro', 'aprovador_financeiro'],
})

solicitacoesRoutes.get(
  '/:id/comprovante-pagamento',
  doComprovanteDePagamento,
  getComprovantePagamento,
)

/*
 * O multer roda SÓ nesta rota do grupo, e no plural pelo mesmo motivo do
 * reembolso: um pagamento pode sair em parcelas, e cada uma tem recibo. Sem
 * `maxCount` — o teto que protege a função é o `fileSize`, por arquivo, o mesmo
 * 10 MB de sempre.
 */
const uploadComprovanteDePagamento = multer({
  limits: { fileSize: 10 * 1024 * 1024 },
}).array('comprovante')

solicitacoesRoutes.post(
  '/:id/comprovante-pagamento',
  doComprovanteDePagamento,
  uploadComprovanteDePagamento,
  postComprovantePagamento,
)

/*
 * A COMISSÃO (0108) é de quem OPERA A FOLHA: RH, C-Level e as duas funções do
 * financeiro. É a mesma lista que lê a folha e as rescisões.
 *
 * NÃO é de qualquer autenticado, ao contrário da compra e da nota fiscal: ali a
 * pessoa pede algo PARA SI e o servidor grava o beneficiário a partir do token.
 * Aqui se lança o valor de OUTRA pessoa, e um campo `beneficiario_id` aberto a
 * todo mundo seria a porta para alguém se lançar uma comissão. Quem pode
 * escolher o beneficiário é quem já responde pela folha — e `autorizarPessoa`
 * ainda revalida o alcance de quem pede.
 *
 * APROVAR é outra porta: o `PATCH /:id/status` lá embaixo, que o `alterarStatus`
 * recorta por tipo. Lançar e aprovar não são a mesma mão — `recusarAutoDecisao`
 * barra quem decide a solicitação que ele mesmo abriu.
 */
const daFolha = requireAcesso({
  papeis: ['rh', 'cfo'],
  funcoes: ['financeiro', 'aprovador_financeiro'],
})
solicitacoesRoutes.post('/comissoes', daFolha, postComissao)

/*
 * A SOLICITAÇÃO DE COMPRA (0092) é de QUALQUER autenticado, como a nota
 * fiscal: todo funcionário cria, e o service grava solicitante e beneficiário a
 * partir do TOKEN — nunca do corpo.
 *
 * O MULTER ENTROU AQUI NA 0122: a modalidade "pagamento anexado" manda a NOTA
 * FISCAL da compra já paga — hoje até CINCO, porque compra paga sai em mais de
 * uma nota (o produto numa, o frete na outra). Opcional, porque o pedido de
 * compra de sempre não tem anexo nenhum, e o teto de tamanho é o mesmo 10 MB de
 * todos os uploads do portal.
 *
 * `.array` SEM `maxCount`, e quem conta é o service (`validarNotasDaCompra`).
 * Com `maxCount`, o sexto arquivo vira um `MulterError` LIMIT_UNEXPECTED_FILE
 * que este app não traduz — a pessoa receberia um 500 sem frase em vez do 400
 * que diz quantos arquivos cabem. O limite é o mesmo; o que muda é quem o conta
 * e, portanto, o que a tela mostra quando ele estoura.
 */
const uploadNotaDaCompra = multer({ limits: { fileSize: 10 * 1024 * 1024 } }).array('nota')
solicitacoesRoutes.post('/compras', uploadNotaDaCompra, postCompra)

/*
 * A DECISÃO DA COMPRA é do FINANCEIRO E DO CFO (0122) — "Compramos" e
 * "Recusamos".
 *
 * ERA SÓ A FUNÇÃO `financeiro`, quando a triagem era uma etapa antes da mesa: o
 * Financeiro dizia "faz sentido" e o CFO autorizava a despesa. Alargou com o
 * pedido que juntou as duas etapas numa só — se quem decide inclui o CFO, a
 * segunda etapa mandaria o pedido da mesa do CFO para a mesa do CFO.
 *
 * "CFO" são os dois nomes que este módulo usa, e entram os dois: a função
 * `aprovador_financeiro` e o papel `cfo`. É a mesma lista de
 * `doComprovanteDePagamento`, menos o RH — quem cuida de pessoas não decide a
 * compra de uma cadeira.
 *
 * O que continua valendo é que ninguém decide o próprio pedido
 * (`recusarAutoDecisao`): quem confere também pede compra.
 */
const daTriagem = requireAcesso({
  papeis: ['cfo'],
  funcoes: ['financeiro', 'aprovador_financeiro'],
})
solicitacoesRoutes.post('/compras/:id/aceitar', daTriagem, postAceitarCompra)
solicitacoesRoutes.post('/compras/:id/reprovar', daTriagem, postReprovarCompra)

// A MESA: o CFO e o Financeiro, que tem os mesmos acessos dele (0101).
const daMesa = requireAcesso({ funcoes: ['aprovador_financeiro', 'financeiro'] })
solicitacoesRoutes.post('/:id/aprovar', daMesa, postAprovar)
solicitacoesRoutes.post('/:id/reprovar', daMesa, postReprovar)

// A ETAPA DO CRO (0099): só a função CRO aprova ou reprova a diária de evento
// antes da mesa. O CFO não entra aqui — a etapa dele é a mesa, logo acima.
const soOCro = requireAcesso({ funcoes: ['aprovador_cro'] })
solicitacoesRoutes.post('/:id/aprovar-cro', soOCro, postAprovarCro)
solicitacoesRoutes.post('/:id/reprovar-cro', soOCro, postReprovarCro)

/*
 * A ENTREGA É DO FINANCEIRO, não do RH.
 *
 * O CFO não confere — marcar a entrega continua fora do alcance dele. Quem
 * confere passou a ser quem opera o pagamento, porque é ele que vê o dinheiro
 * sair e sabe que o prêmio chegou. O RH deixa de marcar. Desde a 0101 o
 * Financeiro também assina, então para ele autorizar e dar por entregue deixam
 * de ser mãos separadas — foi o pedido.
 */
solicitacoesRoutes.post(
  '/:id/recebida',
  requireAcesso({ funcoes: ['financeiro'] }),
  postRecebida,
)

/*
 * MUDAR STATUS E EXCLUIR: os três que operam pagamento.
 *
 * A guarda aqui é a UNIÃO das duas funções MAIS o papel C-Level, porque as
 * transições não têm o mesmo dono: assinar é do CFO, do Financeiro (0101) e do
 * C-Level, conferir a entrega é só do Financeiro, e devolver para a fila é dos
 * três. Quem separa um do
 * outro é `alterarStatus`, no service, e é lá que está a barreira — esta linha
 * só impede que qualquer outro papel chegue perto dela.
 *
 * O RH E O CRO ENTRARAM — pedido explícito, e é a quebra da assimetria que este
 * módulo mantinha (o RH cuidava de pessoas, não de pagamento; o CRO era só a
 * primeira etapa da diária de evento). Com os dois, esta porta passou a ser de
 * todo acesso financeiro do portal.
 *
 * NO STATUS os dois alcançam só a NOTA FISCAL: `alterarStatus` confere o tipo,
 * e essa checagem tem de ficar no service porque a rota não sabe de que tipo é
 * a solicitação sem buscá-la.
 *
 * NA EXCLUSÃO alcançam TODOS os tipos, por decisão explícita — a exclusão é
 * lógica e a trilha é imutável. Ver `operaNotaFiscal` e `excluirSolicitacao`.
 *
 * Ver `requireAcesso` — a concessão por função é visível aqui em vez de
 * escondida num `if` do service.
 */
const dePagamento = requireAcesso({
  papeis: ['cfo', 'rh'],
  funcoes: ['aprovador_financeiro', 'financeiro', 'aprovador_cro'],
})

/*
 * O MESMO TRABALHO DAS ROTAS ACIMA, por um caminho só — é por aqui que as
 * tabelas de Diárias e de Notas fiscais mudam o status pela célula.
 *
 * ESTA PORTA É MAIS LARGA QUE A `dePagamento`, e tem um motivo só: o RH e o CRO
 * mandam no status da DIÁRIA (ver `mandaNoStatusDaDiaria`, no service). Não é
 * acesso a pagamento — nos outros tipos os dois continuam levando 403, e é o
 * `alterarStatus` que decide isso. A rota não pode ser a barreira aqui porque
 * ela não sabe de que TIPO é a solicitação; saber exige buscá-la, que é o que o
 * service faz na primeira linha.
 *
 * O DELETE abaixo está na `dePagamento`, que agora admite o RH e o CRO, sem
 * recorte de tipo — pelo motivo acima.
 */
const doStatus = requireAcesso({
  papeis: ['cfo', 'rh'],
  funcoes: ['aprovador_financeiro', 'financeiro', 'aprovador_cro'],
})

solicitacoesRoutes.patch('/:id/status', doStatus, patchStatus)

/*
 * EDITAR A DIÁRIA (13/10/2026) — a coluna "Ação" da tabela de Diárias.
 *
 * A MESMA GUARDA DO STATUS, e não uma nova: é a mesma tabela e a mesma mão. O
 * pedido nomeou "financeiro, CFO, CRO e RH"; o C-Level entra porque assina com
 * o CFO e já muda o status DESTA linha pelo chip ao lado — corrigir o status e
 * não corrigir a data seria uma porta mais larga que a outra sem razão.
 *
 * A rota não sabe o TIPO sem buscar a linha, então quem recusa a edição de uma
 * premiação por este caminho é `editarDiaria`, no service, como em todas as
 * outras rotas deste módulo.
 */
solicitacoesRoutes.patch('/diarias/:id', doStatus, patchDiaria)

/*
 * A EXCLUSÃO É LÓGICA — a rota apaga da tela, não do banco.
 *
 * `solicitacoes_eventos` tem cascade daqui e uma trigger que recusa DELETE
 * inclusive do service_role (§15). Um DELETE físico não teria como funcionar
 * sem derrubar a imutabilidade de todas as solicitações; o verbo continua
 * sendo DELETE porque é o que a operação SIGNIFICA para quem chama, e o service
 * carimba `excluida_em`. Ver `excluirSolicitacao` e a migration 0077.
 */
solicitacoesRoutes.delete('/:id', dePagamento, deleteSolicitacao)
