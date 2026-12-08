-- ============================================================================
-- 0103_mensagens_do_formulario.sql — as duas mensagens que cercam o
-- questionário: a de ABERTURA (antes da primeira pergunta) e a de
-- ENCERRAMENTO (depois da última).
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- Contexto:
--   Quem recebe o link da pesquisa de desligamento entra e cai direto na
--   pergunta 1. Faltava o que se diz ANTES ("isto é confidencial, leva cinco
--   minutos") e DEPOIS ("obrigado — e o que vem agora"). Esse texto é do RH, e
--   até aqui a despedida era string fixa dentro do componente da página: mudar
--   uma palavra pedia deploy do frontend.
--
--   Vão no CABEÇALHO da pesquisa, e não numa tabela nova, porque são atributo da
--   pesquisa — um de cada, sem histórico e sem ordem. A quem consome, é o mesmo
--   `select *` que `buscarPesquisa` já faz.
--
-- NULL é a ausência da mensagem, e quem lê trata as duas assim:
--   • sem mensagem_inicial → o questionário abre na pergunta 1, sem tela extra
--     (tela de abertura em branco não informa nada);
--   • sem mensagem_final   → vale a despedida padrão da página.
--   O backend grava NULL para texto vazio ou só com espaços (`textoOuNull`), de
--   modo que apagar o campo no editor some com a tela, em vez de mostrar um
--   parágrafo vazio.
--
-- ⚠️ ESTE TEXTO É LIDO POR QUEM ESTÁ SENDO DESLIGADO, e `pesquisas` é legível a
-- todo autenticado desde a 0011 (`pesquisas_select using (true)`). Não é lugar
-- de informação restrita sobre a pessoa ou sobre o motivo da saída: o que entra
-- aqui vale para TODAS as pessoas que responderem este formulário. O que é de
-- uma pessoa só continua na ficha dela.
--
-- Sem alteração de RLS: colunas novas de uma tabela que já tem as policies
-- certas (leitura para autenticado, escrita exclusiva do backend/service_role).
-- ============================================================================

alter table public.pesquisas
  add column if not exists mensagem_inicial text,
  add column if not exists mensagem_final   text;

comment on column public.pesquisas.mensagem_inicial is
  'Texto que a pessoa lê ANTES da primeira pergunta, escrito pelo RH no editor do formulário. NULL = sem tela de abertura.';

comment on column public.pesquisas.mensagem_final is
  'Texto que a pessoa lê DEPOIS da última pergunta, escrito pelo RH no editor do formulário. NULL = vale a despedida padrão da página.';
