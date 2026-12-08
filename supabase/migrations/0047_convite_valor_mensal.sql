-- ============================================================================
-- 0047_convite_valor_mensal.sql — o valor combinado passa a viajar no convite.
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- POR QUE:
--   A ficha de admissão passa a mostrar à pessoa a FUNÇÃO, a DATA DE
--   CONTRATAÇÃO e o VALOR MENSAL combinados — em leitura, para ela conferir.
--   Função e data já viajavam no convite; o valor, não.
--
--   Ele precisa vir daqui, e não do que a pessoa digita: valor mensal escrito
--   por quem está sendo contratado é acordo de uma parte só, e o RH descobriria
--   a divergência depois de a conta existir.
--
--   Fica opcional na coluna: convite gerado antes desta migration continua
--   válido, e o autocadastro só esconde o campo quando não houver valor.
-- ============================================================================

alter table public.convites_cadastro
  add column if not exists valor_mensal numeric(12,2);

comment on column public.convites_cadastro.valor_mensal is
  'Valor mensal combinado, definido pelo RH ao gerar o convite. Vai para fichas.valor_mensal no autocadastro e é exibido em leitura para a pessoa conferir — ela nunca digita o próprio valor.';

-- A RLS da tabela não muda: `convites_cadastro` continua sem policy de leitura
-- para `authenticated` (0004), e o convite público sai por função do backend
-- com service_role, que devolve só os campos que a tela precisa.

-- ============================================================================
-- FIM 0047.
-- ============================================================================
