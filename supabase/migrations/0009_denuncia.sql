-- ============================================================================
-- 0009_denuncia.sql — Módulo Canal de denúncia (100% ANÔNIMO).
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- ⚠️ ANONIMATO POR CONSTRUÇÃO — a regra central deste módulo:
--   * A tabela `denuncias` NÃO tem NENHUMA coluna de identidade: sem user_id,
--     sem e-mail, sem IP, sem sessão, sem "criado_por". Só o conteúdo do
--     relato. Não existe JOIN possível que revele quem denunciou, porque o
--     dado simplesmente não é gravado — anonimato arquitetural, não promessa.
--   * `created_at` é DATE (só a data, SEM hora) de propósito: um timestamp
--     preciso permitiria correlacionar a denúncia com logs de acesso e
--     desanonimizar o autor. Nunca troque por timestamptz.
--   * INSERT/UPDATE/DELETE acontecem SÓ pelo backend (service_role), que
--     recebe apenas o conteúdo — nunca a identidade de quem enviou.
--   * O acompanhamento pelo denunciante é feito exclusivamente pelo
--     `protocolo` (código aleatório entregue uma única vez na tela).
-- ============================================================================

-- 1) Sequência do número do protocolo ----------------------------------------
create sequence if not exists public.denuncia_seq;

-- 2) gerar_protocolo() — 'DEN-<ano>-<seq 4 dígitos>-<5 chars aleatórios>' -----
--    Alfabeto sem caracteres ambíguos (sem I, O, 0, 1) para facilitar a
--    anotação manual do código pelo denunciante.
create or replace function public.gerar_protocolo()
returns text
language plpgsql
volatile
as $$
declare
  alfabeto constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  sufixo   text := '';
  i        int;
begin
  for i in 1..5 loop
    sufixo := sufixo || substr(alfabeto, floor(random() * length(alfabeto))::int + 1, 1);
  end loop;
  return 'DEN-' || extract(year from current_date)::int || '-'
      || lpad(nextval('public.denuncia_seq')::text, 4, '0') || '-' || sufixo;
end;
$$;

-- 3) denuncias — relatos anônimos (SEM colunas de identidade) -----------------
create table if not exists public.denuncias (
  id               uuid primary key default gen_random_uuid(),
  protocolo        text not null unique default public.gerar_protocolo(),
  tema             text not null check (tema in (
                     'assedio_moral', 'assedio_sexual', 'discriminacao',
                     'fraude_corrupcao', 'conflito_interesses', 'violacao_codigo',
                     'saude_seguranca', 'vazamento_dados', 'outros'
                   )),
  area             text,            -- área/setor onde ocorreu (opcional, texto livre)
  ocorrencia_texto text,            -- "quando aconteceu" (opcional, texto livre)
  descricao        text not null,
  status           text not null default 'recebida'
                     check (status in ('recebida', 'em_apuracao', 'concluida')),
  resposta         text,            -- devolutiva do RH ao denunciante (via protocolo)
  resposta_data    date,
  created_at       date not null default current_date  -- DATE, sem hora (anti-correlação)
);

alter table public.denuncias enable row level security;

-- SELECT: gestão de denúncias restrita ao RH e CFO.
drop policy if exists denuncias_select on public.denuncias;
create policy denuncias_select
  on public.denuncias for select to authenticated
  using ( public.current_papel() in ('rh', 'cfo') );

-- SEM policy de insert/update/delete (tudo via backend service_role).

-- ============================================================================
-- FIM 0009.
-- ============================================================================
