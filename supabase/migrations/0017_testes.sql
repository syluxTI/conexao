-- ============================================================================
-- 0017_testes.sql — Módulo Testes comportamentais: resultados dos testes
-- autorrespondidos (Perfil IBC, DISC, 16 Tipos/MBTI e Inteligência Emocional).
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- Convenção (padrão único do banco):
--   user_id = dono do resultado (quem respondeu o teste)
--
-- Um registro por (user_id, teste): refazer o teste SOBRESCREVE o resultado
-- anterior (upsert no backend). `respostas` guarda as respostas brutas e
-- `resultado` o cálculo pronto (radar/bipolar) exibido no frontend.
--
-- SELECT segue o padrão dono/líder/RH: o dono, RH/CFO e o gestor do dono
-- (public.is_gestor, criada na 0003). Escritas são EXCLUSIVAS do backend
-- (service_role) atrás de requireAuth — por isso NENHUMA policy de escrita.
-- ============================================================================

-- 1) teste_resultados — resultado mais recente de cada teste por colaborador --
create table if not exists public.teste_resultados (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users (id),
  teste      text not null check (teste in ('perfil', 'disc', 'mbti', 'ie')),
  respostas  jsonb,
  resultado  jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, teste)
);

alter table public.teste_resultados enable row level security;

-- SELECT: o dono, RH/CFO, e o gestor do dono.
drop policy if exists teste_resultados_select on public.teste_resultados;
create policy teste_resultados_select
  on public.teste_resultados for select to authenticated
  using (
    user_id = auth.uid()
    or public.current_papel() in ('rh', 'cfo')
    or public.is_gestor(user_id)
  );

-- SEM policy de insert/update/delete (tudo via backend service_role).

-- ============================================================================
-- FIM 0017.
-- ============================================================================
