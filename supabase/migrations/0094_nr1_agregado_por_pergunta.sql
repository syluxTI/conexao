-- ============================================================================
-- 0094_nr1_agregado_por_pergunta.sql — o relatório por pergunta que a 0091
-- prometeu: quantas pessoas responderam POSITIVO, NEUTRO ou NEGATIVO em cada
-- uma das 18 afirmações da autoavaliação NR-1.
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- O QUE MUDA:
--   A 0091 passou a gravar as 18 respostas item a item, e fechou a tabela: RLS
--   ligado, nenhuma policy, nem de select. O cabeçalho dela já dizia como o
--   dado sairia no dia em que saísse — "relatório por pergunta, no dia em que
--   existir, sai de função agregada com k-anonimato, como as da 0018 — e não
--   de um select nesta tabela". Esta é essa função, e ela obedece à letra:
--   mesmo guard de papel (`nr1_pode_agregar`), mesmo k mínimo (5).
--
-- A POLARIDADE, E POR QUE ELA MORA AQUI E NÃO NA TELA:
--   As 18 afirmações são todas NEGATIVAS na redação ("Preciso trabalhar muito
--   rápido…", "Sinto falta de apoio…"). Então responder "Nunca" é a resposta
--   BOA e responder "Sempre" é a ruim — a escala de frequência é, de ponta a
--   ponta, uma escala de risco. O corte:
--
--     Nunca, Raramente          → POSITIVA  (a situação não ocorre)
--     Às vezes                  → NEUTRA    (ocorre, sem virar padrão)
--     Frequentemente, Sempre    → NEGATIVA  (é o cotidiano da pessoa)
--
--   Os cortes NÃO são novos: são exatamente as faixas que a 0018 já usa em
--   `nr1_kpis` (<2.34 baixo · <3.67 moderado · >=3.67 alto) aplicadas a um item
--   só. 1 e 2 caem abaixo de 2,34; 3 fica no meio; 4 e 5 passam de 3,67. Um
--   quarto corte qualquer aqui faria a pizza discordar da matriz de risco que
--   fica logo acima dela, na mesma tela.
--
--   E fica no BANCO porque o corte é a definição de "resposta negativa" deste
--   módulo. Na tela, ele viveria num `if` que a próxima pessoa reescreve sem
--   perceber que está redefinindo o indicador que vai ao PGR.
--
-- COMPARAÇÃO DE ENUM, E NÃO LISTA DE RÓTULOS:
--   `valor <= 'Raramente'` funciona porque `nr1_frequencia` foi declarado na
--   ordem da escala, e o comentário do tipo na 0091 registra isso como
--   contrato: "a ordem dos valores é a da escala (Nunca < Sempre), então
--   comparação e order by no enum já significam intensidade". Um
--   `in ('Nunca','Raramente')` daria o mesmo resultado hoje e ficaria calado no
--   dia em que alguém acrescentasse um degrau no meio da escala.
--
-- ⚠️ O ANONIMATO DA 0018 E DA 0091 VALE AQUI SEM EXCEÇÃO:
--   Esta função devolve CONTAGEM por pergunta — nunca o vetor de respostas de
--   ninguém. É essa a diferença que a 0091 marcou ao fechar a tabela crua: um
--   vetor de 18 posições é quase único por pessoa; 18 contagens independentes
--   não reconstroem vetor nenhum, porque a ligação entre as respostas de uma
--   mesma pessoa se perde no `group by`.
--
--   NUNCA acrescente `resposta_id`, cruzamento entre duas perguntas, nem
--   recorte por setor a esta função. Qualquer um dos três devolve a correlação
--   que o `group by` acabou de destruir — e um recorte de setor com 5 pessoas e
--   duas perguntas cruzadas já nomeia gente numa equipe pequena.
-- ============================================================================

-- nr1_agregado_pergunta(ciclo) — uma linha por afirmação ----------------------
--
-- `n` sai junto das três contagens de propósito: é o total de respostas da
-- pergunta, e sem ele a tela precisaria somar as três colunas para achar o
-- denominador da porcentagem — conta que erraria calada no dia em que a escala
-- ganhasse um degrau que não caísse em nenhuma das três faixas.
create or replace function public.nr1_agregado_pergunta(p_ciclo uuid)
returns table (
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
    and public.nr1_pode_agregar()        -- guard de papel: senão, nada
  group by i.pergunta, i.dimensao
  -- k-anonimato: cada resposta contribui com UMA linha por pergunta, então
  -- count(*) neste grupo é o número de pessoas que responderam a afirmação.
  -- O mesmo piso das funções da 0018, pela mesma razão.
  having count(*) >= 5
  order by i.pergunta
$$;

comment on function public.nr1_agregado_pergunta(uuid) is
  'Contagem de respostas positivas (Nunca/Raramente), neutras (Às vezes) e negativas (Frequentemente/Sempre) por afirmação da autoavaliação NR-1, com k-anonimato (n>=5). Devolve contagem, nunca o vetor de respostas de alguém: o group by desfaz a ligação entre as 18 respostas de uma mesma pessoa. NUNCA acrescente resposta_id, cruzamento entre perguntas ou recorte por setor.';

-- Mesma postura das funções da 0018: anônimo não executa. O autenticado sem
-- papel de gestão é barrado pelo guard lá dentro, e o service_role do backend
-- mantém o acesso.
revoke execute on function public.nr1_agregado_pergunta(uuid) from anon;

-- ============================================================================
-- FIM 0094.
-- ============================================================================
