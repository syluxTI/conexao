-- ============================================================================
-- 0077_nota_paga_e_exclusao_logica.sql — o status 'paga' da nota fiscal e a
-- exclusão lógica de solicitações.
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- DUAS MUDANÇAS, e as duas nascem do mesmo pedido do Financeiro.
--
-- 1) A NOTA FISCAL SAIU DA FILA DE APROVAÇÃO.
--    Ela nunca foi decisão do CFO — é uma cobrança do prestador, e o que a
--    empresa registra sobre ela é se o pagamento saiu. Enquanto o único
--    vocabulário disponível era o das premiações, a tela mostrava a nota
--    "aguardando aprovação" e a listava na mesa de quem assina, prometendo uma
--    etapa que ninguém executava. 'paga' é o estado que faltava.
--
--    NÃO se reaproveitou 'recebida' para isso. Aquele estado quer dizer "o
--    prêmio chegou às mãos da pessoa" e é marcado por quem confere a ENTREGA;
--    este quer dizer "a empresa pagou" e é marcado por quem opera o PAGAMENTO.
--    Empilhar os dois no mesmo valor faria a folha e o histórico responderem
--    "recebida" a duas perguntas diferentes, sem como separá-las depois.
--
-- 2) EXCLUIR UMA LINHA PASSOU A SER POSSÍVEL — logicamente.
--    O DELETE de verdade não é uma opção, e não por escolha de estilo: a §15
--    exige que "nenhuma alteração relevante apague o histórico anterior", e a
--    0056 implementou isso em duas camadas (revoke + trigger `impede_alteracao`)
--    que valem ATÉ para o service_role. Como `solicitacoes_eventos` referencia
--    a solicitação com `on delete cascade`, apagar a linha faria o Postgres
--    tentar apagar a trilha dela — e a trigger recusaria a operação inteira.
--    Ou seja: um botão "excluir" que apagasse de verdade não teria como
--    funcionar sem derrubar a garantia de imutabilidade de TODAS as
--    solicitações, não só das excluídas.
--
--    Com `excluida_em`, a linha some das leituras (a policy da seção 3 abaixo
--    passa a filtrá-la), o botão faz o que promete, e a trilha continua inteira
--    — inclusive o evento 'excluida', que diz quem excluiu e quando.
--
-- O QUE NÃO FAZ:
--   * Não apaga nem reescreve linha nenhuma. Toda solicitação existente entra
--     com `excluida_em` NULL, que é o estado "viva" — nada muda para elas.
--   * Não cria policy de insert/update/delete. Excluir e mudar status continuam
--     passando pelo backend com service_role, como toda escrita desta tabela.
-- ============================================================================

-- 1) O status 'paga' -----------------------------------------------------------
-- O check é recriado inteiro porque `add column if not exists` não vale aqui: a
-- coluna já existe, o que muda é o vocabulário que ela aceita.
alter table public.solicitacoes_financeiras
  drop constraint if exists solicitacoes_financeiras_status_check;

alter table public.solicitacoes_financeiras
  add constraint solicitacoes_financeiras_status_check
  check (status in ('aguardando_aprovacao', 'aprovada', 'reprovada', 'recebida', 'paga'));

comment on column public.solicitacoes_financeiras.status is
  'Estado do pedido. aguardando_aprovacao|aprovada|reprovada|recebida valem para premiação, reembolso e diária; `paga` é da NOTA FISCAL, que não passa pela mesa do CFO — nela o par de estados é aguardando_aprovacao ↔ paga.';

-- 2) A exclusão lógica ---------------------------------------------------------
alter table public.solicitacoes_financeiras
  add column if not exists excluida_em  timestamptz,
  add column if not exists excluida_por uuid references auth.users (id);

comment on column public.solicitacoes_financeiras.excluida_em is
  'Exclusão LÓGICA: NULL = viva. Preenchida, a linha some de toda leitura pelo RLS (seção 3 da 0077) e deixa de entrar na folha. Não há DELETE físico — `solicitacoes_eventos` tem cascade daqui e uma trigger que recusa qualquer DELETE, inclusive do service_role (§15).';

comment on column public.solicitacoes_financeiras.excluida_por is
  'Quem excluiu. Fica ao lado de `excluida_em` pelo mesmo motivo de `decidido_por` ficar ao lado de `decidido_em`: a data sozinha não responde a quem perguntar por que a linha sumiu.';

-- 3) A policy de leitura passa a esconder o que foi excluído -------------------
-- O filtro entra AQUI, e não em cada consulta da tela: são quatro tabelas em
-- três abas lendo esta mesma tabela, e um `.is('excluida_em', null)` esquecido
-- em uma delas devolveria a linha excluída sem erro e sem log — exatamente o
-- modo de falhar que este projeto evita pondo a regra no banco.
--
-- O backend continua enxergando tudo: service_role não passa por policy. É o
-- que permite auditar depois quem excluiu o quê, sem uma segunda tabela.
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
      -- O líder, pelos LIDERADOS — a régua da 0045. `is_gestor` devolve false
      -- para NULL, então a premiação de time não precisa de guarda.
      or public.is_gestor(beneficiario_id)
    )
  );

-- 4) O vocabulário da trilha ---------------------------------------------------
-- Três ações novas, e todas existem porque agora há três coisas a mais que
-- acontecem com uma solicitação: ela pode ser paga (nota fiscal), devolvida
-- para a fila (o estorno) e excluída.
--
-- 'reaberta' é a que mais importa registrar. Devolver para a fila apaga
-- `decidido_por`, `decidido_em`, a justificativa e a competência de folha — é a
-- única operação do sistema que REMOVE informação da linha, e sem o evento não
-- sobraria vestígio de que a decisão apagada existiu.
alter table public.solicitacoes_eventos
  drop constraint if exists solicitacoes_eventos_acao_check;

alter table public.solicitacoes_eventos
  add constraint solicitacoes_eventos_acao_check
  check (acao in ('criada', 'aprovada', 'reprovada', 'recebida', 'paga', 'reaberta', 'excluida'));

comment on column public.solicitacoes_eventos.acao is
  'O que aconteceu: criada|aprovada|reprovada|recebida|paga|reaberta|excluida. `reaberta` é o estorno — a volta para a fila, que limpa decisão, entrega e competência de folha; é o único evento que registra remoção de informação da linha.';

-- 5) Índice ---------------------------------------------------------------------
-- Parcial, sobre as vivas: é sobre elas que toda consulta da tela roda, e uma
-- lista de solicitações excluídas não é pergunta que alguma tela faça.
create index if not exists solicitacoes_vivas_idx
  on public.solicitacoes_financeiras (tipo, created_at desc)
  where excluida_em is null;

-- ============================================================================
-- FIM 0077.
-- ============================================================================
