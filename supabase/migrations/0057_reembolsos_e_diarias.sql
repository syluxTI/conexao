-- ============================================================================
-- 0057_reembolsos_e_diarias.sql — o segundo e o terceiro tipo de solicitação.
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- O QUE MUDA:
--   `solicitacoes_financeiras.tipo` passa a aceitar 'reembolso' e 'diaria', ao
--   lado de 'premiacao'. É o que a 0056 prometeu: tipo novo ALARGA o check e
--   traz as próprias colunas, em vez de ganhar tabela própria. Toda a máquina
--   de aprovação — as 48h, a trilha imutável, a fila do CFO, as policies de
--   leitura — já existe e não é tocada aqui.
--
-- A DIFERENÇA QUE ESTES DOIS TRAZEM: ELES ENTRAM NA FOLHA.
--   Premiação não entrava (PIX e voucher são pagos fora dela). Reembolso e
--   diária entram, e é isso que exige a coluna `competencia_folha` — a
--   competência é carimbada NA APROVAÇÃO e não derivada da data do pedido,
--   porque um reembolso pedido em 30/09 e aprovado em 02/10 é despesa de
--   outubro na prática: é quando a empresa decidiu pagá-lo.
--
-- ONDE O VALOR É SOMADO — NÃO AQUI, E NÃO EM `folha_ajustes`:
--   Em `computarFolha`, com query própria, exatamente como a 0055 fez com a
--   falta e pelas mesmas duas razões: (a) `folha_ajustes` é o que o RH digita
--   à mão, e somar automático ali faz o número aparecer no formulário como se
--   alguém o tivesse lançado — a primeira edição manual o apaga sem aviso;
--   (b) a folha inteira já é DERIVADA a cada consulta, então reprovar um
--   reembolso lançado por engano volta a refletir sozinho.
--
--   O efeito colateral é o requisito §14 de graça: o valor na folha carrega a
--   solicitação que o gerou, porque ele é lido dela a cada abertura da tela.
--
-- POR QUE A CATEGORIA DA DIÁRIA NÃO SAI DO SETOR:
--   A tabela de valores usa Liderança / Produção / Limpeza, e o portal tem dez
--   setores — nenhum chamado "Produção". Um mapa setor→categoria seria um
--   palpite sobre texto livre (`profiles.setor` sempre foi digitado à mão) e
--   erraria calado, pagando a diária errada. Decisão do usuário: quem solicita
--   escolhe a categoria, e o setor continua sendo o dado de organização.
-- ============================================================================

-- 1) Os tipos novos --------------------------------------------------------------
alter table public.solicitacoes_financeiras
  drop constraint if exists solicitacoes_financeiras_tipo_check;

alter table public.solicitacoes_financeiras
  add constraint solicitacoes_financeiras_tipo_check
  check (tipo in ('premiacao', 'reembolso', 'diaria'));

comment on column public.solicitacoes_financeiras.tipo is
  'premiacao | reembolso | diaria. Cresce a cada fase; reembolso e diaria entram na folha da competencia_folha, premiacao não.';

-- 2) As colunas de cada tipo ------------------------------------------------------
alter table public.solicitacoes_financeiras
  -- Diária: o dia em que ela de fato ocorreu, que não é o dia do pedido. O
  -- líder lança depois do fato, e é a data do fato que responde "de novo?".
  add column if not exists data_ocorrencia date,
  -- Diária: as duas dimensões que definem o valor na tabela do §8.
  add column if not exists categoria text,
  add column if not exists contexto  text,
  -- Reembolso: o comprovante da despesa, no bucket privado da seção 5.
  add column if not exists comprovante_path text,
  add column if not exists comprovante_nome text,
  -- Reembolso e diária: em que folha o valor cai. NULL até a aprovação.
  add column if not exists competencia_folha date;

comment on column public.solicitacoes_financeiras.competencia_folha is
  'Primeiro dia do mês em cuja folha o valor aprovado entra. Carimbada NA APROVAÇÃO, não na solicitação: o que decide a competência é quando a empresa assumiu a despesa. NULL enquanto não houver decisão, e para tipos que não entram na folha.';

