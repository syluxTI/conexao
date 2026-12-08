-- ============================================================================
-- 0110_testes_anexados.sql — o RH anexa o relatório do teste feito fora do
-- portal, SEM digitar número, e ele vira a base da análise comportamental do PDI.
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- ANTES (0090): o RH subia o relatório E digitava os percentuais (Executor,
-- Comunicador, Planejador, Analista no IBC; D/I/S/C no DISC; os pares do MBTI).
-- O backend remontava o resultado e gravava na MESMA linha de
-- `teste_resultados` do autorrespondido, com o arquivo em `anexo_path`.
--
-- AGORA (pedido do RH, 07/10/2026): "apenas anexar, e usar as imagens como base
-- de análise comportamental no PDI". Sem os números não há resultado — e o
-- anexo deixa de ser um RESULTADO para ser um DOCUMENTO da pessoa:
--
--   `teste_anexos` — uma linha por arquivo. Várias por pessoa e por teste: o
--   relatório da plataforma costuma vir em mais de uma imagem.
--
-- POR QUE TABELA PRÓPRIA, E NÃO A LINHA DE `teste_resultados`:
--   Aquela linha é única por (user_id, teste). Gravar o anexo sem números ali
--   SUBSTITUIRIA o teste que a pessoa respondeu no portal por um resultado
--   vazio — ela sairia do compilado. E o caminho inverso também quebrava:
--   refazer o teste no portal apagava o relatório anexado. Separados, um não
--   toca o outro.
--
-- QUEM LÊ: o dono, o líder do time dele (gestor direto ou squad, 0098) e o
-- RH/C-Level — a mesma régua do relatório anexado na 0090 e de
-- `teste_resultados`. O arquivo sai do backend, por signed URL de 5 minutos.
-- Escrita só pelo backend (service_role), atrás de requireRole('rh').
--
-- DADO EXISTENTE (seção 2): o relatório de cada lançamento da 0090 é COPIADO
-- para cá, apontando para o MESMO arquivo no bucket. A linha de
-- `teste_resultados` fica como estava — os percentuais já digitados continuam
-- no compilado, e `anexo_path`/`anexo_nome` lá deixam de ser lidos pelo
-- backend. Apagar dado é decisão separada, e irreversível.
--
-- ORDEM DE DEPLOY: o job de funções depende deste (deploy-supabase.yml).
-- Função nova sobre banco velho: a tabela não existe e o anexo falha com 500.
-- ============================================================================

-- 1) Os anexos ----------------------------------------------------------------
create table if not exists public.teste_anexos (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users (id) on delete cascade,
  -- Os testes que têm versão fora do portal. A IE é só do portal.
  teste        text not null check (teste in ('perfil', 'disc', 'mbti')),
  -- Key no bucket privado `documentos-pessoais`, em <user_id>/testes/...
  -- NUNCA é URL (§6 da ARCHITECTURE). Única: a cópia da seção 2 se apoia nela.
  arquivo_path text not null unique,
  arquivo_nome text not null,
  -- Diz à tela se mostra a imagem ou um botão de abrir o PDF. NULL só na cópia
  -- de um lançamento antigo cuja extensão não deu para ler.
  mimetype     text,
  enviado_por  uuid references auth.users (id),
  created_at   timestamptz not null default now()
);

comment on table public.teste_anexos is
  'Relatórios de testes comportamentais feitos FORA do portal (IBC, DISC, MBTI), anexados pelo RH sem digitar número. Base da análise comportamental no PDI. Não entram no compilado.';

comment on column public.teste_anexos.arquivo_path is
  'Key no bucket privado documentos-pessoais (<user_id>/testes/...). NUNCA é URL: o backend confere quem pode ler e devolve signed URL de 5 minutos.';

comment on column public.teste_anexos.arquivo_nome is
  'Nome do arquivo como o RH o enviou, para a tela exibir. A key no Storage é sanitizada e não serve para isso.';

alter table public.teste_anexos enable row level security;

drop policy if exists teste_anexos_select on public.teste_anexos;
create policy teste_anexos_select
  on public.teste_anexos for select to authenticated
  using (
    user_id = auth.uid()
    or public.current_papel() in ('rh', 'cfo')
    or public.eh_do_meu_time(user_id)
  );

revoke insert, update, delete on public.teste_anexos from authenticated;

-- A pergunta do PDI e da aba Anexar: "os anexos desta pessoa, do mais novo".
create index if not exists teste_anexos_pessoa_idx
  on public.teste_anexos (user_id, created_at desc);

-- 2) Os relatórios já lançados pela 0090 --------------------------------------
--    O tipo sai da extensão da key, que preserva a do arquivo enviado. O backend
--    só aceitava PDF, PNG e JPG, conferidos pelos bytes.
insert into public.teste_anexos
  (user_id, teste, arquivo_path, arquivo_nome, mimetype, enviado_por, created_at)
select
  r.user_id,
  r.teste,
  r.anexo_path,
  coalesce(r.anexo_nome, 'relatorio'),
  case
    when lower(r.anexo_path) like '%.pdf' then 'application/pdf'
    when lower(r.anexo_path) like '%.png' then 'image/png'
    when lower(r.anexo_path) like '%.jpg' or lower(r.anexo_path) like '%.jpeg' then 'image/jpeg'
  end,
  r.lancado_por,
  r.updated_at
from public.teste_resultados r
where r.anexo_path is not null
  and r.teste in ('perfil', 'disc', 'mbti')
on conflict (arquivo_path) do nothing;

-- ============================================================================
-- FIM 0110.
-- ============================================================================
