-- ============================================================================
-- 0044_folgas_decisao_do_lider.sql — quem decide folga passa a ser o líder.
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- A REGRA NOVA (a barreira é o backend; aqui é a LEITURA que precisa acompanhar):
--   pedido de colaborador  → decide o líder do SETOR dele;
--                            se o setor não tem líder, decide o RH;
--   pedido de líder/RH/CFO → decide o RH;
--   o próprio pedido       → ninguém.
--
-- POR QUE MEXER NA RLS:
--   A autorização de ESCRITA mora no backend (service_role, `decisao.ts`). Mas a
--   tela lê `ausencias` e `profiles` direto do Supabase com a anon key. Hoje a
--   policy libera o líder só sobre quem tem `gestor_id` apontando para ele — o
--   que deixaria o líder AUTORIZADO A DECIDIR um pedido que ele não consegue
--   sequer ver na fila. Sem esta migration, a mudança de regra vira uma tela
--   vazia, sem erro nenhum para explicar.
-- ============================================================================

-- 1) Helper: "sou líder do setor desta pessoa?" ------------------------------
--
--    SECURITY DEFINER pelo mesmo motivo do `is_gestor` (0003): a função lê
--    `profiles` e será usada DENTRO de policies de `profiles` — sem o definer,
--    a leitura dispararia a RLS da própria tabela e entraria em recursão.
--
--    Setor nulo não casa com setor nulo: "sem setor" não é um time, e tratá-lo
--    como um faria todo mundo sem setor virar colega de todo mundo sem setor.
create or replace function public.sou_lider_do_setor(alvo uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles eu
    join public.profiles dono on dono.id = alvo
    where eu.id = auth.uid()
      and eu.papel = 'lider'
      and eu.setor is not null
      and eu.setor = dono.setor
      and eu.id <> dono.id
  );
$$;

comment on function public.sou_lider_do_setor(uuid) is
  'true se quem chama é líder e está no mesmo setor do alvo. Usado nas policies de leitura de ausencias e profiles, para o líder enxergar a fila que ele decide.';

revoke execute on function public.sou_lider_do_setor(uuid) from public, anon;
grant  execute on function public.sou_lider_do_setor(uuid) to authenticated;

-- 2) profiles: o líder passa a ler quem é do setor dele ----------------------
--
--    Necessário para a fila mostrar NOME e PAPEL de quem pediu. Não é exposição
--    nova: `a360_pessoas_avaliaveis()` (0042) já entrega nome, cargo, setor e
--    papel de todo mundo para qualquer autenticado. O que esta policy adiciona é
--    o acesso pela tabela, com as mesmas colunas que a tela já lia.
drop policy if exists profiles_select_own on public.profiles;
create policy profiles_select_own
  on public.profiles for select to authenticated
  using (
    id = auth.uid()
    or public.current_papel() in ('rh', 'cfo')
    or gestor_id = auth.uid()
    or public.sou_lider_do_setor(id)
  );

-- 3) ausencias: idem, para o líder ver a fila do setor -----------------------
drop policy if exists ausencias_select on public.ausencias;
create policy ausencias_select
  on public.ausencias for select to authenticated
  using (
    user_id = auth.uid()
    or public.current_papel() in ('rh', 'cfo')
    or public.is_gestor(user_id)
    or public.sou_lider_do_setor(user_id)
  );

-- INSERT/UPDATE/DELETE continuam SEM policy (0003/0025): toda escrita é do
-- backend com service_role, que revalida a autorização no código.

-- 4) Fechar as solicitações presas na etapa que deixou de existir ------------
--
--    A homologação do RH acabou: o líder aprova e está valendo. Quem já tinha
--    passado pelo aval do líder e esperava o RH não pode ficar em limbo — esse
--    pedido já foi aprovado por quem manda na regra nova.
update public.ausencias
   set status = 'aprovada'
 where status = 'aguardando_rh';

-- O valor 'aguardando_rh' FICA no check do status de propósito: tirá-lo
-- invalidaria qualquer linha histórica que ainda o tenha em outro ambiente, e
-- não há ganho nenhum em impedir um estado que o código não produz mais.

-- ============================================================================
-- FIM 0044.
-- ============================================================================
