-- ============================================================================
-- 0098_lider_da_squad.sql — o líder da squad enxerga o time da squad.
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- O PROBLEMA: o time do líder era só `profiles.gestor_id = líder`. Esse campo é
-- da ficha, não é obrigatório no cadastro e está em branco em boa parte do
-- quadro — o novato cadastrado sem gestor sumia para o líder em PDI, Feedback,
-- testes e diárias, sem erro e sem log.
--
-- A REGRA NOVA, dita pelo RH: "temos squads com líder definido; este é o
-- líder". O time de alguém passa a ser a UNIÃO de
--     quem tem ele como gestor direto (`gestor_id`), como antes, e
--     os integrantes das squads que ele lidera (`squads.lider_id`):
--       squad COM lista em `squad_integrantes` → as pessoas da lista;
--       squad SEM lista                        → quem é do setor dela (0089).
-- União, e não troca: ninguém perde o que já enxergava.
--
-- `squads.lider` era TEXTO livre digitado pelo RH ("Matheus Santana Ramão
-- Cavalcante"). Texto não serve de credencial — um nome escrito diferente, um
-- homônimo ou um espaço a mais decidiriam quem lê o PDI de quem. Por isso nasce
-- `lider_id`, a PESSOA; o texto fica para exibir e é regravado com o nome dela.
--
-- FOLGAS FICAM DE FORA, de propósito. A 0045 fixou que, nas ausências, quem VÊ
-- é quem DECIDE, e o pedido de quem não tem gestor é decidido pelo RH. Alargar
-- só a leitura criaria líder vendo pedido que não pode decidir. `is_gestor` e a
-- policy de `ausencias` continuam como estavam.
--
-- ORDEM DE DEPLOY: banco novo + telas/funções velhas → tudo continua pelo
-- gestor direto (as telas somam o `meu_time()` ao gestor, e sem ele ficam no
-- gestor). Funções novas + banco velho → o rpc `lidera` falha e a escrita do
-- líder é recusada; por isso o job das funções depende do das migrations.
-- ============================================================================

-- 1) A pessoa que lidera a squad ---------------------------------------------
alter table public.squads
  add column if not exists lider_id uuid references auth.users (id) on delete set null;

comment on column public.squads.lider_id is
  'Quem lidera a squad (0098). É a credencial do time; `lider` (texto) é só o nome para exibir.';

-- Preenche pelo nome que já estava escrito — só quando o nome casa com UMA
-- pessoa ativa, sem diferença de maiúscula ou espaço nas pontas. Homônimo ou
-- grafia diferente fica em branco: o RH escolhe a pessoa na tela da squad.
update public.squads s
   set lider_id = m.pessoa
  from (
    select s2.id as squad_id, min(p.id::text)::uuid as pessoa, count(*) as quantos
      from public.squads s2
      join public.profiles p
        on lower(btrim(p.nome)) = lower(btrim(s2.lider))
     where s2.lider_id is null
       and nullif(btrim(s2.lider), '') is not null
       and not exists (select 1 from public.desligamentos d where d.user_id = p.id)
     group by s2.id
  ) m
 where s.id = m.squad_id
   and m.quantos = 1
   and s.lider_id is null;

