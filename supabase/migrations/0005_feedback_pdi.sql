-- ============================================================================
-- 0005_feedback_pdi.sql — Módulo Feedback & PDI: feedbacks SBI, planos de
-- desenvolvimento individual (PDI + metas + check-ins), metas objetivas e
-- diagnóstico Sólides (perfil comportamental e competências).
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- Convenção (padrão único do banco):
--   user_id  = dono/alvo do registro (quem recebe o feedback/PDI/meta)
--   autor_id = quem registrou (líder/RH)
--
-- SELECT segue o padrão dono/líder/RH: o dono, RH/CFO e o gestor do dono
-- (public.is_gestor, criada na 0003). Escritas são EXCLUSIVAS do backend
-- (service_role) atrás de requireRole — por isso NENHUMA tabela tem policy
-- de insert/update/delete.
-- ============================================================================

-- 1) feedbacks — feedback estruturado SBI (Situação–Comportamento–Impacto) ----
create table if not exists public.feedbacks (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users (id),  -- alvo (quem recebe)
  autor_id      uuid not null references auth.users (id),  -- quem registrou
  tipo          text not null check (tipo in ('reconhecimento', 'melhoria', 'continuo')),
  situacao      text,
  comportamento text,
  impacto       text,
  pergunta      text,
  fortes        text,
  desenvolver   text,
  plano         text,
  prazo_retorno date,
  prox_conversa date,
  percepcao     text,
  created_at    timestamptz not null default now()
);

alter table public.feedbacks enable row level security;

-- SELECT: o dono (alvo), RH/CFO, e o gestor do dono.
drop policy if exists feedbacks_select on public.feedbacks;
create policy feedbacks_select
  on public.feedbacks for select to authenticated
  using (
    user_id = auth.uid()
    or public.current_papel() in ('rh', 'cfo')
    or public.is_gestor(user_id)
  );

-- SEM policy de insert/update/delete (tudo via backend service_role).

-- 2) pdi_planos — Plano de Desenvolvimento Individual (cabeçalho do ciclo) ----
create table if not exists public.pdi_planos (
  id                     uuid primary key default gen_random_uuid(),
  user_id                uuid not null references auth.users (id),  -- dono do PDI
  autor_id               uuid not null references auth.users (id),  -- quem registrou
  ciclo                  text,
  cargo                  text,
  perfil                 text,
  status                 text not null default 'ativo'
                         check (status in ('rascunho', 'ativo', 'encerrado')),
  comentario_colaborador text,   -- único campo editável pelo próprio dono
  aval_entregas          text,
  aval_desenvolvimento   text,
  aval_recomendacao      text,
  created_at             timestamptz default now(),
  updated_at             timestamptz default now()
);

alter table public.pdi_planos enable row level security;

-- SELECT: o dono, RH/CFO, e o gestor do dono.
drop policy if exists pdi_planos_select on public.pdi_planos;
create policy pdi_planos_select
  on public.pdi_planos for select to authenticated
  using (
    user_id = auth.uid()
    or public.current_papel() in ('rh', 'cfo')
    or public.is_gestor(user_id)
  );

-- SEM policy de insert/update/delete (tudo via backend service_role).

-- 3) pdi_metas — metas do PDI (filha de pdi_planos) ----------------------------
create table if not exists public.pdi_metas (
  id            uuid primary key default gen_random_uuid(),
  pdi_id        uuid not null references public.pdi_planos (id) on delete cascade,
  categoria     text not null check (categoria in ('comportamental', 'tecnica')),
  ponto_atencao text,
  descricao     text not null,
  trilha        text check (trilha in ('70_pratica', '20_social', '10_formal')),
  prazo_dias    int,
  origem        text check (origem in ('manual', 'solides_gap', 'a360')) default 'manual',
  status        text not null default 'a_iniciar'
                check (status in ('a_iniciar', 'em_andamento', 'concluida')),
  ordem         int
);

alter table public.pdi_metas enable row level security;

