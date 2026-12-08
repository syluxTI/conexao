-- ============================================================================
-- 0054_pesquisas_do_sistema_antigo.sql — traz as três pesquisas do portal
-- anterior (Conexão RH) e amplia os tipos de pergunta para os do original.
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- O QUE VEIO, E DE ONDE:
--   `public/index.html` do portal anterior guardava o módulo inteiro num array
--   JavaScript (`var PESQUISAS=[…]`, por volta da linha 16160). De lá saem as
--   três pesquisas, os 34 enunciados, os tipos, o público-alvo e as datas de
--   expiração — convertidos por script, não transcritos à mão.
--
-- O QUE **NÃO** VEIO, E POR QUÊ ISSO IMPORTA:
--   O array também tem um campo `resultado` por pesquisa, com números de
--   participação (34 respostas no clima, eNPS de 32 pessoas, 6 no desligamento).
--   Ali existem SÓ OS TOTAIS. Não há uma única resposta individual guardada, nem
--   quem respondeu, nem o que cada pessoa marcou.
--
--   `pesquisa_respostas.user_id` é `not null` e aponta para `auth.users`: toda
--   resposta neste sistema tem dono, e o RH lê quem respondeu o quê. Fabricar
--   respostas individuais para bater com aquelas médias significaria inventar
--   frases e notas e ATRIBUÍ-LAS A FUNCIONÁRIOS REAIS, numa pesquisa de clima e
--   numa entrevista de desligamento. Não é o tipo de dado que se chuta.
--
--   Então os totais entram como o que são: uma APURAÇÃO IMPORTADA, agregada,
--   marcada com a origem, em tabela separada. A tela mostra os gráficos do
--   portal antigo com essa procedência declarada, e as respostas novas — as que
--   vierem pelo portal — são contadas à parte e somam por cima.
-- ============================================================================

-- 1) Os nove tipos de pergunta do portal anterior -----------------------------
-- O original oferecia nove tipos no construtor; este sistema nasceu com três.
-- Os três existentes (`escala`, `multipla_escolha`, `texto`) mantêm a mesma
-- chave, então nenhuma linha já gravada precisa mudar — o check só passa a
-- aceitar mais valores. `texto` fica como o genérico que já era; `resposta_curta`
-- e `resposta_longa` são os dois refinamentos que o original distinguia.
alter table public.pesquisa_perguntas
  drop constraint if exists pesquisa_perguntas_tipo_check;

alter table public.pesquisa_perguntas
  add constraint pesquisa_perguntas_tipo_check
  check (tipo in (
    'texto', 'numero', 'resposta_curta', 'resposta_longa',
    'multipla_escolha', 'selecao', 'escala', 'lista_opcao', 'data'
  ));

comment on column public.pesquisa_perguntas.tipo is
  'Tipo da pergunta, nos nove do portal anterior. Escolha (multipla_escolha, selecao, lista_opcao) usa `opcoes`; `escala` usa escala_min/escala_max; o resto é texto livre, número ou data.';

comment on column public.pesquisa_perguntas.opcoes is
  'Opções de resposta (array de strings) para os tipos de escolha. NULL = pergunta importada do portal anterior cujas opções não existiam na fonte — o RH cadastra pela tela antes de a pesquisa ir ao ar.';

-- 2) pesquisa_apuracao — a apuração IMPORTADA, agregada -----------------------
-- Uma linha por pesquisa. Não é resultado calculado: é o número que o portal
-- anterior exibia, guardado com a procedência para ninguém confundir os dois.
create table if not exists public.pesquisa_apuracao (
  pesquisa_id     uuid primary key references public.pesquisas (id) on delete cascade,
  respostas       int  not null check (respostas >= 0),
  fonte           text not null,
  -- Indicador escalar da pesquisa (0–10), quando existe: a média geral do clima
  -- ou a experiência média do desligamento. O rótulo vem junto porque as duas
  -- pesquisas chamam o mesmo número de coisas diferentes.
  indicador       numeric(4,2) check (indicador is null or (indicador >= 0 and indicador <= 10)),
  indicador_rotulo text,
  -- Recorte eNPS, quando existe.
  promotores      int check (promotores  >= 0),
  neutros         int check (neutros     >= 0),
  detratores      int check (detratores  >= 0),
  importada_em    timestamptz not null default now()
);

alter table public.pesquisa_apuracao enable row level security;

-- SELECT: só RH/C-Level, como os resultados. Números de clima e desligamento
-- da empresa inteira não são leitura de todo mundo.
drop policy if exists pesquisa_apuracao_select on public.pesquisa_apuracao;
create policy pesquisa_apuracao_select
  on public.pesquisa_apuracao for select to authenticated
  using ( public.current_papel() in ('rh', 'cfo') );

-- SEM policy de insert/update/delete (o padrão do módulo: escrita é service_role).

