-- ============================================================================
-- 0121_checklists_do_rh.sql — Checklists operacionais do RH.
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- O PEDIDO (14/10/2026, a partir do protótipo): "Checklists operacionais do
-- RH. Use os modelos de admissão e demissão, crie novos checklists, marque os
-- itens concluídos e gere o PDF de cada um. Assunto exclusivo do RH." Cada
-- checklist tem um RESPONSÁVEL do RH, que pode ser trocado a qualquer momento,
-- e cada item guarda quem o marcou e quando.
--
-- O MODELO:
--   `checklist_modelos` — os modelos (Admissão, Demissão e os que o RH salvar).
--     Os itens ficam num jsonb `[{ texto, icone }]`: o modelo é só a receita;
--     ninguém marca item de modelo.
--   `checklists` — cada checklist em uso, com título, responsável e o nome do
--     modelo de onde saiu (texto, para o histórico: apagar o modelo não mexe
--     no checklist).
--   `checklist_itens` — os itens do checklist, na ordem de `posicao`. Marcado
--     = `feito_em` preenchido. `feito_por_nome` guarda o nome de quem marcou na
--     hora: se a conta for excluída, `feito_por` vira null e o histórico
--     continua dizendo quem foi.
--
-- QUEM LÊ E QUEM ESCREVE — só o RH ("assunto exclusivo do RH"):
--   a leitura do navegador passa pelas policies abaixo; a escrita, pelo backend
--   com service_role, atrás de requireRole('rh'). Sem policy de escrita.
--
-- DADO INICIAL (seção 4): os modelos de Admissão e Demissão, se ainda não
-- existirem com esse nome; e um checklist de cada, só se ainda não houver
-- checklist nenhum — rodar de novo não duplica nem recria o que o RH apagou.
--
-- ORDEM DE DEPLOY: o job de funções depende deste (deploy-supabase.yml).
-- Função nova sobre banco velho: as tabelas não existem e o Checklist dá 500.
-- ============================================================================

