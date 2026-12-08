-- ============================================================================
-- 0058_nota_fiscal_e_comissao.sql — o quarto tipo, e a importação de comissão.
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- DUAS COISAS DIFERENTES, NA MESMA MIGRATION:
--
--   1. NOTA FISCAL é mais um `tipo` de solicitação — alarga o check e reusa o
--      eixo inteiro (48h, trilha, fila do CFO, policies). Terceira vez que o
--      desenho da 0056 se paga.
--
--   2. COMISSÃO não é solicitação. Ninguém "pede" uma comissão: o Financeiro
--      sobe uma planilha com o que já foi apurado. Não tem prazo de 48h, não
--      tem beneficiário único, não tem status de aprovação. Forçá-la no mesmo
--      eixo criaria uma linha de solicitação por pessoa da planilha, todas
--      nascendo aprovadas — status decorativo, prazo que não conta, e uma fila
--      do CFO poluída com centenas de itens que ele não decide.
--
--      Daí duas tabelas próprias: a IMPORTAÇÃO (o arquivo, quem subiu, quando)
--      e os ITENS (quem recebe, quanto). É o §5 quase literalmente.
--
-- POR QUE A NF NÃO ENTRA NA FOLHA:
--   Para o prestador PJ, a nota fiscal É o pagamento mensal — que já está na
--   folha como `base`, vindo de `fichas.valor_mensal`. Somá-la de novo pagaria
--   duas vezes. A NF entra no portal para ter trilha, anexo e aprovação; o
--   dinheiro dela já estava contado.
--
-- POR QUE A COMISSÃO NÃO PASSA PELO CFO:
--   O §9 lista "Comissões, QUANDO APLICÁVEL ao processo", e o §5 descreve o
--   fluxo inteiro em seis passos sem nenhuma aprovação. Quem sobe a planilha já
--   é o Financeiro, que é a autoridade sobre o que se paga. Inventar uma
--   aprovação aqui atrasaria a folha sem acrescentar decisão.
-- ============================================================================

-- 1) O tipo novo -----------------------------------------------------------------
alter table public.solicitacoes_financeiras
  drop constraint if exists solicitacoes_financeiras_tipo_check;

alter table public.solicitacoes_financeiras
  add constraint solicitacoes_financeiras_tipo_check
  check (tipo in ('premiacao', 'reembolso', 'diaria', 'nota_fiscal'));

comment on column public.solicitacoes_financeiras.tipo is
  'premiacao | reembolso | diaria | nota_fiscal. Reembolso e diaria entram na folha da competencia_folha; premiacao é paga fora dela; a NF já está contada na base (é o pagamento mensal do PJ).';

-- A NF exige as quatro coisas do §6: quem emitiu, valor, tipo e o arquivo.
-- `motivo` guarda o TIPO DA NOTA, no mesmo slot que já serve prêmio, motivo de
-- reembolso e motivo de diária.
alter table public.solicitacoes_financeiras
  drop constraint if exists solicitacoes_nota_fiscal_completa;

alter table public.solicitacoes_financeiras
  add constraint solicitacoes_nota_fiscal_completa
  check (
    tipo <> 'nota_fiscal'
    or (
      beneficiario_id is not null
      and valor is not null and valor > 0
      and motivo in ('servico_mensal', 'diaria', 'comissao', 'demais')
      -- Nota fiscal sem o arquivo da nota é um número digitado.
      and comprovante_path is not null
    )
  );

-- 2) A importação de comissão ------------------------------------------------------
create table if not exists public.comissao_importacoes (
  id            uuid primary key default gen_random_uuid(),

  -- Em que folha os valores entram. Escolhida no upload, e não derivada da
  -- data: a planilha de comissão de setembro costuma ser enviada em outubro.
  competencia   date not null,

  -- O arquivo ORIGINAL, como o §5 exige. Fica no bucket `comprovantes`, sob o
  -- prefixo `comissoes/` — mesma categoria de retenção (fiscal) dos
  -- comprovantes de despesa, então não merece bucket próprio.
  arquivo_path  text not null,
  arquivo_nome  text not null,

  -- §5: "Registrar quem fez o upload e a data/hora".
  enviado_por   uuid not null references auth.users (id),
  created_at    timestamptz not null default now(),

  -- Quantas linhas entraram — redundante com a contagem dos itens, e é de
  -- propósito: a tela lista importações sem precisar agregar, e o número
  -- congela o que foi importado mesmo que um item seja removido depois.
  total_linhas  integer not null default 0,
  total_valor   numeric(12,2) not null default 0
);