comment on table public.pesquisa_apuracao is
  'Apuração AGREGADA importada de um sistema anterior. Não tem respostas individuais por trás — se tivesse, elas estariam em pesquisa_respostas. O campo `fonte` existe para que a tela declare a procedência em vez de exibir o número como se fosse do portal.';

-- 3) pesquisa_apuracao_itens — as barras de cada apuração ---------------------
-- Duas naturezas, e a distinção muda o gráfico: `media` é uma nota 0–10 por
-- tema (clima), `contagem` é quantidade de pessoas por opção (motivos da saída).
create table if not exists public.pesquisa_apuracao_itens (
  id          uuid primary key default gen_random_uuid(),
  pesquisa_id uuid not null references public.pesquisa_apuracao (pesquisa_id) on delete cascade,
  ordem       int  not null default 0,
  rotulo      text not null,
  valor       numeric(6,2) not null,
  natureza    text not null check (natureza in ('media', 'contagem'))
);

alter table public.pesquisa_apuracao_itens enable row level security;

drop policy if exists pesquisa_apuracao_itens_select on public.pesquisa_apuracao_itens;
create policy pesquisa_apuracao_itens_select
  on public.pesquisa_apuracao_itens for select to authenticated
  using ( public.current_papel() in ('rh', 'cfo') );

create index if not exists pesquisa_apuracao_itens_pesquisa_idx
  on public.pesquisa_apuracao_itens (pesquisa_id, ordem);

-- ============================================================================
-- 4) As três pesquisas e os 34 enunciados
-- ============================================================================
-- O cabeçalho usa `on conflict do nothing`: se alguém já editou a pesquisa pela
-- tela, o dono do dado passou a ser humano e este arquivo não encosta nela.
-- As perguntas são reescritas (delete + insert) porque `ordem` é posicional e um
-- upsert linha a linha deixaria sobra se o questionário encolhesse — e porque,
-- rodando de novo, o que se quer é exatamente o questionário do original.

-- Pesquisa de Desligamento (Exit Interview) — 14 perguntas
insert into public.pesquisas (id, nome, descricao, alvo, setor, data_expiracao, status)
values ('5e1d0000-0000-4000-a000-000000000001', $pq$Pesquisa de Desligamento (Exit Interview)$pq$, $pq$Aplicada quando um colaborador é desligado, para entender os motivos da saída e melhorar a retenção.$pq$, 'empresa', null, '2026-12-31', 'ativa')
on conflict (id) do nothing;

delete from public.pesquisa_perguntas where pesquisa_id = '5e1d0000-0000-4000-a000-000000000001';
insert into public.pesquisa_perguntas (pesquisa_id, ordem, texto, tipo, escala_min, escala_max, opcoes) values
  ('5e1d0000-0000-4000-a000-000000000001', 1, $pq$Há quanto tempo você trabalhava na BRL?$pq$, 'selecao', null, null, null),
  ('5e1d0000-0000-4000-a000-000000000001', 2, $pq$Qual o principal motivo da sua saída?$pq$, 'multipla_escolha', null, null, $pq$["Nova oportunidade","Insatisfação com a liderança","Remuneração","Mudança de área"]$pq$::jsonb),
  ('5e1d0000-0000-4000-a000-000000000001', 3, $pq$Houve algum motivo secundário que contribuiu para a decisão?$pq$, 'multipla_escolha', null, null, null),
  ('5e1d0000-0000-4000-a000-000000000001', 4, $pq$Como você avalia sua experiência geral na BRL?$pq$, 'escala', 0, 10, null),
  ('5e1d0000-0000-4000-a000-000000000001', 5, $pq$Como você avalia o relacionamento com a sua liderança direta?$pq$, 'escala', 0, 10, null),
  ('5e1d0000-0000-4000-a000-000000000001', 6, $pq$Você se sentia reconhecido pelo seu trabalho?$pq$, 'escala', 0, 10, null),
  ('5e1d0000-0000-4000-a000-000000000001', 7, $pq$Como você avalia suas oportunidades de crescimento e desenvolvimento?$pq$, 'escala', 0, 10, null),
  ('5e1d0000-0000-4000-a000-000000000001', 8, $pq$Como você avalia sua remuneração e benefícios?$pq$, 'escala', 0, 10, null),
  ('5e1d0000-0000-4000-a000-000000000001', 9, $pq$Como você avalia a carga e o equilíbrio de trabalho?$pq$, 'escala', 0, 10, null),
  ('5e1d0000-0000-4000-a000-000000000001', 10, $pq$De 0 a 10, o quanto você recomendaria a BRL como lugar para trabalhar?$pq$, 'escala', 0, 10, null),
  ('5e1d0000-0000-4000-a000-000000000001', 11, $pq$Você está indo para outra empresa, empreender ou mudar de área?$pq$, 'selecao', null, null, $pq$["Outra empresa","Empreender","Mudar de área"]$pq$::jsonb),
  ('5e1d0000-0000-4000-a000-000000000001', 12, $pq$O que a empresa poderia ter feito diferente para você permanecer?$pq$, 'resposta_longa', null, null, null),
  ('5e1d0000-0000-4000-a000-000000000001', 13, $pq$Deixe um feedback ou sugestão final, se desejar.$pq$, 'resposta_longa', null, null, null),
  ('5e1d0000-0000-4000-a000-000000000001', 14, $pq$Data do último dia de trabalho$pq$, 'data', null, null, null);