-- 1) Os modelos ----------------------------------------------------------------
create table if not exists public.checklist_modelos (
  id          uuid primary key default gen_random_uuid(),
  nome        text not null check (char_length(btrim(nome)) between 1 and 80),
  itens       jsonb not null default '[]'::jsonb check (jsonb_typeof(itens) = 'array'),
  posicao     int  not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

comment on table public.checklist_modelos is
  'Modelos de checklist do RH (0121): nome e itens `[{ texto, icone }]`. Criar um checklist copia os itens do modelo.';

-- Um nome por modelo: "Salvar como modelo" com um nome que já existe atualiza aquele.
create unique index if not exists checklist_modelos_nome_unico
  on public.checklist_modelos (lower(btrim(nome)));

alter table public.checklist_modelos enable row level security;

drop policy if exists checklist_modelos_select on public.checklist_modelos;
create policy checklist_modelos_select
  on public.checklist_modelos for select to authenticated
  using (public.current_papel() = 'rh');

revoke insert, update, delete on public.checklist_modelos from authenticated;

-- 2) Os checklists ----------------------------------------------------------------
create table if not exists public.checklists (
  id              uuid primary key default gen_random_uuid(),
  titulo          text not null check (char_length(btrim(titulo)) between 1 and 120),
  -- O nome do modelo de origem, como texto: apagar o modelo não mexe aqui.
  modelo          text check (modelo is null or char_length(modelo) <= 80),
  -- Quem do RH executa e marca os itens. Trocável; null = sem responsável.
  responsavel_id  uuid references auth.users (id) on delete set null,
  posicao         int  not null default 0,
  criado_por      uuid references auth.users (id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

comment on table public.checklists is
  'Checklists operacionais do RH (0121), na ordem de `posicao`. `responsavel_id` é quem do RH executa; `modelo` é o nome do modelo de onde saiu.';

alter table public.checklists enable row level security;

drop policy if exists checklists_select on public.checklists;
create policy checklists_select
  on public.checklists for select to authenticated
  using (public.current_papel() = 'rh');

revoke insert, update, delete on public.checklists from authenticated;

-- 3) Os itens ----------------------------------------------------------------------
create table if not exists public.checklist_itens (
  id              uuid primary key default gen_random_uuid(),
  -- Excluir o checklist leva os itens: a tela pede confirmação.
  checklist_id    uuid not null references public.checklists (id) on delete cascade,
  posicao         int  not null default 0,
  texto           text not null check (char_length(btrim(texto)) between 1 and 300),
  -- Nome de um ícone da lista da tela (ex.: 'mail'). Só letras e hífen: vai
  -- num nome de componente, nunca em HTML.
  icone           text not null default 'check' check (icone ~ '^[a-z][a-z-]{0,29}$'),
  feito_em        timestamptz,
  feito_por       uuid references auth.users (id) on delete set null,
  feito_por_nome  text check (feito_por_nome is null or char_length(feito_por_nome) <= 120),
  created_at      timestamptz not null default now()
);

comment on table public.checklist_itens is
  'Itens dos checklists do RH (0121), na ordem de `posicao`. Marcado = `feito_em` preenchido; `feito_por_nome` guarda quem marcou mesmo se a conta sumir.';

alter table public.checklist_itens enable row level security;

drop policy if exists checklist_itens_select on public.checklist_itens;
create policy checklist_itens_select
  on public.checklist_itens for select to authenticated
  using (public.current_papel() = 'rh');

revoke insert, update, delete on public.checklist_itens from authenticated;

-- A leitura da tela: "os itens deste checklist, na ordem".
create index if not exists checklist_itens_checklist_idx
  on public.checklist_itens (checklist_id, posicao);

-- 4) Os modelos do protótipo e um checklist de cada -----------------------------------
insert into public.checklist_modelos (nome, itens, posicao)
select v.nome, v.itens::jsonb, v.posicao
from (values
  ('Admissão', '[
    {"texto": "Enviar texto com proposta", "icone": "mail"},
    {"texto": "Enviar link para preencher dados", "icone": "pencil"},
    {"texto": "Enviar link profile", "icone": "user"},
    {"texto": "Enviar link plano de saúde", "icone": "heart"},
    {"texto": "Enviar contrato e NDA", "icone": "file"},
    {"texto": "Preencher planilha de admissão", "icone": "table"},
    {"texto": "Cadastrar na Sólides como funcionário", "icone": "monitor"},
    {"texto": "Liberar e baixar teste profile", "icone": "download"},
    {"texto": "Conferir assinatura de contrato", "icone": "signature"},
    {"texto": "Criar e-mail e acessos", "icone": "key"},
    {"texto": "Incluir nos grupos e canais da empresa", "icone": "users"},
    {"texto": "Enviar boas-vindas e agenda do primeiro dia", "icone": "calendar"}
  ]', 0),
  ('Demissão', '[
    {"texto": "Registrar o desligamento no Cadastro", "icone": "user-minus"},
    {"texto": "Enviar o link da pesquisa de desligamento", "icone": "link"},
    {"texto": "Emitir o distrato ou aviso", "icone": "file"},
    {"texto": "Conferir assinatura do distrato", "icone": "signature"},
    {"texto": "Recolher os equipamentos", "icone": "laptop"},
    {"texto": "Remover e-mail e acessos", "icone": "key"},
    {"texto": "Calcular e pagar a rescisão", "icone": "wallet"},
    {"texto": "Desativar na Sólides", "icone": "monitor"},
    {"texto": "Cancelar o plano de saúde", "icone": "heart"},
    {"texto": "Arquivar os documentos", "icone": "archive"}
  ]', 1)
) as v (nome, itens, posicao)
where not exists (select 1 from public.checklist_modelos m where lower(btrim(m.nome)) = lower(v.nome));

do $$
declare
  m record;
  novo uuid;
begin
  if exists (select 1 from public.checklists) then
    return;
  end if;
  for m in select * from public.checklist_modelos where nome in ('Admissão', 'Demissão') order by posicao loop
    insert into public.checklists (titulo, modelo, posicao)
    values (m.nome, m.nome, m.posicao)
    returning id into novo;

    insert into public.checklist_itens (checklist_id, posicao, texto, icone)
    select novo, (e.ord - 1)::int, e.item ->> 'texto', coalesce(e.item ->> 'icone', 'check')
      from jsonb_array_elements(m.itens) with ordinality as e (item, ord);
  end loop;
end $$;

-- ============================================================================
-- FIM 0121.
-- ============================================================================
