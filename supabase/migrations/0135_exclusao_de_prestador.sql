create or replace function public.excluir_prestador(
  p_user_id uuid,
  p_simular boolean default false
) returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_protegido  boolean;
  v_nome       text;
  v_alvos      jsonb;
  v_tabela     text;
  v_item       jsonb;
  v_pendentes  jsonb;
  v_proximos   jsonb;
  v_resumo     jsonb := '[]'::jsonb;
  v_total      bigint := 0;
  v_linhas     bigint;
begin
  select nome, coalesce(protegido, false)
    into v_nome, v_protegido
    from public.profiles
   where id = p_user_id;

  if not found then
    raise exception 'Prestador não encontrado.';
  end if;

  if v_protegido then
    raise exception 'A conta de administração do portal não pode ser excluída (ver 0074).';
  end if;

  select coalesce(
           jsonb_agg(
             jsonb_build_object('tabela', tabela, 'coluna', coluna, 'apagar', apagar)
             order by apagar, tabela, coluna
           ),
           '[]'::jsonb
         )
    into v_alvos
    from (
      select c.relname as tabela,
             a.attname as coluna,
             (a.attnotnull or a.attname = 'user_id') as apagar
        from pg_constraint con
        join pg_class c on c.oid = con.conrelid
        join pg_namespace n on n.oid = c.relnamespace
        cross join lateral unnest(con.conkey) as k(attnum)
        join pg_attribute a on a.attrelid = con.conrelid and a.attnum = k.attnum
       where con.contype = 'f'
         and cardinality(con.conkey) = 1
         and con.confrelid in ('auth.users'::regclass, 'public.profiles'::regclass)
         and n.nspname = 'public'
         and c.relkind = 'r'
         and not (c.relname = 'profiles' and a.attname = 'id')
       group by c.relname, a.attname, a.attnotnull
    ) alvos;

  if p_simular then
    for v_item in select value from jsonb_array_elements(v_alvos) loop
      execute format('select count(*) from public.%I where %I = $1',
                     v_item->>'tabela', v_item->>'coluna')
         into v_linhas
        using p_user_id;
      if v_linhas > 0 then
        v_total := v_total + v_linhas;
        v_resumo := v_resumo || jsonb_build_object(
          'tabela', v_item->>'tabela',
          'coluna', v_item->>'coluna',
          'acao', case when (v_item->>'apagar')::boolean then 'apagar' else 'desvincular' end,
          'linhas', v_linhas
        );
      end if;
    end loop;

    return jsonb_build_object(
      'simulado', true,
      'user_id', p_user_id,
      'nome', v_nome,
      'total', v_total + 1,
      'itens', v_resumo || jsonb_build_object(
        'tabela', 'profiles', 'coluna', 'id', 'acao', 'apagar', 'linhas', 1
      )
    );
  end if;

  for v_tabela in
    select distinct t.tabela
      from (
        select value->>'tabela' as tabela from jsonb_array_elements(v_alvos)
        union all
        select 'profiles'
      ) t
      join pg_class c on c.relname = t.tabela and c.relnamespace = 'public'::regnamespace
     where exists (
       select 1 from pg_trigger g where g.tgrelid = c.oid and not g.tgisinternal
     )
     order by 1
  loop
    execute format('alter table public.%I disable trigger user', v_tabela);
  end loop;

  for v_item in
    select value from jsonb_array_elements(v_alvos)
     where not (value->>'apagar')::boolean
  loop
    execute format('update public.%I set %I = null where %I = $1',
                   v_item->>'tabela', v_item->>'coluna', v_item->>'coluna')
      using p_user_id;
    get diagnostics v_linhas = row_count;
    if v_linhas > 0 then
      v_total := v_total + v_linhas;
      v_resumo := v_resumo || jsonb_build_object(
        'tabela', v_item->>'tabela', 'coluna', v_item->>'coluna',
        'acao', 'desvincular', 'linhas', v_linhas
      );
    end if;
  end loop;

  select coalesce(jsonb_agg(value), '[]'::jsonb)
    into v_pendentes
    from jsonb_array_elements(v_alvos)
   where (value->>'apagar')::boolean;

  for v_passada in 1..8 loop
    v_proximos := '[]'::jsonb;

    for v_item in select value from jsonb_array_elements(v_pendentes) loop
      begin
        execute format('delete from public.%I where %I = $1',
                       v_item->>'tabela', v_item->>'coluna')
          using p_user_id;
        get diagnostics v_linhas = row_count;
        if v_linhas > 0 then
          v_total := v_total + v_linhas;
          v_resumo := v_resumo || jsonb_build_object(
            'tabela', v_item->>'tabela', 'coluna', v_item->>'coluna',
            'acao', 'apagar', 'linhas', v_linhas
          );
        end if;
      exception when foreign_key_violation then
        v_proximos := v_proximos || jsonb_build_array(v_item);
      end;
    end loop;

    if jsonb_array_length(v_proximos) = 0 then
      v_pendentes := v_proximos;
      exit;
    end if;

    if v_proximos = v_pendentes then
      raise exception 'Vínculos que não saem em nenhuma ordem: %', v_proximos::text;
    end if;

    v_pendentes := v_proximos;
  end loop;

  if jsonb_array_length(v_pendentes) > 0 then
    raise exception 'Vínculos pendentes depois de 8 passadas: %', v_pendentes::text;
  end if;

  delete from public.profiles where id = p_user_id;
  get diagnostics v_linhas = row_count;
  v_total := v_total + v_linhas;
  v_resumo := v_resumo || jsonb_build_object(
    'tabela', 'profiles', 'coluna', 'id', 'acao', 'apagar', 'linhas', v_linhas
  );

  for v_tabela in
    select distinct t.tabela
      from (
        select value->>'tabela' as tabela from jsonb_array_elements(v_alvos)
        union all
        select 'profiles'
      ) t
      join pg_class c on c.relname = t.tabela and c.relnamespace = 'public'::regnamespace
     where exists (
       select 1 from pg_trigger g where g.tgrelid = c.oid and not g.tgisinternal
     )
     order by 1
  loop
    execute format('alter table public.%I enable trigger user', v_tabela);
  end loop;

  return jsonb_build_object(
    'simulado', false,
    'user_id', p_user_id,
    'nome', v_nome,
    'total', v_total,
    'itens', v_resumo
  );
end
$$;

comment on function public.excluir_prestador(uuid, boolean) is
  'Apaga uma pessoa e todos os vínculos dela: desvincula (set null) as colunas que aceitam nulo, apaga as linhas das colunas NOT NULL e por fim o profile. p_simular => true só conta, sem escrever. NÃO apaga a conta no Auth nem os arquivos do Storage — isso é do backend, logo depois. Só service_role executa (0135).';

revoke all on function public.excluir_prestador(uuid, boolean) from public;
revoke all on function public.excluir_prestador(uuid, boolean) from anon;
revoke all on function public.excluir_prestador(uuid, boolean) from authenticated;
grant execute on function public.excluir_prestador(uuid, boolean) to service_role;
