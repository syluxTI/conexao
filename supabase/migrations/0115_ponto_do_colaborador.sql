-- ============================================================================
-- 0115_ponto_do_colaborador.sql — o colaborador CLT bate o próprio ponto, pede
-- ajuste e lê o próprio espelho.
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- ANTES (0016): o ponto era do RH. Ele lançava as quatro marcações do dia
-- (entrada, saída para o intervalo, retorno, saída) em `ponto_registros`, e só
-- RH e C-Level liam. Quem era promovido a CLT não via nada.
--
-- AGORA o próprio CLT (fichas.tipo_contrato = 'clt') marca pelo portal, em
-- "Meu ponto", quantas vezes precisar no dia: as marcações se alternam entre
-- entrada e saída, e o trabalhado é a soma dos pares. O horário é o do
-- SERVIDOR (fuso de São Paulo) — nunca o do aparelho.
--
-- TRÊS TABELAS, TRÊS PAPÉIS:
--   ponto_batidas    (nova) — cada marcação, como aconteceu. SÓ INSERÇÃO: o
--                    trigger recusa UPDATE e DELETE até para o service_role. É
--                    o registro original, o que mais se aproxima do "registro
--                    inalterável" que a Portaria 671/2021 pede.
--   ponto_ajustes    (nova) — o pedido de correção: incluir marcações que
--                    faltaram e DESCONSIDERAR batidas erradas, com
--                    justificativa. O RH aprova ou recusa. Aprovar não muda a
--                    batida original: as inclusões entram em `ponto_batidas`
--                    com origem 'ajuste', e as desconsideradas continuam lá,
--                    só deixam de contar. Decidido, o pedido não muda mais.
--   ponto_registros  (0016) — a folha de quatro colunas, agora SÓ LEITURA do
--                    passado: vale para o dia que não tem batida nenhuma (o que
--                    o RH lançou antes desta migration).
--
-- QUEM LÊ: o próprio colaborador e o RH/C-Level. Escrita só pelo backend
-- (service_role). A aprovação é a função `ponto_aprovar_ajuste`, numa
-- transação só: ou entram as inclusões E o pedido vira aprovado, ou nada.
--
-- E O RH IRRESTRITO (0112)? O laço dela concede escrita ao RH nas tabelas que
-- existem quando ELA roda, e roda antes desta: `ponto_batidas` e
-- `ponto_ajustes` ficam sem escrita direta para todos, RH incluído. O RH tem
-- tudo pelo backend (`rhIrrestrito` nos services); o que fica fechado é
-- inserir batida pela anon key, que forjaria o registro original.
--
-- ORDEM DE DEPLOY: o job de funções depende deste (deploy-supabase.yml).
-- Função nova sobre banco velho: as tabelas não existem e o ponto dá 500.
-- ============================================================================

-- 1) ponto_ajustes — o pedido de correção ----------------------------------
create table if not exists public.ponto_ajustes (
  id              uuid primary key default gen_random_uuid(),
  -- De quem é o ponto.
  user_id         uuid not null references auth.users (id),
  data            date not null,
  -- Marcações a INCLUIR, no horário de São Paulo.
  incluir         time[] not null default '{}',
  -- Batidas (ponto_batidas.id) a DESCONSIDERAR. Elas não somem: só deixam de
  -- contar no espelho.
  desconsiderar   uuid[] not null default '{}',
  justificativa   text not null check (char_length(btrim(justificativa)) between 3 and 1000),
  status          text not null default 'pendente'
                  check (status in ('pendente', 'aprovado', 'recusado', 'cancelado')),
  -- O próprio colaborador, ou o RH quando ele lança direto.
  solicitado_por  uuid not null references auth.users (id),
  -- A resposta do RH (obrigatória na recusa, conferida pelo backend).
  resposta        text check (resposta is null or char_length(resposta) <= 1000),
  decidido_por    uuid references auth.users (id),
  decidido_em     timestamptz,
  created_at      timestamptz not null default now(),

  constraint ponto_ajustes_muda_algo
    check (cardinality(incluir) + cardinality(desconsiderar) > 0),
  constraint ponto_ajustes_decisao_completa
    check ((status in ('aprovado', 'recusado')) = (decidido_por is not null and decidido_em is not null))
);

comment on table public.ponto_ajustes is
  'Pedidos de ajuste do ponto (0115): incluir marcações e desconsiderar batidas, com justificativa. O RH decide; decidido, o pedido não muda mais.';

-- Um pedido pendente por pessoa × dia: dois em aberto para o mesmo dia
-- obrigariam o RH a adivinhar qual vale.
create unique index if not exists ponto_ajustes_um_pendente_por_dia
  on public.ponto_ajustes (user_id, data) where status = 'pendente';

create index if not exists ponto_ajustes_pessoa_dia_idx
  on public.ponto_ajustes (user_id, data);

create index if not exists ponto_ajustes_status_idx
  on public.ponto_ajustes (status, created_at);

alter table public.ponto_ajustes enable row level security;

drop policy if exists ponto_ajustes_select on public.ponto_ajustes;
create policy ponto_ajustes_select
  on public.ponto_ajustes for select to authenticated
  using (user_id = auth.uid() or public.current_papel() in ('rh', 'cfo'));

revoke insert, update, delete on public.ponto_ajustes from authenticated;

