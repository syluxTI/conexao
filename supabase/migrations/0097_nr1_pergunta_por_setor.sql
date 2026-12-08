-- ============================================================================
-- 0097_nr1_pergunta_por_setor.sql — o gráfico de polaridade passa a aceitar
-- recorte por SETOR, cruzado com a afirmação.
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- O QUE MUDA:
--   `nr1_agregado_pergunta` (0094/0095) devolve uma linha por afirmação, da
--   empresa inteira. Esta função acrescenta a dimensão SETOR: uma linha por
--   (setor, afirmação). A função antiga continua existindo e continua sendo a
--   fonte do recorte "Todos os setores" — não somamos setores na tela, para o
--   consolidado não depender de uma conta feita no navegador.
--
--   `setor` vem de `nr1_respostas.setor`, que é preenchido pela própria pessoa
--   no envio e pode ser NULL ("Prefiro não informar"). O `coalesce` para
--   'Não informado' repete o que a `nr1_agregado_setor` da 0018 já faz, para os
--   dois recortes nomearem a mesma coisa do mesmo jeito.
--
-- ⚠️⚠️⚠️ ESTA FUNÇÃO É O QUE A 0094 MANDAVA NÃO ESCREVER ⚠️⚠️⚠️
--
--   O cabeçalho da 0094 dizia, sobre a função por pergunta: "NUNCA acrescente
--   resposta_id, cruzamento entre duas perguntas, nem recorte por setor a esta
--   função... um recorte de setor com 5 pessoas e duas perguntas cruzadas já
--   nomeia gente numa equipe pequena". A 0095 repetiu o aviso ao remover o
--   piso de k-anonimato.
--
--   Esta migration acrescenta exatamente o recorte por setor, por decisão de
--   produto, e SEM piso de k — porque o piso já tinha saído na 0095 e devolvê-lo
--   só aqui faria o recorte por setor sumir enquanto o consolidado apareceria.
--
--   O QUE ISSO EXPÕE, em uma frase: num setor com poucas pessoas, escolher o
--   setor e a afirmação mostra como aquelas pessoas responderam AQUELA
--   afirmação — incluindo as três de assédio (13, 14 e 15). Com um respondente
--   no setor, é a resposta dele, sem intermediário.
--
--   O QUE CONTINUA FECHADO, e não deve cair de carona:
--     • `nr1_respostas` e `nr1_respostas_itens` seguem com RLS ligado e NENHUMA
--       policy. Ninguém lê linha crua pela API.
--     • Continua SEM `resposta_id` e SEM cruzamento entre DUAS afirmações. Este
--       é o ponto que ainda separa "recorte" de "reconstrução": com setor +
--       UMA pergunta por vez, não se remonta o vetor de 18 respostas de
--       ninguém, porque nada diz que a resposta X da pergunta 3 e a resposta Y
--       da pergunta 7 são da mesma pessoa. Acrescentar `resposta_id` — ou um
--       group by com duas perguntas — devolveria essa ligação e transformaria
--       o módulo inteiro numa tabela identificada. NÃO FAÇA.
--     • O guard de papel (`nr1_pode_agregar`) continua valendo: rh, cfo, líder
--       ou o service_role do backend, e mais ninguém.
--     • As funções de MÉDIA (`nr1_agregado_dimensao`, `nr1_agregado_setor`) e
--       os `nr1_kpis` mantêm o piso de 5. Só o gráfico por pergunta abriu mão.
--
--   A tela avisa quando o recorte escolhido tem menos de 5 respondentes, e o
--   aviso passou a ser por SETOR e não só do ciclo — ver `BlocoPolaridade`.
-- ============================================================================

create or replace function public.nr1_agregado_pergunta_setor(p_ciclo uuid)
returns table (
  setor      text,
  pergunta   smallint,
  dimensao   text,
  positivas  bigint,
  neutras    bigint,
  negativas  bigint,
  n          bigint
)
language sql
stable
security definer
set search_path = public
as $$
  select
    coalesce(r.setor, 'Não informado') as setor,
    i.pergunta,
    i.dimensao,
    count(*) filter (
      where i.valor <= 'Raramente'::public.nr1_frequencia
    )::bigint as positivas,
    count(*) filter (
      where i.valor = 'Às vezes'::public.nr1_frequencia
    )::bigint as neutras,
    count(*) filter (
      where i.valor >= 'Frequentemente'::public.nr1_frequencia
    )::bigint as negativas,
    count(*)::bigint as n
  from public.nr1_respostas_itens i
  join public.nr1_respostas r on r.id = i.resposta_id
  where r.ciclo_id = p_ciclo
    and public.nr1_pode_agregar()        -- guard de papel: continua valendo
  group by coalesce(r.setor, 'Não informado'), i.pergunta, i.dimensao
  -- SEM `having`: mesma régua da 0095. Um piso aqui e nenhum na função
  -- consolidada faria o setor sumir enquanto o total aparece — o usuário leria
  -- isso como bug, não como proteção.
  order by setor, i.pergunta
$$;

comment on function public.nr1_agregado_pergunta_setor(uuid) is
  'Contagem de respostas positivas/neutras/negativas por SETOR e por afirmação da autoavaliação NR-1. Sem k-anonimato (mesma régua da 0095): num setor pequeno, o recorte mostra como aquelas pessoas responderam aquela afirmação, incluindo as de assédio. Continua SEM resposta_id e SEM cruzamento entre duas perguntas — é isso que ainda impede remontar o vetor de 18 respostas de alguém. Guard de papel por nr1_pode_agregar(). Ver o cabeçalho da 0097.';

-- Mesma postura das demais funções agregadas do módulo: anônimo não executa.
revoke execute on function public.nr1_agregado_pergunta_setor(uuid) from anon;

-- ============================================================================
-- FIM 0097.
-- ============================================================================
