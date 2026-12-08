-- ============================================================================
-- 0114_metas_resumo_sem_folha_e_sem_piso.sql — a rosca de metas passa a mostrar
-- a situação de HOJE, e a aparecer para qualquer setor que tenha meta.
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- O QUE MUDA EM RELAÇÃO À 0106, e por que (pedido de 08/10/2026):
--
--   1. A RÉGUA DE TEMPO DEIXA DE SER A FOLHA FECHADA. A 0106 era um "retrato no
--      fim do mês da última folha fechada": a meta aparecia com o status que
--      tinha NAQUELE dia. O efeito colateral era que, sem nenhuma folha
--      fechada, a função não devolvia linha nenhuma e o gráfico simplesmente
--      não existia — e é esse o caso de quem abriu a tela e não viu nada.
--      Agora a régua é `current_date`: a situação de hoje, que é o que a rosca
--      do card de squad se propõe a mostrar.
--
--      Com isso `folha_status` SAI do caminho. Era a razão original de a função
--      ser `security definer` (o mês vinha de uma tabela que só RH e C-Level
--      leem); a segunda razão continua de pé e é o que a mantém assim — ver (3).
--
--   2. O PISO DE 5 METAS POR SETOR SAI. Setor com uma meta passa a desenhar.
--
--      ⚠️ ISTO ENFRAQUECE UMA PROTEÇÃO DELIBERADA, e fica registrado aqui com
--      todas as letras. O piso da 0106 (irmão do `nr1_agregado_pergunta`, 0094)
--      existia para um caso concreto: numa área de duas pessoas com três metas,
--      "1 inconclusa" tem dono óbvio — e esta tela é aberta por QUALQUER
--      autenticado, não só pelo RH. Sem o piso, a composição de um setor
--      pequeno é, na prática, o boletim de uma pessoa exposto à empresa.
--
--      A troca foi pedida e confirmada depois de o risco ser apontado. O que
--      permanece como mitigação é que daqui saem SÓ CONTAGENS: nenhum id,
--      nenhum nome, nenhum título de meta. Quem lê sabe "o setor X tem 1
--      inconclusa", não QUAL meta nem de quem — a inferência depende de saber
--      quantas pessoas há no setor, que é informação de outra tela.
--
--   3. O QUE NÃO MUDA, e é o que esta função protege:
--      `metas_select` entrega ao colaborador as metas DELE e as do setor dele
--      (0105) — nada do vizinho. Montar a composição do setor no navegador
--      exigiria alargar essa policy para a empresa inteira, que é o contrário
--      do que ela protege. Por isso a função continua `security definer` e
--      continua devolvendo contagens e mais nada.
--
--   4. AS DUAS ORIGENS DE META CONTINUAM JUNTAS: a individual (dono pessoa, com
--      o setor saindo da ficha) e a do setor (0105). "Metas do setor" quer dizer
--      tudo que é daquele setor, venha de uma pessoa ou da área.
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
  --    forma, e passa a ser o mês CORRENTE — o mês em que o gráfico foi lido,
  --    não um retrato de fechamento. A tela diz isso em texto.
  --
  --    O fuso é explícito e não é detalhe: `current_date` no Supabase é UTC, e
  --    às 21h de Brasília já é o dia seguinte lá. Uma meta que vence hoje
  --    contaria como vencida três horas antes da virada — o mesmo erro que o
  --    cabeçalho da 0106 documenta para o `created_at`.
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
  --
  --    Sem a janela de `created_at` da 0106: com a régua em hoje, toda meta já
  --    criada está dentro dela por definição.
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
  --    Espelha `statusDaMeta` no frontend: desfecho gravado vence a data (meta
  --    entregue no prazo não é "vencida" só porque a data passou depois), e a
  --    meta sem desfecho cujo prazo já acabou é 'vencida'.
  --
  --    O `<=` no vencimento é deliberado e é o mesmo da 0106: no fim do dia do
  --    vencimento, o prazo já passou.
  classificada as (
    select
      b.competencia,
      b.chave,
      b.setor,
      case
        when b.status <> 'andamento' then b.status
        when b.data_venc is not null and b.data_venc <= b.dia then 'vencida'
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
  -- SEM `having`: o piso de 5 metas saiu. Ver o item 2 do cabeçalho.
$$;

comment on function public.metas_resumo_por_setor() is
  'Composição das metas de cada setor por desfecho, na situação de HOJE (0114; a 0106 usava o fim do mês da última folha fechada). Conta metas individuais e metas de setor juntas. Devolve só contagens — nunca id, nome, título de meta ou valor de folha. SEM piso de divulgação desde a 0114, por pedido explícito: setor pequeno passa a ter composição visível a qualquer autenticado. Continua security definer porque `metas_select` não entrega a meta do vizinho ao colaborador e o card/modal de squad é aberto por qualquer autenticado. NUNCA acrescente user_id, lista de metas ou recorte por pessoa.';

revoke execute on function public.metas_resumo_por_setor() from public, anon;
grant  execute on function public.metas_resumo_por_setor() to authenticated;

-- ============================================================================
-- O QUE ESTA MIGRATION NÃO FAZ
--   * NÃO cria, altera nem remove policy nenhuma. `metas_select` fica exatamente
--     como está — é essa a razão de a função existir.
--   * NÃO toca em `folha_status`. Ela simplesmente deixou de ser consultada: o
--     gráfico não depende mais do fechamento da folha.
--   * NÃO passa a devolver pessoa. Continuam saindo contagens por setor, e é o
--     que resta de mitigação depois da saída do piso.
--   * NÃO guarda o retrato. Ele é recalculado na leitura.
--   * NÃO cobre `pdi_metas` (as metas DENTRO do plano de PDI): outra tabela,
--     outro fluxo, e elas não têm desfecho com data de baixa.
-- FIM 0114.
-- ============================================================================
