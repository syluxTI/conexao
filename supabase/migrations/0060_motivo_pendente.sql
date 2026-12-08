-- ============================================================================
-- 0060_motivo_pendente.sql — desligamento pode entrar sem o motivo levantado.
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- (Nasceu como 0058 e foi renumerada: o 0058 está reservado pelo
-- `0058_nota_fiscal_e_comissao.sql`, em PR aberta, e o número é o que o CLI usa
-- para saber o que já aplicou. Mesmo motivo da renumeração da 0052.)
--
-- O PROBLEMA:
--   A 0004 fechou `motivo` em dois valores: 'a_pedido_prestador' e
--   'a_pedido_empresa'. Está certo para quem o RH desliga PELA TELA — ali ele
--   sabe o motivo no momento em que aperta o botão, e é dado de turnover.
--
--   Não serve para a IMPORTAÇÃO do histórico. As 46 pessoas que saíram antes do
--   portal existir vêm de uma planilha que não tem coluna de motivo, e o motivo
--   real está no `localStorage` do protótipo, que sai de lá por exportação
--   manual. Sem um terceiro valor, a importação tinha só duas saídas: inventar
--   um motivo para 34 pessoas (dado de RH errado, indistinguível do certo) ou
--   deixar o histórico fora do sistema.
--
-- POR QUE 'pendente' E NÃO `null`:
--   `null` em coluna de motivo é ambíguo — não dá para saber, olhando a linha,
--   se ninguém preencheu ou se a importação falhou. E `motivo is null` teria que
--   ser tratado em cada leitura (a aba Desligados, o turnover, a agregação de
--   People Analytics), com cada ponto livre para esquecer.
--
--   'pendente' é um ESTADO, não a ausência de um. Aparece como "Pendente" na
--   tela, é filtrável, o RH vê o que falta preencher, e o turnover pode
--   separá-lo dos motivos de verdade em vez de contá-lo como um deles.
--
--   A coluna segue `not null`: continua impossível gravar desligamento sem
--   dizer nada.
--
-- O QUE NÃO MUDA:
--   'pendente' NÃO é oferecido no seletor de "Desligar" da tela. Desligamento
--   feito à mão continua exigindo motivo de verdade — quem está desligando
--   alguém naquele instante sabe por quê. O valor existe para o histórico
--   importado e para o RH poder trocá-lo depois pelo motivo real.
-- ============================================================================

-- 1) Abre o check para o terceiro valor -------------------------------------
--    A 0004 criou o check inline, sem nome: o Postgres o nomeou
--    `desligamentos_motivo_check`. Dropar por esse nome é seguro porque é o
--    nome que ele gera para `check` em coluna — e o `if exists` cobre o caso de
--    a tabela ter nascido por outro caminho.
alter table public.desligamentos
  drop constraint if exists desligamentos_motivo_check;

alter table public.desligamentos
  add constraint desligamentos_motivo_check
  check (motivo in ('a_pedido_prestador','a_pedido_empresa','pendente'));

comment on column public.desligamentos.motivo is
  'a_pedido_prestador | a_pedido_empresa | pendente. "pendente" só existe para o histórico importado do protótipo, cujo motivo real não veio na planilha — o RH troca pelo motivo de verdade pela aba Desligados. O seletor de "Desligar" não oferece "pendente".';

-- ============================================================================
-- FIM 0060.
-- ============================================================================
