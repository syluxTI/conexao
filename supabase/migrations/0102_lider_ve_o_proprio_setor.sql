-- ============================================================================
-- 0102_lider_ve_o_proprio_setor.sql — o líder enxerga os colaboradores do
-- setor dele.
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- O PROBLEMA: o líder não via todos os colaboradores do setor pelo qual
-- responde — em Financeiro, Feedback & PDI, testes e nas demais listas de
-- pessoas. Todas elas saem de UMA regra, `public.lidera` (0098), e ela só
-- conhecia dois caminhos:
--     o gestor direto (`profiles.gestor_id`), campo de ficha em branco em boa
--       parte do quadro; e
--     as squads que ele lidera (`squads.lider_id`) — só a lista de
--       integrantes, quando a squad tem uma, e nada quando o `lider_id` não
--       foi preenchido (a 0098 só o casou pelo nome quando o nome batia).
-- O setor da própria pessoa líder não entrava em lugar nenhum.
--
-- A REGRA NOVA soma um terceiro caminho: quem tem o PAPEL `lider` lidera os
-- COLABORADORES do setor dele (`profiles.setor`, sem diferença de maiúscula e
-- espaço). É a mesma régua que Destaques (0088), premiação e metas por setor
-- já usam para o líder. Soma, e não troca: ninguém perde o que já enxergava.
--
-- O QUE FICA DE FORA, E POR QUÊ:
--   · Só o PAPEL `lider` ganha o setor. `lidera` também responde pelo gestor
--     direto que é colaborador; sem o filtro, todo colaborador "lideraria" os
--     colegas de setor e leria o PDI deles pela policy.
--   · Pelo setor entram só os de papel `colaborador`. RH, C-Level e outro
--     líder do mesmo setor não viram time de ninguém por terem o mesmo texto
--     no campo setor — PDI e feedback são confidenciais por papel. Quem tem o
--     líder como gestor direto, ou está na squad dele, continua entrando.
--   · Setor em branco não casa com nada: "sem setor" não é o time de ninguém.
--   · FOLGAS continuam como estavam (ver a 0098): `is_gestor` e a policy de
--     `ausencias` não são tocadas.
--
-- NENHUMA POLICY É RECRIADA: todas perguntam a `eh_do_meu_time`, e as telas a
-- `meu_time()` — as duas chamam `lidera`, então passam a ver o setor sozinhas.
-- Mesma assinatura da 0098, `create or replace` basta.
-- ============================================================================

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
       -- 1) O gestor direto (0098).
       exists (
         select 1 from public.profiles c
          where c.id = p_colaborador and c.gestor_id = p_lider
       )
       -- 2) A squad que ele lidera: a lista de integrantes, ou o setor dela
       --    quando a squad não tem lista (0098).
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
       -- 3) O SETOR DO LÍDER (0102): o papel `lider` lidera os colaboradores
       --    do setor dele.
       or exists (
         select 1
           from public.profiles l
           join public.profiles c on c.id = p_colaborador
          where l.id = p_lider
            and l.papel = 'lider'
            and nullif(btrim(l.setor), '') is not null
            and c.papel = 'colaborador'
            and lower(btrim(c.setor)) = lower(btrim(l.setor))
       )
     );
$$;

comment on function public.lidera(uuid, uuid) is
  'O time de um líder: gestor direto (gestor_id), integrantes das squads que ele lidera (0098) e, para o papel lider, os colaboradores do próprio setor (0102). Só service_role chama; o navegador pergunta por eh_do_meu_time/meu_time.';

-- Os grants da 0098, repetidos: `create or replace` os mantém, e repeti-los
-- deixa este arquivo seguro para colar sozinho.
revoke all on function public.lidera(uuid, uuid) from public, anon, authenticated;
grant execute on function public.lidera(uuid, uuid) to service_role;

-- ============================================================================
-- FIM 0102.
-- ============================================================================
