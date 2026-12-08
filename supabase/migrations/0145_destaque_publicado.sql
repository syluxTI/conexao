alter table public.destaques
  add column if not exists publicado_em timestamptz;

alter table public.destaques
  add column if not exists publicado_por uuid references auth.users (id);

comment on column public.destaques.publicado_em is
  'Quando o RH publicou este destaque no mural de Início. NULO é o estado normal de uma indicação: ela é da gestão e só dela (ver a policy destaques_select, da 0006). Preencher é um ato deliberado do RH, que leva o reconhecimento para o mural de Início de todo mundo — a função destaques_do_mes() só devolve linhas publicadas.';

comment on column public.destaques.publicado_por is
  'Quem publicou. A escrita é exclusiva do backend com service_role, atrás de requireRole(''rh''): publicar é uma decisão de divulgação e tem dono registrado, como toda escrita deste módulo.';

create index if not exists destaques_publicados_idx
  on public.destaques (competencia desc) where publicado_em is not null;

create or replace function public.destaques_do_mes(referencia date default current_date)
returns table (
  user_id       uuid,
  nome          text,
  cargo         text,
  setor         text,
  categoria     text,
  justificativa text,
  tem_foto      boolean
)
language sql
security definer
set search_path = public
stable
as $$
  select
    d.user_id,
    p.nome,
    p.cargo,
    p.setor,
    d.categoria,
    d.justificativa,
    (f.foto_path is not null)
  from public.destaques d
  join public.profiles p on p.id = d.user_id
  left join public.fichas f on f.user_id = d.user_id
  where d.publicado_em is not null
    and d.competencia = date_trunc('month', referencia)::date
    and not exists (
      select 1 from public.desligamentos x where x.user_id = d.user_id
    )
  order by p.nome
$$;

comment on function public.destaques_do_mes(date) is
  'Quadro de destaques do Início: as indicações PUBLICADAS do mês da referência, para TODA a empresa. Devolve nome, cargo, setor, categoria e justificativa, e um booleano de foto — nunca o caminho da foto, que é assinado pelo backend, que confere o alvo. O parâmetro referencia existe para o teste poder perguntar por outro mês e para a tela mandar a data do fuso do usuário. Quem tem linha em desligamentos fica fora, a mesma régua do mural_do_mes (0068) e do organograma. Escopo deliberadamente mais amplo que a policy destaques_select (0006), que continua restrita à gestão: é esta função, e não a policy, que abre o que o RH decidiu divulgar.';

revoke execute on function public.destaques_do_mes(date) from public, anon;
grant  execute on function public.destaques_do_mes(date) to authenticated;
