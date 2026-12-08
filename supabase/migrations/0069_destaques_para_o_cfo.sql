-- ============================================================================
-- 0069_destaques_para_o_cfo.sql — o chapéu do CFO alcança Destaques do mês.
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- O PEDIDO:
--   Destaques do mês tem de ser visível ao C-Level E ao CFO. O C-Level já
--   entrou pelo PAPEL (`cfo`). O CFO é outra coisa nesta base: a FUNÇÃO
--   `aprovador_financeiro`, e nenhuma policy o conhecia.
--
-- POR QUE ISTO NÃO É "SÓ ABRIR O MENU":
--   Medido num Postgres real, com as migrations aplicadas do zero e um usuário
--   de papel `colaborador` e função `aprovador_financeiro`:
--
--     destaques que ele lê: 0
--     profiles  que ele lê: 1   (a própria linha)
--
--   Liberar a rota na tela sem isto entregaria uma página vazia: nenhuma
--   indicação, e nomes em branco no lugar de quem foi indicado.
--
-- O QUE MUDA, E POR QUÊ CADA UMA:
--
--   1) `destaques`. Ganha `current_funcao() = 'aprovador_financeiro'`. Esta é a
--      concessão que o pedido faz: o CFO passa a ler as indicações do mês, como
--      o RH e o C-Level já leem. O LÍDER continua lendo só o que ele mesmo
--      indicou — a cláusula `autor_id = auth.uid()` não é tocada.
--
--   2) `profiles`. Ganha a mesma função. Não é enfeite: é dali que sai o NOME
--      de quem foi indicado, e sem isso a tabela do consolidado sairia com uma
--      coluna de travessões.
--
--      E conserta um defeito que já existia, independente deste pedido: a tela
--      do Financeiro carrega os nomes com `prestadores_do_financeiro()` apenas
--      para a função `financeiro`; a função `aprovador_financeiro` cai no
--      `select` cru de `profiles` — e lia UMA linha. Ou seja, a fila de
--      aprovação do CFO já vinha mostrando travessão no lugar de quem recebe.
--      Quem assina o pagamento estava assinando sem ler o nome.
--
-- POR QUE ALARGAR A POLICY E NÃO CRIAR UMA RPC:
--   O padrão da casa é a RPC de recorte (`prestadores_do_financeiro`,
--   `aniversarios_visiveis`, `desligados_ids`) quando se quer MENOS que a
--   tabela. Aqui não se quer menos: o CFO precisa do mesmo que o C-Level já
--   tem, e `profiles` não guarda dinheiro nem documento — nome, cargo, setor,
--   papel e gestor. O que é sensível mora em `fichas`, e `fichas` NÃO é tocada
--   aqui: continua no dono e no RH, com o recorte de pagamento saindo pela
--   `fichas_do_financeiro()` da 0053.
--
-- O QUE ESTA MIGRATION NÃO FAZ:
--   Não dá escrita nenhuma. Não mexe em `fichas`, `desligamentos`,
--   `adiantamentos` nem em `solicitacoes_financeiras` — esta última já listava
--   `current_funcao() in ('financeiro','aprovador_financeiro')` desde a 0056.
--   Não mexe na função `financeiro`, que segue sem ler `profiles`.
-- ============================================================================

-- 1) destaques: o CFO lê as indicações do mês -------------------------------
drop policy if exists destaques_select on public.destaques;
create policy destaques_select
  on public.destaques for select to authenticated
  using (
    autor_id = auth.uid()
    or public.current_papel() in ('rh', 'cfo')
    or public.current_funcao() = 'aprovador_financeiro'
  );

-- 2) profiles: para os nomes aparecerem em vez de travessões ----------------
--    Cláusulas anteriores repetidas na íntegra de propósito: `create policy`
--    substitui a expressão inteira, então omitir uma aqui a APAGARIA em
--    silêncio — e o líder perderia a equipe dele sem nada ficar vermelho.
drop policy if exists profiles_select_own on public.profiles;
create policy profiles_select_own
  on public.profiles for select to authenticated
  using (
    id = auth.uid()
    or public.current_papel() in ('rh', 'cfo')
    or gestor_id = auth.uid()
    or public.current_funcao() = 'aprovador_financeiro'
  );

-- ============================================================================
-- FIM 0069.
-- ============================================================================
