-- ============================================================================
-- 0076_diaria_categoria_operacao.sql — o banco aceita a categoria Operação da
-- tabela oficial de diárias, e recusa o par que a tabela marca como N/A.
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- O PROBLEMA:
--   A tabela oficial de diárias tem QUATRO colunas (Operação, Líderes,
--   Produção, Limpeza), e o servidor passou a gravar 'operacao' — mas o check
--   `solicitacoes_diaria_completa` da 0057 só conhecia o vocabulário antigo
--   ('lideranca', 'producao', 'limpeza'). Toda diária de Operação morria no
--   Postgres: função nova sobre banco antigo, o erro clássico deste repo.
--
-- O MODELO:
--   O vocabulário do check acompanha `CATEGORIAS_DIARIA` (frontend, backend e
--   edge function). 'lideranca' continua: é a chave das diárias já gravadas e
--   agora rotula a coluna "Líderes". E viagem + limpeza é N/A na tabela
--   oficial — o servidor já recusa; o check recusa também, para um insert à
--   mão pelo SQL Editor não criar a diária que a tabela diz não existir.
--
-- O QUE NÃO FAZ:
--   Não mexe nas diárias gravadas. O valor delas foi carimbado no pedido, pela
--   tabela vigente à época — reescrever pagamento passado não é papel de
--   migration. Por isso o `not valid`: o check vale para toda escrita daqui em
--   diante e não reavalia o passado — uma limpeza+viagem antiga (o vocabulário
--   velho permitia) não pode derrubar a migration que conserta o presente.
-- ============================================================================

alter table public.solicitacoes_financeiras
  drop constraint if exists solicitacoes_diaria_completa;

alter table public.solicitacoes_financeiras
  add constraint solicitacoes_diaria_completa
  check (
    tipo <> 'diaria'
    or (
      beneficiario_id is not null
      and valor is not null and valor > 0
      and motivo is not null
      and data_ocorrencia is not null
      and categoria in ('operacao', 'lideranca', 'producao', 'limpeza')
      and contexto  in ('interno_dia_util', 'externo_ou_fds', 'viagem')
      -- N/A na tabela oficial: não existe diária de viagem para a Limpeza.
      and not (categoria = 'limpeza' and contexto = 'viagem')
    )
  ) not valid;

comment on column public.solicitacoes_financeiras.categoria is
  'Só para diária: operacao | lideranca | producao | limpeza — a coluna da tabela oficial de valores ("lideranca" exibe como "Líderes"), escolhida por quem solicita — NÃO derivada de profiles.setor, que é texto livre e não usa esse vocabulário.';
