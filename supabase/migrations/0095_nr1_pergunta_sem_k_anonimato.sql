-- ============================================================================
-- 0095_nr1_pergunta_sem_k_anonimato.sql — o gráfico por pergunta passa a
-- aparecer a partir de UMA resposta.
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- O QUE MUDA:
--   `nr1_agregado_pergunta` (0094) nasceu com `having count(*) >= 5`, o mesmo
--   piso das funções da 0018. Este arquivo REMOVE esse piso — e só ele. O guard
--   de papel (`nr1_pode_agregar`) continua exatamente como estava: quem não é
--   rh, cfo, líder ou o service_role do backend continua sem receber nada.
--
-- POR QUE UMA MIGRATION NOVA, E NÃO UMA EDIÇÃO NA 0094:
--   A 0094 já está na `main`. O número dela é o `version` da tabela de
--   histórico do CLI, que é primary key: reescrever o arquivo não faz o banco
--   que já a aplicou receber a versão nova — o push pula a versão registrada e
--   a função velha fica lá para sempre, em silêncio. `create or replace` numa
--   migration nova conserta os dois casos, o banco que aplicou a 0094 e o que
--   ainda não aplicou.
--
-- ⚠️⚠️⚠️ O QUE ESTA MIGRATION PASSA A EXPOR — LEIA ANTES DE COPIAR O PADRÃO ⚠️⚠️⚠️
--
--   Com 5 ou mais respostas, 18 contagens são agregado: o `group by` desfaz a
--   ligação entre as 18 respostas de uma mesma pessoa, e foi esse argumento que
--   justificou a 0094 existir sobre a tabela fechada da 0091.
--
--   COM UMA RESPOSTA, ESSE ARGUMENTO DEIXA DE VALER. Havendo um único
--   respondente, cada pergunta tem exatamente uma contagem igual a 1, e as 18
--   linhas SÃO o vetor de respostas daquela pessoa, item a item — inclusive as
--   três afirmações de assédio (perguntas 13, 14 e 15). Some-se a isso um
--   `total_participacao` de 1 em `nr1_kpis`, ou o simples fato de o ciclo ter
--   acabado de abrir, e a autoria deixa de ser difícil de deduzir.
--
--   Isto é uma DECISÃO DE PRODUTO, tomada com o efeito acima na mesa. Ela
--   contraria a regra 5 das seis do cabeçalho da 0018, e este parágrafo existe
--   para que a contradição fique escrita no lugar onde alguém a encontraria.
--
--   O QUE NÃO MUDOU, e não deve mudar de carona:
--     • `nr1_respostas` e `nr1_respostas_itens` seguem com RLS ligado e NENHUMA
--       policy. Ninguém lê linha crua pela API.
--     • `nr1_agregado_dimensao`, `nr1_agregado_setor` e `nr1_kpis` mantêm o
--       piso de 5. A matriz de risco, o recorte por setor e os KPIs continuam
--       suprimidos abaixo disso.
--     • O guard de papel continua em pé aqui.
--     • Esta função continua SEM `resposta_id`, sem cruzamento entre duas
--       perguntas e sem recorte por setor. Com o piso removido, acrescentar
--       qualquer um dos três deixaria de ser "mais uma dimensão de análise" e
--       passaria a ser uma consulta de identificação.
--
--   A tela compensa o que dá para compensar: abaixo de 5 respostas o bloco
--   avisa, em cima do gráfico, que aquilo não é mais um agregado e que deve ser
--   tratado como dado identificável (ver `BlocoPolaridade` no Nr1Page).
-- ============================================================================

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
    and public.nr1_pode_agregar()        -- guard de papel: continua valendo
  group by i.pergunta, i.dimensao
  -- SEM `having`: o gráfico por pergunta aparece a partir da 1ª resposta.
  -- O piso de 5 que estava aqui saiu por decisão de produto; o cabeçalho deste
  -- arquivo registra o que isso expõe.
  order by i.pergunta
$$;

comment on function public.nr1_agregado_pergunta(uuid) is
  'Contagem de respostas positivas (Nunca/Raramente), neutras (Às vezes) e negativas (Frequentemente/Sempre) por afirmação da autoavaliação NR-1. SEM k-anonimato desde a 0095: devolve resultado a partir de UMA resposta, e nesse caso as 18 linhas equivalem ao vetor de respostas do único respondente, incluindo as afirmações de assédio. O guard de papel (nr1_pode_agregar) continua valendo, e as demais funções agregadas do módulo mantêm o piso de 5. NUNCA acrescente resposta_id, cruzamento entre perguntas ou recorte por setor.';

-- O `revoke ... from anon` da 0094 sobrevive ao `create or replace` (o replace
-- preserva os privilégios do objeto). Repetido aqui assim mesmo: é barato, é
-- idempotente, e cobre o banco que porventura receba esta migration sem ter
-- recebido a 0094.
revoke execute on function public.nr1_agregado_pergunta(uuid) from anon;

-- ============================================================================
-- FIM 0095.
-- ============================================================================
