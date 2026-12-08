-- ============================================================================
-- 0130_agendado_na_mesa_do_financeiro.sql — o legado `agendado` passa a ler
-- "Pagar" e a esperar o Financeiro marcar "Pago" (28/10/2026).
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- O QUE MUDA
--
--   Nada no check de status: `agendado` continua existindo, com a data de
--   pagamento e a competência que carrega, e a folha continua descontando.
--   O que muda é o que ele SIGNIFICA para a fila: antes das etapas (0127),
--   "agendar" era o CFO liberando o adiantamento com a data — ou seja, era a
--   assinatura do CFO. Essas linhas nunca receberam o carimbo `aprovado_cfo_*`,
--   porque ele não existia.
--
-- POR QUE CARIMBAR
--
--   A 0129 exige o carimbo do CFO em toda `paga`. O Financeiro vai marcar as
--   linhas `agendado` como "Pago" pela mesma rota das outras — e sem o
--   carimbo o Postgres recusaria a escrita, com um erro de constraint que a
--   tela mostraria como "não foi possível aprovar". O carimbo é a verdade do
--   fluxo antigo escrita no lugar que o fluxo novo lê: quem agendou foi quem
--   liberou (`decidido_por`), e a data é a mais próxima que existe da decisão.
-- ============================================================================

update public.adiantamentos
   set aprovado_cfo_por = coalesce(aprovado_cfo_por, decidido_por),
       aprovado_cfo_em  = coalesce(aprovado_cfo_em, data_pagamento::timestamptz, created_at)
 where status = 'agendado'
   and aprovado_cfo_em is null;

comment on column public.adiantamentos.aprovado_cfo_em is
  'Quando o CFO aprovou a 1ª etapa. NULL = nunca chegou ao Financeiro. Nas linhas `agendado` de antes das etapas, a 0130 o preenche com a liberação do fluxo antigo, que era do CFO.';

comment on column public.adiantamentos.status is
  'Etapa do pedido (0130). aguardando_cfo → aprovado_para_pagamento ("Pagar") → paga; recusado é terminal, salvo pelo Financeiro, que alterna o fim entre pago e reprovado, e pelo retroceder. `aguardando_cro` e `solicitado` são legado lido como a mesa do CFO; `agendado` é legado lido como "Pagar" (mesa do Financeiro) e CONTINUA descontando na folha.';

-- ============================================================================
-- FIM 0130.
-- ============================================================================
