-- 0138 — Desconsiderar o desconto de um adiantamento na folha
--
-- O RH pode tirar um adiantamento da conta da folha (e da rescisão) sem apagar
-- o adiantamento: o dinheiro saiu, o registro fica, e o desconto deixa de ser
-- cobrado. A decisão exige justificativa e guarda quem e quando.
--
-- Tabela à parte, e não colunas em `adiantamentos`: aquela tabela tem as
-- etapas de aprovação, os carimbos e as constraints de cada uma, e desconsiderar
-- o desconto não é uma etapa do pedido — é uma decisão da folha sobre ele.
-- Voltar a descontar é apagar a linha.
--
-- Uma linha por adiantamento (e não por competência): o adiantamento desconta
-- numa competência só, a de `competencia_desconto`.
--
-- Idempotente: pode rodar de novo, inclusive colado no SQL Editor.

create table if not exists public.adiantamento_desconsiderados (
  adiantamento_id    uuid primary key references public.adiantamentos (id) on delete cascade,
  justificativa      text not null check (length(btrim(justificativa)) > 0),
  desconsiderado_por uuid references auth.users (id) on delete set null,
  desconsiderado_em  timestamptz not null default now()
);

comment on table public.adiantamento_desconsiderados is
  'Adiantamentos cujo desconto o RH desconsiderou na folha (0138). Sem linha = desconta normalmente.';

-- RLS ligado e SEM policy: só o servidor (service_role) lê e escreve. A tela
-- recebe a informação dentro da folha, que já passa pelo controle de acesso.
alter table public.adiantamento_desconsiderados enable row level security;