comment on column public.solicitacoes_financeiras.categoria is
  'Só para diária: lideranca | producao | limpeza. É a linha da tabela de valores, escolhida por quem solicita — NÃO derivada de profiles.setor, que é texto livre e não usa esse vocabulário.';

comment on column public.solicitacoes_financeiras.contexto is
  'Só para diária: interno_dia_util | externo_ou_fds | viagem. Com a categoria, determina o valor — que sai da tabela do servidor, nunca do corpo da requisição.';

-- 3) O que cada tipo exige ---------------------------------------------------------
-- Um check por tipo, todos na forma `tipo <> 'x' or (…)`: a cláusula fica
-- inerte para os outros tipos, e um tipo novo amanhã não precisa reescrever as
-- regras dos anteriores.
alter table public.solicitacoes_financeiras
  drop constraint if exists solicitacoes_reembolso_completo;

alter table public.solicitacoes_financeiras
  add constraint solicitacoes_reembolso_completo
  check (
    tipo <> 'reembolso'
    or (
      -- Reembolso é sempre para UMA PESSOA: quem adiantou o dinheiro do
      -- próprio bolso foi uma pessoa, e é a ela que se devolve. "Time" não
      -- tem conta bancária.
      beneficiario_id is not null
      and valor is not null and valor > 0
      and motivo is not null
      and observacao is not null
    )
  );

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
      and categoria in ('lideranca', 'producao', 'limpeza')
      and contexto  in ('interno_dia_util', 'externo_ou_fds', 'viagem')
    )
  );

-- A premiação continua podendo ser de time; os outros dois, não. A constraint
-- XOR da 0056 já garante "pessoa OU time"; esta diz qual tipo aceita time.
alter table public.solicitacoes_financeiras
  drop constraint if exists solicitacoes_equipe_so_premiacao;

alter table public.solicitacoes_financeiras
  add constraint solicitacoes_equipe_so_premiacao
  check (equipe is null or tipo = 'premiacao');

-- 4) Índice da folha ---------------------------------------------------------------
-- `computarFolha` passa a perguntar, a cada abertura da tela de Pagamentos:
-- "o que foi aprovado para esta competência?". Sem índice, é varredura na
-- tabela inteira de solicitações a cada consulta — o mesmo raciocínio do
-- índice parcial que a 0055 criou para as faltas.
create index if not exists solicitacoes_folha_idx
  on public.solicitacoes_financeiras (competencia_folha, tipo)
  where status in ('aprovada', 'recebida');

-- 5) Bucket dos comprovantes -------------------------------------------------------
-- PRIVADO, e SEM POLICY NENHUMA — como `documentos`, `curriculos` e `blog`. O
-- acesso é só pelo backend com service_role, que confere quem pode ver e
-- devolve signed URL de curta duração.
--
-- Bucket próprio, e não `documentos-pessoais`: aquele tem policy que libera o
-- dono a ler tudo sob a pasta dele, e mistura documento de ficha (retenção
-- trabalhista) com comprovante de despesa (retenção fiscal). Categorias com
-- prazos diferentes não devem dividir bucket.
insert into storage.buckets (id, name, public)
values ('comprovantes', 'comprovantes', false)
on conflict (id) do nothing;

-- 6) O que esta migration NÃO faz ---------------------------------------------------
-- * NÃO cria policy de escrita em `solicitacoes_financeiras` — segue tudo pelo
--   backend, como na 0056.
-- * NÃO toca a policy de SELECT: os cinco casos da 0056 (solicitante,
--   beneficiário, líder do setor, RH/C-Level, as duas funções) já são
--   exatamente as permissões que o §7 e o §8 pedem para reembolso e diária.
--   Conferido item a item, não presumido.
-- * NÃO toca `folha_ajustes`. A coluna `comissao` continua sendo o lançamento
--   manual do RH; a comissão importada de planilha é a fase 3, e vai entrar
--   derivada, ao lado desta.
-- * NÃO cria a coluna de Distratos nem a de NF: fases 3 e 4.

-- ============================================================================
-- FIM 0057.
-- ============================================================================
