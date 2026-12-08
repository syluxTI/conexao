-- ============================================================================
-- 0049_desligados_ids.sql — quem saiu, para quem precisa só saber que saiu.
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- (0047 é do `convite_valor_mensal` e 0048 do `convite_sem_expiracao`, ambos em
-- PRs abertas. Os números ficam reservados para não colidir no merge.)
--
-- O PROBLEMA:
--   `desligamentos_select` (0004) libera a tabela a RH/C-Level e ao próprio
--   dono. Está certo: ali moram MOTIVO, DATA e OBSERVAÇÃO da saída — dado de RH.
--
--   Mas o Feedback & PDI precisa de bem menos que isso: só não oferecer quem
--   saiu no seletor de colaborador. Com a policy atual, o LÍDER lê zero linhas,
--   o filtro não age, e ele continua podendo registrar meta para um liderado
--   desligado.
--
-- A SOLUÇÃO, com divulgação mínima:
--   Uma função que devolve APENAS OS IDS. Sem motivo, sem data, sem observação.
--   Saber QUE alguém saiu já é público na prática — a pessoa some do
--   organograma, da equipe das squads e dos aniversários. Saber POR QUE saiu,
--   não; e isso continua atrás da policy.
--
--   Mesmo padrão de `aniversarios_visiveis` (0034), `a360_pessoas_avaliaveis`
--   (0042) e `adiantamentos_da_gestao` (0046): SECURITY DEFINER que entrega o
--   recorte exato, em vez de alargar a policy da tabela inteira.
-- ============================================================================

create or replace function public.desligados_ids()
returns table (user_id uuid)
language sql
security definer
set search_path = public
stable
as $$
  select d.user_id from public.desligamentos d
$$;

comment on function public.desligados_ids() is
  'Só os ids de quem foi desligado — sem motivo, data ou observação. Existe para o Feedback & PDI não oferecer quem saiu no seletor de colaborador, sem precisar alargar a policy de `desligamentos`.';

revoke execute on function public.desligados_ids() from public, anon;
grant  execute on function public.desligados_ids() to authenticated;

-- ============================================================================
-- FIM 0049.
-- ============================================================================
