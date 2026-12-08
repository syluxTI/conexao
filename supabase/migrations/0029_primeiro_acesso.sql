-- ============================================================================
-- 0029_primeiro_acesso.sql — Credencial provisória e gate de primeira senha.
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- Contexto:
--   O portal entrega uma senha temporária (o RH repassa, ou o próprio prestador
--   entra com a data de nascimento no autocadastro) e SEMPRE disse, em texto de
--   tela, que ela "deve ser trocada no primeiro acesso" — mas nada no sistema
--   sabia se ela já tinha sido trocada. Não havia coluna, flag ou gate: a senha
--   temporária valia para sempre e dava acesso a tudo.
--
--   Estas três colunas são o que torna o gate possível.
--
-- POR QUE `default false`:
--   Quem já usa o portal não pode ser jogado para uma tela de "crie sua senha"
--   no próximo login — inclusive o RH, que é quem consertaria. Conta existente
--   nasce fora do gate; só entra nele quem receber credencial provisória DEPOIS
--   desta migration.
--
-- ⚠️ NÃO ADICIONE `grant update` PARA ESTAS COLUNAS.
--   A 0001 fez `revoke update on public.profiles from authenticated` seguido de
--   `grant update (nome)`. Coluna nova nasce SEM privilégio de UPDATE para o
--   papel `authenticated` — e é exatamente isso que impede a pessoa de se
--   destravar sozinha com a anon key, zerando a própria flag. A escrita é só
--   service_role, pelo backend.
-- ============================================================================

-- 1) A credencial ainda é a provisória? -------------------------------------
alter table public.profiles
  add column if not exists senha_provisoria boolean not null default false;

comment on column public.profiles.senha_provisoria is
  'true = a senha atual é a provisória (aniversário no autocadastro, ou a gerada pelo RH) e o portal fica bloqueado até a pessoa criar a própria. Escrita só por service_role.';

-- 2) Até quando a provisória vale -------------------------------------------
-- Data de nascimento é algo que qualquer colega sabe e CPF não é segredo: sem
-- prazo, um link antigo de WhatsApp continuaria abrindo a conta para sempre.
alter table public.profiles
  add column if not exists senha_provisoria_expira_em timestamptz;

comment on column public.profiles.senha_provisoria_expira_em is
  'Vencimento da credencial provisória. Depois disso o login recusa (com a MESMA mensagem genérica das demais falhas) e o RH precisa gerar outra.';

-- 3) Trilha: quando a pessoa criou a própria senha ---------------------------
alter table public.profiles
  add column if not exists senha_definida_em timestamptz;

comment on column public.profiles.senha_definida_em is
  'Quando a pessoa criou a própria senha. Só trilha — quem dirige o gate é `senha_provisoria`.';

-- ============================================================================
-- FIM 0029.
-- ============================================================================
