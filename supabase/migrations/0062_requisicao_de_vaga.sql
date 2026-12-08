-- ============================================================================
-- 0062_requisicao_de_vaga.sql — a Requisição de Pessoal do portal antigo.
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- O QUE É:
--   A abertura FORMAL de uma vaga pela liderança, antes de a vaga existir. O
--   gestor descreve o cargo, a movimentação e o business case; a requisição
--   percorre uma cadeia de alçadas; e só na aprovação final é que nasce a linha
--   em `vagas`. É isso que impede vaga fantasma na lista de recrutamento.
--
-- POR QUE NÃO ENTRA EM `solicitacoes_financeiras`:
--   Aquele eixo (0056) tem UM aprovador, prazo de 48h e desfecho de pagamento.
--   Aqui a cadeia tem até quatro etapas e é CONDICIONAL — reposição vai a
--   RH → CEO (ciência); aumento de quadro vai a RH → CFO → CEO; e a exceção
--   salarial insere RH → CFO no meio. O prazo é de 2 dias, e o desfecho não é
--   dinheiro: é uma vaga nascer.
--
--   Forçar os dois no mesmo eixo distorceria ambos, e é o mesmo raciocínio que
--   deixou a importação de comissão fora dele na fase 3.
--
-- A CADEIA, TRANSCRITA DO `renderFlow` DE LÁ:
--   sempre        → gestor abre, RH tria
--   se exceção    → RH valida exceção, CFO aprova a exceção
--   se aumento/nova → CFO dá aval orçamentário (só se não houve exceção), CEO aprova
--   se reposição  → CEO toma ciência
--   sempre        → Sólides / R&S
--
--   O detalhe do "só se não houve exceção" não é economia de linha: sem ele o
--   CFO apareceria duas vezes na mesma cadeia, e cada aparição é uma assinatura
--   a cobrar de alguém.
--
--   A REGRA EM SI NÃO VEM NO SQL. Ela mora em
--   `frontend/src/modules/vagas/requisicao.ts`, onde tem teste — só o frontend
--   tem suíte, e regra de alçada sem teste é a que aprova o que não devia. O
--   banco guarda o ESTADO (em que etapa está), não a derivação.
-- ============================================================================

-- 1) A requisição ----------------------------------------------------------------
create table if not exists public.requisicoes_vaga (
  id                uuid primary key default gen_random_uuid(),

  -- Nº legível, no formato do original ("RP-2026-0042"). É o que o gestor cita
  -- num e-mail ou numa conversa; o uuid não serve para isso.
  numero            text not null unique,

  solicitante_id    uuid not null references auth.users (id),
  created_at        timestamptz not null default now(),

  /* ── 01 Identificação ────────────────────────────────────────────────── */
  -- Área e centro de custo saem do CARGO no Plano de Cargos, e são COPIADOS
  -- para cá: o plano muda com o tempo, e a requisição tem de continuar dizendo
  -- sob qual área ela foi aberta.
  area              text,
  sla_dias          integer check (sla_dias is null or sla_dias in (15, 30)),

  /* ── 02 A vaga ───────────────────────────────────────────────────────── */
  cargo             text not null,
  faixa_min         numeric(12,2),
  faixa_max         numeric(12,2),
  tipo_movimentacao text not null
                    check (tipo_movimentacao in ('reposicao', 'aumento', 'nova')),
  substituido       text,
  data_desligamento date,
  posicoes          integer not null default 1 check (posicoes > 0),
  data_inicio       date,
  regime            text,
  modelo_trabalho   text,

  /* ── 03 Perfil ───────────────────────────────────────────────────────── */
  disc              text check (disc is null or disc in ('Executor', 'Comunicador', 'Planejador', 'Analista')),
  requisitos        text,
  responsabilidades text,

  /* ── 04 Business case ────────────────────────────────────────────────── */
  justificativa     text,
  meta              text,
  impacto           text,
  risco             text,

  /* ── 05 Exceção ──────────────────────────────────────────────────────── */
  excecao           boolean not null default false,
  nova_funcao       text,
  salario_pretendido numeric(12,2),
  justificativa_excecao text,

  /* ── Estado ──────────────────────────────────────────────────────────── */
  -- O ciclo do original: Rascunho → Em aprovação → Aprovada → Enviada ao
  -- Sólides. `reprovada` não está na régua de lá (ela só mostra o caminho
  -- feliz), mas existe: recusar é um desfecho, e sem ele a requisição negada
  -- ficaria "em aprovação" para sempre.
  status            text not null default 'rascunho'
                    check (status in ('rascunho', 'em_aprovacao', 'aprovada', 'reprovada')),

  -- Em que alçada ela está agora. NULL enquanto rascunho.
  etapa_atual       text check (etapa_atual is null or etapa_atual in ('rh', 'cfo', 'ceo')),

  -- O relógio dos 2 dias da fila, carimbado ao ENVIAR (não ao criar): rascunho
  -- parado não consome prazo de ninguém.
  enviada_em        timestamptz,
  decidida_em       timestamptz,
  decidida_por      uuid references auth.users (id),
  justificativa_decisao text,

  -- A vaga que esta requisição gerou. Só na aprovação final — é o "a vaga só
  -- nasce na aprovação final" do original, agora verificável.
  vaga_id           uuid references public.vagas (id) on delete set null,

  -- Enviada precisa de justificativa e de tipo; rascunho pode estar pela metade.
  constraint requisicao_enviada_tem_justificativa
    check (status = 'rascunho' or justificativa is not null),
  -- Exceção exige o que a exceção pede.
  constraint requisicao_excecao_completa
    check (
      not excecao
      or status = 'rascunho'
      or (salario_pretendido is not null and justificativa_excecao is not null)
    )
);

