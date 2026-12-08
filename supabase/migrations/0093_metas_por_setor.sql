-- ============================================================================
-- 0093_metas_por_setor.sql — as METAS POR SETOR do Projeto Squads (§6).
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- A REGRA (do documento "Projeto Squads · BRL Educação", seção 6):
--   "Cada squad define suas metas com a liderança e o RH no início do período
--    e é pontuada contra o próprio combinado."
--
-- DUAS TABELAS, porque são duas coisas:
--   metas_setor            → o COMBINADO: o catálogo de metas de cada setor.
--                            Nasce com o do documento (seção 5 abaixo), e o RH e
--                            o líder do setor ajustam, acrescentam e removem.
--   metas_setor_resultados → a PONTUAÇÃO: o fechamento mensal, uma linha por meta
--                            e mês — cumprida ou não cumprida, com observação.
--                            A nota do mês é a fração cumprida das metas que
--                            vencem nele; a conta é feita na leitura
--                            (`metasSetor.ts`), não guardada.
--
-- FREQUÊNCIA: mensal, trimestral ou semestral, como no documento. A trimestral
-- só entra no fechamento de março, junho, setembro e dezembro; a semestral, no
-- de junho e dezembro. "Por vaga" (tempo de contratação) é fechada todo mês.
--
-- O SETOR é o texto de `profiles.setor` — os nomes que o Cadastro grava e que
-- `SETORES_COM_SQUAD` (cultura/lib.ts) já usa: RH, Comercial, Financeiro, TI,
-- Consultoria, Customer Success e Marketing, mais Eventos, que o documento trata
-- como frente própria. A comparação ignora caixa e espaços. SETOR NULL é a Visão
-- de Receita (CRO): ela costura Marketing, Eventos, Comercial e CS e não é setor
-- de ninguém.
--
-- QUEM LÊ (decisão de 29/09/2026): o colaborador vê o combinado e a pontuação do
-- PRÓPRIO setor; líderes, RH e C-Level veem todos, inclusive a Visão de Receita.
--
-- QUEM ESCREVE: só o backend (service_role) — sem policy de insert/update/
-- delete. A regra está em `metasSetor.service.ts`: o RH em qualquer setor; o
-- líder no PRÓPRIO setor; a Visão de Receita, RH e C-Level.
--
-- O CATÁLOGO VALE DESDE 1º/09/2026 (o `created_at` do seed é fixo, e não a
-- hora do deploy). A regra é "não se cobra num mês o que ainda não era
-- combinado", e a tela e o backend comparam o mês de `created_at`: com a hora
-- do deploy, um merge a partir de 01/10 UTC (30/09, 21h em Brasília) tiraria o
-- mês de setembro inteiro do fechamento. Meta acrescentada depois pela tela
-- nasce com a data em que foi acrescentada, como deve.
--
-- REMOVER UMA META é lógico (`ativa = false`): ela sai dos próximos
-- fechamentos, mas o mês que ela já pontuou continua pontuado. Apagar a linha
-- levaria junto, em cascata, a nota que a squad já teve.
-- ============================================================================

-- 1) O combinado ----------------------------------------------------------------
create table if not exists public.metas_setor (
  id               uuid primary key default gen_random_uuid(),
  -- NULL = Visão de Receita (CRO).
  setor            text,
  -- O bloco do documento: "Rotinas e prazos", "Funil e conversão"…
  grupo            text not null,
  titulo           text not null,
  como_medir       text,
  -- Como o documento escreve: "≤ 15 dias", "100%", "≥ 3x", "Acompanhar".
  meta_referencia  text,
  frequencia       text not null default 'mensal'
                   check (frequencia in ('mensal', 'trimestral', 'semestral')),
  ordem            int not null default 0,
  ativa            boolean not null default true,
  criado_por       uuid references auth.users (id),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),

  constraint metas_setor_setor_preenchido check (setor is null or btrim(setor) <> ''),
  constraint metas_setor_grupo_preenchido check (btrim(grupo) <> ''),
  constraint metas_setor_titulo_preenchido check (btrim(titulo) <> '')
);

