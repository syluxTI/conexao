-- ============================================================================
-- 0091_nr1_respostas_itens.sql — as 18 respostas da autoavaliação NR-1, uma a
-- uma, gravadas com o MESMO rótulo que aparece na tela (enum nr1_frequencia).
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- O QUE MUDA:
--   Até aqui `nr1_respostas` guardava só o resultado: as 6 médias por dimensão
--   e o índice geral. A resposta item a item morria no cálculo e não chegava ao
--   banco. Esta migration acrescenta uma linha por afirmação.
--
--   O tipo é um ENUM com os rótulos exatos da escala da tela — 'Nunca',
--   'Raramente', 'Às vezes', 'Frequentemente', 'Sempre'. Guardar 1..5 seria
--   menor, e dependeria de uma legenda fora do banco para significar algo:
--   quem abrisse a tabela em 2028 leria "4" sem saber se a escala subia ou
--   descia. O enum carrega o significado junto do dado, e o banco recusa um
--   valor que não esteja na escala.
--
-- ⚠️ AS REGRAS DE ANONIMATO DA 0018 VALEM AQUI SEM EXCEÇÃO:
--   • NENHUMA coluna de identidade: sem user_id, e-mail, IP ou sessão.
--   • NENHUMA coluna de tempo, nem DATE. A data fica só na resposta-mãe;
--     repeti-la aqui seria mais uma chave de correlação, de graça.
--   • RLS ligado e NENHUMA policy, nem de select. Ninguém lê pela API — o
--     acesso é do backend (service_role), como na tabela-mãe.
--
-- ⚠️ E UMA REGRA NOVA, QUE É ESTE DADO QUE CRIA:
--   Guardar as 18 respostas é MAIS granular que guardar 6 médias. Um vetor de
--   18 posições numa escala de 5 tem 5^18 combinações: na prática, cada
--   resposta vira única. Ninguém desanonimiza pelo banco, porque identidade
--   não existe em lugar nenhum desta árvore — mas quem tiver o dado cru e
--   souber como UMA pessoa respondeu acha a linha dela e lê o resto.
--   Por isso o cru continua fechado: relatório por pergunta, no dia em que
--   existir, sai de função agregada com k-anonimato, como as da 0018 — e não
--   de um select nesta tabela.
-- ============================================================================

-- 1) nr1_frequencia — a escala da tela, virada tipo ---------------------------
-- `create type` não aceita `if not exists`; o do-block faz esse papel.
do $$
begin
  if not exists (
    select 1 from pg_type t
    join pg_namespace n on n.oid = t.typnamespace
    where t.typname = 'nr1_frequencia' and n.nspname = 'public'
  ) then
    create type public.nr1_frequencia as enum
      ('Nunca', 'Raramente', 'Às vezes', 'Frequentemente', 'Sempre');
  end if;
end $$;

comment on type public.nr1_frequencia is
  'Escala de frequência da autoavaliação NR-1, com os rótulos exatos da tela. A ordem dos valores é a da escala (Nunca < Sempre), então comparação e order by no enum já significam intensidade.';

-- 2) nr1_respostas_itens — uma linha por afirmação ----------------------------
--
-- ⚠️⚠️⚠️ TABELA ANÔNIMA POR CONSTRUÇÃO — LEIA O CABEÇALHO ANTES DE MEXER ⚠️⚠️⚠️
-- Sem coluna de identidade, sem coluna de tempo, sem policy. `resposta_id`
-- aponta para `nr1_respostas`, que também não tem identidade: a árvore inteira
-- é anônima, e é isso que faz o JOIN com uma pessoa ser impossível, e não uma
-- regra de tela.
create table if not exists public.nr1_respostas_itens (
  id          uuid primary key default gen_random_uuid(),
  resposta_id uuid not null references public.nr1_respostas (id) on delete cascade,
  -- 1..18, na ordem em que as afirmações aparecem na tela.
  pergunta    smallint not null check (pergunta between 1 and 18),
  -- Desnormalizado de propósito: a análise deste módulo é toda por dimensão, e
  -- sem esta coluna qualquer consulta teria de reescrever em SQL o mapa
  -- pergunta → dimensão que já vive no código. Quem escreve é só o backend.
  dimensao    text not null check (dimensao in (
                'demanda', 'controle', 'apoio', 'reconhecimento', 'assedio', 'equilibrio'
              )),
  valor       public.nr1_frequencia not null,
  -- Uma resposta por afirmação: o retry de um envio não duplica itens.
  unique (resposta_id, pergunta)
);

create index if not exists nr1_respostas_itens_resposta_idx
  on public.nr1_respostas_itens (resposta_id);

alter table public.nr1_respostas_itens enable row level security;

-- NENHUMA POLICY — nem de select. Mesma postura da tabela-mãe: toda leitura e
-- toda escrita passam pelo backend com service_role.
drop policy if exists nr1_respostas_itens_select on public.nr1_respostas_itens;
revoke all on public.nr1_respostas_itens from authenticated, anon;

comment on table public.nr1_respostas_itens is
  'Respostas ANÔNIMAS item a item da autoavaliação NR-1 (18 afirmações, enum nr1_frequencia). Sem coluna de identidade e sem coluna de tempo; RLS ligado sem NENHUMA policy. NUNCA adicione user_id, timestamp ou policy aqui — ver o cabeçalho da 0091 e as 6 regras da 0018.';

-- ============================================================================
-- FIM 0091.
-- ============================================================================
