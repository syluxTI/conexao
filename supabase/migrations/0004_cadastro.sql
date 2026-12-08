-- ============================================================================
-- 0004_cadastro.sql — Módulo Cadastro: gestão de prestadores PJ (RH e C-level).
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- Modelo:
--   fichas           = dossiê 1:1 do prestador (dados pessoais, bancários etc.)
--   desligamentos    = 1 linha por prestador DESLIGADO. Prestador ATIVO = sem
--                      linha aqui; "reverter desligamento" = deletar a linha.
--   minimo_garantido = acordo de mínimo garantido (1:1, opcional).
--
-- O recesso antecipado NÃO tem tabela própria: usa a `ausencias` existente
-- (tipo = 'recesso'), cruzada com profiles.data_contrato (< 6 meses de casa).
--
-- Convenção (padrão único do banco): user_id = dono do registro (auth.users).
-- Escritas são EXCLUSIVAS do backend (service_role) atrás de requireRole('rh');
-- por isso nenhuma tabela tem policy de insert/update/delete.
-- ============================================================================

-- 1) fichas — dossiê do prestador (1:1 com auth.users) -------------------------
create table if not exists public.fichas (
  user_id             uuid primary key references auth.users (id) on delete cascade,

  -- identificação
  email_pessoal       text,
  nascimento          date,
  genero              text,
  rg                  text,
  cpf                 text,
  cnpj                text,

  -- contrato PJ
  valor_mensal        numeric(12,2),
  tipo_contrato       text check (tipo_contrato in ('pj','clt')) default 'pj',

  -- dados bancários
  banco               text,
  agencia             text,
  conta               text,
  pix                 text,

  -- contato
  celular             text,
  fixo                text,
  emergencia          text,

  -- endereço
  endereco            text,
  bairro              text,
  cidade              text,
  cep                 text,

  -- família
  familia             text,

  -- saúde
  restricao_alimentar text,
  recomendacao_medica text,
  medicacao           text,

  -- uniforme
  tam_calca           text,
  num_calcado         text,
  tam_blusa           text,

  -- cultura & fit
  hobbys              text,
  indispensavel       text,
  nao_admite          text,

  -- documentos (URLs; upload para Storage virá depois)
  doc_residencia_url  text,
  doc_identidade_url  text,
  foto_url            text,

  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);

alter table public.fichas enable row level security;

-- SELECT: RH/CFO veem tudo; o dono vê a própria linha.
drop policy if exists fichas_select on public.fichas;
create policy fichas_select
  on public.fichas for select to authenticated
  using ( public.current_papel() in ('rh','cfo') or user_id = auth.uid() );

-- SEM policy de insert/update/delete (tudo via backend service_role).

-- 2) desligamentos — prestador ativo = sem linha aqui --------------------------
create table if not exists public.desligamentos (
  user_id      uuid primary key references auth.users (id) on delete cascade,
  motivo       text not null check (motivo in ('a_pedido_prestador','a_pedido_empresa')),
  data         date not null,
  obs          text,
  decidido_por uuid references auth.users (id),
  created_at   timestamptz not null default now()
);

alter table public.desligamentos enable row level security;

-- SELECT: RH/CFO veem tudo; o dono vê a própria linha.
drop policy if exists desligamentos_select on public.desligamentos;
create policy desligamentos_select
  on public.desligamentos for select to authenticated
  using ( public.current_papel() in ('rh','cfo') or user_id = auth.uid() );

-- SEM policy de insert/update/delete (tudo via backend service_role).

-- 3) minimo_garantido — acordo de mínimo garantido (opcional, 1:1) -------------
create table if not exists public.minimo_garantido (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  valor      numeric(12,2),
  valido_ate date,
  fixo_apos  text,
  created_at timestamptz not null default now()
);

alter table public.minimo_garantido enable row level security;

-- SELECT: RH/CFO veem tudo; o dono vê a própria linha.
drop policy if exists minimo_garantido_select on public.minimo_garantido;
create policy minimo_garantido_select
  on public.minimo_garantido for select to authenticated
  using ( public.current_papel() in ('rh','cfo') or user_id = auth.uid() );

-- SEM policy de insert/update/delete (tudo via backend service_role).

-- ============================================================================
-- FIM 0004.
-- ============================================================================
