-- ============================================================================
-- 0070_cfo_libera_adiantamento.sql — o CFO decide adiantamento, e não só o RH.
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- O PEDIDO:
--   Quem tem a função `aprovador_financeiro` (o CFO) precisa poder agendar e
--   recusar adiantamento, como o RH já faz. O RH CONTINUA podendo — é soma, e
--   não transferência: a função hoje tem um dono só, e concentrá-la nele
--   deixaria a fila parada nas férias dele.
--
-- POR QUE ISTO NÃO É "SÓ MOSTRAR O BOTÃO":
--   `adiantamentos_da_gestao()` (0051, recriada na 0053) filtra assim:
--
--     where public.current_papel() in ('rh','cfo')
--        or public.current_funcao() = 'financeiro'
--
--   Um usuário de papel `colaborador` e função `aprovador_financeiro` não casa
--   com nenhuma das duas. Ele lê ZERO adiantamentos. Liberar a rota e o botão
--   sem esta migration daria a ele uma tabela vazia com um botão que o servidor
--   recusa — o mesmo desenho que a 0069 já teve de consertar nos Destaques.
--
-- O QUE MUDA, E SÓ ISTO:
--
--   1) O `where` aceita `aprovador_financeiro`. É a concessão do pedido.
--
--   2) O MOTIVO passa a sair para ele. Quem decide precisa saber do que se
--      trata; sem isto a coluna "Motivo" seria um travessão em toda linha e a
--      decisão seria tomada às cegas, olhando só valor e percentual.
--
-- O QUE NÃO MUDA, E POR QUÊ:
--
--   · A JUSTIFICATIVA do prestador continua saindo NULA para ele. É texto
--     livre, onde se escreve "minha mãe está internada" — dado de saúde e de
--     família. A categoria basta para decidir; o texto é assunto do RH. E a
--     função pode estar com alguém de papel `colaborador`: não é, por
--     construção, alguém do RH.
--
--   · `justificativa_rh` (o texto de quem RECUSOU) sai para ele, como já saía
--     para o C-Level. Ele passa a ser um dos autores desse texto — esconder-lhe
--     a própria decisão não faria sentido.
--
--   · O C-Level (papel `cfo`) fica exatamente como está: lê valor e competência
--     para contabilizar, sem motivo e sem justificativa. A condição nova é
--     sobre a FUNÇÃO, não sobre o papel.
--
--   · A função `financeiro` fica exatamente como está: sem motivo, sem
--     justificativa do prestador e sem `justificativa_rh`.
--
--   · Nenhuma policy é criada, alterada ou removida. A tabela `adiantamentos`
--     segue com a policy da 0007 (dono + RH), e a escrita continua sendo do
--     backend com `service_role`, atrás do guarda da rota.
--
-- A assinatura de retorno é IDÊNTICA à da 0053; `create or replace` basta, sem
-- `drop function` (que exigiria recriar os grants).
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
    a.salario_base,
    a.percentual,
    -- O MOTIVO (a categoria). Sai para quem DECIDE: o RH e o CFO. O C-Level e
    -- a função financeiro contabilizam o valor e não precisam saber por quê.
    case when public.current_papel() = 'rh'
           or public.current_funcao() = 'aprovador_financeiro'
         then a.motivo end,
    -- A JUSTIFICATIVA do prestador (texto livre). Só o RH. Nem o CFO: para
    -- decidir basta a categoria acima, e aqui se escreve o que a pessoa está
    -- passando.
    case when public.current_papel() = 'rh' then a.justificativa end,
    a.recebimento_desejado,
    a.status,
    a.data_pagamento,
    a.competencia_desconto,
    -- O texto da RECUSA. Sai para rh, cfo e o CFO — que agora é um dos que o
    -- escrevem. Não sai para o financeiro, que contabiliza e não decide.
    case when public.current_funcao() is distinct from 'financeiro'
         then a.justificativa_rh end,
    a.decidido_por,
    a.created_at
  from public.adiantamentos a
  where public.current_papel() in ('rh', 'cfo')
     or public.current_funcao() in ('financeiro', 'aprovador_financeiro')
$$;

comment on function public.adiantamentos_da_gestao() is
  'Adiantamentos para RH, C-level e as funções financeiro e aprovador_financeiro. O motivo sai para quem DECIDE (RH e CFO); a justificativa do prestador sai só para o RH; a justificativa da recusa sai para todos menos o financeiro.';

revoke execute on function public.adiantamentos_da_gestao() from public, anon;
grant  execute on function public.adiantamentos_da_gestao() to authenticated;
