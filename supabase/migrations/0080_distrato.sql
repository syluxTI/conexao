-- ============================================================================
-- 0080_distrato.sql — o quinto tipo da mesa do CFO, finalmente.
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- O PEDIDO QUE TRÊS LUGARES JÁ CITAVAM E NINGUÉM CONSTRUÍA:
--   * a 0056 abriu a tabela dizendo que "premiação, reembolso, diária, nota
--     fiscal e distrato são cinco pedidos diferentes com UM destino comum";
--   * a 0072 fechou a rescisão dizendo, com todas as letras: "quando o distrato
--     virar pedido de verdade, ele nasce lá; esta tabela continua sendo o
--     recibo";
--   * `comissoes.service.ts` recusa a comissão de quem saiu explicando que ela
--     "entra no distrato".
--   É esta migration.
--
-- O QUE O DISTRATO ACRESCENTA AOS OUTROS QUATRO: UM VENCIMENTO.
--   Premiação, reembolso e diária são pagos no ciclo normal; a nota fiscal é
--   paga quando é paga. O distrato tem PRAZO DE PAGAMENTO acordado com quem
--   saiu — "em 30 dias corridos" —, e esse prazo é parte do pedido, não uma
--   combinação por fora.
--
--   ⚠️ NÃO CONFUNDIR COM `prazo_em`. Aquele é o relógio das 48 HORAS QUE O CFO
--   tem para decidir, e vale para todos os tipos. Este é quando o DINHEIRO
--   vence, e só o distrato tem. Os dois convivem porque medem coisas
--   diferentes: um cobra a assinatura, o outro cobra o pagamento.
--
-- POR QUE `vencimento_em` É COLUNA GERADA:
--   Porque `data_ocorrencia + vencimento_dias` é imutável e não tem por que ser
--   gravada por alguém. Derivada no banco, a data vencida NUNCA discorda dos
--   dias corridos que a originaram — nem num insert feito à mão pelo SQL
--   Editor, nem se um service futuro esquecer de recalculá-la. E quando
--   qualquer um dos dois é NULL (ou seja, em todo tipo que não é distrato) o
--   resultado é NULL: a coluna fica inerte sozinha, sem precisar de check.
--
--   DIAS CORRIDOS, e é o que `date + int` faz no Postgres: 15/09 + 30 é 15/10,
--   sem pular fim de semana nem feriado. Dias úteis exigiriam calendário, e o
--   acordo com quem sai não é feito nessa moeda.
--
-- POR QUE `data_ocorrencia` É REUSADA COMO A DATA DA SAÍDA:
--   A coluna já existe desde a 0057 e já significa exatamente isto — "o dia em
--   que o fato de fato ocorreu, que não é o dia do pedido". Criar
--   `data_saida` ao lado dela seria duas colunas para um conceito só, e a
--   segunda ficaria NULL em quatro dos cinco tipos.
--
-- O DISTRATO NÃO ENTRA NA FOLHA, e isto não é detalhe de implementação:
--   a RESCISÃO (0072/0073) já é o acerto do mês da saída — dias trabalhados,
--   créditos, adiantamentos e faltas. Somar o distrato na folha da competência
--   pagaria a mesma coisa duas vezes. É o mesmo raciocínio que deixou a nota
--   fiscal fora de `TIPOS_DE_FOLHA`: para o PJ ela JÁ É o pagamento mensal.
--   `competencia_folha` continua NULL aqui, e o service não a carimba.
--
-- O QUE ESTA MIGRATION NÃO FAZ:
--   * NÃO toca `rescisoes_pagas`. Ela é append-only, imutável, e continua sendo
--     o RECIBO da baixa — o distrato é a ORDEM, e são coisas diferentes.
--   * NÃO cria policy de escrita. Como todos os tipos, o distrato é gravado
--     pelo backend com service_role; a policy de SELECT da 0056 já o cobre
--     inteiro (solicitante, beneficiário, RH/C-Level, as duas funções).
--   * NÃO cria agendador para o vencimento. "Vencido" é `vencimento_em < now()`
--     na leitura, como "expirado" já é para o `prazo_em` — não há pg_cron neste
--     projeto e esta migration não é a hora de introduzir um.
--   * NÃO registra a emissão do .docx de distrato. Aquilo é assunto de
--     `documentos_gerados` (0071), e continua como está.
-- ============================================================================

-- 1) O quinto tipo -------------------------------------------------------------
alter table public.solicitacoes_financeiras
  drop constraint if exists solicitacoes_financeiras_tipo_check;

