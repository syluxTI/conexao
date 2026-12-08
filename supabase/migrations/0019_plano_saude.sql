-- ============================================================================
-- 0019_plano_saude.sql — Módulo Plano de saúde: adesão do colaborador.
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- Modelo:
--   plano_saude_adesao     = manifestação de interesse do colaborador no plano
--                            (1 por usuário — unique user_id). O RH/CFO conduz
--                            a cotação e define o status.
--   plano_saude_dependente = dependentes informados na adesão (cascade).
--
-- LGPD: dado de SAÚDE é sensível. O SELECT é restrito ao PRÓPRIO dono e aos
-- papéis rh/cfo — nem líderes veem as adesões dos demais.
--
-- Convenção (padrão único do banco): user_id = dono do registro (auth.users).
-- Escritas são EXCLUSIVAS do backend (service_role) atrás de requireAuth/
-- requireRole; por isso nenhuma tabela tem policy de insert/update/delete.
-- ============================================================================

-- 1) plano_saude_adesao — adesão/interesse no plano (1 por colaborador) --------
create table if not exists public.plano_saude_adesao (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users (id) unique,

  -- Contato e dados pessoais (pré-preenchidos a partir de fichas).
  email         text,
  nascimento    date,
  celular       text,

  -- Vínculo com a empresa.
  vinculo       text check (vinculo in ('clt', 'pj', 'outro')),
  vinculo_outro text,            -- descrição quando vinculo = 'outro'
  abertura_cnpj date,
  cnpj          text,
  estado_civil  text,

  -- Produto de interesse.
  produto       text check (produto in (
                  'bronze_regional', 'prata_nacional_qc', 's750_nacional_apto', 'outro'
                )),
  produto_outro text,            -- descrição quando produto = 'outro'

  confirmado    boolean not null default false,  -- ciência/veracidade dos dados

  -- Condução pelo RH/CFO.
  status        text not null default 'solicitado'
                check (status in ('solicitado', 'em_cotacao', 'ativo', 'recusado', 'cancelado')),
  status_obs    text,
  decidido_por  uuid references auth.users (id),

  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

alter table public.plano_saude_adesao enable row level security;

-- SELECT: o dono e RH/CFO (dado de saúde = sensível; ninguém mais).
drop policy if exists plano_saude_adesao_select on public.plano_saude_adesao;
create policy plano_saude_adesao_select
  on public.plano_saude_adesao for select to authenticated
  using ( user_id = auth.uid() or public.current_papel() in ('rh', 'cfo') );

-- SEM policy de insert/update/delete (tudo via backend service_role).

-- 2) plano_saude_dependente — dependentes informados na adesão -----------------
create table if not exists public.plano_saude_dependente (
  id              uuid primary key default gen_random_uuid(),
  adesao_id       uuid not null references public.plano_saude_adesao (id) on delete cascade,
  nome            text not null,
  parentesco      text,
  data_nascimento date,
  cpf             text,
  created_at      timestamptz not null default now()
);

alter table public.plano_saude_dependente enable row level security;

-- SELECT: herda a visibilidade da adesão (dono ou RH/CFO).
drop policy if exists plano_saude_dependente_select on public.plano_saude_dependente;
create policy plano_saude_dependente_select
  on public.plano_saude_dependente for select to authenticated
  using (
    exists (
      select 1
        from public.plano_saude_adesao a
       where a.id = adesao_id
         and (a.user_id = auth.uid() or public.current_papel() in ('rh', 'cfo'))
    )
  );

-- SEM policy de insert/update/delete (tudo via backend service_role).

-- ============================================================================
-- FIM 0019.
-- ============================================================================
