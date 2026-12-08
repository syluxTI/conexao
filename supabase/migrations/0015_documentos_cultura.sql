-- ============================================================================
-- 0015_documentos_cultura.sql — Cultura: slots FIXOS dos 5 documentos
-- institucionais (abas dedicadas no frontend).
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- Modelo:
--   documentos.chave = identificador ESTÁVEL do slot (ex.: 'manual_cultura').
--   O frontend associa cada aba ao registro pela chave; o RH só ANEXA ou
--   SUBSTITUI o PDF de cada slot (PUT /api/cultura/documentos/:id) — os slots
--   não são criados nem removidos pela interface.
--
-- O seed cria os 5 slots SEM arquivo (arquivo_path NULL): a aba mostra
-- "Documento ainda não enviado." até o RH publicar o PDF.
-- ============================================================================

-- 1) documentos.chave — identificador estável do slot ------------------------
alter table public.documentos add column if not exists chave text;

-- Única quando preenchida (documentos avulsos seguem com chave NULL).
create unique index if not exists documentos_chave_uk
  on public.documentos (chave)
  where chave is not null;

-- 2) Seed dos 5 slots de documento da Cultura --------------------------------
-- on conflict na unique parcial: rodar de novo NÃO duplica nem sobrescreve.
insert into public.documentos (titulo, categoria, chave, ordem) values
  ('Manual de Cultura',                    'cultura', 'manual_cultura',     1),
  ('Manual do Colaborador',                'cultura', 'manual_colaborador', 2),
  ('Código de Ética e Conduta',            'cultura', 'codigo_etica',       3),
  ('Pagamento de Prestadores em Eventos',  'cultura', 'pagamento_eventos',  4),
  ('Governança do RH',                     'cultura', 'governanca_rh',      5)
on conflict (chave) where chave is not null do nothing;

-- ============================================================================
-- FIM 0015.
-- ============================================================================