alter table public.solicitacoes_financeiras
  add constraint solicitacoes_financeiras_tipo_check
  check (tipo in ('premiacao', 'reembolso', 'diaria', 'nota_fiscal', 'distrato'));

comment on column public.solicitacoes_financeiras.tipo is
  'premiacao | reembolso | diaria | nota_fiscal | distrato. Entram na folha da competencia_folha apenas reembolso e diaria — premiação é paga fora dela, a nota JÁ É o pagamento mensal do PJ, e o distrato duplicaria a rescisão.';

-- 2) O vencimento --------------------------------------------------------------
-- Duas instruções, e não uma com dois `add column`: a expressão da coluna
-- gerada precisa que `vencimento_dias` já exista quando ela é avaliada.
alter table public.solicitacoes_financeiras
  add column if not exists vencimento_dias int;

alter table public.solicitacoes_financeiras
  drop constraint if exists solicitacoes_vencimento_positivo;

alter table public.solicitacoes_financeiras
  add constraint solicitacoes_vencimento_positivo
  check (vencimento_dias is null or vencimento_dias > 0);

alter table public.solicitacoes_financeiras
  add column if not exists vencimento_em date
  generated always as (data_ocorrencia + vencimento_dias) stored;

comment on column public.solicitacoes_financeiras.vencimento_dias is
  'Só para distrato: quantos DIAS CORRIDOS depois da saída o valor vence. Corridos, não úteis — é a moeda do acordo com quem sai.';

comment on column public.solicitacoes_financeiras.vencimento_em is
  'DERIVADA de data_ocorrencia + vencimento_dias, nunca gravada. Não confundir com `prazo_em`: aquele é o relógio das 48h que o CFO tem para DECIDIR; este é quando o dinheiro VENCE. NULL em todo tipo que não é distrato.';

comment on column public.solicitacoes_financeiras.data_ocorrencia is
  'O dia do fato, que não é o dia do pedido. Na diária é o dia trabalhado; no distrato é a DATA DE SAÍDA, copiada de `desligamentos` pelo servidor.';

-- 3) O que o distrato exige -----------------------------------------------------
-- Forma inerte de sempre (`tipo <> 'x' or (…)`): a cláusula não toca os outros
-- quatro tipos, e um sexto tipo amanhã não precisa reescrever esta.
alter table public.solicitacoes_financeiras
  drop constraint if exists solicitacoes_distrato_completo;

alter table public.solicitacoes_financeiras
  add constraint solicitacoes_distrato_completo
  check (
    tipo <> 'distrato'
    or (
      -- Distrato é sempre de UMA PESSOA: quem saiu foi uma pessoa. A constraint
      -- `solicitacoes_equipe_so_premiacao` (0057) já barra o time; esta exige o
      -- beneficiário, que é o outro lado da mesma regra.
      beneficiario_id is not null
      and valor is not null and valor > 0
      -- A data da saída. Sem ela não há de quando contar o vencimento.
      and data_ocorrencia is not null
      and vencimento_dias is not null
      -- O que foi acordado, por extenso. Um distrato sem uma linha de
      -- explicação é um valor pedindo assinatura, e o CFO assina no escuro.
      and observacao is not null
    )
  );

-- 4) Um distrato aberto por saída ----------------------------------------------
-- Índice PARCIAL: só distratos, e só os vivos. Reabrir um distrato para a mesma
-- saída depois de excluir o anterior continua possível (é assim que se corrige
-- um valor errado), e recontratar e sair de novo gera outra `data_ocorrencia`,
-- portanto outro distrato — a mesma identidade que `rescisoes_pagas` usa.
create unique index if not exists solicitacoes_distrato_unico
  on public.solicitacoes_financeiras (beneficiario_id, data_ocorrencia)
  where tipo = 'distrato' and excluida_em is null;

-- 5) A consulta do financeiro --------------------------------------------------
-- "O que vence, e quando?" é a pergunta que a aba Distratos faz a cada abertura.
-- Sem índice, é varredura na tabela inteira de solicitações — o mesmo raciocínio
-- do índice parcial da folha (0057) e do da fila do CFO (0056).
create index if not exists solicitacoes_distrato_vencimento_idx
  on public.solicitacoes_financeiras (vencimento_em)
  where tipo = 'distrato' and excluida_em is null;

-- ============================================================================
-- FIM 0080.
-- ============================================================================
