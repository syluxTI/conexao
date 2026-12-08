-- ============================================================================
-- 0101_financeiro_com_acesso_do_cfo.sql — a função Financeiro ganha os acessos
-- do CFO.
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- O PEDIDO:
--   A função `financeiro` (o analista financeiro) deve ter os mesmos acessos
--   do CFO — a função `aprovador_financeiro`. É SOMA: o CFO continua como está,
--   e o Financeiro continua com o que já era só dele (a triagem da compra, a
--   entrega do prêmio, a baixa da rescisão, o recorte de Cadastro).
--
-- O QUE MUDA NO BANCO — os três lugares onde o CFO lia e o Financeiro não:
--
--   1) `destaques`. A 0069 deu ao CFO a leitura das indicações do mês; o
--      Financeiro entra ao lado dele. O líder continua lendo só o que ele
--      mesmo indicou.
--
--   2) `requisicoes_vaga`. A etapa 'cfo' da requisição é decidida pela função,
--      e quem decide precisa ler o que decide. `requisicao_eventos` vem junto
--      sem ser tocada: a policy dela é um `exists` sobre esta tabela.
--
--   3) `adiantamentos_da_gestao()`. O Financeiro já lia a lista; passa a
--      receber o MOTIVO (quem decide precisa saber do que se trata) e o texto
--      da RECUSA (ele passa a ser um dos autores desse texto).
--
-- O QUE NÃO MUDA, E POR QUÊ:
--
--   · A JUSTIFICATIVA do prestador continua só do RH. Nem o CFO a lê: é texto
--     livre, onde se escreve o que a pessoa está passando (ver a 0070).
--   · `profiles` e `solicitacoes_financeiras` já listavam as duas funções
--     (0078/0098 e 0056/0099). `fichas` segue recortada pela
--     `fichas_do_financeiro()` da 0053.
--   · Nenhuma escrita é concedida. Decidir continua sendo do backend, com
--     service_role, atrás das guardas das rotas — que ganham o Financeiro no
--     mesmo PR.
-- ============================================================================

-- 1) destaques: o Financeiro lê as indicações do mês, como o CFO -------------
drop policy if exists destaques_select on public.destaques;
create policy destaques_select
  on public.destaques for select to authenticated
  using (
    autor_id = auth.uid()
    or public.current_papel() in ('rh', 'cfo')
    or public.current_funcao() in ('financeiro', 'aprovador_financeiro')
  );

-- 2) requisicoes_vaga: quem decide a etapa do CFO lê a requisição ------------
drop policy if exists requisicoes_vaga_select on public.requisicoes_vaga;
create policy requisicoes_vaga_select
  on public.requisicoes_vaga for select to authenticated
  using (
    solicitante_id = auth.uid()
    or public.current_papel() in ('rh', 'cfo')
    or public.current_funcao() in ('financeiro', 'aprovador_financeiro')
  );

-- 3) adiantamentos_da_gestao(): motivo e recusa saem para quem decide --------
-- A assinatura de retorno é IDÊNTICA à da 0070; `create or replace` basta.
create or replace function public.adiantamentos_da_gestao()
returns table (
  id                   uuid,
  user_id              uuid,
  valor                numeric(12,2),
  salario_base         numeric(12,2),
  percentual           numeric(5,2),
  motivo               text,
  justificativa        text,
  recebimento_desejado date,
  status               text,
  data_pagamento       date,
  competencia_desconto date,
  justificativa_rh     text,
  decidido_por         uuid,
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
    -- O MOTIVO (a categoria). Sai para quem DECIDE: o RH, o CFO e o
    -- Financeiro. O C-Level contabiliza o valor e não precisa saber por quê.
    case when public.current_papel() = 'rh'
           or public.current_funcao() in ('financeiro', 'aprovador_financeiro')
         then a.motivo end,
    -- A JUSTIFICATIVA do prestador (texto livre). Só o RH.
    case when public.current_papel() = 'rh' then a.justificativa end,
    a.recebimento_desejado,
    a.status,
    a.data_pagamento,
    a.competencia_desconto,
    -- O texto da RECUSA sai para todos os que leem a lista: quem decide é
    -- quem o escreve, e o C-Level já o lia.
    a.justificativa_rh,
    a.decidido_por,
    a.created_at
  from public.adiantamentos a
  where public.current_papel() in ('rh', 'cfo')
     or public.current_funcao() in ('financeiro', 'aprovador_financeiro')
$$;

comment on function public.adiantamentos_da_gestao() is
  'Adiantamentos para RH, C-level e as funções financeiro e aprovador_financeiro. O motivo sai para quem DECIDE (RH, CFO e Financeiro); a justificativa do prestador sai só para o RH; a justificativa da recusa sai para todos.';

revoke execute on function public.adiantamentos_da_gestao() from public, anon;
grant  execute on function public.adiantamentos_da_gestao() to authenticated;

-- 4) A descrição da coluna deixa de dizer que só o CFO decide ----------------
comment on column public.profiles.funcao_especifica is
  'Função ADICIONAL ao papel (financeiro | aprovador_financeiro | aprovador_cro), ou NULL. Não substitui `papel`. "aprovador_financeiro" é o CFO, que decide as solicitações; "financeiro" tem os mesmos acessos do CFO (0101) e ainda opera folha e pagamento; "aprovador_cro" é o CRO, que aprova a primeira etapa das diárias de evento (0099). Escrita só por service_role.';

-- ============================================================================
-- FIM 0101.
-- ============================================================================
