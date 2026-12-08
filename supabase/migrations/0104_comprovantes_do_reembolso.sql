-- ============================================================================
-- 0104_comprovantes_do_reembolso.sql — o reembolso passa a aceitar VÁRIOS
-- comprovantes, não um só.
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- O PEDIDO:
--   Uma despesa reembolsável raramente cabe num arquivo. A corrida de ida e a
--   de volta são dois recibos; o almoço da equipe é a nota e o comprovante do
--   cartão. Até aqui o líder escolhia UM, e o resto chegava por WhatsApp — ou
--   seja, fora da trilha que o §15 exige.
--
-- POR QUE UMA COLUNA JSONB, E NÃO UMA TABELA FILHA:
--   O anexo não tem vida própria: não se decide, não se audita e não se lê
--   sozinho — ele existe para ser aberto a partir da solicitação. Uma tabela
--   filha exigiria policy nova para dizer exatamente o que a policy da 0056 já
--   diz, e duas réguas para a mesma pergunta divergem na primeira mudança (é o
--   mesmo raciocínio que a 0092 usa para não criar tabela por tipo). Em coluna,
--   o RLS da LINHA já protege os anexos dela, de graça e para sempre.
--
-- A FORMA DE CADA ITEM: {"path": "<key no bucket>", "nome": "<nome original>"}
--   Os mesmos dois campos que `comprovante_path`/`comprovante_nome` guardavam —
--   `path` é a key do bucket PRIVADO `comprovantes` (0057), nunca uma URL, e
--   `nome` é o nome original, porque a key é sanitizada e com UUID na frente.
--
-- AS DUAS COLUNAS ANTIGAS FICAM, e apontando para o PRIMEIRO anexo:
--   1. a nota fiscal (0058) continua sendo UM arquivo, e o check
--      `solicitacoes_nota_fiscal_completa` exige `comprovante_path is not null`;
--   2. ficha antiga é dado legado — apagá-las obrigaria este arquivo a acertar
--      o passado para o código novo funcionar, e é exatamente o que o CLAUDE.md
--      manda não fazer. O backfill abaixo traz o passado para a forma nova sem
--      destruir a antiga, e o service lê a lista com fallback nas duas.
--
-- RLS NÃO MUDA: a policy de select da 0056 é por LINHA, e a coluna nova entra
-- nela sozinha. Escrita só pelo backend (service_role), como todas as outras.
--
-- ORDEM DE DEPLOY: o job de funções depende deste (deploy-supabase.yml). Banco
-- novo + função velha funciona (a coluna nasce com default e ninguém a escreve
-- ainda); função nova + banco velho NÃO — o insert do reembolso citaria uma
-- coluna que não existe e o Postgres recusaria a escrita inteira.
-- ============================================================================

-- 1) A lista de anexos -------------------------------------------------------------
alter table public.solicitacoes_financeiras
  add column if not exists comprovantes jsonb not null default '[]'::jsonb;

-- Array, sempre — nem objeto, nem null. O código lê `.length` e itera; um
-- objeto solto ali viraria erro de runtime no lugar mais escondido possível (a
-- signed URL de um anexo), e não na escrita que o criou.
alter table public.solicitacoes_financeiras
  drop constraint if exists solicitacoes_comprovantes_array;

alter table public.solicitacoes_financeiras
  add constraint solicitacoes_comprovantes_array
  check (jsonb_typeof(comprovantes) = 'array');

comment on column public.solicitacoes_financeiras.comprovantes is
  'Reembolso: os anexos da despesa, na ordem em que foram enviados — [{"path": "<key do bucket privado comprovantes>", "nome": "<nome original>"}]. `path` NÃO é URL (§6 da ARCHITECTURE): o backend assina por 5 min. `comprovante_path`/`comprovante_nome` seguem apontando para o PRIMEIRO item, porque a nota fiscal é de um arquivo só e as fichas antigas só têm eles.';

-- 2) O passado na forma nova -------------------------------------------------------
-- Toda linha que já tinha anexo passa a ter a lista de um item. Condicionada a
-- `comprovantes = '[]'` para ser idempotente: rodar de novo não duplica o item
-- nem desfaz um reembolso que já nasceu com três.
update public.solicitacoes_financeiras
   set comprovantes = jsonb_build_array(
         jsonb_build_object('path', comprovante_path, 'nome', coalesce(comprovante_nome, 'comprovante'))
       )
 where comprovante_path is not null
   and comprovantes = '[]'::jsonb;

-- ============================================================================
-- FIM 0104.
-- ============================================================================
