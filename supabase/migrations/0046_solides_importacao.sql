-- ============================================================================
-- 0046_solides_importacao.sql — Importação do Relatório Comportamental
-- (Sólides Profiler, modelo REGULAR) pela tela do RH.
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- CONTEXTO:
--   A 0005 criou `solides_perfil` e `solides_competencias` com RLS de leitura,
--   e três telas já leem delas — o card Profile em /testes, o bloco
--   "Diagnóstico Sólides" no Feedback & PDI e o gráfico de composição
--   comportamental do People Analytics. Nunca houve rota de ESCRITA, então as
--   duas nasceram vazias e continuaram assim. A tela do PDI diz isso ao
--   usuário: "os dados aparecerão aqui após a importação pelo RH".
--
--   Esta migration abre o caminho da escrita. O schema da 0005 SERVE: não
--   recrio tabela nenhuma, só acrescento o que faltava para (a) guardar o PDF
--   original e (b) permitir revisar o casamento antes de gravar.
-- ============================================================================

-- 1) solides_perfil — de onde veio o diagnóstico ------------------------------
-- Colunas, e não tabela nova: a cardinalidade é 1:1 e o arquivo é
-- SUBSTITUÍVEL (reimportar troca o anterior). É o precedente literal de
-- `fichas.foto_path` / `fichas.foto_nome` da 0024. Uma tabela à parte seria a
-- `ficha_arquivos` (0028) sem a razão que fez a 0028 existir — lá o motivo
-- declarado é "a foto pode ser mais de uma"; aqui não pode.
--
-- Nada de jsonb AQUI: `TestesPage.tsx` faz `select('*')` em solides_perfil sem
-- filtro, e um jsonb gordo seria baixado inteiro a cada carregamento da tela.
-- O bruto da extração vive em `solides_importacoes.dados_extraidos`.
alter table public.solides_perfil add column if not exists arquivo_path  text;
alter table public.solides_perfil add column if not exists arquivo_nome  text;
alter table public.solides_perfil add column if not exists importado_por uuid references auth.users (id);
alter table public.solides_perfil add column if not exists importado_em  timestamptz;

comment on column public.solides_perfil.perfil is
  'Perfil predominante como o relatório escreve — PODE SER COMPOSTO ("Comunicador Executor"): '
  'em 31 dos 40 relatórios de 2026 os perfis vieram equalizados. O PRIMEIRO token é o dominante, '
  'e coincide com o maior fator nos 40 casos medidos, sem exceção.';

comment on column public.solides_perfil.fator_executor is
  'Percentual arredondado para inteiro (32.80%% → 33). O decimal exato fica em '
  'solides_importacoes.dados_extraidos; o radar de /testes não usa casa decimal.';

comment on column public.solides_perfil.atualizado_em is
  'Data em que o PROFILER foi respondido (o "em DD/MM/AAAA" do relatório), NÃO a data da '
  'importação — essa é importado_em.';

comment on column public.solides_perfil.talento is
  'Derivado: as áreas do GRÁFICO DE ÁREA DE TALENTOS que estão no nível mais alto da própria '
  'pessoa, separadas por " · ". Não é um campo do relatório.';

comment on column public.solides_perfil.aderentes is
  'Derivado: as demais áreas de talento de nível ALTO para cima. O modelo REGULAR do Profiler '
  'NÃO traz "cargos aderentes" — são ÁREAS, e a tela precisa rotular como tal para não prometer '
  'uma adequação a cargo que o laudo não mede.';

comment on column public.solides_perfil.arquivo_path is
  'Key do PDF original no bucket privado documentos-pessoais, em <user_id>/solides/<uuid>-<nome>.pdf.';

-- 2) solides_competencias — sem isto, reimportar duplica ----------------------
-- A tabela nasceu (0005) sem restrição nenhuma além da PK sintética. Como
-- reimportar é REQUISITO (as pessoas que ainda não têm conta entram depois),
-- rodar duas vezes gravaria 40 linhas para a mesma pessoa e a tela mostraria
-- tudo em dobro. Mesma lógica do `ficha_arquivos_slot_unico` da 0028: dois
-- cliques em corrida passam pela checagem do backend, mas não pelo banco.
create unique index if not exists solides_competencias_user_nome
  on public.solides_competencias (user_id, nome);

-- FeedbackPdiPage filtra por user_id e a tabela não tinha índice para isso.
create index if not exists solides_competencias_user_idx
  on public.solides_competencias (user_id);

comment on column public.solides_competencias.nivel is
  'Nível como o relatório ESCREVE, com a flexão original ("NORMAL ALTA" para Tolerância, '
  '"NORMAL ALTO" para Planejamento). A concordância é com o substantivo, não com a intensidade: '
  'os dois são o mesmo nível na escala. A tela exibe cru.';

