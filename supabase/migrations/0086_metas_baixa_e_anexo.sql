-- ============================================================================
-- 0086_metas_baixa_e_anexo.sql — a meta objetiva passa a registrar QUEM deu
-- baixa, QUANDO, e a guardar um anexo.
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- O QUE A TELA JÁ TINHA E O QUE FALTAVA:
--   `created_at` (data de abertura) e `autor_id` (quem abriu) existem desde a
--   0005 — estavam gravados e simplesmente não eram exibidos. O que o banco
--   NÃO sabia dizer era quem fechou a meta: `concluida_em` guarda a data da
--   entrega, e só para `cumprida`/`atrasada` (0084). Fechar como `inconclusa`
--   não deixava vestígio nenhum de autoria nem de data.
--
--   Isso importa porque a baixa é uma DECISÃO sobre o trabalho de outra pessoa,
--   e a partir desta migration qualquer líder pode tomá-la em qualquer meta
--   (ver o item 3). Decisão que alcança a empresa inteira e não registra quem a
--   tomou é a que ninguém consegue revisar depois.
--
-- ============================================================================

-- 1) Quem deu baixa, e quando ------------------------------------------------
--
--    `baixa_em` é SEPARADO de `concluida_em`, e não um substituto:
--
--      concluida_em → a data da ENTREGA. Só existe para cumprida e atrasada,
--                     é `date`, e é o que o relatório da diretoria soma.
--      baixa_em     → o instante em que alguém REGISTROU o desfecho, qualquer
--                     que ele seja — inconclusa inclusive. É `timestamptz`
--                     porque é trilha de decisão, não competência de relatório.
--
--    Fundir os dois obrigaria a carimbar data de conclusão no que não foi
--    concluído, que é exatamente o que a 0084 evitou.
alter table public.metas
  add column if not exists baixa_por uuid references auth.users (id);

alter table public.metas
  add column if not exists baixa_em timestamptz;

comment on column public.metas.baixa_por is
  'Quem registrou o desfecho da meta (cumprida, atrasada ou inconclusa). NULL enquanto a meta está em andamento e nas metas fechadas antes da 0086 — nessas, o dado não existe e a tela mostra "—", em vez de chutar o autor.';

comment on column public.metas.baixa_em is
  'Quando o desfecho foi registrado. Diferente de `concluida_em`, que é a data da ENTREGA e só existe para cumprida/atrasada: esta marca a decisão, inclusive a de encerrar sem entrega. Reabrir a meta (voltar para andamento) limpa as duas colunas.';

-- 2) O anexo ------------------------------------------------------------------
--    Caminho + nome original, o mesmo par que `solicitacoes_financeiras` usa
--    para o comprovante (0057). O nome original fica porque a key do Storage é
--    sanitizada e prefixada com um uuid: sem ele, a pessoa baixaria um arquivo
--    com nome que não reconhece.
alter table public.metas
  add column if not exists anexo_path text;

alter table public.metas
  add column if not exists anexo_nome text;

comment on column public.metas.anexo_path is
  'Key do objeto no bucket privado `metas-anexos`. NUNCA é URL: o acesso sai do backend, que confere quem pode ler e devolve signed URL de 5 minutos.';

comment on column public.metas.anexo_nome is
  'Nome do arquivo como a pessoa o enviou, para a tela exibir e o download nomear. A key no Storage é sanitizada e não serve para isso.';

-- 3) Quem ENXERGA a meta: entra o papel `lider` -------------------------------
--
--    ⚠️ ALARGAMENTO DELIBERADO, e o maior desta migration. Até aqui o líder lia
--    a meta de quem ele lidera (`is_gestor`); agora lê as de todo mundo.
--
--    POR QUÊ: a regra pedida é "líderes, C-Level e RH dão baixa, independente
--    de quem criou". Autorizar a baixa sem alargar a leitura não teria efeito
--    nenhum — o líder não pode fechar o que não aparece na tela dele. E a régua
--    do gestor direto dependia de `profiles.gestor_id`, que é campo de ficha e
--    está em branco em boa parte do quadro: na prática, o líder via só as
--    próprias metas e não tinha botão de desfecho em lugar nenhum.
--
--    O QUE ISSO EXPÕE, dito com todas as letras: meta é dado de desenvolvimento
--    pessoal, e o líder do Comercial passa a ler as metas do Marketing e do TI.
--    Foi uma escolha explícita de quem pediu a mudança, não um efeito colateral.
--
--    O QUE *NÃO* MUDA:
--      * O COLABORADOR continua lendo só as dele. Esta cláusula é sobre o papel
--        `lider`, e `current_papel()` devolve NULL para quem foi desligado
--        (0052) — líder desligado não lê nada.
--      * QUEM CRIA meta para quem continua sendo o gestor direto ou o RH: isso
--        é `autorizarAlvo`, no backend, e esta migration não o toca. Ler para
--        dar baixa é uma coisa; escolher de quem é a meta é outra.
--      * PDI, feedback e Sólides seguem estreitos. A policy alargada é só a de
--        `metas`.
drop policy if exists metas_select on public.metas;
create policy metas_select
  on public.metas for select to authenticated
  using (
    user_id = auth.uid()
    or public.current_papel() in ('rh', 'cfo', 'lider')
    or public.is_gestor(user_id)
  );