-- Pesquisa de Clima Organizacional — 14 perguntas
insert into public.pesquisas (id, nome, descricao, alvo, setor, data_expiracao, status)
values ('5e1d0000-0000-4000-a000-000000000002', $pq$Pesquisa de Clima Organizacional$pq$, $pq$Diagnóstico periódico do ambiente, da liderança e da satisfação das equipes.$pq$, 'empresa', null, '2026-09-30', 'ativa')
on conflict (id) do nothing;

delete from public.pesquisa_perguntas where pesquisa_id = '5e1d0000-0000-4000-a000-000000000002';
insert into public.pesquisa_perguntas (pesquisa_id, ordem, texto, tipo, escala_min, escala_max, opcoes) values
  ('5e1d0000-0000-4000-a000-000000000002', 1, $pq$Selecione o seu setor$pq$, 'lista_opcao', null, null, $pq$["Comercial","Marketing","Sucesso do Cliente","Consultoria","Eventos","Tecnologia","Financeiro","RH","Operacional","C-Level"]$pq$::jsonb),
  ('5e1d0000-0000-4000-a000-000000000002', 2, $pq$De maneira geral, o quanto você está satisfeito em trabalhar na BRL?$pq$, 'escala', 0, 10, null),
  ('5e1d0000-0000-4000-a000-000000000002', 3, $pq$Como você avalia o ambiente e as relações no seu time?$pq$, 'escala', 0, 10, null),
  ('5e1d0000-0000-4000-a000-000000000002', 4, $pq$Você se sente reconhecido e valorizado pelo seu trabalho?$pq$, 'escala', 0, 10, null),
  ('5e1d0000-0000-4000-a000-000000000002', 5, $pq$Como você avalia a comunicação e o apoio da sua liderança?$pq$, 'escala', 0, 10, null),
  ('5e1d0000-0000-4000-a000-000000000002', 6, $pq$Você recebe feedbacks que ajudam no seu desenvolvimento?$pq$, 'escala', 0, 10, null),
  ('5e1d0000-0000-4000-a000-000000000002', 7, $pq$Você tem autonomia e clareza sobre o que se espera de você?$pq$, 'escala', 0, 10, null),
  ('5e1d0000-0000-4000-a000-000000000002', 8, $pq$Como você avalia seu equilíbrio entre vida pessoal e trabalho?$pq$, 'escala', 0, 10, null),
  ('5e1d0000-0000-4000-a000-000000000002', 9, $pq$Você enxerga oportunidades de crescimento e carreira na BRL?$pq$, 'escala', 0, 10, null),
  ('5e1d0000-0000-4000-a000-000000000002', 10, $pq$Você tem as ferramentas e os recursos necessários para o trabalho?$pq$, 'escala', 0, 10, null),
  ('5e1d0000-0000-4000-a000-000000000002', 11, $pq$O quanto você se identifica com a missão e os valores da BRL?$pq$, 'escala', 0, 10, null),
  ('5e1d0000-0000-4000-a000-000000000002', 12, $pq$Você tem orgulho de fazer parte da BRL?$pq$, 'escala', 0, 10, null),
  ('5e1d0000-0000-4000-a000-000000000002', 13, $pq$Quais pontos você mais valoriza no seu dia a dia?$pq$, 'resposta_longa', null, null, null),
  ('5e1d0000-0000-4000-a000-000000000002', 14, $pq$Quais pontos você gostaria de ver melhorados?$pq$, 'resposta_longa', null, null, null);

-- eNPS — Employee Net Promoter Score — 6 perguntas
insert into public.pesquisas (id, nome, descricao, alvo, setor, data_expiracao, status)
values ('5e1d0000-0000-4000-a000-000000000003', $pq$eNPS — Employee Net Promoter Score$pq$, $pq$Mede a lealdade e a satisfação dos colaboradores em uma pergunta-chave, com acompanhamento contínuo.$pq$, 'empresa', null, '2026-08-31', 'ativa')
on conflict (id) do nothing;

