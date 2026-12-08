-- ============================================================================
-- 0067_blog_comentarios.sql — Blog RH: comentários, com reações e moderação.
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- O QUE MUDA
--   blog_comentarios          = o que os colaboradores escrevem embaixo do post.
--   blog_comentario_reacoes   = as mesmas 6 reações do post, por comentário.
--   blog_posts.comentarios_abertos = o RH decide, post a post, se aceita
--                             comentário. Ligado por padrão.
--
-- POR QUE `user_nome` FICA GRAVADO NA LINHA
--   Mesma razão da 0023, e não é redundância: `profiles_select_own` (0001) só
--   deixa cada um ler a PRÓPRIA linha de `profiles`. O navegador não consegue
--   resolver o nome de terceiro, então um comentário sem o nome gravado sairia
--   sem assinatura. Quem grava é o backend, com service_role, no insert.
--
-- POR QUE NÃO HÁ POLICY DE ESCRITA
--   `user_nome` é a IDENTIDADE que a empresa inteira lê ao lado da frase. Uma
--   policy de INSERT deixaria o navegador escolher essa string — inclusive o
--   nome de outra pessoa. Não dá para prender isso num `check` (a coluna
--   precisaria consultar `profiles`), e um trigger seria o trabalho do backend
--   escrito em plpgsql, sem log e sem mensagem de erro útil.
--
--   O repositório já decidiu isso antes: a 0025 REMOVEU a policy de insert de
--   `ausencias` com a nota de que a criação passa a ser exclusiva do backend, e
--   hoje não existe UMA policy de delete para `authenticated` no schema inteiro.
--   Aqui seria a primeira — e a regra de moderação ficaria num lugar sem teste.
--
-- O QUE NÃO MUDA
--   O feed continua sendo lido pelo frontend direto do Supabase (RLS: todos os
--   autenticados leem). Escrever, apagar e reagir passam pelo backend, como as
--   reações do post já passam desde a 0023.
-- ============================================================================

-- 1) O post decide se aceita comentário -------------------------------------
alter table public.blog_posts
  add column if not exists comentarios_abertos boolean not null default true;

comment on column public.blog_posts.comentarios_abertos is
  'O post aceita comentário? Ligado por padrão. Comunicado sensível (reestruturação, política salarial, aviso disciplinar) sai sem caixa de comentário — e o servidor recusa mesmo que a tela ofereça.';

-- 2) blog_comentarios ---------------------------------------------------------
create table if not exists public.blog_comentarios (
  id         uuid primary key default gen_random_uuid(),
  post_id    uuid not null references public.blog_posts (id) on delete cascade,
  user_id    uuid not null references auth.users (id) on delete cascade,
  user_nome  text not null,          -- desnormalizado; ver o cabeçalho
  texto      text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz,            -- null = nunca editado
  constraint blog_comentarios_texto_tam check (char_length(texto) between 1 and 2000),
  -- Chave alternativa. Existe SÓ para a chave estrangeira composta da tabela
  -- de reações abaixo — é o que torna o `post_id` de lá impossível de divergir.
  -- Sem ela o Postgres recusa aquela FK.
  constraint blog_comentarios_id_post unique (id, post_id)
);

comment on column public.blog_comentarios.updated_at is
  'Última edição pelo autor. NULL = escrito e nunca alterado — o feed só mostra "editado" quando há valor, para não rotular de editado o que ninguém tocou.';

alter table public.blog_comentarios enable row level security;

-- SELECT: todos os autenticados leem os comentários (feed interno).
drop policy if exists blog_comentarios_select on public.blog_comentarios;
create policy blog_comentarios_select
  on public.blog_comentarios for select to authenticated
  using ( true );

-- SEM policy de insert/update/delete, E sem o privilégio. São duas camadas: a
-- segunda vale mesmo se alguém criar uma policy larga por engano um dia.
revoke insert, update, delete on public.blog_comentarios from authenticated;

-- Serve as duas leituras que existem: a lista de UM post em ordem, e o
-- `group by` da contagem.
create index if not exists blog_comentarios_post_idx
  on public.blog_comentarios (post_id, created_at);

-- 3) blog_comentario_reacoes --------------------------------------------------
create table if not exists public.blog_comentario_reacoes (
  id            uuid primary key default gen_random_uuid(),
  comentario_id uuid not null,
  -- DESNORMALIZADO, e é decisão de CARREGAMENTO, não de conveniência: permite
  -- buscar todas as reações dos comentários de um post numa consulta só, em
  -- paralelo com a lista de comentários. Sem esta coluna, a busca das reações
  -- depende dos ids dos comentários — vira uma segunda viagem serial, e uma
  -- query string que cresce com o tamanho da conversa.
  post_id       uuid not null,
  user_id       uuid not null references auth.users (id) on delete cascade,
  user_nome     text not null,
  emoji         text not null check (emoji in ('👍','❤️','👏','💡','😂','😮')),
  created_at    timestamptz not null default now(),
  unique (comentario_id, user_id, emoji),
  -- A FK COMPOSTA é o que prova a desnormalização: o par (comentário, post) só
  -- existe se for exatamente o par que está em `blog_comentarios`. Não há como
  -- gravar uma reação com o post errado — nem pelo service_role.
  foreign key (comentario_id, post_id)
    references public.blog_comentarios (id, post_id) on delete cascade
);

alter table public.blog_comentario_reacoes enable row level security;

drop policy if exists blog_comentario_reacoes_select on public.blog_comentario_reacoes;
create policy blog_comentario_reacoes_select
  on public.blog_comentario_reacoes for select to authenticated
  using ( true );

revoke insert, update, delete on public.blog_comentario_reacoes from authenticated;

-- A leitura é sempre "as reações dos comentários DESTE post", de uma vez.
create index if not exists blog_comentario_reacoes_post_idx
  on public.blog_comentario_reacoes (post_id);

-- 4) A contagem, para o ícone do feed -----------------------------------------
-- O ícone mostra o número com a lista FECHADA. Sem esta função, a alternativa
-- seria o frontend baixar uma linha por comentário já escrito na história, em
-- todo carregamento do feed, só para contá-las — que é o que o feed já faz com
-- `blog_reacoes`, e é dívida, não padrão a estender.
create or replace function public.blog_comentarios_por_post()
returns table (post_id uuid, total bigint)
language sql
security definer
set search_path = public
stable
as $$
  select c.post_id, count(*) from public.blog_comentarios c group by c.post_id
$$;

comment on function public.blog_comentarios_por_post() is
  'Contagem de comentários por post, para o ícone do feed mostrar o número sem baixar comentário nenhum. A lista de UM post é lida direto da tabela, ao expandir. Não amplia acesso: agrega o que a policy de select já libera.';

revoke execute on function public.blog_comentarios_por_post() from public, anon;
grant  execute on function public.blog_comentarios_por_post() to authenticated;

-- ============================================================================
-- FIM 0067.
-- ============================================================================
