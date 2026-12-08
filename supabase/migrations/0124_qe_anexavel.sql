-- ============================================================================
-- 0124_qe_anexavel.sql — o RH passa a anexar também o QE (Inteligência
-- Emocional) feito fora do portal.
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- O PEDIDO (21/10/2026): na aba "Anexar testes", ao lado de IBC, DISC e MBTI,
-- um quarto tipo: QE. A 0110 deixou a IE de fora porque, naquela época, ela só
-- existia respondida aqui no portal. Agora há relatório de QE vindo de fora, e
-- ele é tratado exatamente como os outros três: documento da pessoa, base da
-- análise comportamental no PDI, fora do compilado.
--
-- O QE É A MESMA `ie` DE `teste_resultados` (0017): mesmo id, para que o PDI e
-- o compilado falem do mesmo teste. Anexar não toca a IE autorrespondida — são
-- tabelas separadas pelo mesmo motivo da 0110.
--
-- O QUE MUDA: só o `check` da coluna `teste`. RLS, índice e bucket ficam como
-- a 0110 os deixou.
--
-- ORDEM DE DEPLOY: o job de funções depende deste (deploy-supabase.yml).
-- Função nova sobre banco velho: o Postgres recusa o `ie` e o anexo falha com 500.
-- ============================================================================

-- O nome é o que o Postgres deu ao `check` escrito na coluna pela 0110.
alter table public.teste_anexos
  drop constraint if exists teste_anexos_teste_check;

alter table public.teste_anexos
  add constraint teste_anexos_teste_check
  check (teste in ('perfil', 'disc', 'mbti', 'ie'));

comment on table public.teste_anexos is
  'Relatórios de testes comportamentais feitos FORA do portal (IBC, DISC, MBTI, QE), anexados pelo RH sem digitar número. Base da análise comportamental no PDI. Não entram no compilado.';

-- ============================================================================
-- FIM 0124.
-- ============================================================================
