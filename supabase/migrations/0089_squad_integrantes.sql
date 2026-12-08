-- ============================================================================
-- 0088_squad_integrantes.sql — o RH escolhe quem faz parte de cada squad.
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- (A 0087 fica com a `a360_avaliacao_do_time`, que está sendo renumerada à
-- parte: a 0085 dela colidiu com a `0085_destaques_escopo_do_setor`.)
--
-- ANTES: os integrantes de uma squad eram DERIVADOS — todo mundo com
-- `profiles.setor` igual ao `squads.setor` (a 0014 dizia: "Os MEMBROS não têm
-- tabela própria"). Não dava para deixar alguém do setor de fora, nem pôr na
-- squad alguém de outro setor.
--
-- AGORA a squad pode ter uma lista escolhida pelo RH, nesta tabela:
--   squad SEM linha aqui → segue o setor, exatamente como antes. É o padrão, e
--                          é o estado de TODAS as squads quando esta migration
--                          roda: nada muda na tela até o RH escolher;
--   squad COM linhas     → os integrantes são as linhas, de qualquer setor.
--
-- "Segue o setor" é a AUSÊNCIA de linha, e não uma coluna em `squads`. Por
-- isso o backend recusa gravar uma lista vazia: ela seria lida como "segue o
-- setor", o contrário de "ninguém".
--
-- SEM BACKFILL a partir do setor, de propósito: copiar o setor para cá
-- congelaria as squads na foto de hoje, e quem entrasse no setor amanhã ficaria
-- de fora da squad sem ninguém ter decidido isso.
--
-- DESLIGADO não sai daqui por trigger: a tela monta a squad com as pessoas
-- ativas (a régua do organograma), e quem saiu simplesmente não aparece. A
-- linha dele cai no próximo save da lista. Usuário APAGADO do auth sai em
-- cascata.
--
-- Leitura: todos os autenticados, como `squads` (0014) e `squad_avaliacoes`
-- (0038) — quem é de qual squad já é público no "Ver squad". Escrita só pelo
-- backend (service_role), atrás de requireRole('rh'): sem policy de
-- insert/update/delete.
--
-- ORDEM DE DEPLOY:
--   banco novo + frontend velho → tabela vazia e sem leitor; nada muda.
--   frontend novo + banco velho → a leitura falha, a tela cai no setor (como
--     hoje) e o campo de integrantes trava, em vez de gravar às cegas.
--   banco novo + frontend novo + edge function velha → a função antiga ignora
--     `integrantes` no corpo: salva a identidade, não a lista. Dura o intervalo
--     entre os dois jobs do deploy (as funções sobem logo depois disto).
-- ============================================================================

create table if not exists public.squad_integrantes (
  squad_id   uuid not null references public.squads (id) on delete cascade,
  user_id    uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (squad_id, user_id)
);

comment on table public.squad_integrantes is
  'Integrantes escolhidos pelo RH para cada squad. Squad sem linha aqui segue o setor (profiles.setor = squads.setor).';

-- O `on delete cascade` de auth.users procura por user_id, e a PK só atende a
-- busca por squad.
create index if not exists squad_integrantes_user_idx
  on public.squad_integrantes (user_id);

alter table public.squad_integrantes enable row level security;

-- SELECT: todos os autenticados leem (quem é de qual squad é institucional).
drop policy if exists squad_integrantes_select on public.squad_integrantes;
create policy squad_integrantes_select
  on public.squad_integrantes for select to authenticated
  using ( true );

-- SEM policy de insert/update/delete (tudo via backend service_role + requireRole('rh')).

-- ============================================================================
-- FIM 0088.
-- ============================================================================
