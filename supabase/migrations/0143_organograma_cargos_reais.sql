update public.profiles
   set cargo = 'Conta de sistema'
 where id = '72f850ee-aebc-4d3c-bf0e-6f03a5078653'
   and cargo = 'CEO';

update public.profiles
   set cargo = 'CTO'
 where id = '09cb6633-01d6-4d51-acb7-1f9174f92a51'
   and cargo = 'CFO';

do $$
declare
  v_admin    text;
  v_anderson text;
begin
  select cargo into v_admin
    from public.profiles
   where id = '72f850ee-aebc-4d3c-bf0e-6f03a5078653';

  select cargo into v_anderson
    from public.profiles
   where id = '09cb6633-01d6-4d51-acb7-1f9174f92a51';

  if v_admin is null then
    raise warning 'organograma 0143: perfil da conta de sistema não encontrado.';
  else
    raise notice 'organograma 0143: conta de sistema com cargo "%".', v_admin;
  end if;

  if v_anderson is null then
    raise warning 'organograma 0143: perfil do Anderson não encontrado.';
  else
    raise notice 'organograma 0143: Anderson com cargo "%".', v_anderson;
  end if;
end $$;
