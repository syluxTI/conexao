-- ============================================================================
-- 0014_squads.sql — Módulo Cultura organizacional: squads (identidade dos times).
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- Modelo:
--   squads = identidade de cada squad/time da empresa (nome, slogan, cor,
--            missão, valores, postura, DNA, grito de guerra, líder e vice),
--            uma por `setor` (unique). Os MEMBROS não têm tabela própria:
--            são derivados de `profiles` via GET /api/cultura/equipe?setor=.
--            A bandeira da squad é um arquivo no bucket 'documentos'
--            (criado na 0012 — nada de bucket novo), referenciado por
--            `bandeira_path`; o download sai por signed URL do backend.
--
-- Leitura: as squads são visíveis a TODOS os autenticados (material
-- institucional). Escritas são EXCLUSIVAS do backend (service_role) atrás de
-- requireRole('rh'); por isso a tabela não tem policy de insert/update/delete.
-- ============================================================================

-- 1) squads — identidade das squads (uma por setor) ---------------------------
create table if not exists public.squads (
  id            uuid primary key default gen_random_uuid(),
  setor         text not null unique,  -- liga a squad à equipe (profiles.setor)
  nome          text not null,
  slogan        text,
  cor           text,                  -- cor de acento do card (ex.: #26356e)
  missao        text,
  valores       text,
  postura       text,
  dna           text,
  grito         text,                  -- grito de guerra
  lider         text,
  vice          text,
  bandeira_path text,                  -- key do objeto no bucket 'documentos'
  ordem         int not null default 0,
  criado_por    uuid references auth.users (id),
  created_at    timestamptz not null default now()
);

alter table public.squads enable row level security;

-- SELECT: todos os autenticados leem (material institucional).
drop policy if exists squads_select on public.squads;
create policy squads_select
  on public.squads for select to authenticated
  using ( true );

-- SEM policy de insert/update/delete (tudo via backend service_role + requireRole('rh')).

-- Storage: as bandeiras usam o bucket PRIVADO 'documentos' criado na 0012 —
-- nenhum bucket novo e nenhuma policy de storage (acesso só pelo backend).

-- ============================================================================
-- FIM 0014.
-- ============================================================================
