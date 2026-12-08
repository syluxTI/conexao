-- ============================================================================
-- 0064_banco_de_talentos.sql — currículo que chega sem vaga.
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- O PROBLEMA:
--   Nem todo currículo chega por uma vaga aberta. Gente boa aparece fora de
--   processo, e candidato ótimo reprovado por uma posição serve para a
--   próxima. Sem lugar para guardar, esse currículo se perde na caixa de
--   e-mail de alguém — que foi exatamente o que aconteceu até aqui.
--
-- O MODELO — E POR QUE NÃO UMA TABELA NOVA:
--   Currículo do banco de talentos é a MESMA ficha da candidatura (nome,
--   contato, área, arquivo), só que sem vaga. Então `candidaturas.vaga_id`
--   passa a aceitar NULL, e NULL significa "banco de talentos".
--
--   Uma tabela `banco_talentos` separada duplicaria sete colunas, o bucket, a
--   policy e o caminho de upload — e a operação mais comum do original,
--   "mover este candidato para o banco de talentos", viraria copiar linha e
--   apagar a de origem: dois passos, sendo que o segundo pode falhar sozinho e
--   deixar o currículo duplicado. Com NULL isso é `update … set vaga_id = null`,
--   atômico, e o arquivo nem sai do lugar.
--
-- O QUE MUDA DE FATO:
--   * `vaga_id` deixa de ser NOT NULL.
--   * A policy de leitura NÃO muda: `candidaturas` já é restrita a RH/C-Level
--     por LGPD (dado de terceiro), e o banco de talentos é igualmente sensível.
--   * O bucket `curriculos` (0010) é o mesmo, e continua privado e sem policy:
--     upload e download só pelo backend com service_role.
--
-- O QUE ESTA MIGRATION NÃO FAZ:
--   * NÃO cria policy de escrita. O cadastro é público (sem login) e passa
--     pelo backend, como a candidatura por vaga já passa.
--   * NÃO apaga currículo por prazo. Retenção de dado de terceiro é decisão de
--     política, não de migration — quando houver regra, ela entra com nome
--     próprio e com aviso ao candidato.
-- ============================================================================

-- 1) vaga_id passa a aceitar NULL --------------------------------------------
-- Idempotente: `drop not null` numa coluna que já aceita NULL não faz nada.
alter table public.candidaturas
  alter column vaga_id drop not null;

-- 2) Índice do banco de talentos ---------------------------------------------
-- A tela lista só as fichas sem vaga, da mais recente para a mais antiga. O
-- índice é parcial: as candidaturas com vaga não entram nele, porque elas são
-- sempre consultadas por `vaga_id`.
create index if not exists candidaturas_banco_talentos_idx
  on public.candidaturas (created_at desc)
  where vaga_id is null;

-- ============================================================================
-- FIM 0064.
-- ============================================================================
