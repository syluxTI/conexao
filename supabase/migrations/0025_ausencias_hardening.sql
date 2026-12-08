-- ============================================================================
-- 0025_ausencias_hardening.sql — Fecha a única brecha de RLS da auditoria.
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- Contexto (auditoria de segurança):
--   A tabela `ausencias` (0003) era a ÚNICA do projeto que mantinha uma policy
--   de INSERT para `authenticated`. O `with check` validava só `user_id`, sem
--   travar `status`, `dias`, `decidido_por`/`decidido_em` nem `origem`. Um
--   usuário autenticado chamando o PostgREST/supabase-js diretamente (fora do
--   backend) poderia inserir a PRÓPRIA ausência já com `status='aprovada'`,
--   `dias` arbitrário e `decidido_por` forjado — auto-aprovando folga/recesso e
--   furando o fluxo de aprovação (líder → CFO → RH) que deve ser exclusivo do
--   service_role.
--
--   O app NÃO usa esse insert do cliente: a criação de folga passa por
--   POST /api/folgas (backend, service_role, sempre com status='pendente') e
--   toda leitura é via a policy de SELECT. Logo, remover a policy de INSERT
--   fecha a brecha com ZERO impacto funcional e alinha `ausencias` a todas as
--   demais tabelas (escrita só via service_role, sem policy de escrita).
-- ============================================================================

-- Remove a policy de INSERT do cliente. A criação de ausências passa a ser
-- EXCLUSIVA do backend (service_role, que ignora RLS e revalida a autorização
-- e o estado inicial no código do service).
drop policy if exists ausencias_insert on public.ausencias;

-- (SELECT continua igual: dono, gestor do dono, ou RH/CFO — 0003.)
-- (UPDATE/DELETE já não tinham policy para authenticated — 0003.)

-- ============================================================================
-- FIM 0025.
-- ============================================================================
