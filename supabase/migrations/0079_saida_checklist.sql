-- ============================================================================
-- 0079_saida_checklist.sql — o processo entre o botão "Desligar" e o fim.
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- O PROBLEMA:
--   Desligar alguém hoje é UMA LINHA e um banimento: o RH grava motivo, data e
--   observação em `desligamentos` (0004 + 0060), a conta é banida no Auth, a
--   pessoa aparece na aba Desligados e entra no Turnover. Acabou.
--
--   O que a saída realmente exige não cabe nessa linha. Alguém precisa tirar os
--   acessos, recolher o notebook, fazer a entrevista de desligamento, dar baixa
--   no plano de saúde — e ninguém registra o que já foi feito, por quem, nem o
--   que ficou em aberto. Hoje isso vive fora do portal, e o único rastro de que
--   houve um processo é a memória de quem conduziu.
--
-- O MODELO — MODELO + INSTÂNCIA:
--   `saida_itens_modelo` é a lista que o RH edita, uma vez, para todo mundo.
--   `saida_checklist` é a CÓPIA dela no momento em que uma saída começa.
--
--   POR QUE COPIAR O TEXTO EM VEZ DE LER POR JOIN:
--   Porque o modelo é editável, e checklist antigo não pode ser reescrito por
--   uma edição de hoje. É a mesma decisão que a 0056 tomou em
--   `solicitacoes_financeiras.setor` — "copiado do profile no momento do pedido
--   (rastro histórico: quem muda de área depois não reescreve o passado)". Com
--   a cópia, renomear um item do modelo não muda o que foi conferido em março,
--   e o versionamento sai de graça, sem tabela de versões.
--
--   O `modelo_id` continua guardado, mas só como PROCEDÊNCIA. Nenhuma leitura
--   depende dele, e é por isso que ele é nullable: item acrescentado à mão numa
--   saída específica não veio de modelo nenhum.
--
-- POR QUE A FK É PARA `desligamentos`, E COM CASCADE:
--   `desligamentos` tem `user_id` como PK — uma linha por pessoa — e a rota
--   `/desligar` é REENTRANTE por design (é por ela que o RH troca o motivo
--   'pendente' e corrige a data de saída). Ancorar em (user_id, data_saida),
--   como faz `rescisoes_pagas` (0072), órfãaria o checklist inteiro na primeira
--   correção de data. Ancorar na pessoa não.
--
--   E `reverter` APAGA a linha de desligamento. O cascade leva o checklist
--   junto, e isso é o certo: quem voltou para a empresa não tem offboarding em
--   aberto. Se for desligado de novo, o checklist nasce do modelo vigente
--   naquele dia — que é exatamente o que se quer.
--
-- POR QUE EQUIPAMENTOS É TABELA SEPARADA, E NÃO UM `tipo` NO CHECKLIST:
--   Os dois vocabulários de status não se encontram. Item de checklist termina
--   em 'concluido' ou 'nao_aplica' — os dois FECHAM a pendência. Equipamento
--   termina em 'devolvido' ou 'nao_devolvido', e o segundo é uma DÍVIDA EM
--   ABERTO que continua valendo depois da saída: é o que o CFO precisa ver
--   antes de assinar o distrato. Empilhar os dois numa coluna só faria
--   "resolvido" responder a duas perguntas diferentes.
--
--   Além disso, o item de checklist nasce de um modelo (tem ordem, obrigatório,
--   procedência) e o equipamento é texto livre digitado na hora — decisão do
--   usuário, porque o portal NÃO TEM cadastro de ativos e esta migration não é
--   a hora de inventar um. Metade das colunas ficaria inerte em cada lado.
--
-- O QUE ESTA MIGRATION NÃO FAZ:
--   * NÃO toca `desligamentos`, `motivo`, o Turnover nem `people`. A invariante
--     "ativo = perfil sem linha em `desligamentos`" fica exatamente como está.
--   * NÃO cria policy de insert/update/delete. Toda escrita passa pelo backend
--     com service_role, atrás de requireAuth + requireRole('rh') — o padrão de
--     `desligamentos`, `destaques` e `nr1_plano_acao`.
--   * NÃO cria cadastro de ativos/patrimônio, nem bucket para termo de entrega.
--   * NÃO cria o distrato. Ele é o quinto tipo de `solicitacoes_financeiras` e
--     nasce na 0080, como a 0056 reservou e a 0072 previu.
-- ============================================================================

