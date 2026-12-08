-- ============================================================================
-- 0127_adiantamento_em_tres_etapas.sql — o adiantamento passa a ter TRÊS
-- etapas de aprovação: CRO, depois CFO, depois Financeiro.
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- O QUE MUDA
--
--   antes:  solicitado ──agenda──► agendado        (uma assinatura só)
--                      ──recusa──► recusado        (terminal)
--
--   agora:  aguardando_cro ──CRO──► aguardando_cfo ──CFO──► aprovado_para_pagamento
--                                                                    │
--                                                       Financeiro aprova com a data
--                                                                    ▼
--                                                                  paga
--           qualquer das três ──recusa──► recusado ──retrocede──► etapa de origem
--
-- POR QUE `solicitado` E `agendado` FICAM NO CHECK
--
--   `solicitado`: o deploy roda MIGRATIONS ANTES DAS EDGE FUNCTIONS
--   (deploy-supabase.yml, e o job das funções depende do de migrations). Nessa
--   janela a função ANTIGA ainda está no ar e grava 'solicitado'. Fora do
--   check, o Postgres recusaria a escrita e o pedido morreria na tela de quem
--   está pedindo. As linhas existentes são convertidas abaixo; o que escapar
--   pela janela é lido como a etapa do CRO pelo `etapaDe` dos três runtimes.
--
--   `agendado`: ele carrega `data_pagamento` e `competencia_desconto` — é
--   dinheiro JÁ LIBERADO, que a folha desconta. Reescrevê-lo como 'paga' diria
--   que um agendamento para o mês que vem já foi pago. Ele fica como está, e a
--   folha continua descontando (ver `classificarNaFolha`).
--
-- ⚠️ A FOLHA É O RISCO DESTA MIGRATION. `classificarAdiantamento` desconta
--    APENAS quem está liberado com a competência do mês, e status desconhecido
--    cai em 'fora' de propósito. Se 'paga' não entrar nessa lista nos dois
--    backends, o portal paga o adiantamento e nunca mais o desconta — sem erro
--    e sem log. Esta migration e os dois services vão juntos.
-- ============================================================================

-- 1) Os carimbos de cada etapa ------------------------------------------------
-- Duas colunas por etapa (quem e quando), como a diária de evento já fazia com
-- `aprovada_cro_por/em` (0099). São elas que dizem até onde o pedido subiu — e
-- é delas que `retroceder` deriva a etapa de origem, em vez de uma coluna
-- `status_anterior` que seria um segundo lugar onde a verdade pode divergir.
alter table public.adiantamentos
  add column if not exists aprovado_cro_por uuid references auth.users (id);
alter table public.adiantamentos
  add column if not exists aprovado_cro_em  timestamptz;
alter table public.adiantamentos
  add column if not exists aprovado_cfo_por uuid references auth.users (id);
alter table public.adiantamentos
  add column if not exists aprovado_cfo_em  timestamptz;

comment on column public.adiantamentos.aprovado_cro_em is
  'Quando o CRO aprovou a 1ª etapa. NULL = nunca passou dela. Junto com aprovado_cfo_em, é o que diz para onde `retroceder` devolve uma linha recusada.';
comment on column public.adiantamentos.aprovado_cfo_em is
  'Quando o CFO aprovou a 2ª etapa. NULL = nunca chegou ao Financeiro.';

-- 2) As linhas que já existem -------------------------------------------------
-- 'solicitado' é exatamente "ninguém decidiu ainda", que é a etapa do CRO.
-- Convertido ANTES de trocar o check: o update tem de caber nas duas versões
-- da restrição, e a ordem inversa recusaria a própria migração.
update public.adiantamentos
   set status = 'aguardando_cro'
 where status = 'solicitado';

-- 3) O novo check -------------------------------------------------------------
alter table public.adiantamentos
  drop constraint if exists adiantamentos_status_check;
alter table public.adiantamentos
  add constraint adiantamentos_status_check
  check (status in (
    'aguardando_cro',
    'aguardando_cfo',
    'aprovado_para_pagamento',
    'paga',
    'recusado',
    -- Legado, pelos dois motivos do cabeçalho.
    'solicitado',
    'agendado'
  ));

alter table public.adiantamentos
  alter column status set default 'aguardando_cro';

comment on column public.adiantamentos.status is
  'Etapa do pedido. aguardando_cro → aguardando_cfo → aprovado_para_pagamento → paga; recusado é terminal até alguém retroceder. `solicitado` e `agendado` são legado de antes da 0127: o primeiro foi convertido e sobrevive no check apenas pela janela de deploy; o segundo FICA, porque é dinheiro liberado que a folha desconta.';

-- Carimbo e etapa não podem se contradizer: uma linha que diz estar esperando o
-- CFO sem o CRO ter aprovado não tem como ter chegado lá, e uma 'paga' sem as
-- duas aprovações é dinheiro que saiu sem as assinaturas que esta migration
-- existe para exigir. O legado fica de fora da regra — ele nasceu sem carimbo.
alter table public.adiantamentos
  drop constraint if exists adiantamentos_etapa_tem_carimbo;
alter table public.adiantamentos
  add constraint adiantamentos_etapa_tem_carimbo
  check (
    status in ('solicitado', 'agendado', 'aguardando_cro', 'recusado')
    or (status = 'aguardando_cfo'          and aprovado_cro_em is not null)
    or (status = 'aprovado_para_pagamento' and aprovado_cro_em is not null
                                           and aprovado_cfo_em is not null)
    or (status = 'paga'                    and aprovado_cro_em is not null
                                           and aprovado_cfo_em is not null)
  );