alter table public.requisicoes_vaga enable row level security;

comment on table public.requisicoes_vaga is
  'Requisição de Pessoal: a abertura formal de vaga pela liderança, antes de a vaga existir. A cadeia de alçadas é derivada no frontend (requisicao.ts, testada); aqui fica o ESTADO.';

-- 2) Quem lê -------------------------------------------------------------------
-- O solicitante vê as dele; quem assina vê todas. O líder NÃO vê requisição de
-- outro gestor: ela traz salário pretendido e business case, que são a
-- negociação de outra área.
drop policy if exists requisicoes_vaga_select on public.requisicoes_vaga;
create policy requisicoes_vaga_select
  on public.requisicoes_vaga for select to authenticated
  using (
    solicitante_id = auth.uid()
    or public.current_papel() in ('rh', 'cfo')
    or public.current_funcao() = 'aprovador_financeiro'
  );

-- 3) A trilha --------------------------------------------------------------------
-- Append-only e imutável, no padrão de `solicitacoes_eventos` (0056) e de
-- `aceites_conduta` (0020): revoke + trigger, e a camada 2 vale até para o
-- service_role, que é quem escreve.
create table if not exists public.requisicao_eventos (
  id             uuid primary key default gen_random_uuid(),
  requisicao_id  uuid not null references public.requisicoes_vaga (id) on delete cascade,
  autor_id       uuid not null references auth.users (id),
  acao           text not null
                 check (acao in ('criada', 'enviada', 'aprovada', 'reprovada', 'vaga_criada')),
  etapa          text,
  status_anterior text,
  status_novo    text,
  observacao     text,
  created_at     timestamptz not null default now()
);

alter table public.requisicao_eventos enable row level security;

drop policy if exists requisicao_eventos_select on public.requisicao_eventos;
create policy requisicao_eventos_select
  on public.requisicao_eventos for select to authenticated
  using (
    exists (
      select 1 from public.requisicoes_vaga r
       where r.id = requisicao_eventos.requisicao_id
    )
  );

revoke insert, update, delete on public.requisicao_eventos from authenticated;

drop trigger if exists requisicao_eventos_imutavel on public.requisicao_eventos;
create trigger requisicao_eventos_imutavel
  before update or delete on public.requisicao_eventos
  for each row execute function public.impede_alteracao();

-- 4) Índices ---------------------------------------------------------------------
-- A fila pergunta "o que está esperando decisão, e há quanto tempo?".
create index if not exists requisicoes_fila_idx
  on public.requisicoes_vaga (etapa_atual, enviada_em)
  where status = 'em_aprovacao';

create index if not exists requisicoes_solicitante_idx
  on public.requisicoes_vaga (solicitante_id, created_at desc);

create index if not exists requisicao_eventos_trilha_idx
  on public.requisicao_eventos (requisicao_id, created_at);

-- 5) O que esta migration NÃO faz ---------------------------------------------------
-- * NÃO cria policy de escrita: tudo pelo backend com service_role, atrás de
--   requireAuth + requireRole, como no resto do portal.
-- * NÃO deriva a cadeia de alçadas — isso é do frontend, que tem teste.
-- * NÃO integra com o Sólides. O original mostra "Porta de entrada · Sólides"
--   e "Enviada ao Sólides" como etapa do ciclo, mas o envio de verdade não
--   existe lá: é rótulo. Fica igual aqui, e o dia que houver integração ela
--   entra com nome próprio em vez de escondida numa aprovação.

-- ============================================================================
-- FIM 0062.
-- ============================================================================
