-- ============================================================================
-- 0045_folgas_escopo_do_gestor.sql — o líder volta a enxergar só os liderados.
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- O QUE MUDA EM RELAÇÃO À 0044:
--   A 0044 alargou a leitura para o SETOR, porque a decisão passou a ser do
--   líder do setor. A regra agora é o GESTOR DIRETO (`profiles.gestor_id`):
--
--     pedido de colaborador COM gestor  → decide o gestor dele;
--     pedido de colaborador SEM gestor  → decide o RH;
--     pedido de líder/RH/CFO            → decide o RH.
--
--   Então a leitura estreita de volta, junto: o escopo de quem VÊ tem de ser o
--   mesmo de quem DECIDE. Um líder autorizado a decidir algo que não enxerga na
--   fila é uma tela vazia sem erro; um líder que enxerga o que não decide é
--   exposição sem propósito.
--
-- EFEITO PRÁTICO, medido antes de escrever isto:
--   Em quatro dos cinco setores com líder, "liderados" e "pessoas do setor" já
--   são o MESMO conjunto — a mudança não tira nada de ninguém. A exceção é o
--   C-Level, onde a Dulce enxergava o Anderson e o Ricky, que não são liderados
--   dela e cujos pedidos quem decide é o RH.
-- ============================================================================

-- 1) profiles: sai o alargamento por setor -----------------------------------
drop policy if exists profiles_select_own on public.profiles;
create policy profiles_select_own
  on public.profiles for select to authenticated
  using (
    id = auth.uid()
    or public.current_papel() in ('rh', 'cfo')
    or gestor_id = auth.uid()
  );

-- 2) ausencias: idem ---------------------------------------------------------
drop policy if exists ausencias_select on public.ausencias;
create policy ausencias_select
  on public.ausencias for select to authenticated
  using (
    user_id = auth.uid()
    or public.current_papel() in ('rh', 'cfo')
    or public.is_gestor(user_id)
  );

-- INSERT/UPDATE/DELETE continuam SEM policy (0003/0025): toda escrita é do
-- backend com service_role, que revalida a autorização no código.

-- 3) O helper de setor deixa de ter uso --------------------------------------
--
--    Nada mais o referencia. Função pendurada em migration é a que alguém volta
--    a usar meses depois achando que ainda vale a regra que ela representa.
drop function if exists public.sou_lider_do_setor(uuid);

-- ============================================================================
-- FIM 0045.
-- ============================================================================
