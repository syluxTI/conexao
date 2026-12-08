do $$
declare
  v_user          uuid;
  v_quantos       int;
  v_rh            uuid;
  v_nome_rh       text;
  v_jornada       int;
  v_saida         text;
  v_dia           date;
  v_desejadas     text[];
  v_existentes    text[];
  v_incluir       text[];
  v_desconsiderar uuid[];
  v_ajuste        uuid;
begin
  select count(*), (array_agg(p.id order by p.created_at, p.id))[1]
    into v_quantos, v_user
    from public.profiles p
   where translate(lower(btrim(p.nome)), 'áàâãäéèêëíìîïóòôõöúùûüçñ', 'aaaaaeeeeiiiiooooouuuucn')
         = 'aurilia pereira da silva';

  if v_quantos = 0 then
    raise warning 'ponto 0141: nenhum perfil chamado "Aurilia Pereira da Silva". Nada lançado.';
    return;
  end if;

  if v_quantos > 1 then
    raise warning 'ponto 0141: % perfis com esse nome; lancei no %.', v_quantos, v_user;
  end if;

  select p.id, p.nome
    into v_rh, v_nome_rh
    from public.profiles p
   where p.papel = 'rh'
   order by p.protegido desc, p.created_at, p.id
   limit 1;

  if v_rh is null then
    raise warning 'ponto 0141: nenhum perfil com papel rh para assinar o lançamento. Nada lançado.';
    return;
  end if;

  if not exists (
    select 1 from public.fichas f where f.user_id = v_user and f.tipo_contrato = 'clt'
  ) then
    raise warning 'ponto 0141: a ficha dela não está em tipo_contrato = clt. As marcações entram, mas a tela de ponto só abre o espelho de CLT.';
  end if;

  select round(c.horas_semana * 60.0 / greatest(cardinality(c.dias_trabalho), 1))
    into v_jornada
    from public.ponto_config c
   where c.user_id = v_user;

  v_jornada := coalesce(v_jornada, round(44 * 60.0 / 5));

  v_saida := to_char(
    timestamp '2026-12-02 13:05'
      + make_interval(mins => v_jornada - (extract(epoch from (time '12:04' - time '08:00')) / 60)::int),
    'HH24:MI'
  );

  raise notice 'ponto 0141: jornada de % min/dia. 02/12 fica ABERTO (sem saída); batida às % fecha o dia em zero. Assinado por %.',
    v_jornada, v_saida, coalesce(v_nome_rh, '(RH sem nome)');

  for v_dia, v_desejadas in
    select t.d, t.h
      from (values
        (date '2026-12-01', array['08:00', '12:10', '13:11', '18:00']),
        (date '2026-12-02', array['08:00', '12:04', '13:05'])
      ) as t(d, h)
     order by t.d
  loop
    if exists (
      select 1
        from public.ponto_ajustes a
       where a.user_id = v_user and a.data = v_dia and a.status = 'pendente'
    ) then
      raise warning 'ponto 0141: % tem pedido de ajuste pendente. Decida no portal e rode esta migration de novo.', v_dia;
      continue;
    end if;

    select coalesce(array_agg(t.id) filter (where not t.manter), '{}'),
           coalesce(array_agg(t.hora) filter (where t.manter), '{}')
      into v_desconsiderar, v_existentes
      from (
        select c.id,
               c.hora,
               c.hora = any (v_desejadas)
                 and row_number() over (partition by c.hora order by c.id) = 1 as manter
          from (
            select b.id,
                   to_char(b.marcado_em at time zone 'America/Sao_Paulo', 'HH24:MI') as hora
              from public.ponto_batidas b
             where b.user_id = v_user
               and b.data = v_dia
               and not exists (
                 select 1
                   from public.ponto_ajustes a
                  where a.user_id = v_user
                    and a.data = v_dia
                    and a.status = 'aprovado'
                    and b.id = any (a.desconsiderar)
               )
          ) c
      ) t;

    select coalesce(array_agg(x.h order by x.h), '{}')
      into v_incluir
      from unnest(v_desejadas) as x(h)
     where x.h <> all (v_existentes);

    if cardinality(v_incluir) + cardinality(v_desconsiderar) = 0 then
      raise notice 'ponto 0141: % já está exatamente como pedido.', v_dia;
      continue;
    end if;

    insert into public.ponto_ajustes
      (user_id, data, incluir, desconsiderar, justificativa, solicitado_por)
    values
      (v_user, v_dia, v_incluir::time[], v_desconsiderar,
       'Lançamento do RH: marcações do dia conferidas com a colaboradora.',
       v_rh)
    returning id into v_ajuste;

    perform public.ponto_aprovar_ajuste(v_ajuste, v_rh, null);

    raise notice 'ponto 0141: % — incluídas %, desconsideradas %.',
      v_dia, v_incluir, cardinality(v_desconsiderar);
  end loop;
end $$;
