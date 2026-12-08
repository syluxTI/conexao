-- ============================================================================
-- 0008_treinamentos.sql — Módulo Treinamentos: catálogo / plano de
-- desenvolvimento de 6 meses da empresa.
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- Modelo: `treinamentos` é um CATÁLOGO — cada linha descreve um treinamento
-- planejado/realizado (nome, formato, validade, líder responsável, setor,
-- data, participantes, objetivo e conteúdo). NÃO há conclusão por pessoa:
-- o acompanhamento individual fica fora deste módulo.
--
-- Modelo de acesso: o catálogo é visível a TODOS os logados (select livre).
-- Escritas são EXCLUSIVAS do backend (service_role) atrás de
-- requireRole('lider','rh','cfo') — por isso NENHUMA policy de
-- insert/update/delete.
-- ============================================================================

-- 1) treinamentos — catálogo de treinamentos ----------------------------------
create table if not exists public.treinamentos (
  id                  uuid primary key default gen_random_uuid(),
  nome                text not null,
  carga               text,            -- carga horária (texto livre, ex.: "8h")
  formato             text check (formato in ('presencial', 'virtual')),
  validade            text check (validade in ('6_meses', '12_meses')),
  lider_responsavel   text,
  setor               text,
  data                date,
  participantes_label text,            -- descrição livre dos participantes
  n_participantes     int,
  objetivo            text,
  conteudo            text,
  criado_por          uuid references auth.users (id),
  created_at          timestamptz not null default now()
);

alter table public.treinamentos enable row level security;

-- SELECT: catálogo visível a todos os usuários logados.
drop policy if exists treinamentos_select on public.treinamentos;
create policy treinamentos_select
  on public.treinamentos for select to authenticated
  using ( true );

-- SEM policy de insert/update/delete (tudo via backend service_role).

-- ============================================================================
-- FIM 0008.
-- ============================================================================
