-- ============================================================================
-- 0116_kanban_do_rh.sql — o Kanban de controle de demandas do RH.
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- NASCEU 0112, e produção a registrou com esse número (deploy #200). Colidiu
-- com a 0112_rh_irrestrito_no_banco, que não pode mudar de nome (o teste
-- `rh-irrestrito-no-banco` a lê pelo arquivo), então quem mudou foi esta. Em
-- produção o registro é renomeado no histórico do CLI, e não reaplicado:
--   update supabase_migrations.schema_migrations
--      set version = '0116', name = 'kanban_do_rh' where version = '0112';
-- Reaplicar não estragaria o quadro, mas o `revoke` daqui desfaria nas duas
-- tabelas do kanban o `grant` que a 0112 do RH irrestrito acabou de dar.
--
-- O PEDIDO (07/10/2026, a partir do protótipo): "Quadro de controle de
-- demandas do RH. Colunas e cartões editáveis, com data de vencimento. Marque
-- um cartão como concluído para movê-lo à coluna Concluídos. Assunto exclusivo
-- do RH."
--
-- O MODELO — UM QUADRO SÓ, O DO RH ("BRL RH · Controle de demanda"):
--   `kanban_colunas` — as colunas, na ordem de `posicao`. UMA delas é a de
--     concluídos (`concluidos = true`): é para lá que o "concluir" manda o
--     cartão, e por isso ela não pode ser excluída (o backend recusa) nem
--     existir em dobro (o índice parcial abaixo recusa).
--   `kanban_cartoes`  — os cartões, na ordem de `posicao` dentro da coluna.
--     `vencimento` é a data de vencimento; `concluido_em` é carimbado quando o
--     cartão chega à coluna de concluídos e limpo quando sai dela.
--
--   Não há tabela de quadro: o pedido é um quadro do RH, e uma tabela com uma
--   linha só seria mais um id para errar. Se um dia houver quadros por área,
--   ela entra aqui com `quadro_id` nas duas tabelas.
--
-- QUEM LÊ E QUEM ESCREVE — só o RH ("assunto exclusivo do RH"):
--   a leitura do navegador passa pela policy abaixo; a escrita, pelo backend
--   com service_role, atrás de requireRole('rh'). Sem policy de escrita.
--
-- DADO INICIAL (seção 3): as cinco colunas do protótipo, só se o quadro ainda
-- não tiver coluna nenhuma — rodar de novo não duplica, e não recria a coluna
-- que o RH tiver apagado depois. Nenhum cartão: o que está no protótipo é
-- exemplo, não demanda de verdade.
--
-- ORDEM DE DEPLOY: o job de funções depende deste (deploy-supabase.yml).
-- Função nova sobre banco velho: as tabelas não existem e o Kanban responde 500.
-- ============================================================================

-- 1) As colunas ------------------------------------------------------------------
create table if not exists public.kanban_colunas (
  id          uuid primary key default gen_random_uuid(),
  nome        text not null check (char_length(btrim(nome)) between 1 and 60),
  -- Cor do marcador e da borda da coluna, '#RRGGBB'. Texto livre seria CSS
  -- injetado no `style` da tela.
  cor         text not null default '#2A4E8C' check (cor ~ '^#[0-9A-Fa-f]{6}$'),
  posicao     int  not null default 0,
  concluidos  boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

comment on table public.kanban_colunas is
  'Colunas do Kanban do RH (0116), na ordem de `posicao`. A de `concluidos = true` recebe o cartão concluído e não pode ser excluída.';

-- No máximo UMA coluna de concluídos: duas tornariam ambíguo para onde o
-- "concluir" manda o cartão.
create unique index if not exists kanban_colunas_uma_de_concluidos
  on public.kanban_colunas ((true)) where concluidos;

alter table public.kanban_colunas enable row level security;

drop policy if exists kanban_colunas_select on public.kanban_colunas;
create policy kanban_colunas_select
  on public.kanban_colunas for select to authenticated
  using (public.current_papel() = 'rh');

revoke insert, update, delete on public.kanban_colunas from authenticated;

-- 2) Os cartões ------------------------------------------------------------------
create table if not exists public.kanban_cartoes (
  id            uuid primary key default gen_random_uuid(),
  -- Excluir a coluna leva os cartões dela: a tela pede confirmação dizendo
  -- quantos são.
  coluna_id     uuid not null references public.kanban_colunas (id) on delete cascade,
  titulo        text not null check (char_length(btrim(titulo)) between 1 and 200),
  descricao     text check (descricao is null or char_length(descricao) <= 2000),
  vencimento    date,
  posicao       int  not null default 0,
  concluido_em  timestamptz,
  criado_por    uuid references auth.users (id),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

comment on table public.kanban_cartoes is
  'Cartões do Kanban do RH (0116), na ordem de `posicao` dentro da coluna. `vencimento` é a data de vencimento; `concluido_em` vale enquanto o cartão está na coluna de concluídos.';

alter table public.kanban_cartoes enable row level security;

drop policy if exists kanban_cartoes_select on public.kanban_cartoes;
create policy kanban_cartoes_select
  on public.kanban_cartoes for select to authenticated
  using (public.current_papel() = 'rh');

revoke insert, update, delete on public.kanban_cartoes from authenticated;

-- A leitura do quadro: "os cartões desta coluna, na ordem".
create index if not exists kanban_cartoes_coluna_idx
  on public.kanban_cartoes (coluna_id, posicao);

-- 3) As colunas do protótipo -----------------------------------------------------
insert into public.kanban_colunas (nome, cor, posicao, concluidos)
select v.nome, v.cor, v.posicao, v.concluidos
from (values
  ('Prioridades',  '#C0392B', 0, false),
  ('Demandas',     '#E67E22', 1, false),
  ('A fazer',      '#2F8F57', 2, false),
  ('Em andamento', '#2A4E8C', 3, false),
  ('Concluídos',   '#5B6472', 4, true)
) as v (nome, cor, posicao, concluidos)
where not exists (select 1 from public.kanban_colunas);

-- ============================================================================
-- FIM 0116.
-- ============================================================================
