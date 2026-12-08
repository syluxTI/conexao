-- ============================================================================
-- 0010_vagas.sql — Módulo Vagas: recrutamento + candidatura pública com CV.
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- Modelo:
--   vagas        = posições em recrutamento (pipeline por etapa, SLA, sigilo).
--   candidaturas = inscrições PÚBLICAS (sem login) com currículo no Storage.
--
-- Leitura: RH/CFO veem tudo; líder vê apenas vagas com visibilidade 'visivel'
-- (vagas sigilosas, ex.: substituição confidencial, ficam fora do seu escopo).
-- Candidaturas contêm dados pessoais de terceiros (LGPD) → só RH/CFO leem.
--
-- Escritas são EXCLUSIVAS do backend (service_role): as do RH atrás de
-- requireRole('rh','cfo') e a candidatura por rota PÚBLICA que valida forma e
-- arquivo; por isso nenhuma tabela tem policy de insert/update/delete.
-- ============================================================================

-- 1) vagas — posições em recrutamento -----------------------------------------
create table if not exists public.vagas (
  id                uuid primary key default gen_random_uuid(),
  cargo             text not null,
  setor             text,
  descricao         text,
  requisitos        text,
  responsabilidades text,
  tipo_contrato     text check (tipo_contrato in ('clt', 'pj', 'estagio', 'temporario')),
  modelo_trabalho   text check (modelo_trabalho in ('presencial', 'hibrido', 'remoto')),
  faixa_salarial    text,
  lider_responsavel text,
  sla_dias          int,
  etapa             text not null default 'divulgacao'
                      check (etapa in ('divulgacao', 'triagem', 'entrevistas',
                                       'testes', 'proposta', 'pausada', 'cancelada')),
  status            text not null default 'aberta'
                      check (status in ('aberta', 'fechada')),
  visibilidade      text not null default 'visivel'
                      check (visibilidade in ('visivel', 'sigilosa')),
  abertura          date default current_date,
  preenchimento     date,
  criado_por        uuid references auth.users (id),
  created_at        timestamptz not null default now()
);

alter table public.vagas enable row level security;

-- SELECT: RH/CFO veem tudo; líder vê apenas vagas não sigilosas.
drop policy if exists vagas_select on public.vagas;
create policy vagas_select
  on public.vagas for select to authenticated
  using (
    public.current_papel() in ('rh', 'cfo')
    or (public.current_papel() = 'lider' and visibilidade = 'visivel')
  );

-- SEM policy de insert/update/delete (tudo via backend service_role).

-- 2) candidaturas — inscrições públicas (dados pessoais de terceiros) ---------
create table if not exists public.candidaturas (
  id         uuid primary key default gen_random_uuid(),
  vaga_id    uuid not null references public.vagas (id) on delete cascade,
  nome       text not null,
  email      text,
  whatsapp   text,
  area       text,
  cv_path    text,          -- key do objeto no bucket 'curriculos'
  cv_nome    text,          -- nome original do arquivo enviado
  created_at timestamptz not null default now()
);

alter table public.candidaturas enable row level security;

-- SELECT: candidaturas restritas ao RH e CFO (LGPD — dados de terceiros).
drop policy if exists candidaturas_select on public.candidaturas;
create policy candidaturas_select
  on public.candidaturas for select to authenticated
  using ( public.current_papel() in ('rh', 'cfo') );

-- SEM policy de insert/update/delete (tudo via backend service_role).

-- 3) Storage: bucket PRIVADO de currículos ------------------------------------
-- SEM policies de storage de propósito: nenhum acesso direto pelo client.
-- Upload (candidatura pública) e download (signed URL de 120s para RH/CFO)
-- acontecem exclusivamente pelo backend com a service_role key.
insert into storage.buckets (id, name, public)
values ('curriculos', 'curriculos', false)
on conflict (id) do nothing;

-- ============================================================================
-- FIM 0010.
-- ============================================================================