-- INSERT/UPDATE/DELETE continuam SEM policy (0005): toda escrita é do backend
-- com service_role, que revalida a autorização no código.

-- 4) Bucket dos anexos --------------------------------------------------------
--    PRIVADO e SEM POLICY NENHUMA — como `comprovantes` (0057), `documentos` e
--    `curriculos`. O acesso é só pelo backend com service_role, que confere
--    quem pode ver e devolve signed URL de curta duração.
--
--    Bucket próprio, e não `comprovantes`: aquele guarda documento fiscal, com
--    prazo de retenção próprio, e misturar evidência de meta com nota fiscal
--    faria as duas herdarem a retenção mais longa. Categorias com prazos
--    diferentes não dividem bucket.
insert into storage.buckets (id, name, public)
values ('metas-anexos', 'metas-anexos', false)
on conflict (id) do nothing;

-- 5) Os nomes de quem abriu e de quem deu baixa -------------------------------
--
--    A tela precisa escrever "aberta por Ana, baixada por Bruno", e não tem
--    como: a policy `profiles_select_own` devolve ao COLABORADOR uma linha, a
--    dele. O líder e o RH que abriram e fecharam a meta dele não estão nela, e
--    os dois nomes sairiam como "—" justamente para quem mais precisa saber
--    quem decidiu sobre a meta dele.
--
--    DIVULGAÇÃO MÍNIMA — o que sai daqui: id e nome. Só. Nada de cargo, setor,
--    papel, `gestor_id` ou `data_contrato`. E só de quem REALMENTE assinou algo
--    em `metas`: a função não é um catálogo de pessoas, é a legenda das linhas
--    que já existem.
--
--    Não filtra por meta visível de propósito. Filtrar exigiria repetir aqui a
--    expressão da policy do item 3, e duas cópias da mesma regra divergem no
--    dia em que alguém mexe numa só. O que a função entrega é estritamente
--    menos do que a `a360_pessoas_avaliaveis()` (0042) já entrega a qualquer
--    autenticado — lá saem nome, cargo, setor e papel de TODO o quadro ativo.
--
--    INCLUI QUEM SAIU DA EMPRESA, ao contrário da 0042: a meta que o líder
--    fechou antes de se desligar continua tendo sido fechada por ele, e trocar
--    esse nome por "—" apagaria a autoria de uma decisão registrada.
create or replace function public.metas_pessoas_citadas()
returns table (id uuid, nome text)
language sql
security definer
set search_path = public
stable
as $$
  select p.id, p.nome
  from public.profiles p
  -- O gate de sessão, como na 0083: o `execute` já é negado ao `anon`, e isto
  -- é a segunda tranca da mesma porta.
  where auth.uid() is not null
    and exists (
      select 1
      from public.metas m
      where m.autor_id = p.id or m.baixa_por = p.id
    )
$$;

comment on function public.metas_pessoas_citadas() is
  'Legenda das metas: id e nome de quem abriu ou deu baixa em alguma meta. Só esses dois campos, e só de quem assinou uma linha de `metas` — inclusive quem já foi desligado, para a autoria da decisão não sumir. Não expõe cargo, setor, papel nem gestor_id.';

revoke execute on function public.metas_pessoas_citadas() from public, anon;
grant  execute on function public.metas_pessoas_citadas() to authenticated;

-- ============================================================================
-- O QUE ESTA MIGRATION NÃO FAZ
--   * NÃO converte dado. Meta fechada antes daqui fica com `baixa_por` e
--     `baixa_em` NULL: quem fechou não foi gravado, e inferir o `autor_id` no
--     lugar inventaria uma autoria que ninguém registrou.
--   * NÃO cria policy de escrita em `metas` nem no bucket.
--   * NÃO alarga quem pode CRIAR meta para quem — continua sendo o gestor
--     direto do dono, ou o RH/C-Level (`autorizarAlvo`, no backend).
--   * NÃO toca `pdi_metas` (as metas DENTRO do plano de PDI), que é outra
--     tabela e outro fluxo.
-- FIM 0086.
-- ============================================================================
