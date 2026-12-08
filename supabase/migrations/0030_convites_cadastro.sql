-- ============================================================================
-- 0030_convites_cadastro.sql — Convite de autocadastro do prestador.
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- Contexto:
--   Até aqui, quem preenchia a ficha era o RH. Passa a ser o prestador: o RH
--   gera um link, envia, e a pessoa preenche o próprio cadastro. Esta tabela é
--   o que faz o link ser um convite de verdade — nominal, com prazo e de uso
--   único — e não um endereço aberto que cria conta para quem o tiver.
--
-- POR QUE SÓ O HASH DO TOKEN:
--   `token_hash` guarda o sha256 do token; o token cru NUNCA é gravado. Ele
--   existe uma única vez, na resposta do POST que o criou. Um dump desta tabela
--   (ou um vazamento por policy mal escrita) não pode virar um molho de chaves
--   que abre cadastros.
--
-- USO ÚNICO:
--   Garantido no claim atômico feito pelo backend, não por checagem prévia:
--     update ... set usado_em = now()
--      where token_hash = $1 and usado_em is null and revogado_em is null
--        and expira_em > now()
--   O Postgres serializa o row lock, então de dois envios simultâneos o segundo
--   reavalia o predicado depois do commit do primeiro e afeta zero linhas.
--   `select` + `if` + `update` é onde nasceriam duas contas para a mesma pessoa.
--
-- REVOGAR NÃO APAGA:
--   `revogado_em` em vez de DELETE — quem foi convidado e nunca entrou é
--   informação de RH, não lixo.
--
-- RLS: leitura para RH/CFO (a tela de convites pendentes lê direto do Supabase,
-- como o resto do módulo Cadastro). NENHUMA policy de escrita — tudo pelo
-- backend com service_role. E nenhuma policy para `anon`: a rota pública lê com
-- service_role, então o convite não é legível por quem tem só a anon key.
-- ============================================================================

create table if not exists public.convites_cadastro (
  id             uuid primary key default gen_random_uuid(),
  -- sha256 hex do token; o token cru não vive aqui
  token_hash     text not null unique,
  nome           text not null,
  -- decide se o formulário público exige CNPJ (pj) ou CPF (clt), e por
  -- consequência qual documento vira a chave de login da pessoa
  tipo_contrato  text not null default 'pj' check (tipo_contrato in ('pj', 'clt')),
  cargo          text,
  setor          text,
  data_contrato  date,
  expira_em      timestamptz not null,
  usado_em       timestamptz,
  revogado_em    timestamptz,
  -- conta que nasceu deste convite (null enquanto não usado)
  user_id        uuid references auth.users (id) on delete set null,
  criado_por     uuid references auth.users (id),
  created_at     timestamptz not null default now()
);

comment on table public.convites_cadastro is
  'Convite nominal de autocadastro. Uso único, com prazo. Guarda só o sha256 do token — o valor cru aparece uma vez, na criação.';

comment on column public.convites_cadastro.token_hash is
  'sha256 hex do token do link. O token cru NUNCA é gravado.';

-- O claim atômico busca por token_hash; o unique da coluna já serve de índice.
-- Este parcial é para a TELA do RH, que lista os convites em aberto.
create index if not exists convites_cadastro_pendentes
  on public.convites_cadastro (created_at desc)
  where usado_em is null and revogado_em is null;

alter table public.convites_cadastro enable row level security;

drop policy if exists convites_cadastro_select on public.convites_cadastro;
create policy convites_cadastro_select
  on public.convites_cadastro for select to authenticated
  using ( public.current_papel() in ('rh', 'cfo') );

-- SEM policy de insert/update/delete: escrita é service_role, pelo backend.

-- ============================================================================
-- FIM 0030.
-- ============================================================================
