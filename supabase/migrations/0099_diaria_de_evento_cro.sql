-- ============================================================================
-- 0099_diaria_de_evento_cro.sql — a diária de EVENTO passa pelo CRO antes do CFO.
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- O FLUXO NOVO DA DIÁRIA:
--   de evento     → 'aguardando_cro' → (CRO aprova) → 'aguardando_aprovacao' → CFO
--   não é evento  → 'aguardando_aprovacao' → CFO, como sempre
-- 'aguardando_aprovacao' continua sendo a mesa do CFO — e é por isso que ela
-- não muda de nome: premiação, reembolso, distrato e compra já esperam nela.
--
-- QUEM DIZ SE É EVENTO é quem pede a diária (`evento`, marcado no formulário).
-- Nenhum motivo da lista é "evento" por definição; a decisão foi do RH.
--
-- QUEM É O CRO: a função nova `aprovador_cro`, marcada no Cadastro pelo RH, do
-- mesmo jeito que `aprovador_financeiro` marca o CFO. Função é acesso A MAIS
-- (ver `roles.ts`): o CRO continua com o papel dele para o resto do portal.
--
-- O CRO APROVA OU REPROVA a etapa dele. Aprovar manda para a mesa do CFO, com
-- o relógio das 48h recomeçando — senão a diária chegaria à mesa já vencida,
-- como a compra depois da triagem (0092). Reprovar encerra a diária.
--
-- ETAPA DISPENSADA: se não há CRO que possa decidir a diária — ninguém tem a
-- função, ou o único CRO é quem pede ou quem recebe (ninguém decide o próprio
-- pedido) —, ela nasce direto na mesa do CFO. Senão ficaria presa para sempre.
-- Fica registrado assim: `aprovada_cro_em` preenchido e `aprovada_cro_por`
-- vazio. É o que a mesa usa para saber que ela chegou lá, e o que impede a
-- "volta para a fila" de mandá-la de novo a um CRO que não existe.
-- ============================================================================

-- 1) A função nova -----------------------------------------------------------
alter table public.profiles
  drop constraint if exists profiles_funcao_especifica_check;

alter table public.profiles
  add constraint profiles_funcao_especifica_check
  check (funcao_especifica is null
         or funcao_especifica in ('financeiro', 'aprovador_financeiro', 'aprovador_cro'));

comment on column public.profiles.funcao_especifica is
  'Função ADICIONAL ao papel (financeiro | aprovador_financeiro | aprovador_cro), ou NULL. Não substitui `papel`. "financeiro" lê folha e pagamento; "aprovador_financeiro" é o CFO, que decide as solicitações; "aprovador_cro" é o CRO, que aprova a primeira etapa das diárias de evento (0099). Escrita só por service_role.';

-- 2) A diária de evento e a etapa do CRO -------------------------------------
alter table public.solicitacoes_financeiras
  add column if not exists evento boolean not null default false,
  add column if not exists aprovada_cro_por uuid references auth.users (id),
  add column if not exists aprovada_cro_em timestamptz;

comment on column public.solicitacoes_financeiras.evento is
  'Diária de EVENTO (marcada por quem pediu): passa pelo CRO antes da mesa do CFO. Só existe na diária.';
comment on column public.solicitacoes_financeiras.aprovada_cro_por is
  'Quem aprovou a etapa do CRO. Quem aprovou aqui não assina a etapa do CFO da mesma diária. Vazio com `aprovada_cro_em` preenchido = etapa dispensada (não havia CRO que pudesse decidir).';
comment on column public.solicitacoes_financeiras.aprovada_cro_em is
  'Quando a etapa do CRO terminou — aprovada por ele, ou dispensada. Vazio numa diária de evento = ela nunca passou da etapa do CRO.';

alter table public.solicitacoes_financeiras
  drop constraint if exists solicitacoes_financeiras_evento_so_diaria;
alter table public.solicitacoes_financeiras
  add constraint solicitacoes_financeiras_evento_so_diaria
  check (not evento or tipo = 'diaria');

alter table public.solicitacoes_financeiras
  drop constraint if exists solicitacoes_financeiras_status_check;
alter table public.solicitacoes_financeiras
  add constraint solicitacoes_financeiras_status_check
  check (status in (
    'aguardando_financeiro',
    'aguardando_cro',
    'aguardando_aprovacao',
    'aprovada',
    'reprovada',
    'recebida',
    'paga'
  ));

-- A etapa do CRO só existe para a diária de evento.
alter table public.solicitacoes_financeiras
  drop constraint if exists solicitacoes_financeiras_cro_so_evento;
alter table public.solicitacoes_financeiras
  add constraint solicitacoes_financeiras_cro_so_evento
  check (status <> 'aguardando_cro' or (tipo = 'diaria' and evento));

comment on column public.solicitacoes_financeiras.status is
  'Estado do pedido. aguardando_aprovacao|aprovada|reprovada|recebida valem para premiação, reembolso e diária; `paga` é da nota fiscal e do distrato; `aguardando_financeiro` é só da COMPRA (a triagem do Financeiro); `aguardando_cro` é só da DIÁRIA DE EVENTO (a etapa do CRO, 0099). As duas vêm antes da mesa do CFO.';

-- A trilha imutável ganha a ação da etapa do CRO. A reprovação dele é a
-- 'reprovada' de sempre — quem reprovou está em `autor_id`.
alter table public.solicitacoes_eventos
  drop constraint if exists solicitacoes_eventos_acao_check;
alter table public.solicitacoes_eventos
  add constraint solicitacoes_eventos_acao_check
  check (acao in ('criada', 'aceita', 'aprovada_cro', 'aprovada', 'reprovada',
                  'recebida', 'paga', 'reaberta', 'excluida'));

-- 3) Quem LÊ -----------------------------------------------------------------
--    O CRO lê as DIÁRIAS — só elas: o acesso existe para a etapa dele. A policy
--    é a da 0098 com a função nova acrescentada.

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
      or (public.current_funcao() = 'aprovador_cro' and tipo = 'diaria')
    )
  );

-- Os NOMES para a tabela, sem abrir `profiles` ao CRO. A policy de profiles
-- entregaria a linha inteira — papel, gestor, a flag de senha provisória e os
-- desligados — da empresa toda, e a etapa do CRO só precisa do nome de quem
-- aparece nas diárias. Mesmo recorte da `prestadores_do_financeiro()` (0053).
create or replace function public.pessoas_das_diarias()
returns table (id uuid, nome text, setor text)
language sql
stable
security definer
set search_path = public
as $$
  select p.id, p.nome, p.setor
    from public.profiles p
   where public.current_funcao() = 'aprovador_cro'
     and exists (
       select 1
         from public.solicitacoes_financeiras s
        where s.tipo = 'diaria'
          and s.excluida_em is null
          and (s.beneficiario_id = p.id or s.solicitante_id = p.id)
     )
   order by p.nome;
$$;

revoke all on function public.pessoas_das_diarias() from public, anon;
grant execute on function public.pessoas_das_diarias() to authenticated;

-- INSERT/UPDATE/DELETE continuam SEM policy: toda escrita é do backend
-- (service_role), que confere a função e o status antes de gravar.

-- ============================================================================
-- FIM 0099.
-- ============================================================================
