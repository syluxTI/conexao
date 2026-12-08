-- ============================================================================
-- 0018_nr1.sql — Módulo NR-1 · Saúde & riscos psicossociais.
-- Autoavaliação ANÔNIMA agregada + plano de ação do RH.
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo). Também RECONCILIA o esboço criado pela
-- 0002 (nr1_ciclos/nr1_respostas/nr1_participacao no formato antigo).
--
-- ⚠️ ANONIMATO POR CONSTRUÇÃO — as 6 regras inegociáveis deste módulo:
--   1. `nr1_respostas` NÃO tem NENHUMA coluna de identidade (sem user_id,
--      e-mail, IP ou sessão). RLS ligado e SEM policy de SELECT: NINGUÉM
--      (nem RH) lê linhas cruas — só as FUNÇÕES agregadas abaixo leem.
--   2. A participação fica em `nr1_participacao` (user_id + ciclo), tabela
--      SEPARADA e sem chave comum com a resposta. Serve apenas para impedir
--      resposta dupla e contar participação — juntar é impossível.
--   3. As escritas são EXCLUSIVAS do backend (service_role), que grava a
--      resposta SEM user_id e a participação COM user_id, sem vínculo.
--   4. `nr1_respostas.created_at` é DATE (sem hora) de propósito: um
--      timestamp preciso permitiria correlacionar resposta × participação
--      (ou × logs de acesso) e desanonimizar. Nunca troque por timestamptz.
--   5. Agregados só via funções SECURITY DEFINER com k-anonimato: célula
--      com n < 5 é SUPRIMIDA (having count >= 5).
--   6. RH/CFO/líder veem SÓ totais — nunca resposta individual nem a lista
--      de quem respondeu.
-- ============================================================================

-- 1) nr1_ciclos — janelas de aplicação da autoavaliação -----------------------
create table if not exists public.nr1_ciclos (
  id              uuid primary key default gen_random_uuid(),
  titulo          text not null,
  status          text not null default 'aberto'
                    check (status in ('aberto', 'encerrado')),
  data_abertura   date not null default current_date,
  data_fechamento date,
  criado_por      uuid references auth.users (id),
  created_at      timestamptz not null default now()
);

-- Reconciliação com o esboço da 0002 (id, titulo, aberto boolean, created_at).
alter table public.nr1_ciclos add column if not exists status          text;
alter table public.nr1_ciclos add column if not exists data_abertura   date;
alter table public.nr1_ciclos add column if not exists data_fechamento date;
alter table public.nr1_ciclos add column if not exists criado_por      uuid references auth.users (id);

do $$
begin
  -- `aberto` boolean (0002) vira `status` text.
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'nr1_ciclos' and column_name = 'aberto'
  ) then
    update public.nr1_ciclos
      set status = case when aberto then 'aberto' else 'encerrado' end
      where status is null;
    alter table public.nr1_ciclos drop column aberto;
  end if;
end $$;

update public.nr1_ciclos set status = 'aberto' where status is null;
update public.nr1_ciclos set data_abertura = created_at::date where data_abertura is null;
alter table public.nr1_ciclos alter column status set default 'aberto';
alter table public.nr1_ciclos alter column status set not null;
alter table public.nr1_ciclos alter column data_abertura set default current_date;
alter table public.nr1_ciclos alter column data_abertura set not null;
alter table public.nr1_ciclos drop constraint if exists nr1_ciclos_status_check;
alter table public.nr1_ciclos add constraint nr1_ciclos_status_check
  check (status in ('aberto', 'encerrado'));

alter table public.nr1_ciclos enable row level security;

-- SELECT: qualquer autenticado (o ciclo é público dentro da empresa).
drop policy if exists nr1_ciclos_select on public.nr1_ciclos;
create policy nr1_ciclos_select
  on public.nr1_ciclos for select to authenticated
  using (true);

-- SEM policy de insert/update/delete (tudo via backend service_role, RH).

