-- ============================================================================
-- 0120_meta_vence_no_dia_seguinte.sql — a rosca de metas da squad passa a usar
-- a MESMA régua de vencimento da aba Metas.
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- O DEFEITO (13/10/2026): no DIA DO VENCIMENTO, a mesma meta aparecia em duas
-- caixas opostas em duas telas do portal.
--
--   · a aba Metas (`statusDaMeta`, em frontend/src/modules/feedback-pdi/lib.ts)
--     usa `data_venc < hoje`: no dia 15, a meta que vence no dia 15 ainda está
--     "Em andamento" — o prazo é "até o dia 15";
--   · a rosca "Metas do setor" do card de squad lê esta função, que usava
--     `data_venc <= dia` e já a contava em "NÃO ALCANÇADAS".
--
-- E a 0114 AFIRMAVA espelhar: "Espelha `statusDaMeta` no frontend". Espelhava
-- em tudo menos no `=`, e a justificativa escrita ao lado dele ("no fim do dia
-- do vencimento, o prazo já passou") descreve o FIM do dia — mas a função é
-- lida DURANTE o dia, e é durante o dia que alguém abre as duas telas.
--
-- Nenhum erro, nenhum log: as duas telas estavam convictas, e quem lia tinha
-- uma meta de pé num lugar e perdida no outro.
--
-- A CORREÇÃO É UM CARACTERE: `<=` vira `<`. A régua escolhida é a da ABA
-- METAS, e não o contrário, por duas razões:
--
--   1. é a leitura natural de um prazo — "entregar até dia 15" não é
--      descumprido às 00:01 do dia 15;
--   2. a aba Metas é a tela onde a meta é lançada, acompanhada e baixada, todo
--      dia, por quem é dono dela. A rosca é um painel de leitura. Quando duas
--      telas discordam, quem cede é a que ninguém usa para trabalhar.
--
-- O QUE NÃO MUDA — e por isso a função inteira vem recriada igual ao resto:
--   * a régua de tempo continua sendo HOJE, no fuso de São Paulo (0114);
--   * continua sem piso de divulgação (0114, item 2 — a decisão e o custo em
--     privacidade de setor pequeno estão registrados lá);
--   * continua `security definer` e devolvendo SÓ CONTAGENS, que é a razão de
--     ela existir: `metas_select` (0105) não entrega ao colaborador a meta do
--     vizinho, e o card de squad é aberto por qualquer autenticado;
--   * continua contando junto a meta individual (setor da ficha do dono) e a
--     meta de setor.
--
-- O ESPELHO AGORA TEM TESTE:
-- `frontend/src/test/metas-resumo-espelha-a-aba-metas.test.ts` lê a definição
-- VIGENTE desta função (a de maior número que a redefine) e reprova qualquer
-- `data_venc <=`, junto da asserção de que `statusDaMeta` deixa em andamento a
-- meta que vence hoje. As duas metades no mesmo arquivo de propósito:
-- separadas, cada uma passaria sozinha enquanto o par divergia.
-- ============================================================================

create or replace function public.metas_resumo_por_setor()
returns table (
  competencia     date,
  setor           text,
  alcancadas      bigint,
  em_andamento    bigint,
  atrasadas       bigint,
  inconclusas     bigint,
  nao_alcancadas  bigint,
  total           bigint
)
language sql
security definer
set search_path = public
stable
as $$
  with
  -- O gate de sessão, como na 0106: o `execute` já é negado ao `anon`, e isto é
  -- a segunda tranca da mesma porta.
  sessao as (
    select 1 where auth.uid() is not null
  ),

  -- 1) A régua: HOJE ---------------------------------------------------------
  --    `competencia` continua na assinatura para a tela não ter que mudar de
  --    forma, e é o mês CORRENTE — o mês em que o gráfico foi lido.
  --
  --    O fuso é explícito e não é detalhe: `current_date` no Supabase é UTC, e
  --    às 21h de Brasília já é o dia seguinte lá. Uma meta que vence hoje
  --    contaria como vencida três horas antes da virada.
  hoje as (
    select
      (now() at time zone 'America/Sao_Paulo')::date as dia,
      date_trunc('month', (now() at time zone 'America/Sao_Paulo'))::date as competencia
    from sessao
  ),

  -- 2) As metas --------------------------------------------------------------
  --    O SETOR de uma meta é o dela (meta de setor, 0105) ou o da ficha do dono
  --    (meta individual). Meta cujo setor não dá para saber — ficha sem setor —
  --    fica fora: somá-la a um "Sem setor" não ajudaria neste gráfico, que é
  --    aberto a partir de UMA squad.
  base as (
    select
      h.competencia,
      h.dia,
      lower(btrim(coalesce(m.setor, p.setor))) as chave,
      coalesce(m.setor, p.setor)               as setor,
      m.status,
      m.data_venc
    from public.metas m
    cross join hoje h
    left join public.profiles p on p.id = m.user_id
    where btrim(coalesce(m.setor, p.setor, '')) <> ''
  ),

  -- 3) O desfecho de hoje ----------------------------------------------------
  --    Espelha `statusDaMeta` no frontend, agora de verdade (0120): desfecho
  --    gravado vence a data — meta entregue no prazo não é "vencida" só porque
  --    a data passou depois —, e a meta sem desfecho cujo prazo JÁ ACABOU é
  --    'vencida'.
  --
  --    `<`, E NÃO `<=`: no dia do vencimento a meta ainda está no prazo, e é
  --    isso que a aba Metas mostra a quem é dono dela. O `<=` que estava aqui
  --    desde a 0106 fazia a rosca contradizer aquela tela por um dia, em cada
  --    meta — ver o cabeçalho desta migration.
  classificada as (
    select
      b.competencia,
      b.chave,
      b.setor,
      case
        when b.status <> 'andamento' then b.status
        when b.data_venc is not null and b.data_venc < b.dia then 'vencida'
        else 'andamento'
      end as situacao
    from base b
  )

  select
    c.competencia,
    -- `min` só para escolher UMA grafia entre as várias que o Cadastro pode ter
    -- gravado ('Comercial', 'comercial '); o agrupamento é pela chave normalizada.
    min(c.setor)                                                as setor,
    count(*) filter (where c.situacao = 'cumprida')::bigint     as alcancadas,
    count(*) filter (where c.situacao = 'andamento')::bigint    as em_andamento,
    count(*) filter (where c.situacao = 'atrasada')::bigint     as atrasadas,
    count(*) filter (where c.situacao = 'inconclusa')::bigint   as inconclusas,
    count(*) filter (where c.situacao = 'vencida')::bigint      as nao_alcancadas,
    count(*)::bigint                                            as total
  from classificada c
  group by c.competencia, c.chave
  -- SEM `having`: o piso de 5 metas saiu na 0114. Ver o item 2 do cabeçalho dela.