-- 4) A lista da gestão --------------------------------------------------------
-- `drop` e não `create or replace`: a função ganha colunas, e trocar o tipo de
-- retorno de uma função existente o Postgres recusa ("cannot change return type
-- of existing function"). Por isso os grants são refeitos no fim — era o que o
-- comentário da 0070 queria evitar, e agora não há como.
--
-- O CRO ENTRA NA LEITURA. Ele é a primeira etapa, e sem isto a fila chegaria
-- vazia para ele: a função é `security definer` e o `where` dela é a única
-- barreira que o frontend atravessa com a anon key.
drop function if exists public.adiantamentos_da_gestao();

create function public.adiantamentos_da_gestao()
returns table (
  id                   uuid,
  user_id              uuid,
  valor                numeric(12,2),
  salario_base         numeric(12,2),
  percentual           numeric(5,2),
  motivo               text,
  justificativa        text,
  recebimento_desejado date,
  status               text,
  data_pagamento       date,
  competencia_desconto date,
  justificativa_rh     text,
  decidido_por         uuid,
  aprovado_cro_por     uuid,
  aprovado_cro_em      timestamptz,
  aprovado_cfo_por     uuid,
  aprovado_cfo_em      timestamptz,
  created_at           timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
  select
    a.id,
    a.user_id,
    a.valor,
    a.salario_base,
    a.percentual,
    -- O MOTIVO (a categoria). Sai para quem DECIDE, e desde a 0127 o CRO é a
    -- primeira etapa: sem o motivo ele decidiria às cegas. O papel `cfo` (o
    -- C-Level) contabiliza o valor e não precisa saber por quê.
    case when public.current_papel() = 'rh'
           or public.current_funcao() in ('financeiro', 'aprovador_financeiro', 'aprovador_cro')
         then a.motivo end,
    -- A JUSTIFICATIVA do prestador (texto livre). Só o RH, como desde a 0070.
    -- Nem o CFO, nem o CRO: para decidir basta a categoria acima, e aqui se
    -- escreve o que a pessoa está passando.
    case when public.current_papel() = 'rh' then a.justificativa end,
    a.recebimento_desejado,
    a.status,
    a.data_pagamento,
    a.competencia_desconto,
    -- O texto da RECUSA. Sai para todo mundo que participa da fila: com três
    -- etapas e um botão de retroceder, quem for destravar precisa ler por que
    -- a linha parou. (A 0101 já o tinha aberto para a função financeiro.)
    a.justificativa_rh,
    a.decidido_por,
    a.aprovado_cro_por,
    a.aprovado_cro_em,
    a.aprovado_cfo_por,
    a.aprovado_cfo_em,
    a.created_at
  from public.adiantamentos a
  where public.current_papel() in ('rh', 'cfo')
     or public.current_funcao() in ('financeiro', 'aprovador_financeiro', 'aprovador_cro')
$$;

comment on function public.adiantamentos_da_gestao() is
  'Adiantamentos para RH, C-level e as funções financeiro, aprovador_financeiro e aprovador_cro (0127). O motivo sai para quem DECIDE (RH, CRO, CFO e Financeiro); a justificativa do prestador sai só para o RH; a justificativa da recusa sai para todos, porque é o que explica a linha que alguém vai retroceder.';

revoke execute on function public.adiantamentos_da_gestao() from public, anon;
grant  execute on function public.adiantamentos_da_gestao() to authenticated;

-- 5) Os nomes que o CRO consegue ler -----------------------------------------
-- A tela escolhe a fonte dos nomes pela função de quem olha, e a do CRO é esta:
-- a policy de `profiles` não conhece função específica (e não vai conhecer —
-- ela protege `gestor_id` e as colunas da senha provisória). Até aqui a função
-- cobria só quem tem DIÁRIA, porque decidir diária de evento era o único
-- trabalho do CRO.
--
-- ⚠️ SEM ESTE TRECHO, A FILA DE ADIANTAMENTO CHEGA COM A COLUNA "Colaborador"
--    INTEIRA EM "—" para o CRO: a lista vem completa pela
--    `adiantamentos_da_gestao()`, os nomes vêm vazios por esta função, e o
--    resultado é HTTP 200 sem erro nenhum para mostrar. É o mesmo defeito que
--    a 0099 documenta ter causado quando o RH via a tela pela visão do CRO.
--
-- O NOME DA FUNÇÃO FICOU HISTÓRICO. Ela responde "de quem o CRO pode ler o
-- nome, porque decide algo a respeito" — e o conjunto cresceu. Renomear exigiria
-- reescrever a 0099, que é histórico aplicado, e trocar a fonte na tela.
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
     and (
       exists (
         select 1
           from public.solicitacoes_financeiras s
          where s.tipo = 'diaria'
            and s.excluida_em is null
            and (s.beneficiario_id = p.id or s.solicitante_id = p.id)
       )
       -- A primeira etapa do adiantamento é dele desde a 0127.
       or exists (
         select 1
           from public.adiantamentos a
          where a.user_id = p.id
       )
     )
   order by p.nome;
$$;

comment on function public.pessoas_das_diarias() is
  'Nomes que a função aprovador_cro consegue ler: quem tem diária (0099) e, desde a 0127, quem tem adiantamento — a primeira etapa do adiantamento é do CRO. O nome é histórico; o que a função responde é "de quem o CRO decide algo".';

-- ============================================================================
-- FIM 0127.
-- ============================================================================
