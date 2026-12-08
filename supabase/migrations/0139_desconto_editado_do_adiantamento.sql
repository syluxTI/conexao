-- 0139 — Editar o valor descontado de um adiantamento na folha
--
-- A 0138 deixou o RH desconsiderar o desconto. Esta acrescenta a outra
-- decisão sobre a mesma linha: descontar um VALOR DIFERENTE do adiantamento
-- (parcela, acordo, correção). A linha de `adiantamento_desconsiderados`
-- passa a ser "a decisão da folha sobre o desconto":
--
--   valor_desconto null  → desconsiderado (desconta zero)       — o que já era
--   valor_desconto > 0   → desconta este valor, e não o do adiantamento
--   sem linha            → desconta o valor do adiantamento      — o padrão
--
-- O adiantamento em si não muda: o dinheiro que saiu é o que saiu.
-- O teto (não descontar mais do que foi adiantado) é conferido pelo servidor,
-- que conhece o valor do adiantamento; aqui fica só o piso.
--
-- Idempotente: pode rodar de novo, inclusive colado no SQL Editor.

alter table public.adiantamento_desconsiderados
  add column if not exists valor_desconto numeric(12, 2);

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'adiantamento_desconsiderados_valor_desconto_positivo'
  ) then
    alter table public.adiantamento_desconsiderados
      add constraint adiantamento_desconsiderados_valor_desconto_positivo
      check (valor_desconto is null or valor_desconto > 0);
  end if;
end $$;

comment on column public.adiantamento_desconsiderados.valor_desconto is
  'Valor descontado no lugar do do adiantamento (0139). Null = desconsiderado (desconta zero).';
