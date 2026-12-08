-- ============================================================================
-- 0031_fichas_documento_indices.sql — CPF/CNPJ viram chave de busca do login.
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- Contexto:
--   O prestador passa a entrar no portal com CNPJ (ou CPF, se CLT) em vez de
--   e-mail. O backend resolve documento → user_id lendo `fichas` a cada
--   tentativa de login, e hoje essa busca é um seq scan sobre colunas sem
--   índice nenhum (a única unicidade da tabela é `fichas_pkey` sobre `user_id`).
--
--   Duas coisas mudam aqui: um índice de BUSCA, e a UNICIDADE — sem ela, duas
--   fichas com o mesmo documento tornariam o login ambíguo, e escolher "a
--   primeira" seria entregar a conta de uma pessoa para outra. O backend recusa
--   o login quando o documento resolve para mais de uma ficha; o índice impede
--   que isso passe a existir.
--
-- ⚠️ AUDITE ANTES DE RODAR — se já houver documento repetido, o índice único
--    NÃO é criado (ver o bloco DO adiante) e você precisa limpar à mão:
--
--   select cpf,  count(*) from public.fichas
--    where cpf  is not null and cpf  <> '' group by cpf  having count(*) > 1;
--   select cnpj, count(*) from public.fichas
--    where cnpj is not null and cnpj <> '' group by cnpj having count(*) > 1;
--
-- POR QUE O ÍNDICE ÚNICO VEM DENTRO DE UM BLOCO CONDICIONAL:
--   `create unique index` sobre coluna com duplicata FALHA. Como o job de
--   deploy das edge functions depende do job de migrations
--   (.github/workflows/deploy-supabase.yml), uma migration que falha para o
--   deploy inteiro. Aqui ela avisa e segue — o índice de busca, que é o que o
--   login precisa para não degradar, entra de qualquer jeito.
--
-- Formato: o contrato da 0026 diz que `cpf` e `cnpj` guardam SÓ DÍGITOS
-- (11 e 14). Os índices assumem isso.
-- ============================================================================

-- 1) Índices de busca — o login usa a cada tentativa -------------------------
create index if not exists fichas_cpf_idx
  on public.fichas (cpf)
  where cpf is not null and cpf <> '';

create index if not exists fichas_cnpj_idx
  on public.fichas (cnpj)
  where cnpj is not null and cnpj <> '';

-- 2) Unicidade — só se a base estiver limpa ----------------------------------
do $$
declare
  dup_cpf  bigint;
  dup_cnpj bigint;
begin
  select count(*) into dup_cpf from (
    select cpf from public.fichas
     where cpf is not null and cpf <> ''
     group by cpf having count(*) > 1
  ) d;

  if dup_cpf = 0 then
    create unique index if not exists fichas_cpf_unico
      on public.fichas (cpf)
      where cpf is not null and cpf <> '';
  else
    raise notice
      'ÍNDICE ÚNICO DE CPF NÃO CRIADO: % documento(s) repetido(s). Rode a query de auditoria do cabeçalho, limpe, e execute esta migration de novo.',
      dup_cpf;
  end if;

  select count(*) into dup_cnpj from (
    select cnpj from public.fichas
     where cnpj is not null and cnpj <> ''
     group by cnpj having count(*) > 1
  ) d;

  if dup_cnpj = 0 then
    create unique index if not exists fichas_cnpj_unico
      on public.fichas (cnpj)
      where cnpj is not null and cnpj <> '';
  else
    raise notice
      'ÍNDICE ÚNICO DE CNPJ NÃO CRIADO: % documento(s) repetido(s). Rode a query de auditoria do cabeçalho, limpe, e execute esta migration de novo.',
      dup_cnpj;
  end if;
end $$;

-- ============================================================================
-- FIM 0031.
-- ============================================================================
