-- ============================================================================
-- 0032_atas_reuniao.sql — Atas de reunião (aba do módulo Feedback & PDI).
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- Contexto:
--   O original tem CINCO abas em Feedback & PDI — PDI, Feedback, Metas,
--   Avaliação 360 e Atas de reuniões. O portal tinha só as três primeiras.
--   Esta migration traz as atas: tema, data, participantes, anotações,
--   decisões e a transcrição em anexo.
--
-- QUEM VÊ O QUÊ:
--   O setor da reunião é o que define a visibilidade — é assim no original
--   ("Setor da reunião · define quem pode ver a ata"). A regra completa:
--     - RH e C-level veem todas;
--     - reunião SEM setor é da empresa toda e todo mundo vê;
--     - quem é do setor da reunião vê;
--     - quem participou vê, mesmo sendo de outro setor.
--   O último caso importa: reunião de projeto costuma juntar gente de setores
--   diferentes, e quem esteve na sala não pode ficar sem a ata.
--
-- RLS: SELECT pela regra acima. NENHUMA policy de escrita — criar, editar e
-- remover passa pelo backend com service_role, como no resto do projeto.
-- ============================================================================

-- 1) Helper: o setor de quem está pedindo ------------------------------------
-- SECURITY DEFINER pelo mesmo motivo de `current_papel()` (0001): ler `profiles`
-- de dentro de uma policy de outra tabela dispararia a RLS de `profiles` e
-- entraria em recursão.
create or replace function public.meu_setor()
returns text
language sql
security definer
set search_path = public
stable
as $$
  select setor from public.profiles where id = auth.uid()
$$;

comment on function public.meu_setor() is
  'Setor do usuário autenticado. SECURITY DEFINER para poder ser usado dentro de policies sem recursão de RLS.';

-- 2) A ata --------------------------------------------------------------------
create table if not exists public.atas_reuniao (
  id            uuid primary key default gen_random_uuid(),
  tema          text not null,
  data          date not null,
  -- NULL = reunião da empresa toda (o "Geral · todos os setores" do original)
  setor         text,
  notas         text,
  decisoes      text,
  prox_data     date,
  -- transcrição opcional (PDF ou Word), no bucket privado `documentos`
  arquivo_path  text,
  arquivo_nome  text,
  autor_id      uuid not null references auth.users (id),
  created_at    timestamptz not null default now()
);

comment on table public.atas_reuniao is
  'Ata de reunião. `setor` NULL significa reunião da empresa toda; do contrário, define quem enxerga (ver policy).';

create index if not exists atas_reuniao_data_idx on public.atas_reuniao (data desc);

-- 3) Participantes ------------------------------------------------------------
-- Tabela à parte, e não um array de nomes como no protótipo: participante é
-- gente do portal, e referenciar o usuário deixa a lista sobreviver a uma
-- correção de nome na ficha.
create table if not exists public.ata_participantes (
  ata_id   uuid not null references public.atas_reuniao (id) on delete cascade,
  user_id  uuid not null references auth.users (id) on delete cascade,
  primary key (ata_id, user_id)
);

create index if not exists ata_participantes_user_idx on public.ata_participantes (user_id);

-- 4) RLS ----------------------------------------------------------------------
alter table public.atas_reuniao enable row level security;
alter table public.ata_participantes enable row level security;

-- A regra de visibilidade vive num helper SECURITY DEFINER, e não escrita duas
-- vezes nas policies, por um motivo concreto: a policy da ata precisa consultar
-- os participantes, e a dos participantes precisa consultar a ata — uma
-- chamando a outra dá `infinite recursion detected in policy` (42P17) e a
-- listagem inteira para de responder. SECURITY DEFINER lê as duas tabelas sem
-- disparar as policies delas, quebrando o ciclo.
create or replace function public.pode_ver_ata(p_ata uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1
      from public.atas_reuniao a
     where a.id = p_ata
       and (
         public.current_papel() in ('rh', 'cfo')
         or a.setor is null
         or a.setor = public.meu_setor()
         or exists (
           select 1 from public.ata_participantes p
            where p.ata_id = a.id and p.user_id = auth.uid()
         )
       )
  )
$$;

comment on function public.pode_ver_ata(uuid) is
  'Quem enxerga a ata: RH/C-level, reunião sem setor (empresa toda), gente do setor da reunião, ou quem participou. SECURITY DEFINER para as duas policies poderem usá-la sem recursão.';

drop policy if exists atas_reuniao_select on public.atas_reuniao;
create policy atas_reuniao_select
  on public.atas_reuniao for select to authenticated
  using ( public.pode_ver_ata(id) );

-- A lista de participantes acompanha a visibilidade da própria ata: sem isto,
-- a ata apareceria sem os nomes de quem estava na reunião.
drop policy if exists ata_participantes_select on public.ata_participantes;
create policy ata_participantes_select
  on public.ata_participantes for select to authenticated
  using ( public.pode_ver_ata(ata_id) );

-- SEM policy de insert/update/delete nas duas: escrita é service_role.

-- ============================================================================
-- FIM 0032.
-- ============================================================================