alter table public.metas_setor enable row level security;

comment on table public.metas_setor is
  'O combinado de metas de cada setor (Projeto Squads §6). setor NULL = Visão de Receita (CRO). Escrita só pelo backend; remoção é lógica (ativa = false).';

create index if not exists metas_setor_setor_idx
  on public.metas_setor (lower(btrim(setor)), ordem);

-- 2) O fechamento mensal --------------------------------------------------------
create table if not exists public.metas_setor_resultados (
  id              uuid primary key default gen_random_uuid(),
  meta_id         uuid not null references public.metas_setor (id) on delete cascade,
  -- 1º dia do mês de referência, como em `destaques` e `squad_avaliacoes`.
  competencia     date not null check (extract(day from competencia) = 1),
  cumprida        boolean not null,
  observacao      text,
  registrado_por  uuid not null references auth.users (id),
  registrado_em   timestamptz not null default now(),
  -- Uma nota por meta e mês: relançar CORRIGE a linha, não soma outra.
  unique (meta_id, competencia)
);

alter table public.metas_setor_resultados enable row level security;

comment on table public.metas_setor_resultados is
  'O fechamento mensal das metas por setor: cumprida ou não, por meta e mês. A pontuação do setor é calculada na leitura, contra as metas que vencem no mês.';

-- 3) Quem lê ---------------------------------------------------------------------
-- O setor de quem pergunta vem do próprio profile — a policy de `profiles` já
-- libera a própria linha a todo mundo.
drop policy if exists metas_setor_select on public.metas_setor;
create policy metas_setor_select
  on public.metas_setor for select to authenticated
  using (
    public.current_papel() in ('rh', 'cfo', 'lider')
    or (
      setor is not null
      and lower(btrim(setor)) = (
        select lower(btrim(p.setor)) from public.profiles p where p.id = auth.uid()
      )
    )
  );

-- Quem lê a meta lê o fechamento dela. Repetir a regra aqui seria duplicá-la;
-- o `exists` delega, e o RLS de `metas_setor` vale dentro dele.
drop policy if exists metas_setor_resultados_select on public.metas_setor_resultados;
create policy metas_setor_resultados_select
  on public.metas_setor_resultados for select to authenticated
  using (
    exists (select 1 from public.metas_setor m where m.id = metas_setor_resultados.meta_id)
  );

-- SEM policy de insert/update/delete: tudo pelo backend, com service_role.

-- A leitura do navegador precisa de GRANT explícito: o Supabase deixa de expor
-- tabela nova automaticamente em 30/10/2026 (`auto_expose_new_tables`, ver
-- supabase/config.toml). Só SELECT — escrita não é do navegador.
grant select on public.metas_setor to authenticated;
grant select on public.metas_setor_resultados to authenticated;

-- 4) O catálogo do documento ------------------------------------------------------
-- Só entra com a tabela VAZIA: rodar de novo não duplica, e não ressuscita o que
-- o RH ou o líder já tiverem tirado ou reescrito.
insert into public.metas_setor (setor, grupo, titulo, como_medir, meta_referencia, frequencia, ordem, created_at)
select v.setor, v.grupo, v.titulo, v.como_medir, v.meta_referencia, v.frequencia, v.ordem,
       timestamptz '2026-09-01 00:00:00-03'