$$;

comment on function public.metas_resumo_por_setor() is
  'Composição das metas de cada setor por desfecho, na situação de HOJE (0114), com a MESMA régua de vencimento da aba Metas: `data_venc < hoje`, porque no dia do vencimento a meta ainda está no prazo (0120 — até então era `<=`, e a rosca contradizia a aba Metas por um dia). Conta metas individuais e metas de setor juntas. Devolve só contagens — nunca id, nome, título de meta ou valor de folha. SEM piso de divulgação desde a 0114, por pedido explícito. Continua security definer porque `metas_select` não entrega a meta do vizinho ao colaborador e o card/modal de squad é aberto por qualquer autenticado. NUNCA acrescente user_id, lista de metas ou recorte por pessoa.';

revoke execute on function public.metas_resumo_por_setor() from public, anon;
grant  execute on function public.metas_resumo_por_setor() to authenticated;

-- ============================================================================
-- O QUE ESTA MIGRATION NÃO FAZ
--   * NÃO toca em policy nenhuma, nem em `metas`, nem em `profiles`.
--   * NÃO reescreve meta alguma: o desfecho não é gravado por ela, é derivado
--     na leitura. Nenhuma meta muda de status no banco — o que muda é a CAIXA
--     em que a rosca a conta no dia do vencimento.
--   * NÃO devolve o piso de divulgação da 0106. Isso é outra decisão, e a 0114
--     registra de quem foi.
--   * NÃO mexe em 'atrasadas' × 'nao_alcancadas'. Hoje 'atrasadas' vem zerada
--     em todos os setores e 'nao_alcancadas' é inteiramente derivada (meta que
--     continua 'andamento' com prazo vencido), o que faz a fatia vermelha medir
--     "ninguém deu baixa" mais do que "não cumpriu". É achado de produto, não
--     de código.
-- FIM 0120.
-- ============================================================================
