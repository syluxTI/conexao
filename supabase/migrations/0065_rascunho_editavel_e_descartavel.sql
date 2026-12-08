-- ============================================================================
-- 0065_rascunho_editavel_e_descartavel.sql — o rascunho deixa de ser beco sem
-- saída.
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- O PROBLEMA:
--   "Salvar rascunho" gravava a requisição e ela aparecia na lista SEM AÇÃO
--   NENHUMA: não dava para continuar, enviar nem descartar. Quem salvasse um
--   rascunho tinha de refazer tudo do zero — o oposto do que um rascunho serve.
--
-- POR QUE DESCARTAR NÃO É APAGAR:
--   `requisicao_eventos` tem `on delete cascade` para a requisição E um trigger
--   BEFORE DELETE de imutabilidade (0062). As duas coisas juntas significam que
--   apagar uma requisição SEMPRE falha: o cascade tenta apagar os eventos e o
--   trigger recusa. Não é um detalhe a contornar — é a trilha funcionando.
--
--   Então descartar é MUDANÇA DE ESTADO, e não exclusão: `status` ganha
--   'descartada'. A requisição some da fila e a trilha continua contando o que
--   houve, inclusive que foi descartada e por quem.
--
-- POR QUE OS DOIS CHECKS PRECISAM SER REESCRITOS:
--   `requisicao_enviada_tem_justificativa` e `requisicao_excecao_completa`
--   liberam a requisição incompleta enquanto ela é 'rascunho'. Descartada é
--   um rascunho que morreu pela metade — sem incluí-la, descartar um rascunho
--   vazio seria recusado pelo banco.
--
-- O QUE ESTA MIGRATION NÃO FAZ:
--   * NÃO permite editar requisição ENVIADA. Mexer no conteúdo depois que
--     alguém decidiu mudaria por baixo do pano o que foi aprovado — inclusive
--     o tipo de movimentação, que é o que define a cadeia de alçadas. Isso é
--     regra do backend, e continua sendo.
--   * NÃO apaga nada, nunca. Ver acima.
-- ============================================================================

-- 1) `descartada` entra no status --------------------------------------------
alter table public.requisicoes_vaga
  drop constraint if exists requisicoes_vaga_status_check;
alter table public.requisicoes_vaga
  add constraint requisicoes_vaga_status_check
  check (status in ('rascunho', 'em_aprovacao', 'aprovada', 'reprovada', 'descartada'));

-- 2) Os dois checks que tratavam rascunho passam a tratar descartada também --
alter table public.requisicoes_vaga
  drop constraint if exists requisicao_enviada_tem_justificativa;
alter table public.requisicoes_vaga
  add constraint requisicao_enviada_tem_justificativa
  check (status in ('rascunho', 'descartada') or justificativa is not null);

alter table public.requisicoes_vaga
  drop constraint if exists requisicao_excecao_completa;
alter table public.requisicoes_vaga
  add constraint requisicao_excecao_completa
  check (
    not excecao
    or status in ('rascunho', 'descartada')
    or (salario_pretendido is not null and justificativa_excecao is not null)
  );

-- 3) A trilha ganha as duas ações novas --------------------------------------
alter table public.requisicao_eventos
  drop constraint if exists requisicao_eventos_acao_check;
alter table public.requisicao_eventos
  add constraint requisicao_eventos_acao_check
  check (acao in ('criada', 'editada', 'enviada', 'aprovada', 'reprovada',
                  'descartada', 'vaga_criada'));

-- ============================================================================
-- FIM 0065.
-- ============================================================================