alter table public.comissao_importacoes enable row level security;

comment on table public.comissao_importacoes is
  'Um upload de planilha de comissão: o arquivo original, quem subiu, quando e para qual competência. Escrita só pelo backend (função específica financeiro).';

create table if not exists public.comissao_itens (
  id            uuid primary key default gen_random_uuid(),
  importacao_id uuid not null references public.comissao_importacoes (id) on delete cascade,
  user_id       uuid not null references auth.users (id),
  valor         numeric(12,2) not null check (valor > 0),

  -- De qual linha da planilha este valor veio. É o que responde "de onde saiu
  -- esse número?" sem abrir o arquivo — e o que permite conferir contra o
  -- original quando alguém contesta.
  linha_planilha integer,

  created_at    timestamptz not null default now(),

  -- Uma pessoa por importação. O leitor da planilha já recusa CPF repetido,
  -- mas quem garante é isto: sem a constraint, uma planilha com a mesma pessoa
  -- duas vezes pagaria duas vezes, e a folha não teria como acusar.
  unique (importacao_id, user_id)
);

alter table public.comissao_itens enable row level security;

comment on table public.comissao_itens is
  'O valor de comissão de cada pessoa numa importação. Somado na folha da competência da importação — coluna própria, nunca escrito em folha_ajustes.comissao, que é a via manual do RH.';

-- 3) Quem lê o quê -----------------------------------------------------------------
-- A importação é um documento de gestão financeira: quem a lê é quem responde
-- pelo pagamento. O colaborador NÃO lê a importação (ela traz a lista inteira,
-- ou seja, quanto cada colega recebeu) — mas lê o PRÓPRIO item.
drop policy if exists comissao_importacoes_select on public.comissao_importacoes;
create policy comissao_importacoes_select
  on public.comissao_importacoes for select to authenticated
  using (
    public.current_papel() in ('rh', 'cfo')
    or public.current_funcao() in ('financeiro', 'aprovador_financeiro')
  );

-- O item: o dono vê o dele, a gestão vê todos.
--
-- O LÍDER FICA DE FORA, e é diferente do reembolso e da diária. Lá o líder é
-- quem solicita, e o §7/§8 lhe dão a visão do que ele pediu. Comissão ninguém
-- solicita — e a comissão de um liderado é remuneração dele, na mesma
-- categoria de `fichas.valor_mensal`, que nenhum líder enxerga.
drop policy if exists comissao_itens_select on public.comissao_itens;
create policy comissao_itens_select
  on public.comissao_itens for select to authenticated
  using (
    user_id = auth.uid()
    or public.current_papel() in ('rh', 'cfo')
    or public.current_funcao() in ('financeiro', 'aprovador_financeiro')
  );

-- 4) Índices ------------------------------------------------------------------------
-- `computarFolha` pergunta "quais itens caem nesta competência?" a cada
-- abertura da tela de Pagamentos. A competência mora na IMPORTAÇÃO, então o
-- índice útil é o do join.
create index if not exists comissao_importacoes_competencia_idx
  on public.comissao_importacoes (competencia);

create index if not exists comissao_itens_importacao_idx
  on public.comissao_itens (importacao_id);

create index if not exists comissao_itens_user_idx
  on public.comissao_itens (user_id);

-- 5) O que esta migration NÃO faz ----------------------------------------------------
-- * NÃO cria policy de escrita em nenhuma das duas tabelas. O upload passa pelo
--   backend com service_role, atrás de `requireAcesso({ funcoes: ['financeiro'] })`.
-- * NÃO toca `folha_ajustes.comissao`. Ela continua sendo o lançamento MANUAL
--   do RH; a comissão importada entra como coluna derivada, ao lado dela, pelo
--   mesmo motivo que a 0055 deu para a falta e a 0057 para reembolso e diária.
--   As duas convivem: uma é planilha, a outra é ajuste pontual.
-- * NÃO cria bucket novo — o arquivo vai para `comprovantes`, criado pela 0057.
-- * NÃO faz a NF entrar na folha (ver o cabeçalho).

-- ============================================================================
-- FIM 0058.
-- ============================================================================
