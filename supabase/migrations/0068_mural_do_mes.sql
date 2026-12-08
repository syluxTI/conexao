-- ============================================================================
-- 0068_mural_do_mes.sql — quem faz aniversário e quem chegou, para o Início.
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- O PROBLEMA:
--   O §2 do pedido quer a tela de Início mostrando, sempre do MÊS CORRENTE, os
--   aniversariantes e quem foi contratado. Mural é para todo mundo ver — é o
--   ponto de um mural.
--
--   Só que hoje um colaborador comum lê UMA linha de `profiles`: a dele.
--   A policy (0044) libera você mesmo, a sua equipe direta, o seu setor se você
--   for líder, e tudo para RH/C-Level. E `nascimento` nem sequer mora ali: está
--   em `fichas`, junto de CPF, conta bancária, endereço e valor do contrato,
--   atrás de uma policy que só o dono e o RH atravessam (0004).
--
--   Ou seja: sem função, o mural do colaborador comum teria uma pessoa — ele.
--
-- A SOLUÇÃO, com divulgação mínima:
--   Uma função que devolve EXATAMENTE o que um mural precisa, e nada mais.
--
--   O ANO NUNCA SAI. Nem o de nascimento, nem a data cheia. Sai dia e mês, que
--   é o que se precisa para escrever "dia 12" no card. Devolver a data inteira
--   entregaria a IDADE de toda a empresa a toda a empresa — e um mural de
--   aniversário não precisa dela para existir. Mesma régua da
--   `aniversarios_visiveis` (0034), que já fazia isso para o mapa do time.
--
--   Não sai nascimento, não sai CPF, não sai salário, não sai contato. Sai
--   nome, cargo, o dia e o mês da data que motiva o card, e um BOOLEANO
--   dizendo se a pessoa tem foto — nunca o caminho dela no bucket.
--
-- POR QUE UMA FUNÇÃO NOVA E NÃO ALARGAR A `aniversarios_visiveis` (0034):
--   Aquela função tem um escopo declarado no comentário dela: "você, a sua
--   equipe direta e, para RH/C-level, todo mundo — nenhuma fronteira de
--   visibilidade nova é criada aqui". Alargá-la para a empresa inteira tornaria
--   aquele comentário mentira e mudaria, de lambuja, o MAPA DO TIME em Folgas,
--   que é a única coisa que a chama hoje. O mapa continua sendo do time; o
--   mural é da empresa. São duas perguntas diferentes e ficam em duas funções.
--
-- POR QUE UMA FUNÇÃO SÓ PARA OS DOIS CARDS:
--   Aniversário e boas-vindas respondem à mesma pergunta ("quem aparece no
--   mural deste mês?"), varrem as mesmas duas tabelas e têm exatamente a mesma
--   regra de quem fica de fora. Separar em duas obrigaria a repetir o filtro de
--   desligado e o join, e a manter os dois em sincronia na mão.
--
-- O QUE ESTA MIGRATION NÃO FAZ:
--   Não toca em policy nenhuma. Não cria tabela. Não guarda "criativo gerado" —
--   o mural é derivado das datas que já existem na ficha e no perfil, do mesmo
--   jeito que a receita da BRL Talentos é somada a cada consulta. Mural que
--   fosse tabela precisaria de uma rotina de virada de mês para encher e
--   esvaziar; derivado, ele vira sozinho à meia-noite do dia 1º porque a
--   pergunta muda, não o dado.
--
--   Também não serve a foto. `foto_path` fica de fora de propósito: o bucket é
--   privado e quem assina a URL é o backend, que confere se a pessoa está mesmo
--   no mural do mês antes de assinar.
-- ============================================================================

-- `referencia` é um parâmetro, e não `current_date` fixo no corpo, por três
-- motivos: o teste consegue perguntar "como estava o mural em março?" sem
-- viajar no tempo; o §2.3 vai precisar do mês ANTERIOR; e a tela pode mandar a
-- data do fuso do usuário em vez de depender do fuso do servidor.
create or replace function public.mural_do_mes(referencia date default current_date)
returns table (
  tipo    text,
  user_id uuid,
  nome    text,
  cargo   text,
  dia     smallint,
  mes     smallint,
  tem_foto boolean
)
language sql
security definer
set search_path = public
stable
as $$
  -- ANIVERSARIANTES do mês da referência.
  select
    'aniversario'::text,
    p.id,
    p.nome,
    p.cargo,
    extract(day   from f.nascimento)::smallint,
    extract(month from f.nascimento)::smallint,
    (f.foto_path is not null)
  from public.profiles p
  join public.fichas f on f.user_id = p.id
  where f.nascimento is not null
    and extract(month from f.nascimento) = extract(month from referencia)
    and not exists (select 1 from public.desligamentos d where d.user_id = p.id)

  union all

  -- BOAS-VINDAS: contratados no mês da referência. Aqui o ano importa e é
  -- conferido, senão quem entrou em agosto de 2019 voltaria a ser novidade todo
  -- agosto. No aniversário é o contrário: o mês se repete, é esse o ponto.
  select
    'boas_vindas'::text,
    p.id,
    p.nome,
    p.cargo,
    extract(day   from p.data_contrato)::smallint,
    extract(month from p.data_contrato)::smallint,
    (f.foto_path is not null)
  from public.profiles p
  left join public.fichas f on f.user_id = p.id
  where p.data_contrato is not null
    and date_trunc('month', p.data_contrato) = date_trunc('month', referencia)
    and not exists (select 1 from public.desligamentos d where d.user_id = p.id)
$$;

comment on function public.mural_do_mes(date) is
  'Mural do Início: aniversariantes e contratados do mês, para TODA a empresa. Devolve nome, cargo, dia e mês — nunca o ano de nascimento, para não expor a idade, e nunca o caminho da foto, que é assinado pelo backend. Escopo deliberadamente mais amplo que `aniversarios_visiveis` (0034), que é do mapa do time e continua restrita.';

-- `authenticated` executa; `anon` não. A rota pública de candidatura roda como
-- anon e não tem nada que ver com o mural interno da empresa.
revoke execute on function public.mural_do_mes(date) from public, anon;
grant  execute on function public.mural_do_mes(date) to authenticated;

-- ============================================================================
-- FIM 0068.
-- ============================================================================
