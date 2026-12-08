-- ============================================================================
-- 0013_onboarding.sql — Módulo Cultura organizacional: trilhas de onboarding.
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- Modelo:
--   onboarding_trilhas = trilha de onboarding (ex.: geral da empresa ou por
--                        setor). O campo `setor` filtra a equipe mostrada nas
--                        seções do tipo 'time' (via GET /api/cultura/equipe).
--   onboarding_secoes  = seções ORDENADAS da trilha (filha, on delete cascade).
--                        `tipo` define a renderização no frontend:
--                        capa (destaque), texto (parágrafos),
--                        lista (um item por linha do texto) e
--                        time (cards da equipe, sem conteúdo próprio).
--
-- Leitura: trilhas e seções são visíveis a TODOS os autenticados (material
-- institucional de boas-vindas). Escritas são EXCLUSIVAS do backend
-- (service_role) atrás de requireRole('rh'); por isso NENHUMA tabela tem
-- policy de insert/update/delete.
-- ============================================================================

-- 1) onboarding_trilhas — trilha de onboarding (pai) --------------------------
create table if not exists public.onboarding_trilhas (
  id         uuid primary key default gen_random_uuid(),
  nome       text not null,
  setor      text,               -- filtra a equipe das seções 'time' (null = todos)
  ordem      int not null default 0,
  criado_por uuid references auth.users (id),
  created_at timestamptz not null default now()
);

alter table public.onboarding_trilhas enable row level security;

-- SELECT: todos os autenticados leem (material institucional).
drop policy if exists onboarding_trilhas_select on public.onboarding_trilhas;
create policy onboarding_trilhas_select
  on public.onboarding_trilhas for select to authenticated
  using ( true );

-- SEM policy de insert/update/delete (tudo via backend service_role + requireRole('rh')).

-- 2) onboarding_secoes — seções ordenadas da trilha (filha) -------------------
create table if not exists public.onboarding_secoes (
  id        uuid primary key default gen_random_uuid(),
  trilha_id uuid not null references public.onboarding_trilhas (id) on delete cascade,
  tipo      text not null check (tipo in ('capa', 'texto', 'lista', 'time')),
  titulo    text,
  texto     text,               -- tipo 'lista': um item por linha
  ordem     int not null default 0
);

alter table public.onboarding_secoes enable row level security;

-- SELECT: todos os autenticados leem (material institucional).
drop policy if exists onboarding_secoes_select on public.onboarding_secoes;
create policy onboarding_secoes_select
  on public.onboarding_secoes for select to authenticated
  using ( true );

-- SEM policy de insert/update/delete (tudo via backend service_role + requireRole('rh')).


-- ============================================================================
-- FIM 0013.
-- ============================================================================
