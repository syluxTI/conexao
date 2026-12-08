-- ============================================================================
-- 0075_desconto_no_mes_do_pagamento.sql — o adiantamento desconta no mês em que
-- o dinheiro saiu, e não no seguinte.
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- O PROBLEMA:
--   Ao agendar um adiantamento, a competência de desconto nascia como o mês
--   SEGUINTE ao pagamento. Quem recebeu em 26/08 ia descontar na folha de
--   setembro — e a folha de agosto, que é a que o RH tem aberta na tela,
--   mostrava a coluna de adiantamentos zerada. Parecia que o portal não estava
--   descontando nada.
--
--   Ninguém escolheu essa regra: a tela do agendamento manda só a data de
--   pagamento, então aquele padrão do backend decidia sozinho e não aparecia em
--   lugar nenhum da interface.
--
-- O MODELO:
--   Desconta no mês do PAGAMENTO. Quem recebeu o adiantamento em agosto tem o
--   desconto na folha de agosto. A regra nova vive em
--   `competenciaDoDesconto()`, nas três cópias de sempre (backend, edge
--   function e `frontend/src/modules/financeiro/lib.ts`, onde ficam os testes).
--
-- POR QUE CORRIGIR O QUE JÁ ESTÁ GRAVADO, E NÃO SÓ DAQUI PARA A FRENTE:
--   `competencia_desconto` é dado derivado de uma regra, não uma decisão que
--   alguém tomou linha a linha — a tela nunca ofereceu esse campo. Deixar os
--   agendados antigos apontando para o mês seguinte manteria exatamente o
--   sintoma que esta migration existe para tirar.
--
-- O QUE NÃO FAZ:
--   Não toca em `solicitado` (ainda não tem competência nem decisão), nem em
--   `recusado`. E não move adiantamento de/para competência de FOLHA FECHADA:
--   mexer no desconto de um período encerrado reescreveria uma folha que já foi
--   dada como pronta. Hoje `folha_status` está vazia e a guarda não recorta
--   nada — ela existe para o dia em que houver folha fechada.
-- ============================================================================

update public.adiantamentos a
   set competencia_desconto = (to_char(a.data_pagamento, 'YYYY-MM') || '-01')::date
 where a.status = 'agendado'
   and a.data_pagamento is not null
   and a.competencia_desconto is distinct from (to_char(a.data_pagamento, 'YYYY-MM') || '-01')::date
   -- nem a origem nem o destino podem estar em folha fechada
   and not exists (
     select 1 from public.folha_status f
      where f.status = 'fechada'
        and f.competencia in (
          a.competencia_desconto,
          (to_char(a.data_pagamento, 'YYYY-MM') || '-01')::date
        )
   );

do $$
declare n int;
begin
  select count(*) into n
    from public.adiantamentos
   where status = 'agendado'
     and data_pagamento is not null
     and competencia_desconto is distinct from (to_char(data_pagamento, 'YYYY-MM') || '-01')::date;
  if n > 0 then
    raise warning
      '% adiantamento(s) agendado(s) continuam fora do mês do pagamento — provavelmente presos a folha fechada. Confira um a um.', n;
  else
    raise notice 'todos os adiantamentos agendados descontam no mês do próprio pagamento.';
  end if;
end $$;
