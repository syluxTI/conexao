-- ============================================================================
-- 0119_excluida_some_tambem_para_o_rh.sql — a nota fiscal excluída volta a
-- sumir da tela, inclusive para o RH.
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- O DEFEITO (13/10/2026): na aba Financeiro → Nota Fiscal, o item "Excluir" do
-- menu de status não fazia efeito NENHUM na tela para quem é RH. A nota
-- continuava na tabela depois do aviso de "excluída", e continuava depois do
-- F5.
--
-- O SERVIDOR SEMPRE FEZ A PARTE DELE. `excluirSolicitacao` carimba
-- `excluida_em`/`excluida_por` e grava o evento 'excluida' — havia dez notas
-- carimbadas no banco de produção, todas ainda aparecendo na tela de quem as
-- excluiu. O que falhou foi a LEITURA.
--
-- POR QUE A LEITURA FALHOU:
--   A 0077 pôs o filtro da exclusão lógica dentro da policy de select
--   (`excluida_em is null and (…)`), e escreveu o porquê: são quatro tabelas em
--   três abas lendo a mesma tabela, e um `.is('excluida_em', null)` esquecido
--   em uma delas devolveria a linha excluída sem erro e sem log.
--
--   A 0112 criou, em TODA tabela do schema, uma segunda policy permissiva:
--   `rh_irrestrito_total`, `for all`, `using (public.rh_irrestrito())`. Policies
--   permissivas se somam com OR. Para quem tem papel 'rh', a leitura passou a
--   ser atendida por essa segunda porta — que não conhece `excluida_em` e nem
--   tinha como conhecer: ela é genérica, criada por um laço sobre `pg_class`.
--
--   Não é defeito da 0112. É o limite de uma concessão por tabela inteira
--   encontrando uma regra que é por LINHA.
--
-- A CORREÇÃO: uma policy RESTRICTIVE de select.
--   Restrictive entra com AND em cima de todas as permissivas, qualquer que
--   seja a porta por onde a leitura chegou — a da 0099 ou a da 0112. É o que
--   devolve à exclusão lógica a propriedade que a 0077 queria dela: a linha
--   excluída não é lida pelo cliente, ponto, e não "não é lida por quem não
--   tiver outra policy que sirva".
--
--   E sobrevive a uma reexecução da 0112: o laço de lá recria
--   `rh_irrestrito_total`, não esta — que tem nome próprio e vida própria.
--
-- O SERVIÇO CONTINUA VENDO TUDO. `service_role` não passa por policy nenhuma,
-- restrictive inclusive: é o que permite auditar depois quem excluiu o quê, e é
-- de lá que `excluirSolicitacao` lê a linha antes de carimbá-la.
--
-- SÓ DE SELECT, de propósito. Escrita nesta tabela é do backend com
-- service_role (ver a seção 6 da 0056); pendurar a restrição no `for all`
-- tiraria do RH a escrita que a 0112 lhe deu, sem necessidade nenhuma.
--
-- SÓ ESTA TABELA porque só ela tem exclusão lógica — `excluida_em` não existe
-- em nenhuma outra do schema. A tabela que ganhar a coluna amanhã ganha também
-- a sua restrictive, e o teste `exclusao-logica-sobrevive-ao-rh.test.ts` é
-- quem cobra isso.
-- ============================================================================

drop policy if exists solicitacoes_financeiras_sem_excluidas
  on public.solicitacoes_financeiras;

create policy solicitacoes_financeiras_sem_excluidas
  on public.solicitacoes_financeiras
  as restrictive
  for select to authenticated
  using (excluida_em is null);

comment on policy solicitacoes_financeiras_sem_excluidas
  on public.solicitacoes_financeiras is
  'RESTRICTIVE: a linha excluída logicamente não é lida por NENHUM cliente autenticado, qualquer que seja a policy permissiva que o autorize — inclusive a rh_irrestrito_total da 0112, que é por tabela e não conhece excluida_em. O service_role atravessa, como em toda policy, e é por isso que a auditoria continua possível (0119).';

-- ============================================================================
-- O QUE ESTA MIGRATION **NÃO** FAZ:
--
--   Não restaura nem apaga nada. As dez notas já carimbadas continuam onde
--   estão, com quem excluiu e quando — o que muda é que agora somem da tela,
--   que é o que o clique prometia.
--
--   Não tira o filtro da policy da 0099. Ele continua certo onde está: para
--   quem não é RH, ele é a única regra, e é o que mantém a leitura honesta
--   mesmo se alguém remover esta restrictive um dia.
--
--   Não mexe na concessão do RH. O RH continua lendo e escrevendo as 70+
--   tabelas — inclusive todas as solicitações VIVAS, de qualquer pessoa, que é
--   justamente o que a 0112 veio dar a ele.
-- ============================================================================
-- FIM 0119.
-- ============================================================================
