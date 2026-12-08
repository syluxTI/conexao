-- ============================================================================
-- 0022_documentos.sql — Módulo Documentos: cofre institucional (RH/CFO).
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- Reaproveita a tabela `documentos` e o bucket privado 'documentos' criados
-- na 0012. Nada de tabela nova: a coluna `categoria` segmenta o uso.
--
-- RLS de SELECT ajustada para separar os dois usos:
--   categoria = 'cultura'  → leitura pública interna (todos os autenticados),
--                            como sempre foi no módulo Cultura;
--   demais categorias      → cofre geral, visível SÓ ao RH/CFO.
--
-- Escritas continuam EXCLUSIVAS do backend (service_role + requireRole),
-- por isso a tabela segue sem policy de insert/update/delete. O ARQUIVO em si
-- só sai por signed URL do backend (bucket privado, sem policies de storage).
-- ============================================================================

drop policy if exists documentos_select on public.documentos;
create policy documentos_select
  on public.documentos for select to authenticated
  using ( categoria = 'cultura' or public.current_papel() in ('rh', 'cfo') );

-- A listagem do cofre agrupa/filtra por categoria.
create index if not exists documentos_categoria_idx on public.documentos (categoria);

-- ============================================================================
-- FIM 0022.
-- ============================================================================
