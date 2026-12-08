-- ============================================================================
-- 0012_cultura.sql — Módulo Cultura organizacional: documentos institucionais.
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- Modelo:
--   documentos = tabela GENÉRICA de documentos institucionais no Storage.
--                A coluna `categoria` segmenta o uso: hoje 'cultura' (manual
--                de cultura, código de ética etc.); a futura aba/módulo
--                Documentos reaproveita a MESMA tabela com outra categoria.
--
-- Organograma: NÃO tem tabela própria — é DERIVADO de `profiles`
-- (id, nome, cargo, setor, gestor_id) e montado pelo backend em
-- GET /api/cultura/organograma. Nada a migrar aqui.
--
-- Leitura: a lista de documentos é visível a TODOS os autenticados (são
-- materiais institucionais); o ARQUIVO em si só sai por signed URL do backend.
-- Escritas são EXCLUSIVAS do backend (service_role) atrás de requireRole('rh');
-- por isso a tabela não tem policy de insert/update/delete.
-- ============================================================================

-- 1) documentos — metadados dos documentos institucionais ---------------------
create table if not exists public.documentos (
  id           uuid primary key default gen_random_uuid(),
  titulo       text not null,
  descricao    text,
  categoria    text not null default 'cultura',
  arquivo_path text,          -- key do objeto no bucket 'documentos'
  arquivo_nome text,          -- nome original do arquivo enviado
  ordem        int not null default 0,
  criado_por   uuid references auth.users (id),
  created_at   timestamptz not null default now()
);

alter table public.documentos enable row level security;

-- SELECT: todos os autenticados leem a lista (documentos institucionais).
drop policy if exists documentos_select on public.documentos;
create policy documentos_select
  on public.documentos for select to authenticated
  using ( true );

-- SEM policy de insert/update/delete (tudo via backend service_role + requireRole('rh')).

-- 2) Storage: bucket PRIVADO de documentos ------------------------------------
-- SEM policies de storage de propósito: nenhum acesso direto pelo client.
-- Upload/remoção (RH) e download (signed URL de 300s para qualquer autenticado)
-- acontecem exclusivamente pelo backend com a service_role key.
insert into storage.buckets (id, name, public)
values ('documentos', 'documentos', false)
on conflict (id) do nothing;

-- ============================================================================
-- FIM 0012.
-- ============================================================================
