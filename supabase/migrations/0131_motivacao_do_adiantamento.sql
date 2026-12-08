-- ============================================================================
-- 0131_motivacao_do_adiantamento.sql — o pedido de adiantamento ganha uma
-- "Motivação": texto livre e OPCIONAL de quem pede, em qualquer motivo
-- (29/10/2026).
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- O QUE MUDA
--
--   O formulário "Solicitar adiantamento" passa a ter um campo "Motivação",
--   onde a pessoa conta o contexto que quiser — ou não conta nada. Até aqui o
--   único texto livre do pedido era a `justificativa`, e ela só existe quando
--   `motivo = 'outro'` (e aí é OBRIGATÓRIA): quem escolhia "Saúde" ou
--   "Educação" não tinha onde dizer mais nada.
--
-- POR QUE UMA COLUNA NOVA, E NÃO A `justificativa`
--
--   Reaproveitar a `justificativa` misturaria duas regras num campo só: um
--   texto exigido pela escolha de "Outro" e um texto que a pessoa dá se
--   quiser. O backend valida a primeira (obrigatória só no "Outro") e não
--   pode validar a segunda; com uma coluna cada, a regra de cada uma fica
--   legível no esquema. `motivacao` NULL = a pessoa não escreveu, ou o pedido
--   é anterior a esta migration.
--
-- QUEM LÊ
--
--   O MESMO recorte da justificativa: só o RH. A motivação é a pessoa
--   contando o que está passando — o CRO, o CFO e o Financeiro decidem pela
--   categoria (`motivo`), como desde a 0127, e não precisam do texto.
--
-- ORDEM DE DEPLOY: esta migration ANTES das edge functions (deploy-supabase.yml).
-- A função nova grava `motivacao`; sobre o banco antigo, o Postgres recusaria
-- o insert e o pedido morreria na tela de quem está pedindo.
-- ============================================================================

-- 1) A coluna ----------------------------------------------------------------
alter table public.adiantamentos
  add column if not exists motivacao text;

comment on column public.adiantamentos.motivacao is
  'Texto livre e OPCIONAL de quem pede, em qualquer motivo (0131). Diferente de `justificativa`, que é obrigatória só quando o motivo é "Outro". NULL = sem motivação, ou pedido anterior à 0131.';

-- 2) A lista da gestão --------------------------------------------------------
-- A MESMA função da 0128, com `motivacao` a mais: é por ela que o RH lê a fila,
-- e sem a coluna aqui a motivação ficaria gravada e invisível.
--
-- `drop` e não `create or replace`, pelo motivo que a 0127 e a 0128 já
-- registram: mudar o tipo de retorno de uma função existente o Postgres recusa.
-- Por isso os grants são refeitos no fim. Tudo o mais — o recorte do motivo e
-- da justificativa, o `where` — é cópia literal da 0128.
drop function if exists public.adiantamentos_da_gestao();

create function public.adiantamentos_da_gestao()
returns table (
  id                   uuid,
  user_id              uuid,
  valor                numeric(12,2),
  salario_base         numeric(12,2),
  percentual           numeric(5,2),
  motivo               text,
  justificativa        text,
  motivacao            text,
  recebimento_desejado date,
  status               text,
  data_pagamento       date,
  competencia_desconto date,
  justificativa_rh     text,
  decidido_por         uuid,
  aprovado_cro_por     uuid,
  aprovado_cro_em      timestamptz,
  aprovado_cfo_por     uuid,
  aprovado_cfo_em      timestamptz,
  solicitado_por       uuid,
  created_at           timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
  select
    a.id,
    a.user_id,
    a.valor,
    a.salario_base,
    a.percentual,
    -- O MOTIVO (a categoria). Sai para quem DECIDE, e desde a 0127 o CRO é a
    -- primeira etapa: sem o motivo ele decidiria às cegas. O papel `cfo` (o
    -- C-Level) contabiliza o valor e não precisa saber por quê.
    case when public.current_papel() = 'rh'
           or public.current_funcao() in ('financeiro', 'aprovador_financeiro', 'aprovador_cro')
         then a.motivo end,
    -- A JUSTIFICATIVA do prestador (texto livre). Só o RH, como desde a 0070.
    -- Nem o CFO, nem o CRO: para decidir basta a categoria acima, e aqui se
    -- escreve o que a pessoa está passando.
    case when public.current_papel() = 'rh' then a.justificativa end,
    -- A MOTIVAÇÃO (0131): texto livre opcional, em qualquer motivo. Segue o
    -- MESMO recorte da justificativa — só o RH lê. CRO, CFO e Financeiro
    -- decidem pela categoria (`motivo`), e não precisam do texto.
    case when public.current_papel() = 'rh' then a.motivacao end,
    a.recebimento_desejado,
    a.status,
    a.data_pagamento,
    a.competencia_desconto,
    -- O texto da RECUSA. Sai para todo mundo que participa da fila: com três
    -- etapas e um botão de retroceder, quem for destravar precisa ler por que
    -- a linha parou. (A 0101 já o tinha aberto para a função financeiro.)
    a.justificativa_rh,
    a.decidido_por,
    a.aprovado_cro_por,
    a.aprovado_cro_em,
    a.aprovado_cfo_por,
    a.aprovado_cfo_em,
    -- Quem abriu o pedido (0128). Sai para todos da fila: é o que diz a quem
    -- assina que o pedido não veio da própria pessoa.
    a.solicitado_por,
    a.created_at
  from public.adiantamentos a
  where public.current_papel() in ('rh', 'cfo')
     or public.current_funcao() in ('financeiro', 'aprovador_financeiro', 'aprovador_cro')
$$;

comment on function public.adiantamentos_da_gestao() is
  'Adiantamentos para RH, C-level e as funções financeiro, aprovador_financeiro e aprovador_cro (0127). O motivo sai para quem DECIDE (RH, CRO, CFO e Financeiro); a justificativa do prestador sai só para o RH; a justificativa da recusa sai para todos, porque é o que explica a linha que alguém vai retroceder. Desde a 0128, `solicitado_por` diz quem abriu o pedido. Desde a 0131, `motivacao` é o texto livre opcional de quem pede, e sai só para o RH, como a justificativa.';

revoke execute on function public.adiantamentos_da_gestao() from public, anon;
grant  execute on function public.adiantamentos_da_gestao() to authenticated;

-- ============================================================================
-- FIM 0131.
-- ============================================================================
