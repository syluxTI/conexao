-- ============================================================================
-- 0035_destaques_categoria.sql — Destaques do mês: categoria e mais de uma
-- indicação por mês, como no original.
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- O QUE MUDA, E POR QUÊ:
--
-- 1) CATEGORIA. O original pede categoria antes de qualquer outra coisa ("O
--    líder escolhe, por categoria") e o consolidado do RH tem uma coluna
--    inteira para ela. Sem esta coluna, essa tabela não tinha como existir.
--    As quatro são as do protótipo: desempenho, valores, superação e
--    colaboração.
--
-- 2) UMA INDICAÇÃO POR MÊS → UMA POR CATEGORIA. A 0006 travou em
--    `unique (autor_id, competencia)`: o líder elegia UM "funcionário do mês" e
--    indicar outro substituía o anterior, em silêncio. No original o líder
--    envia VÁRIOS ("N enviados", "Indique ao menos um antes do prazo") — são
--    reconhecimentos diferentes, não disputa por um posto.
--
--    A chave passa a incluir a categoria. Não é "sem limite": permitir
--    repetição livre deixaria o consolidado do RH com o mesmo nome cinco vezes
--    no mesmo mês, e o comunicado mensal sai daquela tabela. Uma por categoria
--    é o que a tela do original expressa e o que mantém o consolidado legível.
--
-- RETROATIVO: as linhas que já existem viram 'desempenho'. É a categoria que o
-- original deixa marcada por padrão, e nenhuma indicação antiga foi feita com
-- categoria em mente — atribuir qualquer outra seria inventar intenção.
--
-- A troca de chave é SEGURA aqui: `(autor_id, competencia)` é mais restritiva
-- que `(autor_id, competencia, categoria)`, então nenhuma linha existente
-- colide com a nova. O caminho inverso é que exigiria limpeza antes.
-- ============================================================================

-- 1) categoria ----------------------------------------------------------------
alter table public.destaques
  add column if not exists categoria text not null default 'desempenho';

-- `check` fora do `add column` para o arquivo continuar reexecutável: repetir
-- um `add constraint` que já existe é erro, e o deploy inteiro pararia.
do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conrelid = 'public.destaques'::regclass
       and conname  = 'destaques_categoria_check'
  ) then
    alter table public.destaques
      add constraint destaques_categoria_check
      check (categoria in ('desempenho', 'valores', 'superacao', 'colaboracao'));
  end if;
end $$;

comment on column public.destaques.categoria is
  'Categoria do reconhecimento: desempenho, valores, superacao ou colaboracao. É a coluna "Categoria" do consolidado do RH.';

-- 2) a chave passa a incluir a categoria --------------------------------------
alter table public.destaques
  drop constraint if exists destaques_autor_competencia_uk;

do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conrelid = 'public.destaques'::regclass
       and conname  = 'destaques_autor_competencia_categoria_uk'
  ) then
    alter table public.destaques
      add constraint destaques_autor_competencia_categoria_uk
      unique (autor_id, competencia, categoria);
  end if;
end $$;

-- 3) leitura do consolidado ---------------------------------------------------
-- O RH lista o mês inteiro toda vez que abre a tela; `competencia` é o filtro.
create index if not exists destaques_competencia_idx
  on public.destaques (competencia desc);

-- RLS inalterada: a 0006 já libera SELECT para o autor e para RH/C-level, e
-- segue SEM policy de escrita — tudo pelo backend com service_role.

-- ============================================================================
-- FIM 0035.
-- ============================================================================
