-- ============================================================================
-- 0073_rescisao_sem_recesso.sql — o saldo de recesso sai da conta da rescisão.
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- A CORREÇÃO:
--   A 0072 nasceu com uma parcela de recesso — `dias_recesso` —, e ela não
--   deveria existir. Na BRL a rescisão paga O QUE A PESSOA TRABALHOU: os dias
--   do mês da saída, mais o que ficou em aberto, menos o adiantado e as faltas.
--   O saldo de recesso não vira dinheiro na saída.
--
-- DE ONDE VEIO O ERRO:
--   Do comentário do `vencimentosRecesso` (`folgas.service.ts`), que diz
--   "saldo de recesso de quem não está mais na empresa é assunto de rescisão,
--   não de planejamento de ausência". Ele explica por que o desligado SAI
--   daquele quadro — e foi lido como se dissesse que o saldo é pago aqui.
--   Não diz. A regra de negócio veio do RH, e é esta.
--
-- ⚠️ ATENÇÃO A QUEM JÁ FOI PAGO:
--   `rescisoes_pagas` é append-only e o trigger recusa UPDATE até para a
--   service_role — de propósito. Se alguma rescisão tiver sido dada como paga
--   entre o deploy da 0072 e este, o `total` daquela linha inclui o recesso e
--   NÃO é corrigível por aqui. O bloco abaixo avisa no log do deploy quantas
--   linhas existem; se houver alguma, ela precisa ser tratada à mão, com
--   migration própria e rastro.
-- ============================================================================

do $$
declare n int;
begin
  select count(*) into n from public.rescisoes_pagas;
  if n > 0 then
    raise warning
      'ATENÇÃO: % rescisão(ões) já paga(s) com a parcela de recesso no total. Confira uma a uma — a tabela é imutável e não se corrige sozinha.', n;
  end if;
end $$;

alter table public.rescisoes_pagas
  drop column if exists dias_recesso;

comment on table public.rescisoes_pagas is
  'Baixa da rescisão: as parcelas congeladas no instante do pagamento. A ORDEM em si é derivada a cada consulta — esta tabela é o recibo, não a fonte. Paga dias trabalhados + o que ficou em aberto − adiantado − faltas; o saldo de recesso NÃO entra (0073). Append-only.';