/*
 * Só a DECISÃO muda, e só enquanto o pedido está pendente. O que foi pedido
 * (dia, inclusões, desconsiderações, justificativa) fica como foi escrito, e o
 * pedido decidido não volta atrás — nem pelo service_role. Apagar, nunca.
 */
create or replace function public.ponto_ajuste_so_decide()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Pedido de ajuste de ponto não se apaga.';
  end if;
  if old.status <> 'pendente' then
    raise exception 'Pedido de ajuste de ponto já decidido não muda.';
  end if;
  if (new.user_id, new.data, new.incluir, new.desconsiderar, new.justificativa,
      new.solicitado_por, new.created_at)
     is distinct from
     (old.user_id, old.data, old.incluir, old.desconsiderar, old.justificativa,
      old.solicitado_por, old.created_at) then
    raise exception 'Só a decisão de um pedido de ajuste de ponto muda.';
  end if;
  return new;
end;
$$;

drop trigger if exists ponto_ajustes_so_decide on public.ponto_ajustes;
create trigger ponto_ajustes_so_decide
  before update or delete on public.ponto_ajustes
  for each row execute function public.ponto_ajuste_so_decide();

-- 2) ponto_batidas — cada marcação, como aconteceu --------------------------
create table if not exists public.ponto_batidas (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id),
  -- O dia da marcação no fuso de São Paulo.
  data        date not null,
  -- O instante da marcação: o relógio do banco na batida, ou o horário
  -- aprovado num ajuste.
  marcado_em  timestamptz not null default now(),
  -- 'registro' = o colaborador bateu; 'ajuste' = entrou por pedido aprovado.
  origem      text not null default 'registro' check (origem in ('registro', 'ajuste')),
  ajuste_id   uuid references public.ponto_ajustes (id),
  -- Quando a linha foi gravada — numa inclusão por ajuste, difere de marcado_em.
  criado_em   timestamptz not null default now(),

  constraint ponto_batidas_origem_coerente check ((origem = 'ajuste') = (ajuste_id is not null))
);

comment on table public.ponto_batidas is
  'Cada marcação de ponto (0115), como aconteceu. Só inserção: UPDATE e DELETE são recusados até para o service_role. Ajuste aprovado INCLUI linhas (origem ajuste) e desconsidera outras por ponto_ajustes, sem tocar nas originais.';

alter table public.ponto_batidas enable row level security;

drop policy if exists ponto_batidas_select on public.ponto_batidas;
create policy ponto_batidas_select
  on public.ponto_batidas for select to authenticated
  using (user_id = auth.uid() or public.current_papel() in ('rh', 'cfo'));

revoke insert, update, delete on public.ponto_batidas from authenticated;

-- Imutável: a mesma função genérica dos aceites do código de conduta (0020).
drop trigger if exists ponto_batidas_imutavel on public.ponto_batidas;
create trigger ponto_batidas_imutavel
  before update or delete on public.ponto_batidas
  for each row execute function public.impede_alteracao();

-- A pergunta do espelho: "as batidas desta pessoa nestes dias, na ordem".
create index if not exists ponto_batidas_pessoa_dia_idx
  on public.ponto_batidas (user_id, data, marcado_em);

-- 3) A aprovação, numa transação só -----------------------------------------
/*
 * Trava o pedido, confere que ainda está pendente e que toda batida a
 * desconsiderar é desta pessoa neste dia, inclui as marcações novas (o horário
 * pedido, lido como hora de São Paulo) e marca o pedido aprovado. Se qualquer
 * passo falhar, nada fica gravado — e uma batida, uma vez inserida, não sai
 * mais, então essa garantia não podia ficar a cargo do backend.
 *
 * Os erros saem com um código na mensagem, que o backend traduz em 404/409.
 */
create or replace function public.ponto_aprovar_ajuste(
  p_ajuste uuid,
  p_decidido_por uuid,
  p_resposta text
)
returns public.ponto_ajustes
language plpgsql
security definer
set search_path = public
as $$
declare
  a public.ponto_ajustes;
begin
  select * into a from public.ponto_ajustes where id = p_ajuste for update;
  if not found then
    raise exception 'ajuste_inexistente';
  end if;
  if a.status <> 'pendente' then
    raise exception 'ajuste_ja_decidido';
  end if;
  if exists (
    select 1
      from unnest(a.desconsiderar) as d(id)
     where not exists (
       select 1 from public.ponto_batidas b
        where b.id = d.id and b.user_id = a.user_id and b.data = a.data
     )
  ) then
    raise exception 'desconsiderar_invalido';
  end if;

  insert into public.ponto_batidas (user_id, data, marcado_em, origem, ajuste_id)
  select a.user_id, a.data, (a.data + h) at time zone 'America/Sao_Paulo', 'ajuste', a.id
    from unnest(a.incluir) as h;

  update public.ponto_ajustes
     set status       = 'aprovado',
         resposta     = nullif(btrim(coalesce(p_resposta, '')), ''),
         decidido_por = p_decidido_por,
         decidido_em  = now()
   where id = a.id
  returning * into a;

  return a;
end;
$$;

revoke execute on function public.ponto_aprovar_ajuste(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.ponto_aprovar_ajuste(uuid, uuid, text) to service_role;

-- ============================================================================
-- FIM 0115.
-- ============================================================================
