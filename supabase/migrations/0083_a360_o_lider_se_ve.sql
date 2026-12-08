-- ============================================================================
-- 0083_a360_o_lider_se_ve.sql — a lista da 360 passa a trazer a própria pessoa.
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- O QUE MUDA:
--   `a360_pessoas_avaliaveis()` deixa de filtrar `p.id <> auth.uid()`. A lista
--   passa a incluir quem está respondendo.
--
-- POR QUÊ:
--   O select "Quem é o seu líder?" escondia de cada pessoa o próprio nome, e
--   quem lidera não tinha como avaliar a própria liderança. O líder também
--   responde o ciclo — é o que o texto do formulário promete, "cada pessoa
--   preenche a sua própria avaliação, incluindo líderes e o RH" —, e a leitura
--   que ele faz de si como líder era a única que o consolidado dele não tinha
--   como receber.
--
-- A LISTA DE LÍDERES CONTINUA SENDO A DE LÍDERES:
--   esta migration NÃO afrouxa quem aparece no select. A regra é a da 0059, e
--   segue valendo para todo mundo, inclusive para a própria linha:
--
--     é `lider`  OU  é gestor direto de alguém ativo  OU  é C-Level
--
--   Quem não lidera ninguém continua sem aparecer — e agora também continua sem
--   se ver, pelo mesmo filtro. A Assistente de RH não vira opção para ninguém,
--   nem para si mesma.
--
-- QUEM DECIDE O QUÊ, DE PROPÓSITO:
--   A função entrega FATOS (`papel`, `lidera_alguem`, quem está ativo). Quem
--   entra em cada select é decisão da tela, que tem teste:
--
--     líder  →  `lideresAvaliaveis(elenco)` — o filtro da 0059 aplicado à lista
--               INTEIRA, própria linha incluída.
--     pares  →  `elenco` menos a própria pessoa. Ninguém é par de si mesmo, e o
--               backend recusa `par_id = user.id`.
--
--   É a mesma divisão de trabalho da 0059, pelo mesmo motivo: só o frontend tem
--   suíte, e regra de quem-avalia-quem sem teste é a que volta a errar calada.
--
-- A DIVULGAÇÃO MÍNIMA DA 0042 CONTINUA DE PÉ:
--   saem id, nome, cargo, setor, papel e o booleano `lidera_alguem`. Não sai
--   `gestor_id`, não sai `data_contrato`, não sai nada de `fichas`. Incluir a
--   própria linha não revela nada a ninguém: é a única linha que a policy
--   `profiles_select_own` já devolvia para todo mundo antes desta função
--   existir.
--
-- ORDEM DE DEPLOY (as duas direções são seguras):
--   frontend novo + banco velho → o próprio nome não vem, e o select fica como
--     estava; ninguém se vê, ninguém quebra.
--   frontend velho + banco novo → a tela antiga filtra `p.id !== meuId` por
--     conta própria, e também não muda nada.
-- ============================================================================

-- Mesma assinatura e mesmo tipo de retorno da 0059: aqui `create or replace`
-- basta, e sem o drop os grants ficam onde estão.
create or replace function public.a360_pessoas_avaliaveis()
returns table (
  id            uuid,
  nome          text,
  cargo         text,
  setor         text,
  papel         text,
  lidera_alguem boolean
)
language sql
security definer
set search_path = public
stable
as $$
  select
    p.id,
    p.nome,
    p.cargo,
    p.setor,
    p.papel,
    exists (
      select 1
      from public.profiles liderado
      where liderado.gestor_id = p.id
        -- Liderado DESLIGADO não conta. Sem esta linha, quem só liderava gente
        -- que já saiu continuaria na lista de líderes avaliáveis para sempre.
        and not exists (
          select 1 from public.desligamentos d2 where d2.user_id = liderado.id
        )
    ) as lidera_alguem
  from public.profiles p
  -- O `p.id <> auth.uid()` saiu daqui. O que NÃO sai é o gate de sessão: sem
  -- ele, um chamador sem `auth.uid()` receberia a empresa inteira, e antes era
  -- o próprio `<>` contra NULL que devolvia zero linha nesse caso. O `execute`
  -- já é negado ao `anon` logo abaixo; isto é a segunda tranca da mesma porta.
  where auth.uid() is not null
    and not exists (
      select 1 from public.desligamentos d where d.user_id = p.id
    )
  order by p.nome
$$;

comment on function public.a360_pessoas_avaliaveis() is
  'Lista para os selects da avaliação 360: id, nome, cargo, setor, papel e se a pessoa é gestora de alguém ativo — de quem, não sai. Só gente ativa, incluindo quem chamou (desde a 0083); quem entra em cada select é decisão da tela. Não expõe gestor_id nem data_contrato.';

-- `authenticated` executa; `anon` não. A 360 é interna, e a rota pública de
-- vagas não tem nada que ver com esta lista. (Repetido aqui porque um
-- `create or replace` não mexe em privilégio, mas um futuro drop/recreate sim.)
revoke execute on function public.a360_pessoas_avaliaveis() from public, anon;
grant  execute on function public.a360_pessoas_avaliaveis() to authenticated;

-- ============================================================================
-- O QUE ESTA MIGRATION NÃO FAZ
--   * NÃO toca policy nenhuma.
--   * NÃO expõe `gestor_id`.
--   * NÃO alarga a lista de líderes: o filtro da 0059 continua inteiro.
--   * NÃO autoriza ninguém a se avaliar. Quem decide isso é o backend
--     (`a360.service.ts`), que recusa `lider_id = user.id` de quem não lidera.
-- FIM 0083.
-- ============================================================================
