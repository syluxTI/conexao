-- 1) A modalidade --------------------------------------------------------------
alter table public.solicitacoes_financeiras
  add column if not exists modalidade text;

-- Só a compra tem modalidade: nos outros cinco tipos a coluna não responde a
-- pergunta nenhuma, e um valor ali seria dado que nenhuma tela sabe ler.
alter table public.solicitacoes_financeiras
  drop constraint if exists solicitacoes_modalidade_so_compra;

alter table public.solicitacoes_financeiras
  add constraint solicitacoes_modalidade_so_compra
  check (modalidade is null or tipo = 'compra');

alter table public.solicitacoes_financeiras
  drop constraint if exists solicitacoes_modalidade_valida;

alter table public.solicitacoes_financeiras
  add constraint solicitacoes_modalidade_valida
  check (modalidade is null or modalidade in ('solicitacao', 'pagamento'));


alter table public.solicitacoes_financeiras
  drop constraint if exists solicitacoes_compra_pagamento_completo;

alter table public.solicitacoes_financeiras
  add constraint solicitacoes_compra_pagamento_completo
  check (
    modalidade is distinct from 'pagamento'
    or (valor is not null and comprovante_path is not null)
  );

-- As compras que já existem são todas da modalidade de sempre: o pedido.
update public.solicitacoes_financeiras
   set modalidade = 'solicitacao'
 where tipo = 'compra'
   and modalidade is null;

comment on column public.solicitacoes_financeiras.modalidade is
  'Compra (0122): solicitacao | pagamento. `solicitacao` é o pedido sem preço; `pagamento` é a compra JÁ FEITA, com valor e nota fiscal anexada. NULL nos demais tipos — e numa compra NULL lê-se `solicitacao` (ver a janela de deploy na 0122). Modalidade não é tipo: a compra continua sendo o sexto tipo, com a mesma trilha e a mesma policy.';

-- 2) O que os campos da triagem passaram a significar -------------------------
--    Nada muda no SCHEMA; muda o que a escrita quer dizer, e o comentário é
--    onde isso está documentado para quem for ler a coluna no banco.
comment on column public.solicitacoes_financeiras.aceita_por is
  'Compra: quem decidiu "Compramos" na triagem (Financeiro ou CFO). Desde a 0122 essa decisão é FINAL — grava junto `decidido_por`/`decidido_em` e `status = aprovada` —, e o par aceita_* segue sendo o que diz que a linha passou pela triagem. NULL enquanto na triagem e quando recusada nela. Nas compras anteriores à 0122 é quem a mandou para a mesa do CFO.';

comment on column public.solicitacoes_financeiras.aceita_em is
  'Compra: quando a triagem decidiu comprar. É o que distingue a compra decidida (aceita_em preenchido — entra no "Histórico de decisões" da aba Aprovações) da RECUSADA na triagem (NULL — não entra: ninguém na mesa a viu).';

comment on column public.solicitacoes_financeiras.status is
  'Estado do pedido. aguardando_aprovacao|aprovada|reprovada|recebida valem para premiação, reembolso e diária; `paga` é da nota fiscal e do distrato; `aguardando_financeiro` é só da COMPRA — a triagem do Financeiro e do CFO, que desde a 0122 decide (aprovada|reprovada) em vez de mandar para a mesa. Compra em `aguardando_aprovacao` é anterior à 0122 e segue sendo decidida na mesa.';

-- 3) A trilha ------------------------------------------------------------------
--    Nenhuma ação nova: "Compramos" registra 'aprovada', que é o que um
--    auditor procura quando procura uma aprovação. `aceita` continua no check
--    porque os eventos já gravados não se reescrevem (§15) — ela é a passagem
--    da triagem para a mesa, que existiu entre a 0092 e esta.
comment on column public.solicitacoes_eventos.acao is
  'O que aconteceu: criada|aceita|aprovada|reprovada|recebida|paga|reaberta|excluida. `aceita` é histórica: entre a 0092 e a 0122 era a triagem mandando a compra para a mesa de Aprovações; desde a 0122 a triagem decide, e grava `aprovada` ou `reprovada`. `reaberta` é o estorno — a volta para a fila, que limpa decisão, entrega e competência de folha.';
