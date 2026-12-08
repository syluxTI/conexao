create table if not exists public.ponto_feriados (
  data       date primary key,
  nome       text not null check (char_length(btrim(nome)) between 2 and 120),
  created_at timestamptz not null default now()
);

comment on table public.ponto_feriados is
  'Feriados e pontos facultativos que o ponto eletrônico respeita (0140): no dia listado aqui não há jornada esperada, então não há falta nem saldo negativo, e o que a pessoa trabalhar conta inteiro como saldo positivo. Leitura para todo autenticado (é calendário, não dado sensível); escrita só por migration/service_role.';

comment on column public.ponto_feriados.nome is
  'Como o dia aparece no espelho e no espelho impresso. Ex.: "Finados", "Ponto facultativo".';

alter table public.ponto_feriados enable row level security;

drop policy if exists ponto_feriados_select on public.ponto_feriados;
create policy ponto_feriados_select
  on public.ponto_feriados for select to authenticated
  using (true);

revoke insert, update, delete on public.ponto_feriados from authenticated;

insert into public.ponto_feriados (data, nome)
values
  (date '2026-11-02', 'Finados'),
  (date '2026-11-30', 'Feriado')
on conflict (data) do nothing;

do $$
declare n int;
begin
  select count(*) into n from public.ponto_feriados;
  raise notice 'ponto_feriados: % dia(s) cadastrado(s).', n;
end $$;
