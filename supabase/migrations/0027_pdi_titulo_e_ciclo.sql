-- ============================================================================
-- 0027_pdi_titulo_e_ciclo.sql — Título da meta objetiva + etapa e início do ciclo do PDI.
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- Contexto:
--   Três lacunas apontadas na revisão do RH, todas por falta de coluna:
--
--   1) `metas` só tinha `descricao`. O original separa "Nome da meta" (o rótulo
--      curto que aparece no cartão) da "Descrição" (o que precisa ser alcançado).
--      Sem o título, o cartão usava a descrição inteira como cabeçalho.
--
--   2) O ciclo do PDI tem SEIS etapas (Diagnóstico → Fechamento), mas o único
--      campo de progresso era `pdi_planos.status`, com três valores — e que
--      significa outra coisa: se o PLANO está em rascunho, ativo ou encerrado.
--      Um plano `ativo` pode estar na etapa 1 ou na 5. São eixos diferentes.
--
--   3) Os seis registros de acompanhamento têm data (`pdi_checkins.data`), mas
--      nada guardava o INÍCIO do ciclo — `ciclo` é texto livre ('2026.1'), do
--      qual não se deriva data nenhuma. Com `data_inicio`, o formulário sugere
--      as datas dos marcos (início, +30, +60, +90, +6 meses) em vez de exigir
--      que o líder calcule cinco datas na mão.
--
-- RLS: as três tabelas já têm policies (0005) que valem por linha, não por
-- coluna — coluna nova é coberta automaticamente. As escritas continuam sendo
-- só do service_role, via backend. Nada a mudar aqui.
--
-- DADO EXISTENTE: nenhuma linha é alterada. `titulo` e `data_inicio` entram
-- NULL, e `etapa` entra NULL de propósito — ver a justificativa abaixo.
-- ============================================================================

-- 1) Título da meta objetiva --------------------------------------------------
alter table public.metas
  add column if not exists titulo text;

comment on column public.metas.titulo is
  'Rótulo curto da meta, exibido como cabeçalho do cartão. NULL nas metas criadas antes de 0027 — a UI cai na `descricao` nesse caso.';

comment on column public.metas.descricao is
  'O que precisa ser alcançado. Continua obrigatória: é ela que descreve a meta quando não há título.';

-- 2) Etapa do ciclo do PDI ----------------------------------------------------
-- Texto e não número: 'execucao' se lê no SQL, 4 não. A ordem de exibição é do
-- frontend, então renumerar as etapas não invalidaria o dado gravado.
alter table public.pdi_planos
  add column if not exists etapa text;

-- `add column if not exists` não aceita check inline de forma idempotente:
-- a constraint vai à parte, recriada a cada execução.
alter table public.pdi_planos
  drop constraint if exists pdi_planos_etapa_check;

alter table public.pdi_planos
  add constraint pdi_planos_etapa_check
  check (etapa is null or etapa in
    ('diagnostico', 'conversa_1a1', 'plano', 'execucao', 'checkpoints', 'fechamento'));

-- NENHUM plano existente recebe etapa inferida, de propósito. `status` responde
-- outra pergunta (o plano está ativo?) e não diz em que ponto do ciclo a pessoa
-- está: chutar 'execucao' para todo plano ativo inventaria um progresso que
-- ninguém registrou. NULL faz a régua aparecer sem etapa marcada, e o líder
-- define a real na próxima abertura.
comment on column public.pdi_planos.etapa is
  'Etapa do ciclo de desenvolvimento (diagnostico|conversa_1a1|plano|execucao|checkpoints|fechamento). Eixo INDEPENDENTE de `status`: aquele diz se o plano está ativo, este diz onde a pessoa está no ciclo. NULL = ainda não registrada.';

comment on column public.pdi_planos.status is
  'Situação do PLANO (rascunho|ativo|encerrado). Não confundir com `etapa`, que é o ponto do ciclo.';

-- 3) Data de início do ciclo --------------------------------------------------
alter table public.pdi_planos
  add column if not exists data_inicio date;

comment on column public.pdi_planos.data_inicio is
  'Início do ciclo. Base para as datas sugeridas dos marcos de check-in (+30, +60, +90, +6 meses); o encerramento não tem data derivada. NULL = ciclo sem data definida, e os marcos ficam manuais.';

comment on column public.pdi_planos.ciclo is
  'Rótulo do ciclo em texto livre (ex.: ''2026.1''). Não é data — quem responde por data é `data_inicio`.';

-- ============================================================================
-- FIM 0027.
-- ============================================================================
