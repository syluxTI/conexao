-- ============================================================================
-- 0092_solicitacao_de_compra.sql — o sexto tipo: a SOLICITAÇÃO DE COMPRA.
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- O PEDIDO:
--   Qualquer funcionário pede uma compra — o item e a quantidade. O Financeiro
--   faz a TRIAGEM: aceita, e o pedido segue para a mesa de Aprovações (a do
--   CFO, a mesma dos outros tipos); ou reprova, com justificativa.
--
-- POR QUE NA MESMA TABELA:
--   A 0056 fez `solicitacoes_financeiras` justamente para não ter uma tabela,
--   um relógio de 48h e uma trilha de auditoria por tipo. A compra termina na
--   mesma mesa, com o mesmo histórico imutável — é o sexto tipo, não um módulo
--   paralelo.
--
-- O QUE A COMPRA TEM DE DIFERENTE: UMA ETAPA ANTES DA MESA.
--   Os outros cinco nascem em 'aguardando_aprovacao', direto na fila do CFO. A
--   compra nasce em 'aguardando_financeiro' (status novo), e só vai para a fila
--   quando o Financeiro aceita. Por isso:
--     aceita_por / aceita_em → quem fez a triagem e quando. É também o que diz,
--                              numa compra REPROVADA, se ela chegou à mesa do
--                              CFO (reprovada lá) ou parou na triagem (aceita_em
--                              NULL). A aba Aprovações mostra só as primeiras;
--     evento 'aceita'        → a passagem da triagem para a mesa, na trilha.
--   Reprovar na triagem usa `decidido_por`/`decidido_em`/`justificativa_decisao`,
--   como toda reprovação: é a decisão final do pedido, e quem pediu lê o motivo
--   no mesmo lugar de sempre.
--
-- OS CAMPOS:
--   observacao  → a DESCRIÇÃO DO ITEM. É o slot de texto corrido da 0056
--                 ("como o valor foi gasto", no reembolso); aqui é o que se quer
--                 comprar, e a aba Aprovações já o mostra na coluna de motivo;
--   quantidade  → coluna nova, inteiro positivo;
--   solicitante = beneficiário → quem pede é a pessoa. O backend grava os dois a
--                 partir do TOKEN, como na nota fiscal, e o check abaixo garante;
--   valor       → NULL. O pedido não traz preço (não foi pedido), e NULL já é o
--                 "não se mede assim" da 0056 — não é zero.
--
-- NÃO ENTRA NA FOLHA: `TIPOS_DE_FOLHA` do service é uma lista explícita
-- (reembolso e diária). Compra é despesa da empresa, não pagamento à pessoa.
--
-- RLS NÃO MUDA: a policy da 0056 já dá a quem pediu (`solicitante_id`), ao
-- líder dele (`is_gestor(beneficiario_id)`), ao RH/C-Level e às duas funções.
-- Escrita só pelo backend (service_role), sem policy de insert/update/delete.
--
-- ORDEM DE DEPLOY: o job de funções depende deste (deploy-supabase.yml). Banco
-- novo + função velha: ninguém cria compra ainda, e os checks só alargaram.
-- ============================================================================

-- 1) O sexto tipo --------------------------------------------------------------
alter table public.solicitacoes_financeiras
  drop constraint if exists solicitacoes_financeiras_tipo_check;

alter table public.solicitacoes_financeiras
  add constraint solicitacoes_financeiras_tipo_check
  check (tipo in ('premiacao', 'reembolso', 'diaria', 'nota_fiscal', 'distrato', 'compra'));

comment on column public.solicitacoes_financeiras.tipo is
  'premiacao | reembolso | diaria | nota_fiscal | distrato | compra. Entram na folha da competencia_folha apenas reembolso e diaria — premiação é paga fora dela, a nota JÁ É o pagamento mensal do PJ, o distrato duplicaria a rescisão e a compra é despesa da empresa, não pagamento à pessoa.';

-- 2) A etapa da triagem --------------------------------------------------------
alter table public.solicitacoes_financeiras
  drop constraint if exists solicitacoes_financeiras_status_check;

alter table public.solicitacoes_financeiras
  add constraint solicitacoes_financeiras_status_check
  check (status in (
    'aguardando_financeiro',
    'aguardando_aprovacao',
    'aprovada',
    'reprovada',
    'recebida',
    'paga'
  ));

comment on column public.solicitacoes_financeiras.status is
  'Estado do pedido. aguardando_aprovacao|aprovada|reprovada|recebida valem para premiação, reembolso e diária; `paga` é da nota fiscal e do distrato; `aguardando_financeiro` é só da COMPRA — a triagem do Financeiro, antes da mesa do CFO.';

-- 3) Os campos da compra -------------------------------------------------------
alter table public.solicitacoes_financeiras
  add column if not exists quantidade int;

alter table public.solicitacoes_financeiras
  add column if not exists aceita_por uuid references auth.users (id);

alter table public.solicitacoes_financeiras
  add column if not exists aceita_em timestamptz;

alter table public.solicitacoes_financeiras
  drop constraint if exists solicitacoes_quantidade_positiva;

alter table public.solicitacoes_financeiras
  add constraint solicitacoes_quantidade_positiva
  check (quantidade is null or quantidade > 0);

-- Compra sem item, sem quantidade ou em nome de outra pessoa não é o pedido que
-- a tela faz — e 'aguardando_financeiro' não serve a nenhum outro tipo.
alter table public.solicitacoes_financeiras
  drop constraint if exists solicitacoes_compra_completa;

alter table public.solicitacoes_financeiras
  add constraint solicitacoes_compra_completa
  check (
    tipo <> 'compra'
    or (
      beneficiario_id is not null
      and beneficiario_id = solicitante_id
      and observacao is not null
      and quantidade is not null
    )
  );

alter table public.solicitacoes_financeiras
  drop constraint if exists solicitacoes_triagem_so_compra;

alter table public.solicitacoes_financeiras
  add constraint solicitacoes_triagem_so_compra
  check (status <> 'aguardando_financeiro' or tipo = 'compra');

comment on column public.solicitacoes_financeiras.quantidade is
  'Compra: quantas unidades do item. NULL nos demais tipos.';

comment on column public.solicitacoes_financeiras.aceita_por is
  'Compra: quem do Financeiro aceitou na triagem e mandou para a mesa de Aprovações. NULL enquanto na triagem e quando reprovada nela.';

comment on column public.solicitacoes_financeiras.aceita_em is
  'Compra: quando a triagem aceitou. É o que distingue a compra reprovada pelo CFO (aceita_em preenchido) da reprovada na triagem (NULL).';

-- 4) A trilha ------------------------------------------------------------------
alter table public.solicitacoes_eventos
  drop constraint if exists solicitacoes_eventos_acao_check;

alter table public.solicitacoes_eventos
  add constraint solicitacoes_eventos_acao_check
  check (acao in (
    'criada',
    'aceita',
    'aprovada',
    'reprovada',
    'recebida',
    'paga',
    'reaberta',
    'excluida'
  ));

comment on column public.solicitacoes_eventos.acao is
  'O que aconteceu: criada|aceita|aprovada|reprovada|recebida|paga|reaberta|excluida. `aceita` é a triagem do Financeiro mandando a compra para a mesa de Aprovações. `reaberta` é o estorno — a volta para a fila, que limpa decisão, entrega e competência de folha.';

-- ============================================================================
-- FIM 0092.
-- ============================================================================