comment on column public.solides_competencias.eh_gap_critico is
  'Competência em NORMAL BAIXA ou abaixo, no máximo as 5 mais baixas. O corte NÃO é o absoluto '
  'óbvio (BAIXA ou abaixo): esse ocorre 11 vezes em 800 níveis medidos e deixaria 37 das 40 '
  'pessoas com o bloco vazio. E não há piso: quem não tem nada abaixo da faixa esperada não tem '
  'ponto de atenção, e inventar déficit num dado que alimenta conversa de PDI seria difamatório.';

comment on column public.solides_competencias.eh_forca is
  'Competência em ALTA ou acima (~6,6 por pessoa nos 40 relatórios). Quando NENHUMA alcança, '
  'valem as 3 mais altas que a pessoa tem — 2 das 40 caem nesse caso, e a seção se chama '
  '"Top forças naturais": elas têm topo, ele só não cruza o limiar absoluto.';

-- 3) solides_importacoes — o estágio entre "li o PDF" e "gravei" --------------
-- POR QUE ESTA TABELA EXISTE:
--
--   a) O CLIENTE NUNCA MANDA O DIAGNÓSTICO. O PDF é parseado no servidor e o
--      resultado repousa aqui. Na hora de aplicar, o browser envia apenas
--      {id, user_id}: a decisão de QUEM É a pessoa é do RH, mas o CONTEÚDO do
--      laudo nunca sai do servidor e volta.
--
--   b) O CASAMENTO AUTOMÁTICO ERRA, E ERRA CALADO. Um dos relatórios traz um
--      e-mail que pertence à SEGUNDA conta da mesma pessoa; casar por e-mail
--      gravaria o diagnóstico no usuário errado sem nenhum sinal. A revisão
--      humana antes de aplicar é requisito, e revisar exige onde repousar.
--
--   c) QUEM AINDA NÃO TEM CONTA NÃO SE PERDE. 4 dos 40 relatórios são de gente
--      que será cadastrada depois. A linha fica 'pendente', com o PDF já no
--      Storage e os dados já extraídos; quando a conta existir, o RH reavalia
--      as sugestões e aplica. Sem reupload e sem reparse.
create table if not exists public.solides_importacoes (
  id              uuid primary key default gen_random_uuid(),
  arquivo_nome    text not null,
  arquivo_path    text not null,
  nome_no_pdf     text,
  email_no_pdf    text,
  realizado_em    date,
  user_id         uuid references auth.users (id) on delete set null,
  confianca       text check (confianca in ('email','nome','conflito','ambigua','nenhuma','manual')),
  status          text not null default 'pendente'
                  check (status in ('pendente','aplicada','descartada','erro')),
  erro            text,
  dados_extraidos jsonb,
  enviado_por     uuid references auth.users (id),
  created_at      timestamptz not null default now(),
  aplicada_em     timestamptz
);

comment on table public.solides_importacoes is
  'Estágio da importação do Sólides: um PDF por linha, do upload até a aplicação. Artefato '
  'operacional do RH, não o dado do titular — o titular vê o dele em solides_perfil e '
  'solides_competencias. Linha descartada some junto com o objeto no Storage.';

comment on column public.solides_importacoes.confianca is
  'Como a pessoa foi sugerida. "conflito" = o e-mail aponta uma conta e o nome aponta outra; '
  '"ambigua" = duas contas com o mesmo nome. Nos dois casos user_id fica NULL de propósito: '
  'a tela obriga o RH a escolher.';

comment on column public.solides_importacoes.arquivo_path is
  'Enquanto pendente: _importacao-solides/<id>.pdf. Como o primeiro segmento não é o uuid de '
  'ninguém, a policy de Storage da 0002 deixa só o RH enxergar — que é o certo para um laudo '
  'cujo dono ainda não foi confirmado. Ao aplicar, o objeto migra para <user_id>/solides/.';

alter table public.solides_importacoes enable row level security;

-- SELECT: só RH/CFO. É fluxo de carga, não dado pessoal do titular (minimização,
-- ARCHITECTURE.md §8). O gestor não entra: ele já lê o diagnóstico estruturado
-- pelo RLS de solides_perfil, e o laudo de 7 páginas excede a finalidade dele.
drop policy if exists solides_importacoes_select on public.solides_importacoes;
create policy solides_importacoes_select
  on public.solides_importacoes for select to authenticated
  using ( public.current_papel() in ('rh', 'cfo') );

-- SEM policy de insert/update/delete: toda escrita passa pelo backend com a
-- service_role, como no resto do banco.

create index if not exists solides_importacoes_status_idx
  on public.solides_importacoes (status, created_at desc);

-- 4) Bucket -------------------------------------------------------------------
-- Nenhum bucket novo: 'documentos-pessoais' (0002) já é privado e sua policy de
-- Storage é `foldername[1] = auth.uid() or current_papel() = 'rh'`, que a
-- convenção de chave acima preserva. O insert fica aqui só para a migration ser
-- autossuficiente em base nova (mesmo padrão da 0028).
insert into storage.buckets (id, name, public)
values ('documentos-pessoais', 'documentos-pessoais', false)
on conflict (id) do nothing;

-- ============================================================================
-- FIM 0046.
-- ============================================================================
