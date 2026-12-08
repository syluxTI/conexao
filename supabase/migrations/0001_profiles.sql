-- ============================================================================
-- 0001_profiles.sql — Fundação de identidade e papéis (RBAC)
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- É o mínimo para o login do app funcionar. Idempotente (pode rodar de novo).
-- Contrato: frontend e backend leem profiles(id, nome, papel, setor).
-- ============================================================================

-- 1) Tabela de perfis (1:1 com auth.users) -----------------------------------
create table if not exists public.profiles (
  id     uuid primary key references auth.users (id) on delete cascade,
  nome   text,
  papel  text not null default 'colaborador'
         check (papel in ('colaborador','lider','rh','cfo')),
  setor  text,
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

-- 2) Trigger: cria o profile automaticamente quando um usuário nasce no Auth --
--    SECURITY DEFINER => roda como dono e ignora RLS na inserção inicial.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, nome)
  values (new.id, coalesce(new.raw_user_meta_data->>'nome', new.email))
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 3) Helper de papel — evita RECURSÃO de RLS ---------------------------------
--    Uma policy em profiles que precise saber "sou RH?" NÃO pode consultar
--    profiles diretamente (loop infinito). Esta função SECURITY DEFINER lê o
--    papel ignorando RLS, então pode ser usada dentro das próprias policies.
create or replace function public.current_papel()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select papel from public.profiles where id = auth.uid();
$$;

-- 4) Políticas RLS de profiles -----------------------------------------------
--    SELECT: cada um lê a PRÓPRIA linha; RH lê todas.
drop policy if exists profiles_select_own on public.profiles;
create policy profiles_select_own
  on public.profiles for select to authenticated
  using ( id = auth.uid() or public.current_papel() = 'rh' );

--    UPDATE: cada um edita apenas a própria linha...
drop policy if exists profiles_update_own on public.profiles;
create policy profiles_update_own
  on public.profiles for update to authenticated
  using ( id = auth.uid() )
  with check ( id = auth.uid() );

-- 5) Blindagem de papel/setor no nível de PRIVILÉGIO de coluna ----------------
--    Mesmo com a policy de UPDATE acima, o usuário NÃO pode mexer em papel/setor
--    porque só recebe privilégio de update na coluna 'nome'. papel/setor só mudam
--    via SQL Editor (dono) ou service_role (backend). Isto cumpre o §2 do doc.
revoke update on public.profiles from authenticated;
grant  update (nome) on public.profiles to authenticated;

-- INSERT/DELETE ficam SEM policy => negados para o usuário final.
-- (o INSERT inicial é feito pelo trigger; a gestão de papel é administrativa)

-- ============================================================================
-- FIM 0001. Próximo: crie um usuário (Auth → Users) e promova-o a RH com:
--   update public.profiles set papel = 'rh', setor = 'Diretoria'
--   where id = (select id from auth.users where email = 'voce@brl.com');
-- ============================================================================
