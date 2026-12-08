-- ============================================================================
-- 0063_candidatos_entregues.sql — quem o RH entregou, e o que a área respondeu.
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- O PROBLEMA:
--   O RH entrega candidatos para as áreas e precisa saber o que aconteceu com
--   cada um. No portal antigo isso morava em `localStorage` — quer dizer, no
--   navegador de uma pessoa. Trocar de máquina apagava o histórico, e ninguém
--   além de quem digitou via nada.
--
-- O MODELO:
--   Uma linha por candidato entregue. `status` nasce 'pendente' e vira
--   'aprovado' ou 'reprovado' quando a área responde. Reprovar EXIGE motivo:
--   sem ele o registro não ensina nada ao próximo ciclo de recrutamento, que é
--   a única razão de guardar isso.
--
-- POR QUE NÃO EM `candidaturas` (0010):
--   `candidaturas` é quem se candidatou SOZINHO pelo link público, com
--   currículo anexado, e é dado do próprio candidato. Aqui é o RH registrando
--   à mão alguém que ele garimpou e apresentou — pode nem ter se candidatado.
--   Juntar as duas faria a tela pública de candidatura e o controle interno do
--   RH dividirem colunas que só servem a um dos dois lados.
--
-- POR QUE `cargo` É TEXTO SOLTO, E NÃO FK PARA `vagas`:
--   O RH entrega candidato para posição que ainda não virou vaga aberta no
--   portal — é isso que o campo `list` do original mostra, sugerindo cargos
--   sem obrigar. Uma FK recusaria o registro justamente no caso mais comum, e
--   o RH voltaria para a planilha.
--
-- O QUE ESTA MIGRATION NÃO FAZ:
--   * NÃO cria policy de escrita: registro e decisão passam pelo backend com
--     service_role, atrás de requireAuth + requireRole('rh'), como no resto.
--   * NÃO guarda currículo. Anexo de candidato tem bucket e regra próprios
--     (`curriculos`, 0010); aqui é só o controle de entrega.
-- ============================================================================

-- 1) A tabela ----------------------------------------------------------------
create table if not exists public.candidatos_entregues (
  id                 uuid primary key default gen_random_uuid(),
  nome               text not null,
  -- Cargo almejado. Texto livre de propósito (ver cabeçalho).
  cargo              text,
  data_entrega       date not null default current_date,
  status             text not null default 'pendente',
  motivo_reprovacao  text,
  registrado_por     uuid references auth.users (id),
  decidido_por       uuid references auth.users (id),
  decidido_em        timestamptz,
  created_at         timestamptz not null default now(),

  constraint candidatos_entregues_nome_nao_vazio
    check (length(btrim(nome)) > 0),

  constraint candidatos_entregues_status
    check (status in ('pendente', 'aprovado', 'reprovado')),

  -- Reprovar sem dizer por quê é o registro que não ensina nada.
  constraint candidatos_entregues_reprovado_exige_motivo
    check (
      status <> 'reprovado'
      or (motivo_reprovacao is not null and length(btrim(motivo_reprovacao)) > 0)
    ),

  -- E o inverso: aprovado ou pendente não carrega motivo de reprovação. Sem
  -- isto, reverter uma reprovação deixaria o motivo antigo pendurado na linha,
  -- e a tela mostraria "Aprovado" com a justificativa da recusa embaixo.
  constraint candidatos_entregues_motivo_so_na_reprovacao
    check (status = 'reprovado' or motivo_reprovacao is null)
);

-- 2) RLS ---------------------------------------------------------------------
alter table public.candidatos_entregues enable row level security;

-- SELECT: RH e C-Level. É nome de terceiro que não é da empresa e não deu
-- consentimento para circular internamente — a lista não passeia pelo portal.
drop policy if exists candidatos_entregues_select on public.candidatos_entregues;
create policy candidatos_entregues_select
  on public.candidatos_entregues for select to authenticated
  using ( public.current_papel() in ('rh', 'cfo') );

-- SEM policy de insert/update/delete (tudo via backend service_role, RH).

-- 3) Índice ------------------------------------------------------------------
-- A tela lista do mais recente para o mais antigo, sempre.
create index if not exists candidatos_entregues_recentes_idx
  on public.candidatos_entregues (data_entrega desc, created_at desc);

-- ============================================================================
-- FIM 0063.
-- ============================================================================
