-- ============================================================================
-- 0106_metas_resumo_por_setor.sql — a composição das metas de cada setor no
-- MÊS EM QUE O RH FECHOU A FOLHA, para a rosca do modal "Ver squad".
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- POR QUE ISTO É UMA FUNÇÃO, E NÃO UMA CONSULTA DA TELA:
--
--   1. O GATILHO ESTÁ ATRÁS DE UMA PORTA FECHADA. O mês de referência é a
--      última competência com a folha FECHADA, e `folha_status` só é legível
--      por RH e C-Level (`folha_status_select`, 0007 — e a 0053 registra, com
--      todas as letras, que alargá-la seria superfície nova sem valor). O modal
--      "Ver squad" é de TODO MUNDO. Sem esta função, o colaborador leria zero
--      linhas e o gráfico simplesmente nunca apareceria para ele.
--
--   2. A META É DADO DE DESENVOLVIMENTO PESSOAL. `metas_select` entrega ao
--      colaborador as metas DELE e as do setor dele (0105) — nada do vizinho.
--      Montar a composição do setor no navegador exigiria alargar essa policy
--      para a empresa inteira, o que é exatamente o contrário do que ela
--      protege.
--
--   O que sai daqui são CONTAGENS por setor e por desfecho. Nenhum id, nenhum
--   nome, nenhum título de meta, nenhum valor de folha. É o mesmo desenho dos
--   agregados do NR-1 (0094) e de `metas_pessoas_citadas` (0086): função
--   `security definer` de divulgação mínima, em vez de policy alargada.
--
-- O RECORTE DO MÊS é "retrato no fim do mês fechado": entra a meta que já
-- existia até o último dia daquele mês, com o status que ela tinha NAQUELE DIA
-- — não o de hoje. Ver a seção 2.
-- ============================================================================