-- 1) O modelo — a lista que o RH edita uma vez ---------------------------------
create table if not exists public.saida_itens_modelo (
  id          uuid primary key default gen_random_uuid(),

  -- A posição na lista. Não é chave: dois itens podem empatar, e a leitura
  -- desempata por `created_at`. Existe para o RH controlar a ordem em que as
  -- etapas aparecem, que é a ordem em que elas acontecem.
  ordem       int  not null default 0,

  titulo      text not null,
  descricao   text,

  -- QUEM conduz a etapa. Vocabulário curto e fechado, e de propósito NÃO é
  -- `profiles.papel`: 'ti' não é um papel do portal, e mesmo assim é quem tira
  -- os acessos. Isto é um rótulo de responsabilidade na tela, não uma
  -- permissão — quem escreve no checklist continua sendo só o RH.
  responsavel text check (responsavel is null
                          or responsavel in ('rh', 'lider', 'financeiro', 'ti')),

  -- Item obrigatório é o que impede dar a saída por encerrada. O item opcional
  -- existe porque nem toda saída tem plano de saúde para dar baixa.
  obrigatorio boolean not null default true,

  -- Item "removido" vira ativo = false, NUNCA DELETE. Checklists já abertos
  -- apontam para ele por `modelo_id`, e apagar a linha quebraria a procedência
  -- de saídas passadas para arrumar uma lista do presente.
  ativo       boolean not null default true,

  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

comment on table public.saida_itens_modelo is
  'A lista de etapas de saída que o RH edita. É MODELO: cada desligamento copia os itens ativos para `saida_checklist` e nunca mais depende desta tabela. Excluir um item é `ativo = false`.';

comment on column public.saida_itens_modelo.ativo is
  'false = fora do modelo, mas a linha continua existindo. `saida_checklist.modelo_id` referencia esta tabela, e apagar a linha reescreveria a procedência de saídas já concluídas.';

alter table public.saida_itens_modelo enable row level security;

-- O modelo é da gestão de pessoas. O financeiro não edita nem precisa ler a
-- lista em branco — o que ele precisa ver é o checklist DE UMA SAÍDA, e isso
-- está na seção 2.
drop policy if exists saida_itens_modelo_select on public.saida_itens_modelo;
create policy saida_itens_modelo_select
  on public.saida_itens_modelo for select to authenticated
  using ( public.current_papel() in ('rh', 'cfo') );

revoke insert, update, delete on public.saida_itens_modelo from authenticated;

create index if not exists saida_itens_modelo_ordem_idx
  on public.saida_itens_modelo (ativo, ordem, created_at);

-- 2) A instância — uma linha por item, por saída -------------------------------
create table if not exists public.saida_checklist (
  id          uuid primary key default gen_random_uuid(),

  -- A FK é para `desligamentos`, não para `auth.users`: sem desligamento não há
  -- saída para conferir, e o banco recusar a linha é melhor do que o service
  -- lembrar de checar. O cascade é o que limpa tudo quando o RH reverte.
  user_id     uuid not null
              references public.desligamentos (user_id) on delete cascade,

  -- Só procedência. Nenhuma leitura passa por aqui — ver o cabeçalho.
  modelo_id   uuid references public.saida_itens_modelo (id),

  -- CÓPIAS do modelo no instante em que a saída foi aberta.
  ordem       int  not null default 0,
  titulo      text not null,
  descricao   text,
  responsavel text,
  obrigatorio boolean not null default true,

  status      text not null default 'pendente'
              check (status in ('pendente', 'concluido', 'nao_aplica')),
  observacao  text,

  -- Quem conferiu e quando. NULL enquanto pendente; o service os limpa se o
  -- item VOLTAR para pendente, senão a tela mostraria um conferente para um
  -- item que ninguém conferiu.
  concluido_por uuid references auth.users (id),
  concluido_em  timestamptz,

  created_at  timestamptz not null default now()
);

comment on table public.saida_checklist is
  'As etapas de UMA saída, copiadas do modelo no momento em que ela foi aberta. Some junto com o desligamento quando o RH reverte — quem voltou não tem offboarding em aberto.';

comment on column public.saida_checklist.titulo is
  'Cópia do título do modelo, não join. Editar o modelo depois NÃO reescreve o que já foi conferido — mesma decisão de `solicitacoes_financeiras.setor` (0056).';

comment on column public.saida_checklist.status is
  'pendente | concluido | nao_aplica. Os dois últimos FECHAM a etapa: "não se aplica" é uma decisão registrada, não uma pendência escondida.';

alter table public.saida_checklist enable row level security;

/*
 * QUEM LÊ: RH, C-Level e as duas funções do financeiro.
 *
 * ⚠️ SEM `user_id = auth.uid()`, e isso é decisão, não esquecimento. O dono
 * destas linhas está DESLIGADO por definição — a 0052 faz `current_papel()`
 * devolver NULL para quem tem linha em `desligamentos`, e `desligarPrestador`
 * ainda bane a conta no Auth. A cláusula seria letra morta num predicado que
 * alguém leria, anos depois, como uma promessa de autoatendimento que o portal
 * não cumpre.
 *
 * O FINANCEIRO E O CFO ENTRAM porque quem assina o distrato precisa saber se a
 * saída está fechada. É o mesmo conjunto que enxerga `rescisoes_pagas` (0072).
 */
