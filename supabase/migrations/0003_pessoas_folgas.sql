-- ============================================================================
-- 0003_pessoas_folgas.sql — Estrutura de pessoas (gestor/cargo/contrato) e
-- módulo Folgas & recessos (tabela ausencias + RLS).
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- Convenção de nomes (padrão único do banco):
--   user_id      = dono/titular do registro (qualquer papel)
--   decidido_por = quem aprovou/recusou
--   gestor_id    = o líder da pessoa (em profiles)
-- ============================================================================

-- 1) profiles: vínculo com o gestor, cargo e data de contratação ---------------
alter table public.profiles
  add column if not exists gestor_id uuid references auth.users (id);

alter table public.profiles
  add column if not exists cargo text;

alter table public.profiles
  add column if not exists data_contrato date;

-- 2) SELECT de profiles: o próprio, RH/CFO, e o gestor lê os liderados ---------
--    (substitui a policy criada na 0001; as demais policies ficam como estão)
drop policy if exists profiles_select_own on public.profiles;
create policy profiles_select_own
  on public.profiles for select to authenticated
  using (
    id = auth.uid()
    or public.current_papel() in ('rh', 'cfo')
    or gestor_id = auth.uid()
  );

-- 3) Helper: "sou o gestor deste colaborador?" ---------------------------------
--    SECURITY DEFINER => lê profiles ignorando RLS, então pode ser usado em
--    policies de OUTRAS tabelas sem recursão.
create or replace function public.is_gestor(colaborador uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = colaborador and gestor_id = auth.uid()
  );
$$;

-- 4) Tabela ausencias (recessos, folgas e liberações) --------------------------
create table if not exists public.ausencias (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users (id),   -- dono/solicitante
  tipo          text not null check (tipo in ('recesso', 'folga', 'liberacao')),
  data_inicio   date not null,
  data_fim      date not null,
  periodo       text check (periodo in ('dia_todo', 'meio_periodo', 'manha', 'tarde')), -- só liberacao
  dias          numeric(4,1) not null,
  motivo        text,
  status        text not null default 'pendente'
                check (status in ('pendente', 'aguardando_rh', 'aprovada', 'recusada', 'cancelada')),
  decidido_por  uuid references auth.users (id),
  justificativa text,
  decidido_em   timestamptz,
  origem        text not null default 'colaborador'
                check (origem in ('colaborador', 'rh_retroativo')),
  created_at    timestamptz not null default now()
);

alter table public.ausencias enable row level security;

-- SELECT: o dono, RH/CFO, e o gestor do dono.
drop policy if exists ausencias_select on public.ausencias;
create policy ausencias_select
  on public.ausencias for select to authenticated
  using (
    user_id = auth.uid()
    or public.current_papel() in ('rh', 'cfo')
    or public.is_gestor(user_id)
  );

-- INSERT: o próprio dono solicita; RH/CFO pode lançar para terceiros (retroativo).
drop policy if exists ausencias_insert on public.ausencias;
create policy ausencias_insert
  on public.ausencias for insert to authenticated
  with check (
    user_id = auth.uid()
    or public.current_papel() in ('rh', 'cfo')
  );

-- UPDATE/DELETE: SEM policy para authenticated (negados de propósito).
-- As transições de estado (aprovar, homologar, recusar, cancelar) são feitas
-- EXCLUSIVAMENTE pelo backend com a service_role key, que ignora RLS e revalida
-- a autorização (gestor do dono / RH / CFO / dono) no código do service.

-- ============================================================================
-- FIM 0003.
--
-- SEED (rode DEPOIS de criar os usuários em Auth → Users; ajuste os e-mails):
--
-- -- 1. Promover alguém a líder:
-- -- update public.profiles
-- --   set papel = 'lider', cargo = 'Coordenador', setor = 'Pedagógico'
-- --   where id = (select id from auth.users where email = 'lider@brl.com');
--
-- -- 2. Vincular um colaborador ao líder e registrar a data de contratação
-- --    (a data_contrato alimenta o saldo de recesso: 10 dias a cada 6 meses):
-- -- update public.profiles
-- --   set papel = 'colaborador',
-- --       gestor_id = (select id from auth.users where email = 'lider@brl.com'),
-- --       cargo = 'Analista', setor = 'Pedagógico',
-- --       data_contrato = '2024-01-15'
-- --   where id = (select id from auth.users where email = 'colaborador@brl.com');
--
-- -- 3. (Opcional) RH também com data_contrato para ter saldo próprio:
-- -- update public.profiles
-- --   set data_contrato = '2023-06-01'
-- --   where id = (select id from auth.users where email = 'rh@brl.com');
-- ============================================================================