-- 2) A regra, num lugar só -----------------------------------------------------
--
--    `lidera(líder, colaborador)`: o backend pergunta aqui antes de deixar o
--    líder escrever, e as policies abaixo perguntam (via `eh_do_meu_time`)
--    antes de deixá-lo ler. Uma regra, e não vinte cópias dela.
--
--    SECURITY DEFINER pelo motivo de sempre (0003/0044): lê `profiles` e é usada
--    DENTRO de policy de `profiles` — sem o definer, entraria em recursão.
--
--    Setor casa sem diferença de maiúscula e espaço, como `mesmoSetor` na tela.
--    Setor nulo não casa com nada: "sem setor" não é o time de ninguém.
create or replace function public.lidera(p_lider uuid, p_colaborador uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select p_lider is not null
     and p_colaborador is not null
     and p_colaborador <> p_lider
     and (
       exists (
         select 1 from public.profiles c
          where c.id = p_colaborador and c.gestor_id = p_lider
       )
       or exists (
         select 1
           from public.squads s
          where s.lider_id = p_lider
            and (
              exists (
                select 1 from public.squad_integrantes i
                 where i.squad_id = s.id and i.user_id = p_colaborador
              )
              or (
                not exists (select 1 from public.squad_integrantes i where i.squad_id = s.id)
                and exists (
                  select 1 from public.profiles c
                   where c.id = p_colaborador
                     and c.setor is not null
                     and lower(btrim(c.setor)) = lower(btrim(s.setor))
                )
              )
            )
       )
     );
$$;

-- Só o backend (service_role) pergunta por dois ids quaisquer. Aberta ao
-- navegador, ela diria quem é gestor de quem — o que a policy de `profiles`
-- esconde.
revoke all on function public.lidera(uuid, uuid) from public, anon, authenticated;
grant execute on function public.lidera(uuid, uuid) to service_role;

-- A mesma pergunta, feita por quem está logado. Líder desligado não lidera
-- ninguém (mesma trava do `is_gestor`).
create or replace function public.eh_do_meu_time(colaborador uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.lidera(auth.uid(), colaborador)
     and not public.esta_desligado(auth.uid());
$$;

revoke all on function public.eh_do_meu_time(uuid) from public, anon;
grant execute on function public.eh_do_meu_time(uuid) to authenticated, service_role;

-- O time de quem está logado, para as telas montarem as listas de pessoas.
create or replace function public.meu_time()
returns table (user_id uuid)
language sql
stable
security definer
set search_path = public
as $$
  select p.id
    from public.profiles p
   where auth.uid() is not null
     and public.lidera(auth.uid(), p.id)
     and not public.esta_desligado(auth.uid());
$$;

revoke all on function public.meu_time() from public, anon;
grant execute on function public.meu_time() to authenticated, service_role;

-- O time de um líder qualquer — para o backend (relatório de metas, 360).
create or replace function public.time_do_lider(p_lider uuid)
returns table (user_id uuid)
language sql
stable
security definer
set search_path = public
as $$
  select p.id from public.profiles p where public.lidera(p_lider, p.id);
$$;

revoke all on function public.time_do_lider(uuid) from public, anon, authenticated;
grant execute on function public.time_do_lider(uuid) to service_role;

-- 3) Quem LÊ: o gestor direto vira "o meu time" -------------------------------
--
--    Cada policy é a de antes com `is_gestor(x)` / `gestor_id = auth.uid()`
--    trocado por `eh_do_meu_time(x)`, que CONTÉM o gestor direto.

drop policy if exists profiles_select_own on public.profiles;
create policy profiles_select_own
  on public.profiles for select to authenticated
  using (
    id = auth.uid()
    or public.current_papel() in ('rh', 'cfo')
    or public.eh_do_meu_time(id)
    or public.current_funcao() in ('financeiro', 'aprovador_financeiro')
  );

drop policy if exists pdi_planos_select on public.pdi_planos;
create policy pdi_planos_select
  on public.pdi_planos for select to authenticated
  using (
    user_id = auth.uid()
    or public.current_papel() in ('rh', 'cfo')
    or public.eh_do_meu_time(user_id)
  );

drop policy if exists pdi_metas_select on public.pdi_metas;
create policy pdi_metas_select
  on public.pdi_metas for select to authenticated
  using (
    exists (
      select 1 from public.pdi_planos p
       where p.id = pdi_metas.pdi_id
         and (
           p.user_id = auth.uid()
           or public.current_papel() in ('rh', 'cfo')
           or public.eh_do_meu_time(p.user_id)
         )
    )
  );

drop policy if exists pdi_checkins_select on public.pdi_checkins;
create policy pdi_checkins_select
  on public.pdi_checkins for select to authenticated
  using (
    exists (
      select 1 from public.pdi_planos p
       where p.id = pdi_checkins.pdi_id
         and (
           p.user_id = auth.uid()
           or public.current_papel() in ('rh', 'cfo')
           or public.eh_do_meu_time(p.user_id)
         )
    )
  );

drop policy if exists feedbacks_select on public.feedbacks;
create policy feedbacks_select
  on public.feedbacks for select to authenticated
  using (
    user_id = auth.uid()
    or public.current_papel() in ('rh', 'cfo')
    or public.eh_do_meu_time(user_id)
  );

drop policy if exists metas_select on public.metas;
create policy metas_select
  on public.metas for select to authenticated
  using (
    user_id = auth.uid()
    or public.current_papel() in ('rh', 'cfo', 'lider')
    or public.eh_do_meu_time(user_id)
  );

drop policy if exists solicitacoes_financeiras_select on public.solicitacoes_financeiras;
create policy solicitacoes_financeiras_select
  on public.solicitacoes_financeiras for select to authenticated
  using (
    excluida_em is null
    and (
      solicitante_id = auth.uid()
      or beneficiario_id = auth.uid()
      or public.current_papel() in ('rh', 'cfo')
      or public.current_funcao() in ('financeiro', 'aprovador_financeiro')
      or public.eh_do_meu_time(beneficiario_id)
    )
  );

drop policy if exists solides_perfil_select on public.solides_perfil;
create policy solides_perfil_select
  on public.solides_perfil for select to authenticated
  using (
    user_id = auth.uid()
    or public.current_papel() in ('rh', 'cfo')
    or public.eh_do_meu_time(user_id)
  );

drop policy if exists solides_competencias_select on public.solides_competencias;
create policy solides_competencias_select
  on public.solides_competencias for select to authenticated
  using (
    user_id = auth.uid()
    or public.current_papel() in ('rh', 'cfo')
    or public.eh_do_meu_time(user_id)
  );

drop policy if exists teste_resultados_select on public.teste_resultados;
create policy teste_resultados_select
  on public.teste_resultados for select to authenticated
  using (
    user_id = auth.uid()
    or public.current_papel() in ('rh', 'cfo')
    or public.eh_do_meu_time(user_id)
  );

-- INSERT/UPDATE/DELETE continuam SEM policy: toda escrita é do backend com
-- service_role, que pergunta a `lidera` antes de gravar.

-- ============================================================================
-- FIM 0098.
-- ============================================================================