from (values
  ('Financeiro', 'Rotinas e prazos', 'Pagamentos sem atrasos e fluxo de pagamento saudável', null, null, 'mensal', 1),
  ('Financeiro', 'Rotinas e prazos', 'Emissão de NF para clientes toda segunda-feira', null, null, 'mensal', 2),
  ('Financeiro', 'Rotinas e prazos', 'Solicitações de compra respondidas em até 48h', null, null, 'mensal', 3),
  ('Financeiro', 'Rotinas e prazos', 'Atualização da visão de caixa toda segunda-feira', null, null, 'mensal', 4),
  ('Financeiro', 'Rotinas e prazos', 'Conciliação bancária diária', null, null, 'mensal', 5),
  ('Financeiro', 'Rotinas e prazos', 'Pasta de movimentação financeira do mês preenchida até o dia 31', null, null, 'mensal', 6),
  ('Financeiro', 'Rotinas e prazos', 'Toda venda e contrato lançados no Conta Azul em até 24h', null, null, 'mensal', 7),
  ('Financeiro', 'Rotinas e prazos', 'SLA de orçamentos, com 3 cotações, em até 48h', null, null, 'mensal', 8),
  ('Financeiro', 'Resultado e fechamento', 'Inadimplência mensal de 10% ou menos', null, null, 'mensal', 9),
  ('Financeiro', 'Resultado e fechamento', 'Envio de NF até o dia 03 de cada mês', null, null, 'mensal', 10),
  ('Financeiro', 'Resultado e fechamento', 'Fechamento financeiro até o dia 05 do mês subsequente', null, null, 'mensal', 11),
  ('Comercial', 'Qualidade e cadastro', 'Conciliação sem divergência', null, null, 'mensal', 12),
  ('Comercial', 'Qualidade e cadastro', 'Contratos e cadastro de clientes sem erros', null, null, 'mensal', 13),
  ('Comercial', 'Meta e receita', 'Meta mensal de faturamento, com meta x realizado e percentual atingido', null, null, 'mensal', 14),
  ('Comercial', 'Meta e receita', 'Ticket médio, desconto médio e forma de pagamento', null, null, 'mensal', 15),
  ('Comercial', 'Meta e receita', 'Receita por produto e por origem', null, null, 'mensal', 16),
  ('Comercial', 'Meta e receita', 'Acompanhamento de vendas canceladas', null, null, 'mensal', 17),
  ('Comercial', 'Funil e conversão', 'Volume, taxa de conversão, tempo médio por etapa e motivo de perda', null, null, 'mensal', 18),
  ('Comercial', 'Funil e conversão', 'Da geração à venda: tempo de lead para 1º contato, até a 1ª reunião, até a proposta e tempo médio de fechamento', null, null, 'mensal', 19),
  ('Comercial', 'Funil e conversão', 'Oportunidades sem movimentação em 7, 15 e 30 dias', null, null, 'mensal', 20),
  ('Comercial', 'Funil e conversão', 'Pipeline aberto', null, null, 'mensal', 21),
  ('Comercial', 'Time e rotina', 'Performance individual: meta x realizado e receita gerada', null, null, 'mensal', 22),
  ('Comercial', 'Time e rotina', 'Envio de NF até o dia 03, por todo o time', null, null, 'mensal', 23),
  ('Comercial', 'Time e rotina', 'Relatório de fechamento do mês no último dia útil', null, null, 'mensal', 24),
  ('RH', 'Recrutamento e Seleção', 'Tempo de contratação', 'Dias da abertura da vaga ao aceite', '≤ 15 dias (por vaga)', 'mensal', 25),
  ('RH', 'Recrutamento e Seleção', 'Aging de vagas', 'Vagas abertas há mais de 30 dias', '0', 'mensal', 26),
  ('RH', 'Recrutamento e Seleção', 'Qualidade da contratação', '% aprovados na experiência (90 dias)', '≥ 90%', 'trimestral', 27),
  ('RH', 'Folha e Departamento Pessoal', 'Folha sem erro', '% de holerites sem contestação', '100%', 'mensal', 28),
  ('RH', 'Folha e Departamento Pessoal', 'Absenteísmo', 'Horas de ausência ÷ horas previstas', '≤ 3%', 'mensal', 29),
  ('RH', 'Treinamento e Desenvolvimento', 'Plano de treinamento', 'Treinamentos realizados ÷ planejados', '100%', 'mensal', 30),
  ('RH', 'Treinamento e Desenvolvimento', 'Cobertura mínima', 'Ao menos 1 treinamento por time', '≥ 1 por trimestre', 'trimestral', 31),
  ('RH', 'Treinamento e Desenvolvimento', 'Plano executado por mês', 'Ações do mês concluídas', '100%', 'mensal', 32),
  ('RH', 'Desempenho, Retenção e Clima', 'Cobertura de PDI/feedback', '% do time com 1 ciclo (PDI, feedback, meta ou 360)', '100%', 'trimestral', 33),
  ('RH', 'Desempenho, Retenção e Clima', 'Turnover', 'Desligamentos ÷ headcount médio. 5% ao mês equivale a cerca de 46% ao ano: separar voluntário e involuntário e mirar a meta anual, usando o mês como alerta', '≤ 5%', 'mensal', 34),
  ('RH', 'Desempenho, Retenção e Clima', 'eNPS', 'Pesquisa de recomendação interna', '≥ +30', 'trimestral', 35),
  ('RH', 'Desempenho, Retenção e Clima', 'Retenção de talentos-chave', '% de high performers retidos', '≥ 95%', 'semestral', 36),
  ('RH', 'Compliance e rotina', 'NR-1 e riscos psicossociais mapeados e tratados por setor', null, null, 'mensal', 37),
  ('RH', 'Compliance e rotina', 'Entrega do relatório de fechamento do mês no último dia útil', null, null, 'mensal', 38),
  ('Consultoria', 'Entrega e escopo', 'Projetos entregues no prazo para os clientes', null, null, 'mensal', 39),
  ('Consultoria', 'Entrega e escopo', 'Aderência dos clientes ao escopo do projeto', null, null, 'mensal', 40),
  ('Consultoria', 'Entrega e escopo', 'Entregáveis dos consultores por mês', null, null, 'mensal', 41),
  ('Consultoria', 'Carteira e jornada', 'Clientes por programa e por fase de cada programa', null, null, 'mensal', 42),
  ('Consultoria', 'Carteira e jornada', 'Clientes inativos em 7, 15, 30, 60 e 90 dias', null, null, 'mensal', 43),
  ('Consultoria', 'Carteira e jornada', 'Reversão de churn', null, null, 'mensal', 44),
  ('Consultoria', 'Rituais com o cliente', '1ª reunião, devolutiva, mentoria, reuniões de programa e reunião de conclusão', null, null, 'mensal', 45),
  ('Consultoria', 'Satisfação e reputação', 'Clientes satisfeitos (%) e NPS de entregas', null, null, 'mensal', 46),
  ('Consultoria', 'Satisfação e reputação', 'Cases de sucesso por mês, elogios e reclamações', null, null, 'mensal', 47),
  ('Consultoria', 'Rotina', 'Envio de NF até o dia 03, por todo o time', null, null, 'mensal', 48),
  ('Consultoria', 'Rotina', 'Relatório de fechamento do mês no último dia útil', null, null, 'mensal', 49),
  ('Marketing', 'Geração de demanda', 'Leads gerados, leads qualificados (MQL) e leads aceitos pelo comercial', null, null, 'mensal', 50),
  ('Marketing', 'Geração de demanda', 'CPL, custo por MQL e custo por SQL', null, null, 'mensal', 51),
  ('Marketing', 'Geração de demanda', 'Taxas de conversão: lead para MQL, MQL para SQL e SQL para oportunidade', null, null, 'mensal', 52),
  ('Marketing', 'Receita e eficiência', 'Receita gerada por leads de marketing, por campanha e por produto', null, null, 'mensal', 53),
  ('Marketing', 'Receita e eficiência', 'CAC, ROAS e ROI, com relatório por campanha e produto', null, null, 'mensal', 54),
  ('Marketing', 'Performance de mídia', 'Investimento, CPM, CPC, CPL, frequência, impressões e alcance', null, null, 'mensal', 55),
  ('Marketing', 'Performance de mídia', 'Conversões por landing page, campanha e criativo', null, null, 'mensal', 56),
  ('Marketing', 'Performance de mídia', 'Receita atribuída e ROAS', null, null, 'mensal', 57),
  ('Marketing', 'Conteúdo e marca', 'Alcance, impressões, visualizações, retenção e engajamento', null, null, 'mensal', 58),
  ('Marketing', 'Conteúdo e marca', 'Compartilhamentos, salvamentos e crescimento de audiência', null, null, 'mensal', 59),
  ('Marketing', 'Conteúdo e marca', 'Tráfego para site e LP e leads originados por conteúdo', null, null, 'mensal', 60),
  ('Marketing', 'Conteúdo e marca', 'Marca: busca pela marca, tráfego direto, menções, leads orgânicos e conversão de audiência em lead', null, null, 'mensal', 61),
  ('Marketing', 'Rotina', 'Envio de NF até o dia 03, por todo o time', null, null, 'mensal', 62),
  ('Marketing', 'Rotina', 'Relatório de fechamento do mês no último dia útil', null, null, 'mensal', 63),
  ('Eventos', 'Aquisição', 'Investimento, leads e CPL', null, null, 'mensal', 64),
  ('Eventos', 'Aquisição', 'Inscritos, custo por inscrito e origem dos inscritos', null, null, 'mensal', 65),
  ('Eventos', 'Comparecimento', 'Inscritos, confirmados, presentes e no-show', null, null, 'mensal', 66),
  ('Eventos', 'Comparecimento', 'Percentual de comparecimento', null, null, 'mensal', 67),
  ('Eventos', 'Resultado comercial', 'Leads qualificados, reuniões, oportunidades, propostas e vendas', null, null, 'mensal', 68),
  ('Eventos', 'Resultado comercial', 'Receita gerada pelo evento', null, null, 'mensal', 69),
  ('Eventos', 'Retorno', 'Receita, investimento total, CAC, ROAS e ROI', null, null, 'mensal', 70),
  ('Eventos', 'Retorno', 'Receita por participante', null, null, 'mensal', 71),
  ('Eventos', 'Pós-evento', 'Jornada do lead: relacionamento, reunião, entrada em Iron, Vanguard, Core ou Focus e receita em 30, 60 e 90 dias', null, null, 'mensal', 72),
  ('TI', 'Disponibilidade e estabilidade', 'Uptime dos sistemas críticos e tempo de indisponibilidade', null, null, 'mensal', 73),
  ('TI', 'Disponibilidade e estabilidade', 'Nº de incidentes, incidentes críticos e recorrentes', null, null, 'mensal', 74),
  ('TI', 'Disponibilidade e estabilidade', 'MTTR (tempo médio de resolução)', null, null, 'mensal', 75),
  ('TI', 'Disponibilidade e estabilidade', 'Backups realizados e falhas de backup', null, null, 'mensal', 76),
  ('TI', 'Atendimento e backlog', 'SLA de atendimento: receber, classificar, priorizar, comunicar e resolver', null, null, 'mensal', 77),
  ('TI', 'Atendimento e backlog', 'Backlog total, por prioridade e backlog antigo', null, null, 'mensal', 78),
  ('TI', 'Atendimento e backlog', 'Tickets abertos, fechados e reabertos', null, null, 'mensal', 79),
  ('TI', 'Atendimento e backlog', 'Tempo médio no backlog e percentual dentro do SLA', null, null, 'mensal', 80),
  ('TI', 'Projetos e entregas', 'Por projeto: escopo, responsável, prazo, status e percentual concluído', null, null, 'mensal', 81),
  ('TI', 'Projetos e entregas', 'Bloqueios, dependências, entregas realizadas e atrasos', null, null, 'mensal', 82),
  ('TI', 'Segurança de dados', 'Integridade dos backups e controle de acessos', null, null, 'mensal', 83),
  ('TI', 'Segurança de dados', 'Usuários ativos e inativos, MFA e permissões administrativas', null, null, 'mensal', 84),
  ('TI', 'Segurança de dados', 'Incidentes de segurança, atualizações críticas e antivírus/EDR', null, null, 'mensal', 85),
  ('TI', 'Segurança de dados', 'Inventário de equipamentos e sistemas e gestão de logs', null, null, 'mensal', 86),
  ('TI', 'Segurança de dados', 'Contas de ex-colaboradores desativadas', null, null, 'mensal', 87),
  ('TI', 'Documentação', 'Sistemas e processos documentados, runbooks e diagramas de arquitetura', null, null, 'mensal', 88),
  ('TI', 'Documentação', 'Credenciais sob gestão adequada e documentação de integrações', null, null, 'mensal', 89),
  ('TI', 'Documentação', 'Procedimentos de backup e de recuperação', null, null, 'mensal', 90),
  ('TI', 'Experiência e rotina', 'Satisfação dos usuários internos', null, null, 'mensal', 91),
  ('TI', 'Experiência e rotina', 'Envio de NF até o dia 03 e relatório de fechamento no último dia útil', null, null, 'mensal', 92),
  ('Customer Success', 'Retenção', 'Churn e motivo de churn, cancelamentos antecipados', null, null, 'mensal', 93),
  ('Customer Success', 'Retenção', 'Taxa de renovação e receita renovada', null, null, 'mensal', 94),
  ('Customer Success', 'Retenção', 'Receita em risco e receita perdida', null, null, 'mensal', 95),
  ('Customer Success', 'Saúde da carteira', 'NPS ou CSAT e índice de saúde do cliente', null, null, 'mensal', 96),
  ('Customer Success', 'Saúde da carteira', 'Frequência de participação, utilização das entregas e engajamento na comunidade', null, null, 'mensal', 97),
  ('Customer Success', 'Saúde da carteira', 'Interações com o CS, entregas pendentes e resultado percebido', null, null, 'mensal', 98),
  ('Customer Success', 'Saúde da carteira', 'Reclamações, inadimplência e intenção de renovação', null, null, 'mensal', 99),
  ('Customer Success', 'Régua obrigatória de renovação', '120 dias: identificação de oportunidade e risco', null, null, 'mensal', 100),
  ('Customer Success', 'Régua obrigatória de renovação', '90 dias: diagnóstico e estratégia de renovação', null, null, 'mensal', 101),
  ('Customer Success', 'Régua obrigatória de renovação', '60 dias: apresentação de evolução e proposta', null, null, 'mensal', 102),
  ('Customer Success', 'Régua obrigatória de renovação', '30 dias: negociação', null, null, 'mensal', 103),
  ('Customer Success', 'Régua obrigatória de renovação', '15 dias: fechamento', null, null, 'mensal', 104),
  ('Customer Success', 'Régua obrigatória de renovação', '7 dias: última tratativa', null, null, 'mensal', 105),
  ('Customer Success', 'Painel de renovação', 'Contratos vencendo em 120, 90, 60, 30, 15 e 7 dias', null, null, 'mensal', 106),
  ('Customer Success', 'Painel de renovação', 'Renovados, em negociação, em risco e perdidos', null, null, 'mensal', 107),
  ('Customer Success', 'Valor entregue', 'Entregas realizadas x utilizadas, participação e acessos', null, null, 'mensal', 108),
  ('Customer Success', 'Valor entregue', 'Consultorias e conselhos realizados, eventos frequentados e conexões', null, null, 'mensal', 109),
  ('Customer Success', 'Valor entregue', 'Benefícios utilizados e marcos alcançados', null, null, 'mensal', 110),
  ('Customer Success', 'Satisfação e experiência', 'NPS, CSAT e CES', null, null, 'mensal', 111),
  ('Customer Success', 'Satisfação e experiência', 'Tempo de resposta e de resolução', null, null, 'mensal', 112),
  ('Customer Success', 'Satisfação e experiência', 'Tickets abertos e resolvidos e reincidência de problemas', null, null, 'mensal', 113),
  ('Customer Success', 'Expansão de receita', 'Upsell, cross-sell e upgrade', null, null, 'mensal', 114),
  ('Customer Success', 'Expansão de receita', 'Onboarding no prazo e expansão na carteira', null, null, 'mensal', 115),
  (null, 'Painel consolidado de receita', 'Receita total x meta', 'Realizado ÷ meta', '≥ 100%', 'mensal', 116),
  (null, 'Painel consolidado de receita', 'Mix de receita', '% nova / expansão / renovação', 'Acompanhar', 'mensal', 117),
  (null, 'Painel consolidado de receita', 'NRR (retenção líquida)', '(renovada + expansão − churn) ÷ base', '≥ 100%', 'mensal', 118),
  (null, 'Painel consolidado de receita', 'GRR (retenção bruta)', '(base − churn) ÷ base', '≥ 85%', 'mensal', 119),
  (null, 'Painel consolidado de receita', 'Churn de receita', 'Receita perdida ÷ base', '≤ 5%', 'mensal', 120),
  (null, 'Funil integrado', 'MQL para SQL', '% aceito pelo comercial', '≥ 70%', 'mensal', 121),
  (null, 'Funil integrado', 'Oportunidade para venda', 'Win rate', '≥ 25%', 'mensal', 122),
  (null, 'Funil integrado', 'Venda para cliente ativo', 'Onboarding concluído', '100%', 'mensal', 123),
  (null, 'Funil integrado', 'Ciclo total', 'Dias de lead a receita', 'Reduzir', 'mensal', 124),
  (null, 'Eficiência de aquisição', 'CAC consolidado', '(mkt + eventos + comercial) ÷ novos clientes', 'Baseline', 'mensal', 125),
  (null, 'Eficiência de aquisição', 'LTV / CAC', 'Valor do cliente ÷ CAC', '≥ 3x', 'mensal', 126),
  (null, 'Eficiência de aquisição', 'CAC payback', 'Meses para recuperar o CAC', '≤ 12 meses', 'mensal', 127),
  (null, 'Eficiência de aquisição', 'ROAS', 'Receita atribuída ÷ investimento', '≥ 3x', 'mensal', 128),
  (null, 'Eficiência de aquisição', 'Pipeline coverage', 'Pipeline aberto ÷ meta do período', '≥ 3x', 'mensal', 129),
  (null, 'SLAs de handoff (metas compartilhadas)', 'Marketing para Comercial', 'Responsáveis: Mkt + Comercial', 'Lead trabalhado em ≤ 24h e ≥ 70% dos MQLs aceitos', 'mensal', 130),
  (null, 'SLAs de handoff (metas compartilhadas)', 'Eventos para Comercial', 'Responsáveis: Eventos + Comercial', 'Leads do evento repassados em ≤ 48h', 'mensal', 131),
  (null, 'SLAs de handoff (metas compartilhadas)', 'Comercial para CS', 'Responsáveis: Comercial + CS', 'Handoff e onboarding em ≤ 5 dias da venda', 'mensal', 132),
  (null, 'SLAs de handoff (metas compartilhadas)', 'CS para Consultoria', 'Responsável: CS', 'Oportunidade de expansão sinalizada ao gerar valor', 'mensal', 133),
  (null, 'Governança', 'Reunião de receita mensal com as quatro squads na mesma sala', 'Um dono do número consolidado e um painel único de receita', null, 'mensal', 134)
) as v (setor, grupo, titulo, como_medir, meta_referencia, frequencia, ordem)
where not exists (select 1 from public.metas_setor);

-- ============================================================================
-- FIM 0093.
-- ============================================================================
