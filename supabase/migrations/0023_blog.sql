-- ============================================================================
-- 0023_blog.sql — Módulo Blog RH: comunicados e novidades do RH.
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- Modelo:
--   blog_posts   = postagens do RH (título, texto, autor e capa opcional no
--                  Storage). Sem edição: o post é criado e, se preciso,
--                  excluído — nunca alterado.
--   blog_reacoes = reações por emoji (👍 ❤️ 👏 💡 😂 😮), UMA linha por
--                  (post, usuário, emoji). Guarda o nome de quem reagiu:
--                  a barra de reações é social e mostra QUEM reagiu a todos.
--
-- Leitura: todos os autenticados leem posts e reações (feed interno).
-- Escritas são EXCLUSIVAS do backend (service_role): publicar/excluir passa
-- por requireRole('rh'); reagir passa por requireAuth (toggle no backend).
-- Por isso as tabelas não têm policy de insert/update/delete.
-- A IMAGEM de capa só sai por signed URL do backend (bucket privado).
-- ============================================================================

-- 1) blog_posts — postagens do RH ---------------------------------------------
create table if not exists public.blog_posts (
  id          uuid primary key default gen_random_uuid(),
  titulo      text not null,
  texto       text not null,
  autor       text not null,
  imagem_path text,          -- key da capa no bucket 'blog'
  imagem_nome text,          -- nome original da imagem enviada
  criado_por  uuid references auth.users (id),
  created_at  timestamptz not null default now()
);

alter table public.blog_posts enable row level security;

-- SELECT: todos os autenticados leem o feed.
drop policy if exists blog_posts_select on public.blog_posts;
create policy blog_posts_select
  on public.blog_posts for select to authenticated
  using ( true );

-- SEM policy de insert/update/delete (tudo via backend service_role + requireRole('rh')).

-- O feed lista do mais novo para o mais antigo.
create index if not exists blog_posts_created_idx on public.blog_posts (created_at desc);

-- 2) blog_reacoes — reações por emoji (mostra QUEM reagiu) --------------------
create table if not exists public.blog_reacoes (
  id         uuid primary key default gen_random_uuid(),
  post_id    uuid not null references public.blog_posts (id) on delete cascade,
  user_id    uuid not null references auth.users (id) on delete cascade,
  user_nome  text not null,
  emoji      text not null check (emoji in ('👍','❤️','👏','💡','😂','😮')),
  created_at timestamptz not null default now(),
  unique (post_id, user_id, emoji)
);

alter table public.blog_reacoes enable row level security;

-- SELECT: todos os autenticados veem as reações (contagem + quem reagiu).
drop policy if exists blog_reacoes_select on public.blog_reacoes;
create policy blog_reacoes_select
  on public.blog_reacoes for select to authenticated
  using ( true );

-- SEM policy de insert/update/delete (o toggle de reação é feito pelo backend).

-- As reações são agrupadas por post no cliente.
create index if not exists blog_reacoes_post_idx on public.blog_reacoes (post_id);

-- 3) Storage: bucket PRIVADO das capas do blog --------------------------------
-- SEM policies de storage de propósito: nenhum acesso direto pelo client.
-- Upload/remoção (RH) e download (signed URL de 300s para qualquer autenticado)
-- acontecem exclusivamente pelo backend com a service_role key.
insert into storage.buckets (id, name, public)
values ('blog', 'blog', false)
on conflict (id) do nothing;

-- ============================================================================
-- FIM 0023.
-- ============================================================================
