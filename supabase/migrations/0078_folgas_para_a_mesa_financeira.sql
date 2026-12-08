-- ============================================================================
-- 0078_folgas_para_a_mesa_financeira.sql — a aba Aprovações de Folgas & recessos
-- passa a alcançar o C-Level, o CFO e o financeiro.
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- O PEDIDO:
--   Quem responde pelo CUSTO da ausência tem de ver a tabela de aprovações de
--   Folgas & recessos e poder decidir os pedidos. São três acessos, e eles NÃO
--   são a mesma coisa nesta base:
--
--     C-Level    → PAPEL   `cfo`                    (profiles.papel)
--     CFO        → FUNÇÃO  `aprovador_financeiro`   (profiles.funcao_especifica)
--     Financeiro → FUNÇÃO  `financeiro`             (profiles.funcao_especifica)
--
--   O vocabulário disjunto é proposital e está explicado na 0053: 'cfo' é papel
--   e nunca função; 'financeiro' é função e nunca papel.
--
-- POR QUE ISTO NÃO É "SÓ ABRIR A ABA":
--   O papel `cfo` já lia `ausencias` e `profiles` inteiras desde a 0045 — para
--   ele a mudança é só de tela, e esta migration não lhe dá nada de novo.
--
--   As duas FUNÇÕES é que estavam de fora. Pelo que as policies vigentes dizem,
--   um usuário de papel `colaborador` com função `financeiro` lê:
--
--     ausencias : só as dele        (0045: user_id = auth.uid())
--     profiles  : só a linha dele   (0069: id = auth.uid())
--
--   e um `aprovador_financeiro` lê `profiles` inteira (a 0069 o incluiu) mas
--   segue sem `ausencias`. Abrir a aba sem isto entregaria uma tabela vazia ao
--   financeiro e, ao CFO, uma tabela vazia com o histórico junto — nenhum erro,
--   nenhum log, só uma tela que mente dizendo "Nenhuma solicitação pendente".
--
-- O QUE MUDA, E POR QUÊ CADA UMA:
--
--   1) `ausencias`. Ganha as duas funções. É a concessão que o pedido faz: a
--      fila de decisão, o histórico do que já foi resolvido e o quadro de
--      vencimentos saem todos desta tabela.
--
--   2) `profiles`. Ganha a função `financeiro`. Sem ela, a coluna "Colaborador"
--      da fila sairia inteira em travessão — e decidir a folga de alguém sem
--      ler o nome é pior do que não decidir. O `aprovador_financeiro` já entrou
--      na 0069, pelo mesmo argumento e pela mesma tela.
--
--      ISTO INVERTE UMA LINHA DA 0069, e a inversão é deliberada, não descuido:
--      lá está escrito "não mexe na função `financeiro`, que segue sem ler
--      `profiles`". Seguia porque o Cadastro lhe entrega os nomes já recortados
--      pela `prestadores_do_financeiro()`, e não havia tela dela que pedisse
--      mais. Agora há. O argumento que a 0069 usou para conceder ao CFO vale
--      inteiro aqui: `profiles` guarda nome, cargo, setor, papel, gestor e as
--      flags de senha — nenhum valor, nenhum documento. O que é sensível mora
--      em `fichas`, e `fichas` NÃO é tocada: continua no dono e no RH, com o
--      recorte de pagamento saindo pela `fichas_do_financeiro()` da 0053.
--
-- POR QUE ALARGAR A POLICY E NÃO CRIAR UMA RPC:
--   O padrão da casa é a RPC de recorte (`prestadores_do_financeiro`,
--   `fichas_do_financeiro`, `aniversarios_visiveis`) quando se quer MENOS que a
--   tabela. Aqui não se quer menos: para decidir um pedido é preciso o pedido
--   inteiro — tipo, período, dias e motivo —, que é exatamente o que a fila do
--   RH e do gestor já mostra. E `ausencias` não guarda dinheiro nem documento.
--
-- O QUE ESTA MIGRATION NÃO FAZ:
--   Não dá ESCRITA nenhuma. `ausencias` continua sem policy de INSERT/UPDATE/
--   DELETE desde a 0025: toda decisão passa pelo backend com service_role, que
--   revalida a autorização em `podeDecidirAusencia` (`folgas.service.ts`). A
--   policy abaixo é o que faz a tela mostrar; quem autoriza é o código.
--
--   Não toca `fichas`, `adiantamentos` nem `desligamentos`. Não mexe no papel
--   `lider`, que segue lendo só os liderados diretos — o escopo de quem ele
--   decide, como a 0045 fixou.
--
--   E não toca `senha_provisoria` nem desligamento: `current_funcao()` (0053)
--   já devolve NULL nos dois casos, então a concessão nasce fechada para quem
--   ainda não trocou a senha e para quem saiu.
-- ============================================================================

-- 1) ausencias: a mesa financeira lê a empresa inteira -----------------------
--    Cláusulas anteriores repetidas na íntegra de propósito: `create policy`
--    substitui a expressão inteira, então omitir uma aqui a APAGARIA em
--    silêncio — e o gestor perderia a fila dele sem nada ficar vermelho.
drop policy if exists ausencias_select on public.ausencias;
create policy ausencias_select
  on public.ausencias for select to authenticated
  using (
    user_id = auth.uid()
    or public.current_papel() in ('rh', 'cfo')
    or public.is_gestor(user_id)
    or public.current_funcao() in ('financeiro', 'aprovador_financeiro')
  );

-- 2) profiles: para a coluna "Colaborador" ter nome ------------------------
--    Mesma advertência: a expressão vai inteira, com o que a 0045 e a 0069
--    puseram nela. A única cláusula nova é a da função `financeiro`.
drop policy if exists profiles_select_own on public.profiles;
create policy profiles_select_own
  on public.profiles for select to authenticated
  using (
    id = auth.uid()
    or public.current_papel() in ('rh', 'cfo')
    or gestor_id = auth.uid()
    or public.current_funcao() in ('financeiro', 'aprovador_financeiro')
  );

-- ============================================================================
-- FIM 0078.
-- ============================================================================
