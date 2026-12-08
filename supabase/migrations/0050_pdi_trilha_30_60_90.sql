-- ============================================================================
-- 0050_pdi_trilha_30_60_90.sql — a meta de PDI passa a ser classificada por
-- HORIZONTE (30/60/90 dias), e não pelo modelo de aprendizagem 70-20-10.
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- (0047, 0048 e 0049 estão em PRs abertas. Os números ficam reservados.)
--
-- POR QUE MUDA:
--   `trilha` guardava `70_pratica / 20_social / 10_formal` — o modelo 70-20-10,
--   que descreve COMO a pessoa aprende: 70% na prática, 20% com os outros, 10%
--   em treinamento formal. Isso NÃO veio do protótipo; foi decisão nossa, e não
--   é como o RH da BRL organiza o PDI.
--
--   A classificação passa a ser o HORIZONTE da ação: 30, 60 ou 90 dias. É o
--   mesmo eixo dos check-ins do ciclo ("início, 30/60/90 dias, 6 meses e
--   encerramento"), então o plano inteiro passa a falar uma língua só.
--
-- SEM CONVERSÃO DE DADO:
--   `pdi_metas` está VAZIA em produção — conferido antes de escrever isto. Não
--   há de-para a fazer entre "70% prática" e "30 dias", que seriam invenção:
--   são eixos diferentes, e nenhum valor antigo tem tradução honesta para o
--   novo. Se houvesse dado, esta migration teria de parar e perguntar.
--
-- `prazo_dias` SAI:
--   Com o horizonte virando 30/60/90, um campo livre de prazo em dias ao lado
--   guardaria a mesma informação duas vezes — e duas fontes para o mesmo dado é
--   a receita para elas divergirem.
-- ============================================================================

-- 1) A trilha passa a ser o horizonte ----------------------------------------
alter table public.pdi_metas
  drop constraint if exists pdi_metas_trilha_check;

-- Qualquer valor do modelo antigo vira NULL: não existe tradução de
-- "70% prática" para "30 dias". Na prática não afeta linha nenhuma (a tabela
-- está vazia), mas deixa a migration correta se rodar noutro ambiente.
update public.pdi_metas
   set trilha = null
 where trilha in ('70_pratica', '20_social', '10_formal');

alter table public.pdi_metas
  add constraint pdi_metas_trilha_check
  check (trilha in ('30_dias', '60_dias', '90_dias'));

comment on column public.pdi_metas.trilha is
  'Horizonte da ação de desenvolvimento: 30, 60 ou 90 dias. O mesmo eixo dos check-ins do ciclo. Substituiu o modelo 70-20-10 na 0050.';

-- 2) O prazo em dias sai ------------------------------------------------------
alter table public.pdi_metas
  drop column if exists prazo_dias;

-- ============================================================================
-- FIM 0050.
-- ============================================================================
