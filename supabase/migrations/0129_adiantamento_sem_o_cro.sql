-- ============================================================================
-- 0129_adiantamento_sem_o_cro.sql — o CRO sai do fluxo do adiantamento: o
-- pedido nasce na mesa do CFO e termina na do Financeiro (28/10/2026).
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- O QUE MUDA
--
--   antes (0127):  aguardando_cro ──CRO──► aguardando_cfo ──CFO──► aprovado_para_pagamento ──► paga
--   agora:                                 aguardando_cfo ──CFO──► aprovado_para_pagamento ──► paga
--                                                 │                          │
--                                              reprova                    reprova
--                                                 ▼                          ▼
--                                              recusado                   recusado ──Financeiro aprova──► paga
--
--   O CRO continua LENDO a fila (o `where` da `adiantamentos_da_gestao()` e a
--   `pessoas_das_diarias()` da 0127 ficam como estão); o que ele perde é toda
--   ação nela — e isso é dos dois services e das guardas de rota, não do banco.
--
-- POR QUE `aguardando_cro` FICA NO CHECK
--
--   O deploy roda MIGRATIONS ANTES DAS EDGE FUNCTIONS (deploy-supabase.yml, e
--   o job das funções depende do de migrations). Nessa janela a função ANTIGA
--   ainda está no ar e grava 'aguardando_cro' no pedido novo. Fora do check, o
--   Postgres recusaria a escrita e o pedido morreria na tela de quem está
--   pedindo. As linhas existentes são convertidas abaixo; o que escapar pela
--   janela é lido como a mesa do CFO pelo `etapaDe` dos três runtimes.
--
-- ⚠️ A RESTRIÇÃO DE CARIMBO É O RISCO DESTA MIGRATION. A 0127 exigia o carimbo
--    do CRO em toda linha de 'aguardando_cfo' para cima. Com o pedido nascendo
--    em 'aguardando_cfo' SEM carimbo nenhum, a restrição antiga recusaria todo
--    pedido novo — e recusaria também a conversão abaixo. Ela é reescrita
--    ANTES do update, e passa a exigir só o carimbo do CFO, nas duas etapas
--    que vêm depois dele.
-- ============================================================================

-- 1) A restrição de carimbo, sem o CRO --------------------------------------
-- Uma 'aprovado_para_pagamento' ou 'paga' sem o carimbo do CFO é dinheiro que
-- saiu sem a assinatura que a primeira etapa existe para exigir. O carimbo do
-- CRO deixa de ser exigido em qualquer status: a coluna fica como trilha do
-- que já foi assinado, e nada novo a preenche.
alter table public.adiantamentos
  drop constraint if exists adiantamentos_etapa_tem_carimbo;
alter table public.adiantamentos
  add constraint adiantamentos_etapa_tem_carimbo
  check (
    status in ('solicitado', 'agendado', 'aguardando_cro', 'aguardando_cfo', 'recusado')
    or (status = 'aprovado_para_pagamento' and aprovado_cfo_em is not null)
    or (status = 'paga'                    and aprovado_cfo_em is not null)
  );

-- 2) As linhas que já existem -------------------------------------------------
-- O que esperava o CRO passa a esperar o CFO: é o mesmo estado, "ninguém
-- decidiu ainda", e a mesa seguinte é a dele. Sem isto essas linhas ficariam
-- paradas para sempre, porque ninguém mais decide a etapa do CRO.
update public.adiantamentos
   set status = 'aguardando_cfo'
 where status in ('aguardando_cro', 'solicitado');

-- 3) O default e o comentário -------------------------------------------------
alter table public.adiantamentos
  alter column status set default 'aguardando_cfo';

comment on column public.adiantamentos.status is
  'Etapa do pedido (0129). aguardando_cfo → aprovado_para_pagamento → paga; recusado é terminal, salvo a reprovada pelo Financeiro, que ele mesmo volta a aprovar, e o retroceder. `aguardando_cro` (0127) e `solicitado` são legado lido como a mesa do CFO, e sobrevivem no check pela janela de deploy; `agendado` FICA, porque é dinheiro liberado que a folha desconta.';

comment on column public.adiantamentos.aprovado_cro_em is
  'Quando o CRO aprovou a 1ª etapa, enquanto ela existiu (0127 a 0129). Trilha histórica: nada novo a preenche, e nenhuma regra a exige.';

-- ============================================================================
-- FIM 0129.
-- ============================================================================
