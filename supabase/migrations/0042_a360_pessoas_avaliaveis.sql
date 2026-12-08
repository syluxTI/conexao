-- ============================================================================
-- 0042_a360_pessoas_avaliaveis.sql — quem cada pessoa pode avaliar na 360.
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- O BUG QUE ESTA FUNÇÃO CONSERTA:
--   O formulário da 360 monta os selects de "Quem é o seu líder?" e "Adicionar
--   colega" a partir de um `select` em `profiles` feito pelo próprio navegador,
--   com a anon key. Só que a policy `profiles_select_own` (0003) devolve, para
--   quem é colaborador, UMA linha: a dele mesmo.
--
--   Resultado: para todo colaborador os dois selects chegavam VAZIOS. Dava para
--   enviar a avaliação — sem líder e sem par nenhum. A 360 existe para o líder
--   receber o retorno do time, e o time não tinha como dá-lo. Ninguém viu erro
--   na tela, porque tecnicamente nada falhou.
--
--   Não dá para afrouxar a policy de `profiles`: ela também protege `gestor_id`
--   e `data_contrato`, e é dela que dependem as outras telas.
--
-- DIVULGAÇÃO MÍNIMA — o que sai daqui:
--   id, nome, cargo, setor e papel. Nada mais. Fica de fora `gestor_id` (o
--   organograma), `data_contrato` e qualquer campo de `fichas`.
--
--   Os cinco campos que saem já são públicos dentro da empresa: são os mesmos
--   que aparecem nos cards de Squads e na Cultura, que todo mundo abre. O que a
--   função faz é dar ao formulário a mesma lista de gente que o original tem
--   em `team()`, e nada além disso.
--
-- QUEM VÊ:
--   Qualquer pessoa autenticada, menos ela mesma — auto-avaliação já é o bloco
--   1, e o backend recusa `lider_id = user.id`. Se `auth.uid()` for nulo (anon),
--   `p.id <> auth.uid()` é NULL e a função não devolve linha nenhuma.
-- ============================================================================

create or replace function public.a360_pessoas_avaliaveis()
returns table (id uuid, nome text, cargo text, setor text, papel text)
language sql
security definer
set search_path = public
stable
as $$
  select p.id, p.nome, p.cargo, p.setor, p.papel
  from public.profiles p
  where p.id <> auth.uid()
    and not exists (
      select 1 from public.desligamentos d where d.user_id = p.id
    )
  order by p.nome
$$;

comment on function public.a360_pessoas_avaliaveis() is
  'Lista para os selects da avaliação 360: id, nome, cargo, setor e papel de quem está ativo, menos a própria pessoa. Não expõe gestor_id nem data_contrato.';

-- `authenticated` executa; `anon` não. A 360 é interna, e a rota pública de
-- vagas não tem nada que ver com esta lista.
revoke execute on function public.a360_pessoas_avaliaveis() from public, anon;
grant  execute on function public.a360_pessoas_avaliaveis() to authenticated;

-- ============================================================================
-- FIM 0042.
-- ============================================================================
