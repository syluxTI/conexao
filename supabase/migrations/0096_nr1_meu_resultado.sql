-- ============================================================================
-- 0096_nr1_meu_resultado.sql — a pessoa passa a conseguir rever o PRÓPRIO
-- resultado da autoavaliação NR-1, a qualquer momento, em qualquer aparelho.
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- O PROBLEMA:
--   O bloco "Seu resultado" é calculado na tela a partir das 18 respostas que
--   ainda estão no estado do React. Ele some ao trocar de aba, ao recarregar, e
--   nunca mais volta — porque `nr1_respostas` não tem identidade e
--   `nr1_participacao` não guarda resposta. Não existia consulta capaz de
--   devolver "as minhas respostas". A tela chegava a AVISAR isso em texto, e o
--   aviso sai junto com esta migration.
--
-- ⚠️⚠️⚠️ ESTA TABELA LIGA PESSOA A RESPOSTA. LEIA ANTES DE MEXER ⚠️⚠️⚠️
--
--   A regra 1 do cabeçalho da 0018 dizia que o anonimato deste módulo era
--   "impossibilidade física de JOIN, porque o dado simplesmente não é gravado".
--   ISSO DEIXA DE SER VERDADE AQUI, e a diferença precisa estar escrita:
--
--     ANTES  — nem o RH, nem o backend com service_role, nem um dump completo
--              do banco diziam como uma pessoa respondeu.
--     AGORA  — esta tabela diz. Quem tiver a service_role ou um dump lê o vetor
--              de 18 respostas de qualquer pessoa, incluindo as três afirmações
--              de assédio (13, 14 e 15).
--
--   É uma decisão de produto: o resultado é DA PESSOA, e devolvê-lo a ela é
--   legítimo — a LGPD, inclusive, garante ao titular acesso ao próprio dado. O
--   que muda é a superfície de quem mais alcança, e é isso que este parágrafo
--   registra.
--
--   O QUE FOI PRESERVADO, e não deve cair de carona:
--
--     • A TABELA É SEPARADA E SEM FK PARA `nr1_respostas`. Não há coluna
--       ligando esta linha àquela resposta anônima. A via de identificação é
--       esta tabela e só ela — o caminho antigo (resposta → pessoa) continua
--       fechado, e o agregado que o RH lê continua saindo de `nr1_respostas`,
--       que segue sem identidade.
--     • RLS COM UMA POLICY SÓ, DE SELECT, E SÓ PARA O DONO. Não existe policy
--       para rh/cfo/líder: o RH não tem caminho de leitura por aqui, nem pela
--       API nem pela tela. Isso é deliberado e é o ponto todo da tabela.
--     • SEM INSERT/UPDATE/DELETE para `authenticated`. Quem grava é o backend
--       com service_role, no mesmo request que grava a resposta anônima.
--     • NENHUMA ROTA DO BACKEND LÊ ESTA TABELA. O frontend lê direto com a anon
--       key, e a RLS é quem responde. Uma rota de leitura aqui seria uma rota
--       capaz de devolver o resultado de outra pessoa se alguém errasse o
--       filtro — o jeito mais barato de não ter esse bug é não ter a rota.
--
--   SE UM DIA ISTO PRECISAR SER DESFEITO: apagar as linhas resolve de verdade,
--   porque nada mais no módulo depende delas. O agregado do RH, a matriz, os
--   KPIs e a participação continuam funcionando sem esta tabela existir.
-- ============================================================================

-- 1) A tabela ----------------------------------------------------------------
-- Guarda as 18 respostas CRUAS (1..5, na ordem da tela) em vez das médias já
-- calculadas. Não é descuido: o bloco da tela precisa de `itensAltos`,
-- `amplitude` e do alerta de assédio, e os três saem dos itens, não da média.
-- Guardar o derivado obrigaria a congelar a fórmula de `analisarAutoavaliacao`
-- aqui dentro — e no dia em que ela mudasse, o resultado salvo passaria a
-- discordar do que a mesma função mostra na tela, sem nada quebrar.
create table if not exists public.nr1_meu_resultado (
  user_id    uuid not null references auth.users (id) on delete cascade,
  ciclo_id   uuid not null references public.nr1_ciclos (id) on delete cascade,
  -- 18 posições, valores 1..5, na ordem em que as afirmações aparecem na tela.
  -- O check trava o tamanho e a faixa: um array curto renderizaria um resultado
  -- silenciosamente errado, com dimensão faltando valendo zero.
  itens      smallint[] not null,
  created_at timestamptz not null default now(),
  primary key (user_id, ciclo_id)
);

alter table public.nr1_meu_resultado
  drop constraint if exists nr1_meu_resultado_itens_check;

alter table public.nr1_meu_resultado
  add constraint nr1_meu_resultado_itens_check
  check (
    array_length(itens, 1) = 18
    and itens <@ array[1,2,3,4,5]::smallint[]
  );

comment on table public.nr1_meu_resultado is
  'Cópia IDENTIFICADA das 18 respostas da autoavaliação NR-1, para a própria pessoa reler o resultado dela depois. Separada de nr1_respostas e SEM FK para ela. RLS com uma única policy: select do dono. Não há policy para rh/cfo, e nenhuma rota do backend lê esta tabela. Ver o cabeçalho da 0096 antes de alterar.';

comment on column public.nr1_meu_resultado.itens is
  'As 18 respostas cruas (1=Nunca … 5=Sempre), na ordem das afirmações na tela. Cruas, e não médias, porque o bloco da tela deriva itens altos, amplitude e o alerta de assédio a partir delas.';

alter table public.nr1_meu_resultado enable row level security;

-- 2) A única policy: o dono lê a própria linha -------------------------------
-- Espelha `nr1_participacao_select_own` da 0018, e pelo mesmo motivo: é a forma
-- que o módulo já usa para "isto é seu, e só seu".
drop policy if exists nr1_meu_resultado_select_own on public.nr1_meu_resultado;
create policy nr1_meu_resultado_select_own
  on public.nr1_meu_resultado for select to authenticated
  using ( user_id = auth.uid() );

-- Escrita é só do backend (service_role). Sem policy de insert/update/delete, e
-- o revoke deixa isso explícito em vez de depender da ausência de policy.
revoke insert, update, delete on public.nr1_meu_resultado from authenticated, anon;

-- 3) Índice ------------------------------------------------------------------
-- A PK (user_id, ciclo_id) já serve a consulta da tela, que é
-- `where user_id = auth.uid()` com ou sem ciclo — user_id é a primeira coluna
-- da PK, então o índice dela cobre os dois casos. Nada a acrescentar aqui; a
-- observação fica para a próxima pessoa não criar um índice redundante.

-- ============================================================================
-- FIM 0096.
-- ============================================================================