delete from public.pesquisa_perguntas where pesquisa_id = '5e1d0000-0000-4000-a000-000000000003';
insert into public.pesquisa_perguntas (pesquisa_id, ordem, texto, tipo, escala_min, escala_max, opcoes) values
  ('5e1d0000-0000-4000-a000-000000000003', 1, $pq$De 0 a 10, o quanto você recomendaria a BRL como lugar para trabalhar?$pq$, 'escala', 0, 10, null),
  ('5e1d0000-0000-4000-a000-000000000003', 2, $pq$Qual o principal motivo da sua nota?$pq$, 'resposta_longa', null, null, null),
  ('5e1d0000-0000-4000-a000-000000000003', 3, $pq$O que mais te faz gostar de trabalhar na BRL?$pq$, 'resposta_longa', null, null, null),
  ('5e1d0000-0000-4000-a000-000000000003', 4, $pq$O que a BRL poderia melhorar para aumentar a sua nota?$pq$, 'resposta_longa', null, null, null),
  ('5e1d0000-0000-4000-a000-000000000003', 5, $pq$De 0 a 10, o quanto você se sente motivado no seu trabalho hoje?$pq$, 'escala', 0, 10, null),
  ('5e1d0000-0000-4000-a000-000000000003', 6, $pq$Você pretende continuar na BRL nos próximos 12 meses?$pq$, 'selecao', null, null, null);

-- ============================================================================
-- 5) A apuração importada — os totais que o portal anterior exibia
-- ============================================================================

-- Pesquisa de Desligamento (Exit Interview)
insert into public.pesquisa_apuracao (pesquisa_id, respostas, fonte, indicador, indicador_rotulo, promotores, neutros, detratores)
values ('5e1d0000-0000-4000-a000-000000000001', 6, $pq$Portal Conexão RH anterior (public/index.html)$pq$, 7.5, $pq$Experiência média$pq$, null, null, null)
on conflict (pesquisa_id) do nothing;
delete from public.pesquisa_apuracao_itens where pesquisa_id = '5e1d0000-0000-4000-a000-000000000001';
insert into public.pesquisa_apuracao_itens (pesquisa_id, ordem, rotulo, valor, natureza) values
  ('5e1d0000-0000-4000-a000-000000000001', 1, $pq$Nova oportunidade$pq$, 3, 'contagem'),
  ('5e1d0000-0000-4000-a000-000000000001', 2, $pq$Insatisfação com a liderança$pq$, 1, 'contagem'),
  ('5e1d0000-0000-4000-a000-000000000001', 3, $pq$Remuneração$pq$, 1, 'contagem'),
  ('5e1d0000-0000-4000-a000-000000000001', 4, $pq$Mudança de área$pq$, 1, 'contagem');

-- Pesquisa de Clima Organizacional
insert into public.pesquisa_apuracao (pesquisa_id, respostas, fonte, indicador, indicador_rotulo, promotores, neutros, detratores)
values ('5e1d0000-0000-4000-a000-000000000002', 34, $pq$Portal Conexão RH anterior (public/index.html)$pq$, 7.4, $pq$Média geral$pq$, null, null, null)
on conflict (pesquisa_id) do nothing;
delete from public.pesquisa_apuracao_itens where pesquisa_id = '5e1d0000-0000-4000-a000-000000000002';
insert into public.pesquisa_apuracao_itens (pesquisa_id, ordem, rotulo, valor, natureza) values
  ('5e1d0000-0000-4000-a000-000000000002', 1, $pq$Satisfação geral$pq$, 7.5, 'media'),
  ('5e1d0000-0000-4000-a000-000000000002', 2, $pq$Ambiente do time$pq$, 7.8, 'media'),
  ('5e1d0000-0000-4000-a000-000000000002', 3, $pq$Reconhecimento$pq$, 6.9, 'media'),
  ('5e1d0000-0000-4000-a000-000000000002', 4, $pq$Liderança$pq$, 7.2, 'media'),
  ('5e1d0000-0000-4000-a000-000000000002', 5, $pq$Desenvolvimento e carreira$pq$, 6.5, 'media'),
  ('5e1d0000-0000-4000-a000-000000000002', 6, $pq$Equilíbrio vida-trabalho$pq$, 7, 'media'),
  ('5e1d0000-0000-4000-a000-000000000002', 7, $pq$Alinhamento aos valores$pq$, 7.9, 'media'),
  ('5e1d0000-0000-4000-a000-000000000002', 8, $pq$Orgulho de pertencer$pq$, 8.1, 'media');

-- eNPS — Employee Net Promoter Score
insert into public.pesquisa_apuracao (pesquisa_id, respostas, fonte, indicador, indicador_rotulo, promotores, neutros, detratores)
values ('5e1d0000-0000-4000-a000-000000000003', 32, $pq$Portal Conexão RH anterior (public/index.html)$pq$, null, null, 18, 9, 5)
on conflict (pesquisa_id) do nothing;

-- ============================================================================
-- FIM 0054.
-- ============================================================================
