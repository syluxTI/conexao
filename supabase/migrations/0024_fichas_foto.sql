-- ============================================================================
-- 0024_fichas_foto.sql — Foto do prestador na ficha de Cadastro.
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- Modelo:
--   fichas.foto_path = key da foto no bucket privado 'fotos-prestadores'
--                      (formato `<user_id>/<uuid>-<nome-sanitizado>`).
--   fichas.foto_nome = nome original do arquivo enviado pelo RH.
--   O campo legado `foto_url` (URL solta) fica intocado.
--
-- Upload (RH) e download (signed URL de 300s para RH/CFO) acontecem
-- EXCLUSIVAMENTE pelo backend com a service_role key — por isso o bucket é
-- privado e NÃO tem policies de storage (nenhum acesso direto pelo client).
-- ============================================================================

-- 1) fichas — colunas da foto ------------------------------------------------
alter table public.fichas add column if not exists foto_path text;
alter table public.fichas add column if not exists foto_nome text;

-- 2) Storage: bucket PRIVADO das fotos dos prestadores -----------------------
insert into storage.buckets (id, name, public)
values ('fotos-prestadores', 'fotos-prestadores', false)
on conflict (id) do nothing;

-- ============================================================================
-- FIM 0024.
-- ============================================================================
