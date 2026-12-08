-- ============================================================================
-- 0074_conta_protegida.sql — a conta que administra o portal não pode ser
-- desligada nem rebaixada por dentro dele.
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- O PROBLEMA:
--   Não existe "excluir prestador" neste portal, mas existem três ações do RH
--   que trancam alguém para fora — e duas delas são irreversíveis para a
--   própria vítima:
--
--     1. DESLIGAR banha a conta no Auth por 100 anos e, como `current_papel()`
--        devolve NULL para quem tem linha em `desligamentos`, a pessoa perde o
--        papel de RH no mesmo instante. Ela não consegue reverter o próprio
--        desligamento: a rota exige `requireRole('rh')`.
--     2. TROCAR O PAPEL de 'rh' para 'colaborador' tira o módulo Cadastro
--        inteiro. Devolvê-lo exige... o módulo Cadastro.
--     3. REDEFINIR A SENHA transforma a senha em provisória.
--
--   Qualquer pessoa com papel 'rh' pode fazer as três em qualquer outra, por
--   engano ou não. Numa equipe de RH com mais de uma pessoa, isso é um
--   pé-de-cabra apontado para quem administra o sistema.
--
-- O MODELO:
--   Uma coluna booleana em `profiles`. Quem a tem marcada é recusado pelo
--   backend nas três rotas, e sai das listas do módulo Cadastro.
--
-- POR QUE UMA COLUNA, E NÃO UM E-MAIL NO CÓDIGO:
--   O e-mail vive em `auth.users`, e o service leria uma tabela a mais em toda
--   chamada. A coluna viaja junto do perfil que o código já lê. E a marca fica
--   auditável em SQL, em vez de escondida numa constante.
--
-- POR QUE NÃO HÁ TELA PARA LIGAR E DESLIGAR ISTO:
--   Se o RH pudesse desmarcar pela tela, a proteção valeria zero — dois cliques
--   em vez de um. Marcar ou desmarcar exige migration, com rastro. É o mesmo
--   argumento das tabelas append-only do portal.
-- ============================================================================

alter table public.profiles
  add column if not exists protegido boolean not null default false;

comment on column public.profiles.protegido is
  'Conta de administração do portal. O backend recusa desligar, redefinir senha e trocar papel/função dela, e ela não aparece nas listas do módulo Cadastro. Só migration marca ou desmarca — se a tela pudesse, a proteção não protegeria.';

-- A coluna nasce VAZIA. Quem marcava uma conta aqui era a conta de TI, removida
-- do portal pela 0148; marcar outra exige migration própria, de propósito.
do $$
declare n int;
begin
  select count(*) into n from public.profiles where protegido;
  raise notice 'contas protegidas: %', n;
end $$;

-- O `grant update (nome)` da 0001 continua valendo: `authenticated` não escreve
-- nesta coluna. Quem grava é o backend com a service_role — e ele nunca a
-- escreve, porque `protegido` não está na whitelist de campos do perfil.
