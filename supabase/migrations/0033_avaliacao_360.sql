-- ============================================================================
-- 0033_avaliacao_360.sql — Avaliação 360 (a quinta aba do Feedback & PDI).
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- Contexto:
--   Última aba que faltava para chegar às cinco do original. Cada pessoa
--   preenche a PRÓPRIA avaliação — ninguém responde pelos colegas — em quatro
--   blocos: autoavaliação, liderança, empresa e pares.
--
--   O enum 'a360' em `pdi_metas.origem` existe desde a 0005 e nunca foi usado
--   por nada: é daqui que ele vem. No original, nota baixa na autoavaliação
--   vira meta de PDI.
--
-- QUEM VÊ O QUÊ (decisão do RH, e o próprio original já avisa isso na tela:
-- "as respostas sobre liderança e empresa são confidenciais: o líder vê apenas
-- o consolidado da equipe, sem identificação individual"):
--
--   - RH e C-level    → tudo, nome a nome
--   - o respondente   → a PRÓPRIA resposta (para conferir e retomar)
--   - o líder avaliado→ NADA por RLS. O consolidado dele vem do BACKEND, já
--                       agregado e com mínimo de respostas — ver
--                       a360.service.ts. Uma policy `lider_id = auth.uid()`
--                       aqui entregaria nota a nota de quem o avalia, que é
--                       exatamente o que não pode acontecer.
--
-- ESCALAS: blocos de 1 a 5; o eNPS da empresa de 0 a 10.
-- ============================================================================

-- 1) Ciclo --------------------------------------------------------------------
create table if not exists public.a360_ciclos (
  id         uuid primary key default gen_random_uuid(),
  titulo     text not null,
  aberto     boolean not null default true,
  criado_por uuid references auth.users (id),
  created_at timestamptz not null default now()
);

comment on table public.a360_ciclos is
  'Ciclo da avaliação 360 (ex.: "2º semestre de 2026"). Só quem está `aberto` aceita resposta nova.';

-- Um ciclo aberto por vez: dois abertos ao mesmo tempo fariam metade do time
-- responder um e metade o outro, e o consolidado não fecharia.
create unique index if not exists a360_ciclos_um_aberto
  on public.a360_ciclos ((aberto)) where aberto;

-- 2) Resposta (uma por pessoa por ciclo) --------------------------------------
create table if not exists public.a360_respostas (
  id                 uuid primary key default gen_random_uuid(),
  ciclo_id           uuid not null references public.a360_ciclos (id) on delete cascade,
  user_id            uuid not null references auth.users (id) on delete cascade,
  -- 6 notas de 1 a 5, na ordem das perguntas do frontend
  auto               smallint[] not null,
  auto_fortes        text,
  auto_desenvolver   text,
  empresa            smallint[] not null,
  empresa_comentario text,
  -- 0 a 10: "o quanto você recomendaria a BRL como um bom lugar para trabalhar?"
  enps               smallint,
  created_at         timestamptz not null default now(),
  unique (ciclo_id, user_id),
  constraint a360_respostas_auto_check
    check (array_length(auto, 1) = 6 and auto <@ array[1,2,3,4,5]::smallint[]),
  constraint a360_respostas_empresa_check
    check (array_length(empresa, 1) = 6 and empresa <@ array[1,2,3,4,5]::smallint[]),
  constraint a360_respostas_enps_check
    check (enps is null or (enps between 0 and 10))
);

-- 3) Avaliação de líderes (a pessoa pode avaliar mais de um) ------------------
create table if not exists public.a360_lideres (
  id          uuid primary key default gen_random_uuid(),
  resposta_id uuid not null references public.a360_respostas (id) on delete cascade,
  lider_id    uuid not null references auth.users (id) on delete cascade,
  notas       smallint[] not null,
  comentario  text,
  unique (resposta_id, lider_id),
  constraint a360_lideres_notas_check
    check (array_length(notas, 1) = 6 and notas <@ array[1,2,3,4,5]::smallint[])
);

create index if not exists a360_lideres_lider_idx on public.a360_lideres (lider_id);

-- 4) Avaliação de pares -------------------------------------------------------
create table if not exists public.a360_pares (
  id          uuid primary key default gen_random_uuid(),
  resposta_id uuid not null references public.a360_respostas (id) on delete cascade,
  par_id      uuid not null references auth.users (id) on delete cascade,
  notas       smallint[] not null,
  unique (resposta_id, par_id),
  constraint a360_pares_notas_check
    check (array_length(notas, 1) = 4 and notas <@ array[1,2,3,4,5]::smallint[])
);

create index if not exists a360_pares_par_idx on public.a360_pares (par_id);

-- 5) RLS ----------------------------------------------------------------------
alter table public.a360_ciclos    enable row level security;
alter table public.a360_respostas enable row level security;
alter table public.a360_lideres   enable row level security;
alter table public.a360_pares     enable row level security;

-- O ciclo em si não é sigiloso: todo mundo precisa saber se há avaliação aberta.
drop policy if exists a360_ciclos_select on public.a360_ciclos;
create policy a360_ciclos_select
  on public.a360_ciclos for select to authenticated
  using ( true );

drop policy if exists a360_respostas_select on public.a360_respostas;
create policy a360_respostas_select
  on public.a360_respostas for select to authenticated
  using ( public.current_papel() in ('rh', 'cfo') or user_id = auth.uid() );

-- Helper: a resposta-mãe é minha ou eu sou RH? SECURITY DEFINER para as tabelas
-- filhas consultarem `a360_respostas` sem disparar a policy dela.
create or replace function public.minha_resposta_360(p_resposta uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1 from public.a360_respostas r
     where r.id = p_resposta
       and (public.current_papel() in ('rh', 'cfo') or r.user_id = auth.uid())
  )
$$;

comment on function public.minha_resposta_360(uuid) is
  'A resposta 360 é do próprio usuário, ou ele é RH/C-level? Note que ser o LÍDER AVALIADO não dá acesso: o consolidado dele vem agregado pelo backend.';

drop policy if exists a360_lideres_select on public.a360_lideres;
create policy a360_lideres_select
  on public.a360_lideres for select to authenticated
  using ( public.minha_resposta_360(resposta_id) );

drop policy if exists a360_pares_select on public.a360_pares;
create policy a360_pares_select
  on public.a360_pares for select to authenticated
  using ( public.minha_resposta_360(resposta_id) );

-- SEM policy de insert/update/delete em nenhuma: escrita é service_role.

-- 6) Um ciclo inicial ---------------------------------------------------------
-- No original sempre existe um ciclo (ele é fixo no código), então a aba abre
-- direto no formulário. Aqui o ciclo é real e o RH controla — mas nascer sem
-- nenhum faria a aba abrir num vazio pedindo configuração, que não é o que a
-- pessoa espera ao clicar em "Avaliação 360". O RH renomeia ou fecha quando
-- quiser.
--
-- Só insere se não houver NENHUM ciclo: em base que já rodou isto, não recria.
insert into public.a360_ciclos (titulo)
select 'Ciclo inicial'
 where not exists (select 1 from public.a360_ciclos);

-- ============================================================================
-- FIM 0033.
-- ============================================================================
