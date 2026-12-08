-- ============================================================================
-- 0038_squad_avaliacoes.sql — avaliação mensal da squad.
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- Contexto:
--   É a peça do protótipo que o nosso módulo não tinha, e a própria tela já
--   dizia isso: os KPIs "Avaliadas no mês" e "Squad destaque do mês" estavam
--   comentados no código com a justificativa de que "não existe avaliação de
--   squad no sistema, e KPI sem fonte é número inventado". Esta migration é a
--   fonte que faltava.
--
--   No original: nove indicadores de 0 a 10, a média do mês, o destaque, as
--   conquistas e as dificuldades. O banner da tela diz quem preenche —
--   "o líder de cada squad preenche até o último dia útil do mês".
--
-- OS NOVE INDICADORES, na ordem em que as notas são gravadas (a mesma do
-- protótipo, `SQ_IND`):
--   0 Produtividade          5 Trabalho em equipe
--   1 Qualidade              6 Pontualidade
--   2 Cumprimento de metas   7 Participação
--   3 Organização            8 Redução de retrabalho
--   4 Inovação
--
-- `notas` como smallint[] e não uma coluna por indicador: é o mesmo desenho da
-- avaliação 360 (0033), e mantém a lista de indicadores como decisão de
-- produto, não de schema — mudar um rótulo não vira migration.
--
-- ⚠️ A MÉDIA NÃO É COLUNA. Ela é `avg(notas)`, calculada na leitura. Guardar a
-- média junto das notas cria duas versões da mesma verdade, e a primeira
-- correção de nota que esquecer de recalcular deixa o "Squad destaque do mês"
-- premiando a squad errada — sem erro nenhum aparecer.
--
-- ESCALA 0 a 10, e não 1 a 5 como na 360: é a do protótipo, e aqui o zero tem
-- significado real ("não entregou nada nesse indicador neste mês").
-- ============================================================================

create table if not exists public.squad_avaliacoes (
  id           uuid primary key default gen_random_uuid(),
  squad_id     uuid not null references public.squads (id) on delete cascade,
  -- 1º dia do mês de referência (AAAA-MM-01), como em `destaques`
  competencia  date not null,
  notas        smallint[] not null,
  destaque     text,
  conquistas   text,
  dificuldades text,
  autor_id     uuid not null references auth.users (id),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (squad_id, competencia),
  constraint squad_avaliacoes_notas_check
    check (
      array_length(notas, 1) = 9
      and notas <@ array[0,1,2,3,4,5,6,7,8,9,10]::smallint[]
    )
);

comment on table public.squad_avaliacoes is
  'Avaliação mensal da squad: 9 indicadores de 0 a 10, destaque, conquistas e dificuldades. Uma por squad por mês; o líder do setor preenche até o último dia útil.';

comment on column public.squad_avaliacoes.notas is
  'Nove notas de 0 a 10, na ordem: produtividade, qualidade, metas, organização, inovação, trabalho em equipe, pontualidade, participação, redução de retrabalho.';

create index if not exists squad_avaliacoes_competencia_idx
  on public.squad_avaliacoes (competencia desc);

-- RLS ------------------------------------------------------------------------
alter table public.squad_avaliacoes enable row level security;

-- Leitura aberta a quem está logado, como as próprias `squads` (0014). Não é
-- avaliação de pessoa: é o resultado coletivo de uma equipe, e o "Squad
-- destaque do mês" só faz sentido se todo mundo puder ver o placar.
drop policy if exists squad_avaliacoes_select on public.squad_avaliacoes;
create policy squad_avaliacoes_select
  on public.squad_avaliacoes for select to authenticated
  using ( true );

-- SEM policy de insert/update/delete: escrita é service_role pelo backend, que
-- revalida quem pode avaliar (RH/C-level, ou o líder do setor daquela squad).

-- ============================================================================
-- FIM 0038.
-- ============================================================================
