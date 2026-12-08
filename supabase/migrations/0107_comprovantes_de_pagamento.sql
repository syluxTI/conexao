-- ============================================================================
-- 0107_comprovantes_de_pagamento.sql — o pagamento aprovado passa a guardar o
-- COMPROVANTE DE QUE SAIU.
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- O PEDIDO:
--   A mesa do CFO autoriza o pagamento; quem o executa é o Financeiro, no
--   banco, fora do portal. Até aqui o portal registrava a AUTORIZAÇÃO e nada
--   sobre a EXECUÇÃO — o recibo do PIX, o comprovante da transferência, o
--   extrato — e esses arquivos circulavam por WhatsApp e e-mail, ou seja fora
--   da trilha que a §15 exige. A aba nova "Comprovantes de pagamento" lista o
--   que a mesa aprovou e deixa anexar o comprovante em cada linha.
--
-- POR QUE UMA COLUNA NOVA, E NÃO A `comprovantes` DA 0104:
--   Os dois arquivos provam coisas OPOSTAS e são de mãos opostas. O da 0104 é
--   a DESPESA: a nota do Uber que o líder anexa ao PEDIR, e é ele que a mesa lê
--   para decidir. Este é o PAGAMENTO: o recibo que o Financeiro anexa DEPOIS de
--   decidido, e que ninguém usa para decidir nada. Na mesma lista, o botão
--   "Baixar 3 arquivos" da aba de Reembolsos passaria a baixar o comprovante do
--   PIX junto com os recibos da despesa — e o líder que anexou dois veria três.
--   Misturar os dois também apagaria a única pergunta que esta aba existe para
--   responder: "este pagamento já saiu?" se lê de `comprovantes_pagamento`
--   estar vazia ou não, e com uma lista só a resposta seria indistinguível.
--
-- POR QUE JSONB, E NÃO TABELA FILHA: o mesmo argumento da 0104, que vale
--   inteiro. O anexo não tem vida própria — não se decide, não se audita e não
--   se lê sozinho. Em coluna, o RLS da LINHA já o protege de graça; em tabela
--   filha, uma policy nova teria de repetir o que a da 0056 já diz, e duas
--   réguas para a mesma pergunta divergem na primeira mudança.
--
-- A FORMA DE CADA ITEM: {"path": "<key no bucket>", "nome": "<nome original>"}
--   A MESMA da 0104, de propósito: é o mesmo bucket privado `comprovantes`
--   (0057), a mesma signed URL de 5 minutos e o mesmo `AnexoComprovante` no
--   código. `path` nunca é URL (§6 da ARCHITECTURE); `nome` existe porque a key
--   é sanitizada e tem UUID na frente. O que separa um do outro no bucket é o
--   prefixo da key — `pagamentos/…`, escrito pelo service.
--
-- O ANEXO NÃO MUDA O STATUS, e isto não é omissão. Comprovar é registrar que o
--   dinheiro saiu, não decidir: quem leva a linha a 'recebida' e a 'paga'
--   continua sendo a mesa, pelas rotas de sempre. Se o anexo carimbasse status,
--   o Financeiro ganharia por esta aba uma transição que o `alterarStatus`
--   concede a outras mãos — e sem passar por ele.
--
-- QUEM ANEXA E QUEM LÊ: o RH e a função `financeiro`. A escrita é do backend
--   (service_role), como todas as outras desta tabela, e a barreira real é o
--   `requireAcesso` das duas rotas novas — `POST /:id/comprovante-pagamento` e
--   `GET /:id/comprovante-pagamento`. RLS NÃO MUDA: a policy de select da 0056
--   é por LINHA, e a coluna nova entra nela sozinha. Quem já lia a linha passa
--   a ler o JSON dela; o ARQUIVO, não — o bucket é privado e sem policy, e a
--   signed URL sai de uma rota que confere papel e função.
--
-- ORDEM DE DEPLOY: o job de funções depende deste (deploy-supabase.yml). Banco
-- novo + função velha funciona (a coluna nasce com default e ninguém a escreve
-- ainda); função nova + banco velho NÃO — o update do comprovante citaria uma
-- coluna que não existe e o Postgres recusaria a escrita inteira.
-- ============================================================================

-- 1) A lista de comprovantes do PAGAMENTO -----------------------------------------
alter table public.solicitacoes_financeiras
  add column if not exists comprovantes_pagamento jsonb not null default '[]'::jsonb;

-- Array, sempre — nem objeto, nem null. Pelo mesmo motivo da 0104: o código lê
-- `.length` e itera, e um objeto solto ali viraria erro de runtime no lugar
-- mais escondido possível (a signed URL de um anexo), e não na escrita que o
-- criou.
alter table public.solicitacoes_financeiras
  drop constraint if exists solicitacoes_comprovantes_pagamento_array;

alter table public.solicitacoes_financeiras
  add constraint solicitacoes_comprovantes_pagamento_array
  check (jsonb_typeof(comprovantes_pagamento) = 'array');

comment on column public.solicitacoes_financeiras.comprovantes_pagamento is
  'O comprovante de que o pagamento SAIU — anexado pelo RH e pelo Financeiro na aba "Comprovantes de pagamento", DEPOIS da aprovação da mesa. Forma: [{"path": "<key do bucket privado comprovantes, sob pagamentos/>", "nome": "<nome original>"}]. `path` NÃO é URL (§6 da ARCHITECTURE): o backend assina por 5 min. NÃO confundir com `comprovantes` (0104), que é a DESPESA que o líder anexa ao pedir e que a mesa lê para decidir.';

-- 2) A trilha ganha a ação do comprovante -------------------------------------------
-- 'comprovada' é a sétima ação do vocabulário. Registrar importa porque o anexo
-- é a única escrita desta tabela que NÃO muda status: sem o evento, não haveria
-- no banco vestígio de quem anexou o recibo de um pagamento, nem quando — e é
-- exatamente o dado que uma auditoria de pagamento procura primeiro.
alter table public.solicitacoes_eventos
  drop constraint if exists solicitacoes_eventos_acao_check;
alter table public.solicitacoes_eventos
  add constraint solicitacoes_eventos_acao_check
  check (acao in ('criada', 'aceita', 'aprovada_cro', 'aprovada', 'reprovada',
                  'recebida', 'paga', 'reaberta', 'excluida', 'comprovada'));

-- ============================================================================
-- FIM 0107.
-- ============================================================================
