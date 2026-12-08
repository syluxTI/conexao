-- ============================================================================
-- 0084_metas_atrasada_e_inconclusa.sql — a meta objetiva ganha mais dois
-- desfechos.
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- O QUE MUDA:
--   O check de `metas.status` passa de ('andamento', 'cumprida') para
--   ('andamento', 'cumprida', 'atrasada', 'inconclusa').
--
-- POR QUÊ:
--   O banco só sabia dizer se a meta tinha sido entregue ou não. Na tela, tudo
--   o que passou do prazo caía no mesmo bloco — "Metas não alcançadas" —, e ali
--   dentro conviviam três coisas diferentes:
--
--     a que foi entregue depois do prazo   → hoje `atrasada`
--     a que o líder encerrou sem entrega   → hoje `inconclusa`
--     a que venceu e ninguém olhou         → continua sendo `vencida`
--
--   As duas primeiras são DECISÃO de quem fecha a meta; a terceira é ausência
--   de decisão. Juntá-las apagava exatamente o que o RH queria ler no relatório
--   da diretoria: entrega fora do prazo ainda é entrega, meta abandonada não é.
--
-- `vencida` CONTINUA FORA DO BANCO, de propósito:
--   ela é derivada da data (`data_venc < hoje` e status ainda `andamento`), em
--   `statusDaMeta`. Gravá-la exigiria um job diário para virar a coluna à
--   meia-noite — e um dia em que o job não rodasse seria um dia de relatório
--   errado, sem erro e sem log. Derivada, ela está sempre certa.
--
-- CONCLUIDA_EM:
--   o backend grava a data para `cumprida` e `atrasada` (houve entrega, e a
--   data em que veio é o que o relatório precisa) e limpa para `inconclusa` e
--   `andamento` — carimbar data de conclusão no que não foi concluído diria
--   que foi. Ver `atualizarMeta` em `feedbackPdi.service.ts`.
--
-- DADO EXISTENTE:
--   nada é convertido. Toda meta antiga continua `andamento` ou `cumprida`, que
--   seguem válidas — este check só AMPLIA o conjunto aceito. Reclassificar o
--   passado é decisão do RH, meta a meta, pela tela.
-- ============================================================================

alter table public.metas
  drop constraint if exists metas_status_check;

alter table public.metas
  add constraint metas_status_check
  check (status in ('andamento', 'cumprida', 'atrasada', 'inconclusa'));

comment on column public.metas.status is
  'Desfecho da meta: andamento (aberta), cumprida (entregue no prazo), atrasada (entregue fora do prazo) ou inconclusa (encerrada sem entrega). `vencida` NÃO é gravada — é derivada de data_venc pelo frontend, para a meta que passou do prazo sem desfecho.';

comment on column public.metas.concluida_em is
  'Data em que a meta foi fechada com entrega. Preenchida para cumprida e atrasada; NULL para andamento e inconclusa.';
