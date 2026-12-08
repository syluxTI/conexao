-- ============================================================================
-- 0051_adiantamentos_visao_do_cfo.sql — o C-level enxerga os adiantamentos,
-- sem o motivo.
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- O BURACO QUE ISTO FECHA:
--   A policy da 0007 libera `adiantamentos` para o dono e para o RH — o C-level
--   fica de fora. Conferido em produção antes de escrever: o RH lê 6 registros,
--   o CFO lê 0. Ou seja, hoje o C-level fecha a folha do mês sem enxergar os
--   adiantamentos que precisam ser descontados nela.
--
-- POR QUE UMA FUNÇÃO, E NÃO ALARGAR A POLICY:
--   O pedido é "ver os adiantamentos, mas não o motivo". RLS é linha, não
--   coluna: uma policy não consegue esconder um campo. E `grant select (col…)`
--   vale para o papel `authenticated` inteiro, não dá para variar por pessoa.
--
--   Então a leitura da gestão passa por esta função, que devolve as MESMAS
--   linhas para RH e C-level e apaga `motivo` e `justificativa` para quem não é
--   RH. O campo não é escondido na tela: ele NÃO SAI DO BANCO. Um erro de
--   frontend não tem como vazá-lo.
--
--   `justificativa` sai junto com `motivo` de propósito: é o texto livre em que
--   a pessoa explica o pedido. Esconder a categoria ("saúde") e mostrar o
--   parágrafo que a detalha seria teatro.
-- ============================================================================

create or replace function public.adiantamentos_da_gestao()
returns table (
  id                   uuid,
  user_id              uuid,
  valor                numeric(12,2),
  salario_base         numeric(12,2),
  percentual           numeric(5,2),
  motivo               text,
  justificativa        text,
  recebimento_desejado date,
  status               text,
  data_pagamento       date,
  competencia_desconto date,
  justificativa_rh     text,
  decidido_por         uuid,
  created_at           timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
  select
    a.id,
    a.user_id,
    a.valor,
    -- Salário e percentual FICAM: o C-level já os enxerga na folha, que é a
    -- rota `/api/financeiro/folha` liberada para rh e cfo desde a 0007.
    a.salario_base,
    a.percentual,
    case when public.current_papel() = 'rh' then a.motivo end,
    case when public.current_papel() = 'rh' then a.justificativa end,
    a.recebimento_desejado,
    a.status,
    a.data_pagamento,
    a.competencia_desconto,
    a.justificativa_rh,
    a.decidido_por,
    a.created_at
  from public.adiantamentos a
  where public.current_papel() in ('rh', 'cfo')
  order by a.created_at desc
$$;

comment on function public.adiantamentos_da_gestao() is
  'Adiantamentos para RH e C-level. O motivo e a justificativa saem NULOS para quem não é RH: o C-level contabiliza o valor, não precisa saber por que a pessoa pediu.';

-- `authenticated` executa, e a própria função barra quem não é rh/cfo. `anon`
-- não executa: a rota pública de vagas não tem nada que ver com isto.
revoke execute on function public.adiantamentos_da_gestao() from public, anon;
grant  execute on function public.adiantamentos_da_gestao() to authenticated;

-- A policy da 0007 fica como está: o dono continua lendo o próprio pedido
-- inteiro, com motivo, direto da tabela.

-- ============================================================================
-- FIM 0046.
-- ============================================================================
