-- ============================================================================
-- 0055_falta_desconta_em_folha.sql — o tipo de ausência FALTA.
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- O QUE MUDA:
--   `ausencias.tipo` passa a aceitar 'falta', ao lado de recesso, folga e
--   liberação. Quem lança é só o RH, pelo formulário de registro — e o
--   lançamento do RH já entra aprovado (`origem = 'rh_retroativo'`), então a
--   dispensa de aval da liderança não precisou de regra nova: é o caminho que
--   esse formulário sempre teve.
--
-- POR QUE A FALTA É DIFERENTE DAS OUTRAS TRÊS:
--   Recesso, folga e liberação são ausências COMBINADAS — alguém pede, alguém
--   defere. Falta é o registro de uma ausência que não foi combinada, e ela
--   MEXE NO PAGAMENTO: cada dia faltado desconta base ÷ 30 na folha da
--   competência. Por isso ela não aparece no formulário do colaborador (não se
--   "solicita" uma falta) nem no calendário do time.
--
-- ONDE O DESCONTO É CALCULADO:
--   No backend, dentro de `computarFolha` — NÃO aqui, e NÃO gravado em
--   `folha_ajustes.descontos_extra`. Duas razões:
--
--   1. `descontos_extra` é o campo que o RH digita à mão. Somar o automático
--      ali dentro faria o número aparecer no formulário de ajustes como se
--      alguém o tivesse lançado, e a primeira edição manual o apagaria sem
--      aviso — ou o duplicaria.
--   2. A folha inteira já é DERIVADA a cada consulta (ver o cabeçalho da 0007):
--      base, mínimo garantido e adiantamentos agendados não têm linha própria.
--      A falta segue a mesma regra, e corrigir uma data lançada errada volta a
--      refletir na folha sozinho.
-- ============================================================================

-- 1) O tipo novo ---------------------------------------------------------------
alter table public.ausencias
  drop constraint if exists ausencias_tipo_check;

alter table public.ausencias
  add constraint ausencias_tipo_check
  check (tipo in ('recesso', 'folga', 'liberacao', 'falta'));

comment on column public.ausencias.tipo is
  'recesso | folga | liberacao | falta. A falta é exclusiva do lançamento do RH (origem = rh_retroativo) e desconta base ÷ 30 por dia na folha da competência; as outras três são ausências combinadas e não mexem no pagamento.';

-- 2) Índice para a leitura da folha --------------------------------------------
-- `computarFolha` passa a perguntar "quais faltas aprovadas caem nesta
-- competência?" a cada abertura da tela de Pagamentos. Sem índice, isso é uma
-- varredura na tabela inteira de ausências a cada consulta.
create index if not exists ausencias_falta_periodo_idx
  on public.ausencias (tipo, status, data_inicio, data_fim)
  where tipo = 'falta';

-- 3) O que NÃO muda -------------------------------------------------------------
-- As policies de `ausencias` ficam como estão. A de SELECT já libera o dono, o
-- RH/C-Level e o gestor do dono — e é exatamente esse o público da falta. Quem
-- some do calendário do time é a TELA, filtrando o tipo: o mapa é desenhado a
-- partir da mesma consulta que alimenta o resto do módulo, e restringir no
-- banco tiraria a falta também de quem tem direito a vê-la.

-- ============================================================================
-- FIM 0055.
-- ============================================================================
