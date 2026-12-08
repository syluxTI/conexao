create or replace function public.usuario_por_email(p_email text)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  with alvo as (select lower(btrim(p_email)) as email)
  select c.id
  from (
    select u.id, 0 as ordem, u.created_at
    from auth.users u
    join public.profiles p on p.id = u.id
    cross join alvo a
    where lower(btrim(u.email)) = a.email
    union all
    select f.user_id as id, 1 as ordem, u.created_at
    from public.fichas f
    join public.profiles p on p.id = f.user_id
    join auth.users u on u.id = f.user_id
    cross join alvo a
    where lower(btrim(f.email_pessoal)) = a.email
  ) c
  order by c.ordem, c.created_at
  limit 1
$$;

comment on function public.usuario_por_email(text) is
  'Devolve o id do colaborador cujo e-mail de login (auth.users.email) ou e-mail pessoal da ficha (fichas.email_pessoal) é p_email, ou NULL. O de login vence quando os dois casam. Os dois vivem fora do alcance da anon key; esta função existe para a rota pública /api/public/testes/:teste/respostas descobrir se quem respondeu já tem conta no portal. Execução só pelo backend (service_role).';

revoke all on function public.usuario_por_email(text) from public;
revoke all on function public.usuario_por_email(text) from anon;
revoke all on function public.usuario_por_email(text) from authenticated;
grant execute on function public.usuario_por_email(text) to service_role;

insert into public.teste_resultados
  (user_id, teste, respostas, resultado, origem, created_at, updated_at)
select distinct on (d.user_id, r.teste)
       d.user_id,
       r.teste,
       r.respostas,
       r.resultado,
       'autorrespondido',
       r.created_at,
       r.created_at
from public.teste_respostas_publicas r
cross join lateral (select public.usuario_por_email(r.email) as user_id) d
where d.user_id is not null
order by d.user_id, r.teste, r.created_at desc
on conflict (user_id, teste) do nothing;