-- 1) O piso de divulgação ------------------------------------------------------
--
--    Setor com MENOS DE 5 METAS no retrato não devolve linha, e o modal não
--    desenha gráfico nenhum.
--
--    É o mesmo piso de `nr1_agregado_pergunta` (0094), e vale dizer o que ele
--    garante e o que NÃO garante. Ele evita o caso em que a "composição do
--    setor" é, na prática, o boletim de uma pessoa só exposto à empresa inteira
--    — numa área de duas pessoas com três metas, "1 inconclusa" tem dono óbvio.
--    O que ele não é: k-anonimato sobre PESSOAS. Cinco metas podem ser de um
--    único colaborador. O piso é proporcional ao que esta tela já publica a
--    todos (as nove notas mensais da squad, incluindo "Cumprimento de metas"),
--    não uma garantia formal de anonimato.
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
  -- O gate de sessão, como na 0083 e na 0086: o `execute` já é negado ao
  -- `anon`, e isto é a segunda tranca da mesma porta.
  sessao as (
    select 1 where auth.uid() is not null
  ),

  -- 2) O mês de referência: a ÚLTIMA folha fechada ---------------------------
  --    `max`, e não "o mês passado": folha reaberta volta a `aberta` e deixa de
  --    valer, e um mês sem fechamento nenhum não inventa gráfico.
  mes as (
    select max(f.competencia) as competencia
    from public.folha_status f, sessao
    where f.status = 'fechada'
  ),
  janela as (
    select
      m.competencia,
      -- Último dia do mês da competência (que é sempre o dia 1º).
      (m.competencia + interval '1 month' - interval '1 day')::date as fim
    from mes m
    where m.competencia is not null
  ),

  -- 3) As metas do retrato ----------------------------------------------------
  --    O SETOR de uma meta é o dela (meta de setor, 0105) ou o da ficha do dono
  --    (meta individual). Meta cujo setor não dá para saber — ficha sem setor —
  --    fica fora: somá-la a um "Sem setor" não ajudaria ninguém neste gráfico,
  --    que é aberto a partir de UMA squad.
  base as (
    select
      j.competencia,
      lower(btrim(coalesce(m.setor, p.setor))) as chave,
      coalesce(m.setor, p.setor)               as setor,
      m.status,
      m.data_venc,
      -- QUANDO a meta foi fechada. `baixa_em` existe desde a 0086; antes dela,
      -- o desfecho era gravado sem autoria nem instante, e só `concluida_em`
      -- (a data da ENTREGA) sobrou como pista.
      --
      -- ⚠️ O FUSO É EXPLÍCITO, e não é detalhe. `timestamptz::date` converte no
      -- TimeZone da sessão, que no Supabase é UTC: uma meta aberta em 30/09 às
      -- 21h de Brasília é 01/10 00:00Z e cairia FORA do retrato de setembro —
      -- exatamente o erro que o cabeçalho da 0093 documenta para o `created_at`
      -- do seed. `concluida_em` e `data_venc` já são `date` e não precisam.
      coalesce((m.baixa_em at time zone 'America/Sao_Paulo')::date, m.concluida_em)
        as fechada_em
    from public.metas m
    cross join janela j
    left join public.profiles p on p.id = m.user_id
    where (m.created_at at time zone 'America/Sao_Paulo')::date <= j.fim
      and btrim(coalesce(m.setor, p.setor, '')) <> ''
  ),

  -- 4) O status que a meta tinha NO FIM DAQUELE MÊS --------------------------
  --    Espelha `statusDaMeta` (frontend) e `situacao` (payloadMetas), com uma
  --    diferença que é o ponto desta migration: a régua não é "hoje", é o fim
  --    do mês fechado. Uma meta cumprida em novembro aparece como "em
  --    andamento" no retrato de setembro, porque era isso que ela era em
  --    setembro.
  --
  --    A ORDEM DOS CASOS importa. Desfecho gravado vence a data, como na tela:
  --    meta entregue no prazo não é "vencida" só porque a data passou depois.
  --
  --    `fechada_em is null and status <> 'andamento'` é a meta fechada ANTES da
  --    0086: o desfecho é conhecido, o instante não. Conta com o desfecho que
  --    tem, porque inventar uma data de baixa seria pior — e são linhas
  --    antigas, que no retrato de qualquer mês recente já estariam fechadas.
  classificada as (
    select
      b.competencia,
      b.chave,
      b.setor,
      case
        when b.status <> 'andamento'
             and (b.fechada_em is null or b.fechada_em <= (
               select fim from janela
             ))
          then b.status
        -- Vencida: o prazo acabou dentro da janela e nada foi registrado. O
        -- `<=` é deliberado — no FIM do dia do vencimento, o prazo já passou.
        when b.data_venc is not null and b.data_venc <= (select fim from janela)
          then 'vencida'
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
  having count(*) >= 5
$$;

comment on function public.metas_resumo_por_setor() is
  'Composição das metas de cada setor por desfecho, no retrato do fim do mês da ÚLTIMA folha fechada (folha_status). Devolve só contagens — nunca id, nome, título de meta ou valor de folha. Piso de 5 metas por setor. Existe porque `folha_status` é legível só por RH/C-Level e `metas_select` não entrega a meta do vizinho ao colaborador, e o modal "Ver squad" é aberto por qualquer autenticado. NUNCA acrescente user_id, lista de metas ou recorte por pessoa.';

revoke execute on function public.metas_resumo_por_setor() from public, anon;
grant  execute on function public.metas_resumo_por_setor() to authenticated;

-- ============================================================================
-- O QUE ESTA MIGRATION NÃO FAZ
--   * NÃO cria, altera nem remove policy nenhuma. Em particular, `folha_status_select`
--     e `metas_select` ficam exatamente como estão — é essa a razão de a função
--     existir.
--   * NÃO expõe a folha. De `folha_status` sai UM valor: qual foi a última
--     competência fechada. Nenhum valor, nenhuma linha de pagamento.
--   * NÃO guarda o retrato. Ele é recalculado na leitura, como a nota das metas
--     por setor era. Congelar o fechamento numa tabela é outra decisão, e só
--     valeria se alguém precisasse do histórico mês a mês.
--   * NÃO cobre `pdi_metas` (as metas DENTRO do plano de PDI): outra tabela,
--     outro fluxo, e elas não têm desfecho com data de baixa.
-- FIM 0106.
-- ============================================================================
