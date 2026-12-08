-- ============================================================================
-- 0108_comissao_como_solicitacao.sql — a comissão passa a ser um TIPO de
-- solicitação, com aprovação antes de entrar na folha.
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- O PEDIDO: criar comissão à mão (pessoa, valor, data) e só deixar o valor cair
-- na Folha de pagamentos DEPOIS de alguém aprovar.
--
-- POR QUE UM TIPO NOVO, E NÃO UMA COLUNA DE STATUS EM `comissao_itens`:
--   A comissão passou a ser uma coisa que se DECIDE, e tudo o que se decide
--   neste portal vive em `solicitacoes_financeiras` — é lá que estão a fila, o
--   veredicto, a trilha imutável que a §15 exige (`solicitacoes_eventos`, com
--   trigger que recusa DELETE até do service_role), a exclusão lógica e as
--   policies que já sabem quem vê o quê. Em `comissao_itens` tudo isso teria de
--   ser escrito de novo, e a trilha de quem aprovou o quê nasceria sem o
--   histórico que as outras seis têm desde a 0056.
--
--   O caminho da folha também já existe: aprovar carimba `competencia_folha`
--   (ver `decidir()` no service), e `computarFolha` soma por essa coluna. Era a
--   peça que faltava para "o valor cai direto na folha" significar algo
--   verificável em vez de um `update` solto.
--
-- AS COMISSÕES IMPORTADAS NÃO SE MEXEM.
--   `comissao_importacoes` e `comissao_itens` FICAM, com os dados que têm, e
--   `computarFolha` continua lendo as duas. A tela de importar planilha saiu do
--   portal por decisão de produto, mas o que já foi importado continua na folha
--   da competência dele — apagar isso mudaria folhas fechadas, e nenhuma
--   migration deste repositório faz isso. A coluna "Comissão" da folha passa a
--   ter DUAS fontes: o histórico importado e, daqui para frente, as comissões
--   aprovadas por esta via.
--
-- A DATA É A DO FATO, não a do lançamento: vai em `data_ocorrencia`, o mesmo
--   slot que a diária usa para o dia trabalhado e o distrato para a data de
--   saída. A competência da folha continua sendo carimbada na APROVAÇÃO, e não
--   derivada desta data — é quando a empresa assumiu o gasto que manda, a mesma
--   regra do reembolso (ver o comentário de `decidir()`).
--
-- ORDEM DE DEPLOY: o job de funções depende deste (deploy-supabase.yml). Banco
-- novo + função velha funciona (ninguém escreve 'comissao' ainda); função nova
-- + banco velho NÃO — o insert citaria um tipo que o check recusa, e o Postgres
-- derrubaria a escrita inteira.
-- ============================================================================

-- 1) O sétimo tipo ----------------------------------------------------------------
alter table public.solicitacoes_financeiras
  drop constraint if exists solicitacoes_financeiras_tipo_check;

alter table public.solicitacoes_financeiras
  add constraint solicitacoes_financeiras_tipo_check
  check (tipo in ('premiacao', 'reembolso', 'diaria', 'nota_fiscal', 'distrato', 'compra', 'comissao'));

-- 2) O que uma comissão precisa ter -----------------------------------------------
-- VALOR E DATA, sempre. Comissão sem valor não é lançamento, e sem data não há
-- como auditar a que período ela se refere — a competência da folha é a da
-- APROVAÇÃO, que é outra coisa e pode ser outro mês.
--
-- `motivo` fica de fora da exigência: o slot é obrigatório na tabela e a
-- comissão não tem catálogo (no reembolso é Uber/Estacionamento, na diária é
-- Turbo/Focus). O service grava 'comissao' ali, constante, e quem lê a tabela
-- não precisa de uma segunda palavra para dizer a mesma coisa que o tipo já diz.
alter table public.solicitacoes_financeiras
  drop constraint if exists solicitacoes_comissao_completa;

alter table public.solicitacoes_financeiras
  add constraint solicitacoes_comissao_completa
  check (
    tipo <> 'comissao'
    or (valor is not null and beneficiario_id is not null and data_ocorrencia is not null)
  );

comment on column public.solicitacoes_financeiras.tipo is
  'premiacao | reembolso | diaria | nota_fiscal | distrato | compra | comissao. Uma tabela para os sete, porque o que elas têm em comum é o que importa: quem pede, quem recebe, quanto, e a decisão. `comissao` (0108) é a criada à mão com aprovação — não confundir com `comissao_itens`, a planilha importada, que entra na folha sem passar por aprovação nenhuma.';

-- ============================================================================
-- FIM 0108.
-- ============================================================================
