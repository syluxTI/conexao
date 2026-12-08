-- ============================================================================
-- 0028_ficha_arquivos.sql — Anexos do bloco 10 da ficha (documentos do prestador).
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- Contexto:
--   O bloco 10 da ficha eram TRÊS CAMPOS DE TEXTO onde o RH colava uma URL
--   ("Comprovante de residência (URL)"). Nada garantia que o link existisse,
--   que apontasse para o documento certo ou que continuasse acessível — e o
--   arquivo vivia fora do portal, sem controle de quem abre.
--
--   Passa a ser upload de verdade, no bucket PRIVADO que a 0002 já criou para
--   isso ('documentos-pessoais', convenção <user_id>/arquivo). Nenhum bucket
--   novo: o que faltava era a tabela que amarra arquivo, dono e tipo.
--
-- POR QUE UMA TABELA, E NÃO COLUNAS:
--   A foto pessoal é "pode ser mais de uma" (é assim no original). N arquivos
--   não cabem em duas colunas de texto, e uma coluna com lista separada por
--   vírgula seria um array mal disfarçado.
--
-- NÃO CONFUNDIR com `fichas.foto_path` (migration 0024): aquela é a foto de
-- rosto usada nas artes do módulo Criativos — uma só, com finalidade de
-- divulgação. Esta tabela guarda a documentação anexada à ficha. Continuam
-- separadas de propósito; unificar as duas é decisão de produto, não de schema.
--
-- RLS: mesma regra de `fichas` — RH/CFO leem tudo, cada pessoa lê o que é seu.
-- SEM policy de escrita: gravação é service_role, pelo backend.
-- ============================================================================

-- 1) Tabela dos anexos --------------------------------------------------------
create table if not exists public.ficha_arquivos (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  tipo        text not null check (tipo in ('residencia', 'identidade', 'foto')),
  path        text not null,   -- key no bucket 'documentos-pessoais'
  nome        text not null,   -- nome original do arquivo
  tamanho     bigint,
  enviado_por uuid references auth.users (id),
  created_at  timestamptz not null default now()
);

comment on table public.ficha_arquivos is
  'Anexos do bloco 10 da ficha. `foto` aceita várias linhas por pessoa; `residencia` e `identidade`, uma só.';

comment on column public.ficha_arquivos.path is
  'Key no bucket privado documentos-pessoais, no formato <user_id>/<uuid>-<nome-sanitizado>.';

-- Residência e identidade são UMA por pessoa; foto pode ser várias.
-- Índice parcial e único: o banco recusa a segunda residência mesmo que uma
-- corrida de dois cliques passe pela checagem do backend.
create unique index if not exists ficha_arquivos_slot_unico
  on public.ficha_arquivos (user_id, tipo)
  where tipo in ('residencia', 'identidade');

create index if not exists ficha_arquivos_user_idx
  on public.ficha_arquivos (user_id, tipo);

-- 2) RLS ----------------------------------------------------------------------
alter table public.ficha_arquivos enable row level security;

drop policy if exists ficha_arquivos_select on public.ficha_arquivos;
create policy ficha_arquivos_select
  on public.ficha_arquivos for select to authenticated
  using ( public.current_papel() in ('rh', 'cfo') or user_id = auth.uid() );

-- SEM policy de insert/update/delete: toda escrita passa pelo backend com a
-- service_role, como no resto do módulo Cadastro.

-- 3) Bucket -------------------------------------------------------------------
-- Já criado pela 0002 ('documentos-pessoais', privado). O insert fica aqui só
-- para a migration ser autossuficiente em base nova.
insert into storage.buckets (id, name, public)
values ('documentos-pessoais', 'documentos-pessoais', false)
on conflict (id) do nothing;

-- 4) Campos legados de URL ----------------------------------------------------
-- `doc_residencia_url`, `doc_identidade_url` e `foto_url` continuam na tabela e
-- NÃO são migrados: são URLs digitadas à mão, que podem apontar para qualquer
-- lugar (ou lugar nenhum), e baixar esse conteúdo para dentro do bucket sem
-- alguém conferir seria trazer lixo com aparência de documento oficial. A ficha
-- segue exibindo o link antigo enquanto não houver anexo do tipo.
comment on column public.fichas.doc_residencia_url is
  'LEGADO: URL digitada à mão, anterior à 0028. O anexo de verdade vive em ficha_arquivos.';
comment on column public.fichas.doc_identidade_url is
  'LEGADO: URL digitada à mão, anterior à 0028. O anexo de verdade vive em ficha_arquivos.';
comment on column public.fichas.foto_url is
  'LEGADO: URL digitada à mão, anterior à 0028. O anexo de verdade vive em ficha_arquivos.';

-- ============================================================================
-- FIM 0028.
-- ============================================================================