-- SELECT: herda o escopo do plano pai (dono, RH/CFO, gestor do dono).
drop policy if exists pdi_metas_select on public.pdi_metas;
create policy pdi_metas_select
  on public.pdi_metas for select to authenticated
  using (
    exists (
      select 1 from public.pdi_planos p
      where p.id = pdi_id
        and (
          p.user_id = auth.uid()
          or public.current_papel() in ('rh', 'cfo')
          or public.is_gestor(p.user_id)
        )
    )
  );

-- SEM policy de insert/update/delete (tudo via backend service_role).

-- 4) pdi_checkins — marcos de acompanhamento do PDI (filha de pdi_planos) ------
create table if not exists public.pdi_checkins (
  id     uuid primary key default gen_random_uuid(),
  pdi_id uuid not null references public.pdi_planos (id) on delete cascade,
  marco  text not null,   -- Início / 30 dias / 60 dias / 90 dias / 6 meses / Encerramento
  data   date,
  texto  text
);

alter table public.pdi_checkins enable row level security;

-- SELECT: herda o escopo do plano pai (dono, RH/CFO, gestor do dono).
drop policy if exists pdi_checkins_select on public.pdi_checkins;
create policy pdi_checkins_select
  on public.pdi_checkins for select to authenticated
  using (
    exists (
      select 1 from public.pdi_planos p
      where p.id = pdi_id
        and (
          p.user_id = auth.uid()
          or public.current_papel() in ('rh', 'cfo')
          or public.is_gestor(p.user_id)
        )
    )
  );

-- SEM policy de insert/update/delete (tudo via backend service_role).

-- 5) metas — metas objetivas avulsas (fora do ciclo de PDI) --------------------
--    "vencida" é DERIVADO no frontend (data_venc < hoje e não cumprida);
--    o banco só guarda andamento/cumprida.
create table if not exists public.metas (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users (id),  -- dono/alvo da meta
  autor_id     uuid not null references auth.users (id),  -- quem registrou
  descricao    text not null,
  data_venc    date,
  status       text not null default 'andamento' check (status in ('andamento', 'cumprida')),
  observacao   text,
  concluida_em date,
  created_at   timestamptz default now()
);

alter table public.metas enable row level security;

-- SELECT: o dono, RH/CFO, e o gestor do dono.
drop policy if exists metas_select on public.metas;
create policy metas_select
  on public.metas for select to authenticated
  using (
    user_id = auth.uid()
    or public.current_papel() in ('rh', 'cfo')
    or public.is_gestor(user_id)
  );

-- SEM policy de insert/update/delete (tudo via backend service_role).

-- 6) solides_perfil — diagnóstico comportamental Sólides (1:1, importado) ------
create table if not exists public.solides_perfil (
  user_id           uuid primary key references auth.users (id) on delete cascade,
  perfil            text,   -- ex.: Executor, Comunicador, Planejador, Analista
  fator_executor    int,
  fator_comunicador int,
  fator_planejador  int,
  fator_analista    int,
  talento           text,
  aderentes         text,
  atualizado_em     timestamptz
);

alter table public.solides_perfil enable row level security;

-- SELECT: o dono, RH/CFO, e o gestor do dono.
drop policy if exists solides_perfil_select on public.solides_perfil;
create policy solides_perfil_select
  on public.solides_perfil for select to authenticated
  using (
    user_id = auth.uid()
    or public.current_papel() in ('rh', 'cfo')
    or public.is_gestor(user_id)
  );

-- SEM policy de insert/update/delete (dados importados depois, via backend).

-- 7) solides_competencias — competências mapeadas (forças e gaps) --------------
create table if not exists public.solides_competencias (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references auth.users (id) on delete cascade,
  nome           text not null,
  nivel          text,
  eh_forca       boolean default false,
  eh_gap_critico boolean default false
);

alter table public.solides_competencias enable row level security;

-- SELECT: o dono, RH/CFO, e o gestor do dono.
drop policy if exists solides_competencias_select on public.solides_competencias;
create policy solides_competencias_select
  on public.solides_competencias for select to authenticated
  using (
    user_id = auth.uid()
    or public.current_papel() in ('rh', 'cfo')
    or public.is_gestor(user_id)
  );

-- SEM policy de insert/update/delete (dados importados depois, via backend).

-- ============================================================================
-- FIM 0005.
-- ============================================================================
