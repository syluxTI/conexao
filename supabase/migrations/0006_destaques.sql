-- ============================================================================
-- 0006_destaques.sql — Módulo Destaques do mês: o líder elege um "funcionário
-- do mês" entre os seus liderados (RH/CFO podem indicar qualquer um).
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- Convenção (padrão único do banco):
--   user_id  = colaborador destacado (dono do reconhecimento)
--   autor_id = líder que indicou
--
-- Modelo de acesso: a leitura é SÓ da gestão — o autor da indicação e RH/CFO.
-- O colaborador destacado NÃO vê o próprio destaque (a divulgação é decisão
-- do RH, fora do sistema). Escritas são EXCLUSIVAS do backend (service_role)
-- atrás de requireRole — por isso NENHUMA policy de insert/update/delete.
-- ============================================================================

-- 1) destaques — uma indicação por líder por mês (competência = 1º dia) --------
create table if not exists public.destaques (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users (id),  -- colaborador destacado
  autor_id      uuid not null references auth.users (id),  -- líder que indicou
  setor         text,
  justificativa text,
  competencia   date not null,  -- 1º dia do mês de referência (AAAA-MM-01)
  created_at    timestamptz not null default now(),
  constraint destaques_autor_competencia_uk unique (autor_id, competencia)
);

alter table public.destaques enable row level security;

-- SELECT: só a gestão — o autor da indicação e RH/CFO (o destacado NÃO vê).
drop policy if exists destaques_select on public.destaques;
create policy destaques_select
  on public.destaques for select to authenticated
  using (
    autor_id = auth.uid()
    or public.current_papel() in ('rh', 'cfo')
  );

-- SEM policy de insert/update/delete (tudo via backend service_role).

-- ============================================================================
-- FIM 0006.
-- ============================================================================