drop policy if exists saida_checklist_select on public.saida_checklist;
create policy saida_checklist_select
  on public.saida_checklist for select to authenticated
  using (
    public.current_papel() in ('rh', 'cfo')
    or public.current_funcao() in ('financeiro', 'aprovador_financeiro')
  );

revoke insert, update, delete on public.saida_checklist from authenticated;

-- A pergunta que a tela faz: "o checklist desta pessoa, na ordem".
create index if not exists saida_checklist_pessoa_idx
  on public.saida_checklist (user_id, ordem, created_at);

-- Um item do modelo aparece UMA VEZ por saída. É o que torna "abrir o
-- checklist" idempotente no banco, e não só na intenção do service: clicar
-- duas vezes não duplica etapa. Itens avulsos (modelo_id NULL) ficam de fora
-- do índice, porque acrescentar dois itens à mão é legítimo.
create unique index if not exists saida_checklist_item_unico
  on public.saida_checklist (user_id, modelo_id)
  where modelo_id is not null;

-- 3) Os equipamentos — lista livre, digitada na saída --------------------------
create table if not exists public.saida_equipamentos (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null
              references public.desligamentos (user_id) on delete cascade,

  descricao   text not null,
  quantidade  int  not null default 1 check (quantidade > 0),

  status      text not null default 'pendente'
              check (status in ('pendente', 'devolvido', 'nao_devolvido')),
  observacao  text,

  -- A data em que voltou. Preenchida só quando status = 'devolvido'; o service
  -- a limpa nos outros dois, para não sobrar data de devolução em item que
  -- ninguém devolveu.
  devolvido_em date,

  registrado_por uuid references auth.users (id),
  created_at  timestamptz not null default now()
);

comment on table public.saida_equipamentos is
  'O que a pessoa tem a devolver, digitado à mão na saída — o portal não tem cadastro de ativos. Tabela separada do checklist porque "não devolvido" é dívida em aberto, e não uma etapa fechada.';

comment on column public.saida_equipamentos.status is
  'pendente | devolvido | nao_devolvido. "nao_devolvido" é TERMINAL e permanece visível de propósito: é o que o CFO precisa enxergar antes de assinar o distrato.';

alter table public.saida_equipamentos enable row level security;

-- Mesmo conjunto e mesmo motivo da seção 2.
drop policy if exists saida_equipamentos_select on public.saida_equipamentos;
create policy saida_equipamentos_select
  on public.saida_equipamentos for select to authenticated
  using (
    public.current_papel() in ('rh', 'cfo')
    or public.current_funcao() in ('financeiro', 'aprovador_financeiro')
  );

revoke insert, update, delete on public.saida_equipamentos from authenticated;

create index if not exists saida_equipamentos_pessoa_idx
  on public.saida_equipamentos (user_id, created_at);

-- 4) O modelo inicial ----------------------------------------------------------
-- Ids FIXOS, e `on conflict (id) do nothing`: é o que torna o seed idempotente
-- sem inventar uma coluna de chave natural. Rodar a migration de novo não
-- duplica item nem ressuscita um que o RH tenha desativado — `do nothing` não
-- toca a linha existente.
insert into public.saida_itens_modelo (id, ordem, titulo, descricao, responsavel, obrigatorio)
values
  ('9e1d0b2a-0001-4a00-9000-5a1da0000001', 10,
   'Revogar acessos e contas',
   'E-mail, Drive, ClickUp/Trello, Meta Business e qualquer painel em nome da pessoa.',
   'ti', true),
  ('9e1d0b2a-0002-4a00-9000-5a1da0000002', 20,
   'Recolher os equipamentos',
   'Conferir item a item a lista de equipamentos desta saída.',
   'ti', true),
  ('9e1d0b2a-0003-4a00-9000-5a1da0000003', 30,
   'Remover dos grupos e das rotinas do time',
   'Grupos de WhatsApp, squad, escalas e rituais recorrentes.',
   'lider', true),
  ('9e1d0b2a-0004-4a00-9000-5a1da0000004', 40,
   'Entrevista de desligamento',
   'Conversa de saída e registro do que foi ouvido na observação do desligamento.',
   'rh', false),
  ('9e1d0b2a-0005-4a00-9000-5a1da0000005', 50,
   'Assinatura do distrato',
   'Gerar o distrato na aba Distrato e colher a assinatura.',
   'rh', true),
  ('9e1d0b2a-0006-4a00-9000-5a1da0000006', 60,
   'Baixa no plano de saúde',
   'Só para quem tem adesão ativa.',
   'rh', false),
  ('9e1d0b2a-0007-4a00-9000-5a1da0000007', 70,
   'Acerto financeiro',
   'Distrato aprovado pelo CFO e pago dentro do vencimento.',
   'financeiro', true)
on conflict (id) do nothing;

-- ============================================================================
-- FIM 0079.
-- ============================================================================
