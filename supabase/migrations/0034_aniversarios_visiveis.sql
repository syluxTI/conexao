-- ============================================================================
-- 0034_aniversarios_visiveis.sql — aniversários no mapa do time.
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- Contexto:
--   O mapa do time do original marca, além das ausências, os RH Days e os
--   ANIVERSÁRIOS ("Ausências do time, RH Days e aniversários"). Os RH Days são
--   uma lista fixa no código; os aniversários vêm da data de nascimento da
--   ficha.
--
-- O PROBLEMA QUE ESTA FUNÇÃO RESOLVE:
--   `fichas` só é legível pelo dono e pelo RH (policy `fichas_select`, 0004).
--   Um líder não lê a ficha da equipe — e nem deve, porque lá dentro está
--   CPF, conta bancária, endereço e valor do contrato. Mas ele precisa ver o
--   aniversário de quem lidera para o mapa fazer sentido.
--
--   A saída não é afrouxar a policy de `fichas`: é uma função que devolve
--   SÓ o que o calendário precisa.
--
-- DIVULGAÇÃO MÍNIMA — o que sai daqui:
--   nome, DIA e MÊS. O ANO NUNCA SAI. Devolver a data inteira entregaria a
--   idade de todo o time a qualquer líder, e o calendário não precisa dela
--   para desenhar um bolo no dia 12.
--
-- QUEM VÊ QUEM:
--   Exatamente a mesma regra de `profiles` (0003) — você mesmo, a sua equipe
--   direta se for líder, e todo mundo se for RH/C-level. Nenhuma fronteira de
--   visibilidade nova é criada aqui: quem já aparecia para você no portal é
--   quem passa a ter aniversário no seu mapa.
--
--   Desligado não aparece: ausência de linha em `desligamentos` é o que define
--   prestador ativo (ver 0004).
-- ============================================================================

create or replace function public.aniversarios_visiveis()
returns table (user_id uuid, nome text, dia smallint, mes smallint)
language sql
security definer
set search_path = public
stable
as $$
  select
    p.id,
    p.nome,
    extract(day   from f.nascimento)::smallint,
    extract(month from f.nascimento)::smallint
  from public.profiles p
  join public.fichas f on f.user_id = p.id
  where f.nascimento is not null
    and (
      p.id = auth.uid()
      or public.current_papel() in ('rh', 'cfo')
      or p.gestor_id = auth.uid()
    )
    and not exists (
      select 1 from public.desligamentos d where d.user_id = p.id
    )
$$;

comment on function public.aniversarios_visiveis() is
  'Aniversários para o mapa do time: nome, dia e mês — nunca o ano, para não expor a idade. Escopo idêntico ao de `profiles`: você, a sua equipe direta e, para RH/C-level, todo mundo.';

-- `authenticated` executa; `anon` não. Sem isto a função ficaria acessível ao
-- visitante não logado da rota pública, que não tem nada a ver com o mapa.
revoke execute on function public.aniversarios_visiveis() from public, anon;
grant  execute on function public.aniversarios_visiveis() to authenticated;

-- ============================================================================
-- FIM 0034.
-- ============================================================================