-- 2) nr1_participacao — quem já respondeu cada ciclo (SEPARADA da resposta) ---
--    Guarda user_id + ciclo APENAS para impedir resposta dupla e contar
--    participação. Não existe NENHUMA chave ligando esta tabela à resposta.
create table if not exists public.nr1_participacao (
  id           uuid primary key default gen_random_uuid(),
  ciclo_id     uuid not null references public.nr1_ciclos (id) on delete cascade,
  user_id      uuid not null references auth.users (id),
  respondeu_em date not null default current_date,
  unique (ciclo_id, user_id)
);

-- Reconciliação com o esboço da 0002 (pk composta, respondeu_em timestamptz).
do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'nr1_participacao' and column_name = 'id'
  ) then
    alter table public.nr1_participacao add column id uuid not null default gen_random_uuid();
    alter table public.nr1_participacao drop constraint if exists nr1_participacao_pkey;
    alter table public.nr1_participacao add primary key (id);
  end if;

  -- respondeu_em vira DATE (sem hora — anti-correlação, mesmo racional da resposta).
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'nr1_participacao'
      and column_name = 'respondeu_em' and data_type <> 'date'
  ) then
    alter table public.nr1_participacao alter column respondeu_em drop default;
    alter table public.nr1_participacao alter column respondeu_em type date using respondeu_em::date;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'nr1_participacao_ciclo_id_user_id_key'
      and conrelid = 'public.nr1_participacao'::regclass
  ) then
    alter table public.nr1_participacao
      add constraint nr1_participacao_ciclo_id_user_id_key unique (ciclo_id, user_id);
  end if;
end $$;

alter table public.nr1_participacao alter column respondeu_em set default current_date;
alter table public.nr1_participacao alter column respondeu_em set not null;

-- FK do ciclo com on delete cascade (a 0002 criou sem cascade).
alter table public.nr1_participacao drop constraint if exists nr1_participacao_ciclo_id_fkey;
alter table public.nr1_participacao add constraint nr1_participacao_ciclo_id_fkey
  foreign key (ciclo_id) references public.nr1_ciclos (id) on delete cascade;

alter table public.nr1_participacao enable row level security;

-- SELECT: cada um vê APENAS a própria participação ("já respondi este ciclo?").
-- Nem o RH lê a lista de quem respondeu — só o total via nr1_kpis().
drop policy if exists nr1_part_self on public.nr1_participacao;
drop policy if exists nr1_participacao_select_own on public.nr1_participacao;
create policy nr1_participacao_select_own
  on public.nr1_participacao for select to authenticated
  using ( user_id = auth.uid() );

-- SEM policy de insert/update/delete (tudo via backend service_role).
revoke insert, update, delete on public.nr1_participacao from authenticated;

-- 3) nr1_respostas — as respostas ANÔNIMAS ------------------------------------
--
-- ⚠️⚠️⚠️ TABELA ANÔNIMA POR CONSTRUÇÃO — LEIA ANTES DE MEXER ⚠️⚠️⚠️
-- Esta tabela NÃO tem e NUNCA pode ganhar coluna de identidade: sem user_id,
-- sem e-mail, sem IP, sem sessão, sem "criado_por". O anonimato aqui não é
-- promessa de interface — é impossibilidade física de JOIN, porque o dado
-- simplesmente não é gravado. `setor` e `vinculo` são dimensões de AGREGAÇÃO
-- (e o colaborador pode não informar o setor), nunca identidade.
-- `created_at` é DATE (sem hora): um timestamp permitiria correlacionar com
-- `nr1_participacao.respondeu_em` ou com logs e desanonimizar o autor.
-- RLS fica LIGADO e NENHUMA policy é criada — nem de SELECT: ninguém
-- (nem RH, nem CFO) lê linhas cruas pela API. A única saída de dados são as
-- funções SECURITY DEFINER agregadas abaixo, com k-anonimato (n < 5 é
-- suprimido). Escritas só pelo backend (service_role), que recebe apenas o
-- conteúdo — nunca quem enviou.
create table if not exists public.nr1_respostas (
  id         uuid primary key default gen_random_uuid(),
  ciclo_id   uuid not null references public.nr1_ciclos (id) on delete cascade,
  setor      text,                              -- dimensão de agregação, NUNCA identidade
  vinculo    text check (vinculo in ('pj', 'clt', 'estagio', 'nao_informar')),
  dims       jsonb not null,                    -- { demanda, controle, apoio, reconhecimento, assedio, equilibrio } (médias 1–5)
  overall    numeric,                           -- média geral 1–5
  created_at date not null default current_date -- DATE, sem hora (anti-correlação)
);

