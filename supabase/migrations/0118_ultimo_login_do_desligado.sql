-- ============================================================================
-- 0118_ultimo_login_do_desligado.sql — o link da entrevista de desligamento
-- passa a servir para quem JÁ foi desligado, com um último login.
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- O PEDIDO (09/10/2026): na aba Pesquisa, no formulário "Entrevista de
-- Desligamento", poder gerar o link de acesso ao formulário para os usuários
-- DESLIGADOS — "mesmo com a restrição do login": um último login para entrar no
-- portal em sentido estrito ao preenchimento do formulário, e depois nunca mais.
--
-- O QUE BARRAVA, nas duas pontas:
--
--   1. `gerarConviteSaida` recusava com 409 quem já tinha linha em
--      `desligamentos` — "Esta pessoa já está desligada. O link não se aplica";
--   2. e, se gerasse, o link não abriria nada: a conta desligada está BANIDA no
--      Auth e com a senha trocada (`encerrarSaida`, `desligarPrestador`). A
--      própria 0117 escreveu essa limitação no pé — "não desfaz o banimento de
--      quem já foi desligado antes dela".
--
-- O QUE PASSA A ACONTECER: gerar o link para quem já saiu REABRE a conta — o
-- banimento é removido e a senha, sorteada pelo CSPRNG, volta ao RH UMA vez só,
-- junto do endereço. A pessoa entra com esse bilhete e o portal já sabe o que
-- fazer com ela: a 0117 fez `saida_pendente()` devolver true para quem tem
-- desligamento E convite aberto, e o `ProtectedRoute` tranca esse estado na
-- /pesquisa-de-desligamento. Ou seja, o último login não abre o portal — abre o
-- formulário, e nada mais. Ao concluir, o encerramento faz o de sempre: senha de
-- desligado, banimento e fim.
--
-- O QUE ESTA MIGRATION ACRESCENTA, E POR QUE SÓ ISSO:
--   Uma coluna: `acesso_reaberto_em`. O resto da regra é backend.
--
--   Ela existe porque CANCELAR o link precisa saber se há porta aberta para
--   fechar. Sem a coluna, a única pista seria "tem linha em `desligamentos`" —
--   e isso é verdade também para quem foi desligado PELA FICHA (0117), que
--   nunca foi banido e cuja conta o cancelamento não deveria tocar. Com a
--   coluna, o cancelamento rebane exatamente quem a geração desbaniu.
--
--   É também trilha, como todo o resto desta tabela (ver o topo da 0081): fica
--   registrado que o RH reabriu o acesso daquela pessoa, e quando.
--
-- RLS: nenhuma policy nova. A tabela já libera select para RH/CFO e não tem
-- policy de escrita — quem escreve é o backend, com service_role.
-- ============================================================================

alter table public.convites_saida
  add column if not exists acesso_reaberto_em timestamptz;

comment on column public.convites_saida.acesso_reaberto_em is
  'Quando a geração deste link REABRIU a conta já desligada (banimento removido e senha nova) para a pessoa responder. NULL = a conta não foi tocada na geração. O cancelamento do link usa isto para saber que precisa rebanir (0118).';

-- ============================================================================
-- O QUE ESTA MIGRATION **NÃO** FAZ:
--
--   Não reabre nada por conta própria. Quem reabre é o RH, uma pessoa por vez,
--   clicando em "Gerar link" no painel do formulário — e cada reabertura fica
--   registrada na coluna acima. Um `update` em massa aqui devolveria acesso a
--   todo mundo que já saiu da empresa.
--
--   Não mexe em `saida_pendente()`. A função da 0117 já responde certo para
--   este caso: linha em `desligamentos` (a pessoa saiu) + convite aberto (tem
--   pesquisa para responder) = true, e é esse true que a tranca no formulário.
-- ============================================================================
-- FIM 0118.
-- ============================================================================
