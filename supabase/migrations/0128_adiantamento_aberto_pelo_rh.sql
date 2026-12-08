-- ============================================================================
-- 0128_adiantamento_aberto_pelo_rh.sql — o RH abre adiantamento de EMERGÊNCIA
-- em nome de qualquer pessoa, para qualquer data, e a linha guarda quem abriu.
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- O QUE MUDA
--
--   Até aqui o pedido era sempre de quem estava logado: `user_id` saía da
--   sessão, e a tela só oferecia quartas-feiras com 48h de antecedência. Uma
--   emergência — a pessoa sem acesso ao portal, o dinheiro para amanhã — não
--   tinha porta nenhuma.
--
--   Agora o RH escolhe a pessoa e a data. O pedido segue as MESMAS três etapas
--   (CRO → CFO → Financeiro, 0127): emergência muda quem abre e quando o
--   dinheiro é desejado, não quem assina.
--
-- POR QUE UMA COLUNA, E NÃO SÓ A REGRA NO SERVIDOR
--
--   Sem ela, o pedido aberto pelo RH seria indistinguível de um feito pela
--   própria pessoa: ela o veria em "Meus adiantamentos" sem ter pedido, e o CRO
--   o assinaria achando que foi ela. Dinheiro pedido em nome de alguém precisa
--   dizer QUEM pediu — é a mesma trilha que os carimbos da 0127 deixam para quem
--   aprovou.
--
--   `solicitado_por` é preenchido em TODO pedido novo (quem registrou). Igual a
--   `user_id` = a pessoa pediu para si; diferente = alguém abriu por ela. NULL =
--   linha de antes desta migration.
--
-- ORDEM DE DEPLOY: esta migration ANTES das edge functions (deploy-supabase.yml).
-- A função nova grava `solicitado_por`; sobre o banco antigo, o Postgres
-- recusaria o insert e o pedido morreria na tela de quem está pedindo.
-- ============================================================================

-- 1) A coluna ----------------------------------------------------------------
alter table public.adiantamentos
  add column if not exists solicitado_por uuid references auth.users (id);

comment on column public.adiantamentos.solicitado_por is
  'Quem registrou o pedido (0128). Igual a user_id = a própria pessoa pediu; diferente = o RH abriu em nome dela (emergência, qualquer data). NULL = pedido anterior à 0128.';

-- 2) A lista da gestão --------------------------------------------------------
-- A MESMA função da 0127, com `solicitado_por` a mais: é por ela que o CRO, o
-- CFO e o Financeiro leem a fila, e sem a coluna aqui o pedido de emergência
-- chegaria à mesa deles como se a pessoa o tivesse feito.
--
-- `drop` e não `create or replace`, pelo motivo que a 0127 já registra: mudar o
-- tipo de retorno de uma função existente o Postgres recusa. Por isso os grants
-- são refeitos no fim. Tudo o mais — o recorte do motivo e da justificativa, o
-- `where` — é cópia literal da 0127.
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
  'Adiantamentos para RH, C-level e as funções financeiro, aprovador_financeiro e aprovador_cro (0127). O motivo sai para quem DECIDE (RH, CRO, CFO e Financeiro); a justificativa do prestador sai só para o RH; a justificativa da recusa sai para todos, porque é o que explica a linha que alguém vai retroceder. Desde a 0128, `solicitado_por` diz quem abriu o pedido.';

revoke execute on function public.adiantamentos_da_gestao() from public, anon;
grant  execute on function public.adiantamentos_da_gestao() to authenticated;

-- ============================================================================
-- FIM 0128.
-- ============================================================================