-- Reconciliação com o esboço da 0002 (setor not null, respostas jsonb, timestamptz).
do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'nr1_respostas' and column_name = 'respostas'
  ) then
    alter table public.nr1_respostas rename column respostas to dims;
  end if;

  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'nr1_respostas'
      and column_name = 'created_at' and data_type <> 'date'
  ) then
    alter table public.nr1_respostas alter column created_at drop default;
    alter table public.nr1_respostas alter column created_at type date using created_at::date;
  end if;
end $$;

alter table public.nr1_respostas alter column created_at set default current_date;
alter table public.nr1_respostas alter column created_at set not null;
alter table public.nr1_respostas alter column setor drop not null;
alter table public.nr1_respostas add column if not exists vinculo text;
alter table public.nr1_respostas add column if not exists overall numeric;
alter table public.nr1_respostas drop constraint if exists nr1_respostas_vinculo_check;
alter table public.nr1_respostas add constraint nr1_respostas_vinculo_check
  check (vinculo is null or vinculo in ('pj', 'clt', 'estagio', 'nao_informar'));

-- FK do ciclo com on delete cascade (a 0002 criou sem cascade).
alter table public.nr1_respostas drop constraint if exists nr1_respostas_ciclo_id_fkey;
alter table public.nr1_respostas add constraint nr1_respostas_ciclo_id_fkey
  foreign key (ciclo_id) references public.nr1_ciclos (id) on delete cascade;

alter table public.nr1_respostas enable row level security;

-- NENHUMA POLICY — nem de SELECT. A 0002 tinha um insert direto do cliente;
-- aqui derrubamos: TODA escrita passa pelo backend (service_role).
drop policy if exists nr1_resp_insert on public.nr1_respostas;
drop policy if exists nr1_respostas_select on public.nr1_respostas;
revoke all on public.nr1_respostas from authenticated, anon;

comment on table public.nr1_respostas is
  'Respostas ANÔNIMAS da autoavaliação NR-1. Sem coluna de identidade; RLS ligado sem NENHUMA policy (nem select). Leitura só via funções agregadas com k-anonimato (n>=5). created_at é DATE (anti-correlação). NUNCA adicione user_id/policies aqui.';

-- 4) nr1_plano_acao — plano de ação estruturado do RH (por dimensão) ----------
create table if not exists public.nr1_plano_acao (
  id          uuid primary key default gen_random_uuid(),
  ciclo_id    uuid not null references public.nr1_ciclos (id) on delete cascade,
  dimensao    text not null,
  medida      text,
  responsavel text,
  prazo       date,
  status      text not null default 'pendente'
                check (status in ('pendente', 'em_andamento', 'concluido')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

alter table public.nr1_plano_acao enable row level security;

-- SELECT: gestão do plano restrita ao RH e CFO.
drop policy if exists nr1_plano_acao_select on public.nr1_plano_acao;
create policy nr1_plano_acao_select
  on public.nr1_plano_acao for select to authenticated
  using ( public.current_papel() in ('rh', 'cfo') );

-- SEM policy de insert/update/delete (tudo via backend service_role, RH).

-- 5) Funções agregadas — a ÚNICA saída de dados de nr1_respostas --------------
--    SECURITY DEFINER (ignoram o RLS da tabela crua), com guard de papel
--    (rh/cfo/lider; senão, nada retorna) e k-anonimato (n < 5 é suprimido).
--    O guard também aceita service_role: é o backend chamando via
--    supabaseAdmin.rpc, já atrás do requireRole('rh','cfo','lider') — para o
--    service_role, auth.uid() é null e current_papel() não resolveria.

-- Helper do guard: gestão autenticada (rh/cfo/lider) OU o backend (service_role).
create or replace function public.nr1_pode_agregar()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.current_papel() in ('rh', 'cfo', 'lider')
      or coalesce(auth.role(), '') = 'service_role';
$$;

-- 5a) Média e n por dimensão do ciclo (célula global; suprime se n < 5).
create or replace function public.nr1_agregado_dimensao(p_ciclo uuid)
returns table (dimensao text, media numeric, n bigint)
language sql
stable
security definer
set search_path = public
as $$
  select d.dim as dimensao,
         round(avg((r.dims ->> d.dim)::numeric), 2) as media,
         count(r.dims ->> d.dim)::bigint as n
  from public.nr1_respostas r
  cross join unnest(array[
    'demanda', 'controle', 'apoio', 'reconhecimento', 'assedio', 'equilibrio'
  ]) as d(dim)
  where r.ciclo_id = p_ciclo
    and public.nr1_pode_agregar()          -- guard de papel: senão, nada
  group by d.dim
  having count(r.dims ->> d.dim) >= 5;     -- k-anonimato mínimo
