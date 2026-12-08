-- ============================================================================
-- 0011_pesquisas.sql — Módulo Pesquisas: pesquisas internas de clima, eNPS e
-- feedback. O RH monta o questionário (escala, múltipla escolha e texto), o
-- colaborador responde no portal e o RH/CFO acompanha os resultados agregados.
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- Modelo (pai + filhas com on delete cascade):
--   pesquisas               = cabeçalho (alvo empresa/setor, expiração, status).
--   pesquisa_perguntas      = perguntas do questionário (filha de pesquisas).
--   pesquisa_respostas      = 1 envio por usuário por pesquisa (identificado).
--   pesquisa_resposta_itens = valores respondidos (filha de pesquisa_respostas).
--
-- Leitura: pesquisas e perguntas são visíveis a todo autenticado (a página
-- filtra o público-alvo); respostas são visíveis só ao dono e ao RH/CFO.
-- Escritas são EXCLUSIVAS do backend (service_role): criação/edição atrás de
-- requireRole('rh') e o envio de resposta validado pela rota autenticada —
-- por isso nenhuma tabela tem policy de insert/update/delete.
-- ============================================================================

-- 1) pesquisas — cabeçalho da pesquisa ----------------------------------------
create table if not exists public.pesquisas (
  id             uuid primary key default gen_random_uuid(),
  nome           text not null,
  descricao      text,
  alvo           text not null default 'empresa'
                   check (alvo in ('empresa', 'setor')),
  setor          text,
  data_expiracao date,
  status         text not null default 'ativa'
                   check (status in ('ativa', 'encerrada')),
  criado_por     uuid references auth.users (id),
  created_at     timestamptz not null default now()
);

alter table public.pesquisas enable row level security;

-- SELECT: qualquer autenticado (a página filtra o público-alvo pelo setor).
drop policy if exists pesquisas_select on public.pesquisas;
create policy pesquisas_select
  on public.pesquisas for select to authenticated
  using (true);

-- SEM policy de insert/update/delete (tudo via backend service_role).

-- 2) pesquisa_perguntas — perguntas do questionário (filha de pesquisas) ------
create table if not exists public.pesquisa_perguntas (
  id          uuid primary key default gen_random_uuid(),
  pesquisa_id uuid not null references public.pesquisas (id) on delete cascade,
  ordem       int not null default 0,
  texto       text not null,
  tipo        text not null
                check (tipo in ('escala', 'multipla_escolha', 'texto')),
  escala_min  int,       -- só para tipo 'escala'
  escala_max  int,       -- só para tipo 'escala'
  opcoes      jsonb      -- só para tipo 'multipla_escolha' (array de strings)
);

alter table public.pesquisa_perguntas enable row level security;

-- SELECT: qualquer autenticado (quem vê a pesquisa vê as perguntas).
drop policy if exists pesquisa_perguntas_select on public.pesquisa_perguntas;
create policy pesquisa_perguntas_select
  on public.pesquisa_perguntas for select to authenticated
  using (true);

-- SEM policy de insert/update/delete (tudo via backend service_role).

-- 3) pesquisa_respostas — 1 envio por usuário por pesquisa --------------------
create table if not exists public.pesquisa_respostas (
  id          uuid primary key default gen_random_uuid(),
  pesquisa_id uuid not null references public.pesquisas (id) on delete cascade,
  user_id     uuid not null references auth.users (id),
  created_at  timestamptz not null default now(),
  unique (pesquisa_id, user_id)
);

alter table public.pesquisa_respostas enable row level security;

-- SELECT: o dono da resposta e o RH/CFO (resultados são identificados).
drop policy if exists pesquisa_respostas_select on public.pesquisa_respostas;
create policy pesquisa_respostas_select
  on public.pesquisa_respostas for select to authenticated
  using (
    user_id = auth.uid()
    or public.current_papel() in ('rh', 'cfo')
  );

-- SEM policy de insert/update/delete (tudo via backend service_role).

-- 4) pesquisa_resposta_itens — valores respondidos (filha de respostas) -------
create table if not exists public.pesquisa_resposta_itens (
  id          uuid primary key default gen_random_uuid(),
  resposta_id uuid not null references public.pesquisa_respostas (id) on delete cascade,
  pergunta_id uuid not null references public.pesquisa_perguntas (id) on delete cascade,
  valor_num   numeric,   -- tipo 'escala'
  valor_texto text,      -- tipo 'texto'
  valor_opcao text       -- tipo 'multipla_escolha'
);

alter table public.pesquisa_resposta_itens enable row level security;

-- SELECT: herda o escopo da resposta pai (dono ou RH/CFO).
drop policy if exists pesquisa_resposta_itens_select on public.pesquisa_resposta_itens;
create policy pesquisa_resposta_itens_select
  on public.pesquisa_resposta_itens for select to authenticated
  using (
    exists (
      select 1 from public.pesquisa_respostas r
      where r.id = resposta_id
        and (
          r.user_id = auth.uid()
          or public.current_papel() in ('rh', 'cfo')
        )
    )
  );

-- SEM policy de insert/update/delete (tudo via backend service_role).

-- ============================================================================
-- FIM 0011.
-- ============================================================================
