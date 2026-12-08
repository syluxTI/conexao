do $$
declare
  v_conta uuid;
  v_rh    uuid;
  n       int;
begin
  select u.id into v_conta
    from auth.users u
   where lower(u.email) = 'khaled.brl.ti@gmail.com';

  if v_conta is null then
    raise notice '0148: conta de TI não existe mais. Nada a fazer.';
    return;
  end if;

  select p.id into v_rh
    from public.profiles p
   where p.papel = 'rh'
     and p.id <> v_conta
     and not exists (select 1 from public.desligamentos d where d.user_id = p.id)
   order by p.protegido desc, p.created_at, p.id
   limit 1;

  if v_rh is null then
    raise exception '0148: nenhum outro perfil de RH ativo para herdar as assinaturas. Nada removido.';
  end if;

  update public.ponto_ajustes
     set solicitado_por = v_rh
   where solicitado_por = v_conta;
  get diagnostics n = row_count;
  raise notice '0148: % ajustes de ponto reatribuídos ao RH %.', n, v_rh;

  update public.ponto_ajustes set decidido_por = null where decidido_por = v_conta;
  update public.solides_importacoes set enviado_por = null where enviado_por = v_conta;
  update public.solides_perfil set importado_por = null where importado_por = v_conta;
  update public.convites_cadastro set criado_por = null where criado_por = v_conta;
  update public.documentos set criado_por = null where criado_por = v_conta;
  update public.documentos_gerados set gerado_por = null where gerado_por = v_conta;

  update public.profiles set protegido = false, fora_da_folha = false where id = v_conta;

  delete from auth.users where id = v_conta;
  get diagnostics n = row_count;
  raise notice '0148: % conta removida do Auth (perfil, ficha e reações saíram em cascata).', n;
end $$;

do $$
declare n int;
begin
  select count(*) into n from auth.users where lower(email) = 'khaled.brl.ti@gmail.com';
  if n > 0 then
    raise exception '0148: a conta de TI ainda existe em auth.users.';
  end if;

  select count(*) into n from public.profiles where protegido;
  raise notice '0148: contas protegidas agora: %.', n;
end $$;
