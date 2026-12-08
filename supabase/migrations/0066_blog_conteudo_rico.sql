-- ============================================================================
-- 0066_blog_conteudo_rico.sql — Blog RH: corpo formatado, capa em vídeo e edição.
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- (0065 é do `rascunho_editavel_e_descartavel`, em PR aberta. O número fica
-- reservado para não colidir no merge — mesma prática da 0049.)
--
-- O QUE MUDA
--   conteudo (jsonb) = o documento do post, já normalizado pelo servidor
--                      (allowlist em `blog.conteudo.ts`). NULL nos posts
--                      antigos — e eles ficam assim: ninguém converte.
--   texto (text)     = CONTINUA NOT NULL. No post antigo é o corpo inteiro; no
--                      novo passa a ser o espelho achatado do `conteudo`, que
--                      serve de fallback e de base para busca.
--   capa_*           = a capa deixa de ser só imagem. Pode ser arquivo de
--                      imagem, arquivo de vídeo ou vídeo incorporado por link.
--   updated_at       = quando o post foi editado pela última vez.
--
-- POR QUE `texto` NÃO É CONVERTIDO
--   O CLAUDE.md registra a regra em "Dado legado": normalizar em massa é
--   exatamente o que produz perda silenciosa. Sequências de espaço e quebras
--   que hoje o `white-space: pre-wrap` desenha certo não sobreviveriam a uma
--   conversão automática para parágrafos. Post antigo continua sendo lido de
--   `texto`, e ponto.
--
-- A EDIÇÃO, QUE A 0023 NÃO PREVIA
--   A 0023 dizia "Sem edição: o post é criado e, se preciso, excluído — nunca
--   alterado". Com corpo formatado isso vira uma armadilha: uma vírgula errada
--   custaria excluir e republicar, e a exclusão leva junto TODAS as reações
--   (`on delete cascade` na blog_reacoes). A decisão foi revista — passa a
--   existir edição, registrada em `updated_at` e `editado_por` e exibida no
--   feed. Publicar, editar e excluir seguem exclusivos do RH pelo backend.
--
-- O QUE NÃO MUDA
--   Nenhuma policy de escrita. O bucket 'blog' continua PRIVADO: as imagens do
--   corpo saem por signed URL do backend, igual à capa. Sem policy de storage.
-- ============================================================================

-- 1) O corpo formatado --------------------------------------------------------
alter table public.blog_posts
  add column if not exists conteudo jsonb;

comment on column public.blog_posts.conteudo is
  'Documento do post, normalizado pelo servidor contra a allowlist de blog.conteudo.ts. NULL = post legado, cujo corpo está em `texto`.';

comment on column public.blog_posts.texto is
  'Texto plano. No post legado é o corpo inteiro; no post novo é o espelho achatado de `conteudo`, para fallback e busca. Segue NOT NULL.';

-- Rede de segurança do banco, não substituta da validação do servidor: garante
-- só que, se houver conteúdo, ele é um documento. Quem escreve por fora do
-- service (service_role) não passa pela allowlist, e é o renderizador — que só
-- desenha tipos conhecidos — a última linha de defesa.
alter table public.blog_posts drop constraint if exists blog_posts_conteudo_doc;
alter table public.blog_posts add constraint blog_posts_conteudo_doc
  check (
    conteudo is null
    or (jsonb_typeof(conteudo) = 'object' and conteudo ->> 'type' = 'doc')
  );

-- 2) A capa: imagem, arquivo de vídeo ou vídeo por link ----------------------
-- `imagem_path`/`imagem_nome` são REAPROVEITADOS para qualquer arquivo de capa,
-- imagem ou vídeo. Renomear coluna já publicada seria risco sem retorno; o
-- comentário abaixo é o que evita a leitura errada do nome.
alter table public.blog_posts
  add column if not exists capa_tipo           text,
  add column if not exists capa_video_provedor text,
  add column if not exists capa_video_id       text;

comment on column public.blog_posts.imagem_path is
  'Key do ARQUIVO de capa no bucket `blog` — imagem ou vídeo, conforme `capa_tipo`. O nome da coluna é de quando só havia imagem.';

comment on column public.blog_posts.capa_tipo is
  'Como ler a capa: imagem|video_arquivo (ambos em `imagem_path`) ou video_link (em `capa_video_*`). NULL = post sem capa.';

comment on column public.blog_posts.capa_video_id is
  'Id do vídeo no provedor. Guardamos PROVEDOR + ID, nunca a URL: o endereço do iframe é montado de template no render, então não há onde um `javascript:` morar.';

alter table public.blog_posts drop constraint if exists blog_posts_capa_tipo;
alter table public.blog_posts add constraint blog_posts_capa_tipo
  check ( capa_tipo is null or capa_tipo in ('imagem', 'video_arquivo', 'video_link') );

-- O id só existe junto do provedor, e só nas formas que os dois usam de fato.
alter table public.blog_posts drop constraint if exists blog_posts_capa_video;
alter table public.blog_posts add constraint blog_posts_capa_video
  check (
    (capa_video_provedor is null and capa_video_id is null)
    or (
      capa_video_provedor in ('youtube', 'vimeo')
      and capa_video_id ~ '^[A-Za-z0-9_-]{5,32}$'
    )
  );

-- A capa é UMA só: ou arquivo, ou link. Nunca os dois.
alter table public.blog_posts drop constraint if exists blog_posts_capa_unica;
alter table public.blog_posts add constraint blog_posts_capa_unica
  check ( imagem_path is null or capa_video_provedor is null );

-- 3) Edição -------------------------------------------------------------------
alter table public.blog_posts
  add column if not exists updated_at  timestamptz,
  add column if not exists editado_por uuid references auth.users (id);

comment on column public.blog_posts.updated_at is
  'Última edição. NULL = nunca editado — o feed só mostra "editado em" quando há valor, para não rotular de editado o post que só foi publicado.';

-- Nenhuma policy nova: publicar, editar e excluir continuam exclusivos do
-- backend (service_role + requireRole('rh')). A tabela segue sem policy de
-- insert/update/delete, como desde a 0023.

-- ============================================================================
-- FIM 0066.
-- ============================================================================
