-- ============================================================================
-- 0002_seguranca_modulos.sql — Padrões de segurança dos módulos sensíveis
-- APLIQUE QUANDO FOR CONSTRUIR CADA MÓDULO (não é necessário para o login).
-- Implementa os §4, §6 e §7 do docs/ARCHITECTURE.md. Rode por partes.
-- ============================================================================

-- ────────────────────────────────────────────────────────────────────────────
-- A) TRILHA DE ACEITE DO CÓDIGO DE CONDUTA (append-only, valor jurídico) — §7
-- ────────────────────────────────────────────────────────────────────────────
create table if not exists public.aceites_conduta (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users (id),
  documento_id  uuid not null,
  versao        text not null,        -- versão do documento aceito
  hash_sha256   text not null,        -- hash do PDF aceito (prova de conteúdo)
  aceito_em     timestamptz not null default now()
);

alter table public.aceites_conduta enable row level security;

-- Usuário registra o PRÓPRIO aceite e lê o próprio histórico; RH lê tudo.
drop policy if exists aceites_insert_own on public.aceites_conduta;
create policy aceites_insert_own
  on public.aceites_conduta for insert to authenticated
  with check ( user_id = auth.uid() );

drop policy if exists aceites_select_own on public.aceites_conduta;
create policy aceites_select_own
  on public.aceites_conduta for select to authenticated
  using ( user_id = auth.uid() or public.current_papel() = 'rh' );

-- IMUTABILIDADE: ninguém (nem admin da aplicação) atualiza/apaga.
-- Sem policy de update/delete + revoke no privilégio => bloqueado de fato.
revoke update, delete on public.aceites_conduta from authenticated;

-- ────────────────────────────────────────────────────────────────────────────
-- B) NR-1 / DENÚNCIA ANÔNIMA — anonimato arquitetural — §4
--    A tabela de respostas NÃO tem coluna de identidade. Quem já respondeu fica
--    numa tabela SEPARADA, sem FK para a resposta => juntar é impossível.
-- ────────────────────────────────────────────────────────────────────────────
create table if not exists public.nr1_ciclos (
  id        uuid primary key default gen_random_uuid(),
  titulo    text not null,
  aberto    boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.nr1_respostas (
  id         uuid primary key default gen_random_uuid(),
  ciclo_id   uuid not null references public.nr1_ciclos (id),
  setor      text not null,              -- dimensão de agregação, NUNCA identidade
  respostas  jsonb not null,
  created_at timestamptz not null default now()
);

-- Controle de participação — separado, sem vínculo com a resposta.
create table if not exists public.nr1_participacao (
  user_id   uuid not null references auth.users (id),
  ciclo_id  uuid not null references public.nr1_ciclos (id),
  respondeu_em timestamptz not null default now(),
  primary key (user_id, ciclo_id)
);

alter table public.nr1_respostas    enable row level security;
alter table public.nr1_participacao enable row level security;

-- Colaborador INSERE resposta anônima (não lê de volta) e marca a própria
-- participação. NINGUÉM (nem RH) faz SELECT direto em nr1_respostas.
drop policy if exists nr1_resp_insert on public.nr1_respostas;
create policy nr1_resp_insert
  on public.nr1_respostas for insert to authenticated
  with check ( true );

drop policy if exists nr1_part_self on public.nr1_participacao;
create policy nr1_part_self
  on public.nr1_participacao for all to authenticated
  using ( user_id = auth.uid() ) with check ( user_id = auth.uid() );

-- Bloqueia SELECT direto na tabela crua (o RH só vê pelo agregado abaixo).
revoke select on public.nr1_respostas from authenticated;

-- Saída para o RH: SOMENTE agregados, com k-anonimato (esconde célula n < 5).
create or replace function public.nr1_agregado(p_ciclo uuid)
returns table (setor text, total bigint)
language sql
stable
security definer
set search_path = public
as $$
  select r.setor, count(*)::bigint as total
  from public.nr1_respostas r
  where r.ciclo_id = p_ciclo
    and public.current_papel() = 'rh'   -- só RH executa com retorno
  group by r.setor
  having count(*) >= 5;                  -- k-anonimato mínimo
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- C) STORAGE DE PDFs — buckets PRIVADOS + acesso por dono/papel — §6
--    Buckets são privados (public=false). A entrega ao usuário é sempre por
--    signed URL de curta duração, gerada pelo BACKEND após checar papel/dono.
--    Convenção de caminho: <bucket>/<user_id>/arquivo.pdf
-- ────────────────────────────────────────────────────────────────────────────
insert into storage.buckets (id, name, public)
values ('documentos-pessoais', 'documentos-pessoais', false)
on conflict (id) do nothing;

-- Dono lê os próprios arquivos (1º segmento do caminho = user_id); RH lê todos.
drop policy if exists storage_docs_select_own on storage.objects;
create policy storage_docs_select_own
  on storage.objects for select to authenticated
  using (
    bucket_id = 'documentos-pessoais'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or public.current_papel() = 'rh'
    )
  );

-- ============================================================================
-- FIM 0002. Repita o padrão (tabela + enable RLS + policies por tier) para os
-- demais módulos, seguindo a tabela de tiers do §3 do ARCHITECTURE.md.
-- ============================================================================
