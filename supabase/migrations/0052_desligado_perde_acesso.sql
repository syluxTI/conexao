-- ============================================================================
-- 0052_desligado_perde_acesso.sql — desligar passa a tirar o acesso.
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- (Nasceu como 0050 e foi renumerada: outra PR mergeou primeiro com o mesmo
-- número, e o número é o que o CLI usa para saber o que já aplicou.)
--
-- O PROBLEMA, medido:
--   `desligarPrestador` gravava uma linha em `desligamentos` e mais nada. A
--   conta no Auth continuava ativa, sem banimento, com o papel intacto — e a
--   palavra "desligamento" não aparecia em NENHUM ponto da autenticação: nem no
--   requireAuth, nem no login por documento, nem em policy alguma. A tabela era
--   registro de RH, nunca foi controle de acesso.
--
--   Reproduzi no stack local: pessoa desligada entra normalmente. Pior, um
--   ex-RH desligado mantinha acesso integral — leu os 55 perfis da empresa, os
--   diagnósticos Sólides e as competências dos colegas, que é justamente o dado
--   sensível do art. 11 que o ARCHITECTURE §8 diz proteger.
--
-- POR QUE A CORREÇÃO MORA AQUI, E NÃO SÓ NO BACKEND:
--   Banir a conta no Auth (o que o backend passa a fazer) impede LOGIN NOVO,
--   mas o access token já emitido é stateless e vale até expirar. E o frontend
--   lê direto do PostgREST com a anon key — sem passar pelo backend. Sem um
--   portão no banco, sobraria uma janela em que a sessão viva continua lendo
--   tudo.
--
--   O ponto de alavanca é `current_papel()`: uma função só, usada em 52
--   cláusulas de policy espalhadas por 25 migrations. Fazendo ela devolver NULL
--   para quem saiu, TODA concessão por papel colapsa de uma vez, na mesma hora,
--   para qualquer sessão — inclusive as já emitidas.
--
--   Conferi que isso falha FECHADO: as 52 cláusulas usam só formas positivas
--   (`in ('rh','cfo')`, `= 'rh'`, `= 'lider'`). Não existe nenhuma negada
--   (`is distinct from`, `not`, `<>`) que o NULL pudesse inverter em concessão.
--
-- O QUE O DESLIGADO CONTINUA VENDO, DE PROPÓSITO:
--   O que é dele. As policies têm duas metades — `user_id = auth.uid()` e o
--   papel — e esta migration derruba só a segunda. Um ex-colaborador ainda lê a
--   própria ficha e o próprio holerite, o que é direito de acesso do titular
--   (LGPD art. 18). O que ele perde é o acesso ao dado DOS OUTROS.
-- ============================================================================

-- 1) Helper: esta pessoa foi desligada? ---------------------------------------
-- SECURITY DEFINER para poder ser usada dentro de policies de outras tabelas
-- sem esbarrar na RLS de `desligamentos` (mesmo padrão de is_gestor, 0003).
create or replace function public.esta_desligado(pessoa uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.desligamentos where user_id = pessoa);
$$;

comment on function public.esta_desligado(uuid) is
  'A pessoa tem linha em `desligamentos`? É o predicado de acesso: quem saiu perde as concessões por papel em current_papel() e deixa de ser gestor em is_gestor().';

-- 2) current_papel(): quem saiu não tem papel ---------------------------------
-- ⚠️ MUDANÇA DE COMPORTAMENTO EM FUNÇÃO CENTRAL. Ela é lida por 52 cláusulas de
-- policy; a partir daqui, devolve NULL para quem tem linha em `desligamentos`.
-- É deliberado e é o coração desta migration: um único ponto que revoga o papel
-- em todas as tabelas ao mesmo tempo, sem precisar reescrever 52 policies (e
-- sem o risco de esquecer uma).
create or replace function public.current_papel()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select p.papel
    from public.profiles p
   where p.id = auth.uid()
     and not exists (
       select 1 from public.desligamentos d where d.user_id = p.id
     );
$$;

comment on function public.current_papel() is
  'Papel do usuário da sessão, ou NULL se ele foi desligado. O NULL é o portão: as 52 cláusulas de policy que a consultam usam só formas positivas, então todas falham fechado. O acesso ao que é DELE continua, pelas cláusulas `user_id = auth.uid()`.';

-- 3) is_gestor(): quem saiu não lidera mais -----------------------------------
-- Sem isto, um LÍDER desligado continuaria lendo o dado dos liderados: as
-- policies de ausências, PDI, testes e Sólides concedem por `is_gestor(user_id)`,
-- que só olhava `gestor_id = auth.uid()` — e o `gestor_id` dos liderados não
-- muda quando o líder sai.
create or replace function public.is_gestor(colaborador uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = colaborador and gestor_id = auth.uid()
  )
  and not public.esta_desligado(auth.uid());
$$;

comment on function public.is_gestor(uuid) is
  'Sou o gestor deste colaborador? Falso se EU fui desligado — o gestor_id dos liderados não muda quando o líder sai, então sem esta guarda ele seguiria lendo o dado deles.';

-- 4) Índice ------------------------------------------------------------------
-- `desligamentos` tem PK em user_id, então a consulta já é lookup por índice.
-- Nada a acrescentar: era o que faltava consultar, não como consultar.

-- ============================================================================
-- O QUE ESTA MIGRATION **NÃO** FAZ, e onde isso é resolvido:
--
--   Não bane as contas de quem JÁ estava desligado antes dela. SQL não fala com
--   o GoTrue, e banir é operação da API de admin. Quem faz é
--   `backend/scripts/banir-desligados.ts`, que é idempotente e serve também de
--   reconciliação: roda de novo quando quiser conferir se algum desligado
--   escapou.
--
--   Daqui para frente o `desligarPrestador` bane na hora, junto com a gravação
--   da linha.
-- ============================================================================
