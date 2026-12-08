-- ============================================================================
-- 0016_ponto.sql — Módulo Ponto eletrônico: jornada dos colaboradores CLT.
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- Modelo:
--   ponto_config    = jornada contratada de cada CLT (horas semanais, dias de
--                     trabalho 0=Dom..6=Sáb e tolerância em minutos).
--   ponto_registros = batidas do dia (entrada, saída p/ intervalo, retorno e
--                     saída), 1 linha por colaborador × dia, editadas pelo RH.
--
-- Quem é CLT vem de fichas.tipo_contrato = 'clt' (migration 0004). Prestadores
-- PJ não batem ponto.
--
-- Convenção (padrão único do banco): user_id = dono do registro (auth.users).
-- Escritas são EXCLUSIVAS do backend (service_role) atrás de requireRole;
-- por isso nenhuma tabela tem policy de insert/update/delete. A leitura é
-- restrita ao RH/CFO (gestão do ponto).
-- ============================================================================

-- 1) ponto_config — jornada contratada do CLT (1:1 com auth.users) -------------
create table if not exists public.ponto_config (
  user_id        uuid primary key references auth.users (id),
  horas_semana   int not null default 44,                -- horas contratadas por semana
  dias_trabalho  int[] not null default '{1,2,3,4,5}',   -- 0=Dom .. 6=Sáb
  tolerancia_min int not null default 10,                -- tolerância em minutos (informativa)
  created_at     timestamptz not null default now()
);

alter table public.ponto_config enable row level security;

-- SELECT: apenas RH/CFO (gestão do ponto).
drop policy if exists ponto_config_select on public.ponto_config;
create policy ponto_config_select
  on public.ponto_config for select to authenticated
  using ( public.current_papel() in ('rh', 'cfo') );

-- SEM policy de insert/update/delete (tudo via backend service_role).

-- 2) ponto_registros — batidas do dia (1 linha por colaborador × dia) ----------
create table if not exists public.ponto_registros (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references auth.users (id),
  data            date not null,
  entrada         time,
  saida_intervalo time,
  retorno         time,
  saida           time,
  editado_por     uuid references auth.users (id),
  updated_at      timestamptz not null default now(),

  unique (user_id, data)
);

alter table public.ponto_registros enable row level security;

-- SELECT: apenas RH/CFO (gestão do ponto).
drop policy if exists ponto_registros_select on public.ponto_registros;
create policy ponto_registros_select
  on public.ponto_registros for select to authenticated
  using ( public.current_papel() in ('rh', 'cfo') );

-- SEM policy de insert/update/delete (tudo via backend service_role).

-- ============================================================================
-- FIM 0016.
-- ============================================================================
