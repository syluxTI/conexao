-- ============================================================================
-- 0133_teste_publico.sql — Módulo Testes comportamentais: respostas de quem
-- NÃO tem conta no portal, pela página pública /teste/:teste (11/11/2026).
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- O PEDIDO
--
--   Uma pessoa externa (candidato, convidado) abre /teste/:teste sem login,
--   informa nome e e-mail e responde um dos quatro testes (perfil, disc,
--   mbti, ie). O RH/CFO lê as respostas no portal.
--
-- O QUE BARRAVA
--
--   `teste_resultados` (0017) exige `user_id references auth.users` e é
--   chaveada por (user_id, teste). Quem responde pela página pública não tem
--   `auth.users`, e a policy de SELECT daquela tabela cita dono e gestor, que
--   aqui não existem. Encaixar o externo lá seria furar as duas coisas.
--
-- O QUE PASSA A ACONTECER
--
--   Tabela própria, `teste_respostas_publicas`, sem vínculo com auth.users:
--   identifica a pessoa por nome e e-mail, guarda as respostas brutas e o
--   resultado calculado, no mesmo formato jsonb da 0017. Uma resposta por
--   e-mail por teste (índice único em `lower(email)`): refazer não sobrescreve,
--   o backend devolve 409 quando o insert viola.
--
-- O QUE A MIGRATION ACRESCENTA, E POR QUE SÓ ISSO
--
--   · A tabela, o índice único e um índice (teste, created_at desc) para a
--     listagem do RH.
--   · RLS ligada com UMA policy de SELECT para `authenticated` com papel
--     `rh` ou `cfo` (public.current_papel, 0003). Não há "dono" nem "gestor"
--     a listar: quem respondeu não tem sessão.
--   · NENHUMA policy de escrita. O insert é do backend com service_role, que
--     é quem valida nome, e-mail e respostas antes de gravar; nada chega ao
--     banco direto do browser, nem pela anon key.
-- ============================================================================

-- 1) teste_respostas_publicas — uma resposta por e-mail por teste ------------
create table if not exists public.teste_respostas_publicas (
  id         uuid primary key default gen_random_uuid(),
  teste      text not null check (teste in ('perfil', 'disc', 'mbti', 'ie')),
  nome       text not null check (char_length(nome) between 2 and 120),
  email      text not null check (char_length(email) between 5 and 160),
  respostas  jsonb not null,
  resultado  jsonb not null,
  created_at timestamptz not null default now()
);

comment on table public.teste_respostas_publicas is
  'Respostas dos testes comportamentais dadas pela página pública /teste/:teste, por quem não tem conta no portal. Uma por e-mail por teste; escrita só pelo backend (service_role).';
comment on column public.teste_respostas_publicas.teste is
  'Qual teste foi respondido: perfil, disc, mbti ou ie — os mesmos da teste_resultados (0017).';
comment on column public.teste_respostas_publicas.nome is
  'Nome informado por quem respondeu (2 a 120 caracteres).';
comment on column public.teste_respostas_publicas.email is
  'E-mail informado por quem respondeu; a unicidade por teste é em lower(email).';
comment on column public.teste_respostas_publicas.respostas is
  'Respostas brutas, no mesmo formato jsonb de teste_resultados.respostas.';
comment on column public.teste_respostas_publicas.resultado is
  'Resultado calculado pelo backend, no mesmo formato jsonb de teste_resultados.resultado.';
comment on column public.teste_respostas_publicas.created_at is
  'Quando a resposta foi gravada.';

create unique index if not exists teste_respostas_publicas_unica
  on public.teste_respostas_publicas (teste, lower(email));

create index if not exists teste_respostas_publicas_teste_created_at
  on public.teste_respostas_publicas (teste, created_at desc);

alter table public.teste_respostas_publicas enable row level security;

-- SELECT: RH e CFO. Quem respondeu não tem sessão, então não há dono a listar.
drop policy if exists teste_respostas_publicas_select on public.teste_respostas_publicas;
create policy teste_respostas_publicas_select
  on public.teste_respostas_publicas for select to authenticated
  using (public.current_papel() in ('rh', 'cfo'));

-- SEM policy de insert/update/delete (tudo via backend service_role).

-- ============================================================================
-- FIM 0133.
-- ============================================================================
