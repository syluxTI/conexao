-- ============================================================================
-- 0111_nota_fiscal_editada.sql — a nota fiscal enviada passa a poder ser
-- EDITADA, e a trilha registra a edição.
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- O PEDIDO (07/10/2026): "em Financeiro > Notas fiscais, deve ser criada a
-- ação de editar nota fiscal". Valor, tipo, observação e arquivo.
--
-- QUEM EDITA — a regra mora no backend (`editarNotaFiscal`), porque a escrita
-- desta tabela é só do service_role:
--   * quem enviou a nota, enquanto ela NÃO está paga;
--   * o Financeiro, o CFO e o C-Level, em qualquer estado — a mesma régua do
--     Excluir (0077).
--
-- O QUE ESTA MIGRATION FAZ: só alarga o vocabulário da trilha. A edição não
-- muda status, e sem um evento próprio não sobraria vestígio de quem mudou o
-- valor de uma nota, nem de quanto era antes — exatamente o que a imutabilidade
-- de `solicitacoes_eventos` (0056, §15) existe para garantir. O evento guarda o
-- valor de/para nas colunas que já existem e o resto (tipo, observação,
-- arquivo) na `observacao`.
--
-- O QUE NÃO FAZ: nenhuma coluna nova, nenhuma policy nova. O arquivo trocado
-- NÃO sai do bucket — a key do anterior fica registrada no evento.
--
-- ORDEM DE DEPLOY: o job de funções depende deste (deploy-supabase.yml).
-- Função nova sobre banco velho: o update da nota passa, o insert do evento
-- 'editada' é recusado pelo check, e a edição responde 500 com a nota já
-- alterada e sem trilha. Por isso a ordem importa.
-- ============================================================================

alter table public.solicitacoes_eventos
  drop constraint if exists solicitacoes_eventos_acao_check;
alter table public.solicitacoes_eventos
  add constraint solicitacoes_eventos_acao_check
  check (acao in ('criada', 'aceita', 'aprovada_cro', 'aprovada', 'reprovada',
                  'recebida', 'paga', 'reaberta', 'excluida', 'comprovada',
                  'editada'));

-- ============================================================================
-- FIM 0111.
-- ============================================================================
