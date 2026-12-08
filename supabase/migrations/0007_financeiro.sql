-- ============================================================================
-- 0007_financeiro.sql — Módulo Financeiro: adiantamentos e folha de pagamentos.
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- Modelo:
--   adiantamentos = solicitações de adiantamento do prestador; o RH agenda o
--                   pagamento (definindo em qual competência será descontado)
--                   ou recusa com justificativa.
--   folha_ajustes = lançamentos manuais do RH por prestador × competência
--                   (VA, VT, prêmio, bonificação, comissão, outros e descontos).
--   folha_status  = situação da folha por competência (aberta/fechada).
--
-- A FOLHA em si NÃO tem tabela: é DERIVADA no backend a cada consulta, a partir
-- de fichas.valor_mensal (salário base), minimo_garantido (substitui a base
-- durante a vigência; `fixo_apos` numérico vale após `valido_ate`), dos
-- adiantamentos agendados com desconto na competência e dos folha_ajustes.
--
-- Convenção (padrão único do banco): user_id = dono do registro (auth.users).
-- Escritas são EXCLUSIVAS do backend (service_role) atrás de requireRole;
-- por isso nenhuma tabela tem policy de insert/update/delete.
-- ============================================================================

-- 1) adiantamentos — solicitações de adiantamento do prestador ------------------
create table if not exists public.adiantamentos (
  id                   uuid primary key default gen_random_uuid(),
  user_id              uuid not null references auth.users (id),

  valor                numeric(12,2) not null,
  salario_base         numeric(12,2),   -- fichas.valor_mensal no momento do pedido
  percentual           numeric(5,2),    -- valor / salario_base × 100

  motivo               text check (motivo in (
                         'despesa_emergencial', 'saude', 'educacao', 'moradia',
                         'dividas', 'compra_bem', 'despesa_familiar', 'imprevisto', 'outro'
                       )),
  justificativa        text,
  recebimento_desejado date,

  status               text not null default 'solicitado'
                       check (status in ('solicitado', 'agendado', 'recusado')),
  data_pagamento       date,            -- definida pelo RH ao agendar
  competencia_desconto date,            -- competência da folha em que será descontado
  justificativa_rh     text,            -- obrigatória na recusa
  decidido_por         uuid references auth.users (id),
  created_at           timestamptz not null default now()
);

alter table public.adiantamentos enable row level security;

-- SELECT: o dono e o RH (o CFO NÃO vê os pedidos individuais — o valor entra
-- na folha computada pelo backend).
drop policy if exists adiantamentos_select on public.adiantamentos;
create policy adiantamentos_select
  on public.adiantamentos for select to authenticated
  using ( user_id = auth.uid() or public.current_papel() = 'rh' );

-- SEM policy de insert/update/delete (tudo via backend service_role).

-- 2) folha_ajustes — lançamentos manuais do RH por prestador × competência ------
create table if not exists public.folha_ajustes (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references auth.users (id),
  competencia     date not null,        -- sempre o 1º dia do mês

  va              numeric(12,2) not null default 0,
  vt              numeric(12,2) not null default 0,
  premio          numeric(12,2) not null default 0,
  bonificacao     numeric(12,2) not null default 0,
  comissao        numeric(12,2) not null default 0,
  outros          numeric(12,2) not null default 0,
  descontos_extra numeric(12,2) not null default 0,
  obs             text,
  created_at      timestamptz default now(),

  unique (user_id, competencia)
);

alter table public.folha_ajustes enable row level security;

-- SELECT: apenas RH/CFO (dados da folha).
drop policy if exists folha_ajustes_select on public.folha_ajustes;
create policy folha_ajustes_select
  on public.folha_ajustes for select to authenticated
  using ( public.current_papel() in ('rh', 'cfo') );

-- SEM policy de insert/update/delete (tudo via backend service_role).

-- 3) folha_status — situação da folha por competência (aberta/fechada) ----------
create table if not exists public.folha_status (
  competencia date primary key,         -- sempre o 1º dia do mês
  status      text not null default 'aberta' check (status in ('aberta', 'fechada')),
  fechada_em  timestamptz,
  fechada_por uuid references auth.users (id)
);

alter table public.folha_status enable row level security;

-- SELECT: apenas RH/CFO (dados da folha).
drop policy if exists folha_status_select on public.folha_status;
create policy folha_status_select
  on public.folha_status for select to authenticated
  using ( public.current_papel() in ('rh', 'cfo') );

-- SEM policy de insert/update/delete (tudo via backend service_role).

-- ============================================================================
-- FIM 0007.
-- ============================================================================
