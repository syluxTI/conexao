-- ============================================================================
-- 0059_a360_quem_e_lider.sql — o select de líder da 360 volta a listar todos.
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- O BUG:
--   O select "Quem é o seu líder?" da avaliação 360 oferecia CINCO nomes — só
--   quem tem `papel = 'lider'`. Ficavam de fora, entre outros:
--
--     Ravell Nava      papel=cfo  CEO
--     Ricky Araujo     papel=cfo  CRO, e é gestor direto de CINCO pessoas
--     Dulce Ribeiro    papel=rh   Diretora de RH, gestora de uma
--     Anderson Lucas   papel=cfo  CFO, gestor de uma
--
--   Quem responde a essas pessoas não tinha como avaliá-las. E a 360 existe
--   para o líder receber o retorno do time: sem o líder na lista, o time
--   entrega o formulário sem avaliar ninguém — sem erro na tela, como o bug que
--   a 0042 consertou.
--
-- POR QUE NÃO É `papel in ('lider','rh','cfo')`:
--   Porque isso ofereceria também quem NÃO lidera ninguém. Nos dados de hoje
--   entrariam a Assistente de RH e a conta administrativa do TI — as duas com
--   `papel = 'rh'` e zero liderados. Avaliar como líder alguém que não é seu
--   líder não é só ruído: é uma nota que entra no consolidado de outra pessoa.
--
-- A REGRA, então, é a que descreve o cargo de verdade:
--
--     é `lider`  OU  é gestor direto de alguém ativo  OU  é C-Level
--
--   O segundo termo é o que resolve Dulce e Anderson sem depender de papel. O
--   terceiro é o que resolve o Ravell, que é CEO e não tem ninguém apontando
--   para ele — lidera por posição, não por `gestor_id`.
--
-- O QUE ESTA FUNÇÃO PASSA A DEVOLVER, E O QUE CONTINUA ESCONDENDO:
--   Uma coluna nova: `lidera_alguem boolean`. É um FATO DERIVADO — "esta pessoa
--   é gestora de alguém" —, não o organograma: não diz de QUEM, e continua sem
--   `gestor_id`. A divulgação mínima da 0042 fica de pé; o que ela proíbe é
--   revelar quem responde a quem, e um booleano não revela.
--
--   A REGRA em si não vem no SQL de propósito. Ela mora em
--   `frontend/src/modules/feedback-pdi/lib.ts`, onde tem teste — só o frontend
--   tem suíte, e uma regra de quem-avalia-quem sem teste é a que volta a errar
--   calada. O banco entrega os fatos (`papel`, `lidera_alguem`); a tela compõe.
-- ============================================================================

-- `create or replace` NÃO troca o tipo de retorno de uma função que devolve
-- table — o Postgres recusa com "cannot change return type of existing
-- function". Então cai e volta, e os grants voltam com ela (drop leva os
-- privilégios embora, e sem o grant a função nasce inacessível ao app).
drop function if exists public.a360_pessoas_avaliaveis();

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
  where p.id <> auth.uid()
    and not exists (
      select 1 from public.desligamentos d where d.user_id = p.id
    )
  order by p.nome
$$;

comment on function public.a360_pessoas_avaliaveis() is
  'Lista para os selects da avaliação 360: id, nome, cargo, setor, papel e se a pessoa é gestora de alguém ativo — de quem, não sai. Só gente ativa, menos a própria pessoa. Não expõe gestor_id nem data_contrato.';

-- `authenticated` executa; `anon` não. A 360 é interna, e a rota pública de
-- vagas não tem nada que ver com esta lista.
revoke execute on function public.a360_pessoas_avaliaveis() from public, anon;
grant  execute on function public.a360_pessoas_avaliaveis() to authenticated;

-- Índice do `exists` acima: ele pergunta "alguém aponta para esta pessoa?" uma
-- vez por linha da lista, ou seja, N vezes por abertura do formulário.
create index if not exists profiles_gestor_id_idx on public.profiles (gestor_id);

-- ============================================================================
-- O QUE ESTA MIGRATION NÃO FAZ
--   * NÃO toca policy nenhuma. `profiles_select_own` continua devolvendo uma
--     linha ao colaborador; é justamente por isso que esta função existe.
--   * NÃO expõe `gestor_id`. A pergunta que ela responde é "esta pessoa lidera
--     alguém?", e não "quem é o líder de quem".
--   * NÃO decide quem entra no select. Isso é da tela, que tem teste.
-- FIM 0059.
-- ============================================================================