$$;

-- 5b) Média e n por setor × dimensão (suprime setores com menos de 5 respostas).
create or replace function public.nr1_agregado_setor(p_ciclo uuid)
returns table (setor text, dimensao text, media numeric, n bigint)
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(r.setor, 'Não informado') as setor,
         d.dim as dimensao,
         round(avg((r.dims ->> d.dim)::numeric), 2) as media,
         count(r.dims ->> d.dim)::bigint as n
  from public.nr1_respostas r
  cross join unnest(array[
    'demanda', 'controle', 'apoio', 'reconhecimento', 'assedio', 'equilibrio'
  ]) as d(dim)
  where r.ciclo_id = p_ciclo
    and public.nr1_pode_agregar()          -- guard de papel: senão, nada
  group by coalesce(r.setor, 'Não informado'), d.dim
  -- k-anonimato POR SETOR: count(*) no grupo (setor, dim) = nº de respostas
  -- do setor (cada resposta entra 1x por dimensão no cross join).
  having count(*) >= 5;
$$;

-- 5c) KPIs do ciclo. Faixas: <2.34 baixo · <3.67 moderado · >=3.67 alto.
--     Retorna VAZIO se o total de respostas do ciclo for menor que 5.
create or replace function public.nr1_kpis(p_ciclo uuid)
returns table (
  total bigint,
  indice_medio numeric,
  n_alto bigint,
  n_moderado bigint,
  n_baixo bigint,
  n_assedio bigint,
  total_participacao bigint
)
language sql
stable
security definer
set search_path = public
as $$
  select count(*)::bigint as total,
         round(avg(r.overall), 2) as indice_medio,
         count(*) filter (where r.overall >= 3.67)::bigint as n_alto,
         count(*) filter (where r.overall >= 2.34 and r.overall < 3.67)::bigint as n_moderado,
         count(*) filter (where r.overall < 2.34)::bigint as n_baixo,
         count(*) filter (where (r.dims ->> 'assedio')::numeric >= 3.67)::bigint as n_assedio,
         (select count(*)::bigint from public.nr1_participacao p
           where p.ciclo_id = p_ciclo) as total_participacao
  from public.nr1_respostas r
  where r.ciclo_id = p_ciclo
    and public.nr1_pode_agregar()          -- guard de papel: senão, nada
  having count(*) >= 5;                    -- k-anonimato mínimo
$$;

-- Anônimos não executam as funções agregadas (autenticados são barrados pelo
-- guard de papel; o service_role do backend mantém o acesso).
revoke execute on function public.nr1_pode_agregar() from anon;
revoke execute on function public.nr1_agregado_dimensao(uuid) from anon;
revoke execute on function public.nr1_agregado_setor(uuid) from anon;
revoke execute on function public.nr1_kpis(uuid) from anon;

-- A função agregada rasa da 0002 (só contagem por setor) fica obsoleta.
drop function if exists public.nr1_agregado(uuid);

-- ============================================================================
-- FIM 0018.
-- ============================================================================
