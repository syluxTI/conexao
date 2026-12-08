-- ============================================================================
-- 0105_meta_do_setor.sql — a META POR SETOR deixa de ser um módulo próprio e
-- passa a ser um TIPO de meta objetiva, na mesma tabela `metas`.
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- O QUE MUDA, e por quê:
--
--   SAI o Projeto Squads §6 (0093): o catálogo `metas_setor` com as 134 metas
--   do documento e o fechamento mensal `metas_setor_resultados`, com aba
--   própria, relatório próprio e CRUD próprio. Eram duas tabelas, dois
--   services e duas telas para responder a mesma pergunta que `metas` já
--   responde — "o que foi combinado, e isso foi entregue?" —, só que com outro
--   vocabulário (cumprida/não cumprida por competência, em vez de desfecho).
--
--   ENTRA uma coluna: `metas.setor`. A meta objetiva passa a ter UM dono, e
--   esse dono é uma pessoa OU um setor. Tudo o que a meta individual já tinha
--   — título, descrição, vencimento, desfecho com autoria e data, observação,
--   anexo, relatório com análise — vale igual para a meta do setor, porque é a
--   mesma linha, o mesmo cartão e o mesmo CRUD.
--
-- ⚠️ ISTO APAGA DADO. `metas_setor` e `metas_setor_resultados` são removidas
--    com os fechamentos que já tinham sido lançados. Não há conversão possível
--    para `metas`: o fechamento mensal é "cumprida no mês X", e a meta objetiva
--    tem um desfecho só, na vida inteira dela. Transformar 134 metas mensais em
--    linhas de `metas` inventaria um vencimento que ninguém combinou.
--
-- ============================================================================

-- 1) O dono da meta: uma pessoa OU um setor -----------------------------------
--
--    `user_id` era `not null` desde a 0005. Deixa de ser, porque a meta do
--    setor não tem dono individual — e NÃO é "meta de todo mundo do setor": é
--    UMA meta, da área, que a liderança fecha uma vez.
--
--    O setor é o TEXTO de `profiles.setor`, os mesmos nomes que o Cadastro
--    grava. Não há tabela de setores no portal, e criar uma aqui seria inventar
--    um cadastro novo para guardar sete strings. A comparação ignora caixa e
--    espaços em toda parte (`lower(btrim(...))`), como na 0088 e na 0102.
alter table public.metas
  alter column user_id drop not null;

alter table public.metas
  add column if not exists setor text;

comment on column public.metas.setor is
  'Setor dono da meta, quando ela é do SETOR e não de uma pessoa — o texto de `profiles.setor`. NULL na meta individual, e aí quem responde é `user_id`. Exatamente um dos dois está preenchido (constraint metas_dono_pessoa_ou_setor).';

comment on column public.metas.user_id is
  'Pessoa dona da meta. NULL quando a meta é do SETOR (`setor` preenchido, 0105). Era not null até a 0105.';

--    EXATAMENTE UM DOS DOIS. Sem este check, uma meta chegaria com os dois
--    vazios (órfã, invisível na tela, sem ninguém para cobrar) ou com os dois
--    preenchidos (contada duas vezes no relatório, e sem resposta para "de quem
--    é isso?"). Um xor em SQL vale mais que a disciplina de três services.
alter table public.metas
  drop constraint if exists metas_dono_pessoa_ou_setor;

alter table public.metas
  add constraint metas_dono_pessoa_ou_setor
  check (
    (user_id is not null and setor is null)
    or (user_id is null and setor is not null and btrim(setor) <> '')
  );

-- Nome deliberadamente distante de `metas_setor_setor_idx`, o índice da tabela
-- que sai no item 3: são objetos diferentes, e dois nomes parecidos no mesmo
-- schema só serviriam para alguém dropar o errado depois.
create index if not exists metas_do_setor_idx
  on public.metas (lower(btrim(setor)))
  where setor is not null;

-- 2) Quem LÊ a meta do setor --------------------------------------------------
--
--    A policy da 0005 (alargada na 0086) se apoiava em `user_id`, e com ele
--    NULL nenhuma de suas cláusulas dava verdadeiro: a meta do setor nasceria
--    invisível para todos, inclusive para quem a criou. Entra uma cláusula, e
--    só ela:
--
--      a meta do setor é lida por QUEM É DAQUELE SETOR.
--
--    O resto não muda — RH, C-Level e qualquer líder continuam lendo tudo
--    (0086), o dono continua lendo a dele, o gestor continua lendo a do
--    liderado. O setor de quem pergunta sai do próprio profile, e a policy de
--    `profiles` já libera a própria linha a todo mundo.
drop policy if exists metas_select on public.metas;
create policy metas_select
  on public.metas for select to authenticated
  using (
    user_id = auth.uid()
    or public.current_papel() in ('rh', 'cfo', 'lider')
    or public.is_gestor(user_id)
    or (
      setor is not null
      and lower(btrim(setor)) = (
        select lower(btrim(p.setor)) from public.profiles p where p.id = auth.uid()
      )
    )
  );

-- INSERT/UPDATE/DELETE continuam SEM policy (0005): toda escrita é do backend
-- com service_role, que revalida a autorização no código — e para a meta do
-- setor a regra é a mesma da aba que saiu: o RH e o C-Level em qualquer setor,
-- o líder só no PRÓPRIO (`autorizarSetorDaMeta`, em `feedbackPdi.service.ts`).

-- 3) As duas tabelas do Projeto Squads §6 saem --------------------------------
--
--    Nesta ordem: a filha primeiro. `metas_setor_resultados.meta_id` é
--    `on delete cascade`, então `drop ... cascade` na mãe também resolveria —
--    mas `cascade` apaga o que ninguém listou, e aqui a lista é curta e
--    conhecida. Dizer os dois nomes é mais honesto do que delegar.
drop table if exists public.metas_setor_resultados;
drop table if exists public.metas_setor;

-- ============================================================================
-- O QUE ESTA MIGRATION NÃO FAZ
--   * NÃO mexe em `pdi_metas` (as metas DENTRO do plano de PDI): outra tabela,
--     outro fluxo, e elas sempre foram de uma pessoa só.
--   * NÃO mexe em `metas_pessoas_citadas()` (0086): ela lista quem ABRIU ou
--     FECHOU meta, e isso continua sendo sempre uma pessoa, na meta do setor
--     inclusive.
--   * NÃO toca o bucket `metas-anexos`: a meta do setor anexa arquivo pela
--     mesma rota, com a mesma signed URL de 5 minutos.
--   * NÃO converte as metas por setor que existiam. Ver o aviso do cabeçalho.
-- FIM 0105.
-- ============================================================================
