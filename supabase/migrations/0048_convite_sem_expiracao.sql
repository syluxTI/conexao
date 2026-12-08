-- ============================================================================
-- 0048_convite_sem_expiracao.sql — o convite de cadastro deixa de expirar.
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- (O número 0047 é do `convite_valor_mensal`, que está numa PR aberta ainda
-- não mergeada. O buraco aqui é de propósito, para os dois não colidirem.)
--
-- O QUE MUDA:
--   `expira_em` passa a aceitar NULL, e NULL significa "não expira". Convite
--   novo nasce sem prazo; os que já existem são zerados, senão continuariam
--   expirando e a mudança valeria só para os próximos.
--
-- O QUE NÃO MUDA — e é o que segura o risco:
--   USO ÚNICO. O claim atômico (`update ... where usado_em is null`) continua
--   igual: um convite vira uma conta, e só. Um link vazado não é um molho de
--   chaves.
--   REVOGÁVEL. `revogado_em` continua invalidando na hora.
--   TOKEN HASHEADO. A tabela guarda SHA-256, não o link.
--
-- O QUE PIORA, dito com todas as letras:
--   Sem prazo, um link gerado e esquecido continua valendo para sempre. Antes,
--   o esquecimento se resolvia sozinho em 7 dias. Agora só se resolve por
--   revogação — e hoje NÃO EXISTE tela onde o RH veja os convites pendentes
--   para revogar. A rota existe (DELETE /api/cadastro/convites/:id), a tela
--   não.
-- ============================================================================

alter table public.convites_cadastro
  alter column expira_em drop not null;

comment on column public.convites_cadastro.expira_em is
  'Quando o convite deixa de valer. NULL = não expira, que é o padrão desde a 0048. O uso único e a revogação continuam sendo o que limita o link.';

-- Os convites que já estavam abertos param de expirar também. Sem isto, a
-- regra nova valeria só para os próximos e o RH teria dois comportamentos
-- convivendo sem nada na tela que os distinga.
update public.convites_cadastro
   set expira_em = null
 where expira_em is not null
   and usado_em is null
   and revogado_em is null;

-- ============================================================================
-- FIM 0048.
-- ============================================================================
