-- ============================================================================
-- 0072_rescisoes.sql — a baixa da rescisão, imutável.
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- O PROBLEMA:
--   Quem é desligado SOME da folha no instante em que o RH grava a linha em
--   `desligamentos`. O `computarFolha` filtra por PRESENÇA de linha, sem olhar
--   a data — quem sai dia 20/09 desaparece da folha de setembro inteira,
--   inclusive dos 19 dias que trabalhou e dos reembolsos já aprovados naquela
--   competência. O dinheiro que a empresa deve não tem onde aparecer.
--
--   Três lugares do portal já apontavam para esta rescisão e nenhum a
--   construía: o quadro de recessos tira o desligado dizendo que "o saldo é
--   assunto de rescisão"; a importação de comissão recusa a dele dizendo que
--   "entra no distrato"; e o .docx do distrato afirma que se paga o mês da
--   saída sem que ninguém calcule quanto é.
--
-- O MODELO — E O QUE ESTA TABELA NÃO É:
--   A ordem de pagamento NÃO é gravada. Ela é DERIVADA a cada consulta, como a
--   folha: sai de `desligamentos` + `fichas`/`minimo_garantido` +
--   `adiantamentos` + `solicitacoes_financeiras` + `ausencias`. Assim, um
--   reembolso aprovado depois do desligamento entra sozinho, e corrigir a data
--   de saída refaz a conta.
--
--   Gravar no desligamento seria pior por dois motivos concretos: a rota
--   `/desligar` é REENTRANTE por design (é por ela que o RH troca o motivo
--   'pendente' das 34 saídas importadas), então cada correção criaria uma ordem
--   nova; e `reverter` APAGA a linha de desligamento sem deixar rastro, o que
--   deixaria ordens órfãs apontando para gente que voltou.
--
--   O que se grava é só o FECHAMENTO: quando o financeiro paga, os números
--   daquele instante congelam aqui.
--
-- POR QUE APPEND-ONLY, no molde de `aceites_conduta` (0020) e
-- `documentos_gerados` (0071):
--   Registro de pagamento não é dado editável. Recusa UPDATE e DELETE em duas
--   camadas — `revoke` para o usuário final e o trigger `impede_alteracao()`,
--   que barra até a service_role. Corrigir uma baixa passa a exigir migration,
--   com rastro, que é o ponto.
--
-- POR QUE TABELA PRÓPRIA, e não `solicitacoes_financeiras` com tipo 'distrato':
--   A 0056 reservou o nome 'distrato' como o quinto tipo daquela mesa, e é uma
--   boa ideia — para um PEDIDO com prazo de 48h e aprovação do CFO. A rescisão
--   aqui é outra coisa: um cálculo derivado com baixa, sem pedido e sem prazo.
--   Encaixá-la lá exigiria inventar um fluxo de aprovação que não existe.
--   Quando o distrato virar pedido de verdade, ele nasce lá; esta tabela
--   continua sendo o recibo.
-- ============================================================================

create table if not exists public.rescisoes_pagas (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references auth.users (id) on delete cascade,
  -- A data da saída no momento da baixa. Faz parte da identidade da rescisão:
  -- quem é recontratado e sai de novo tem outra.
  data_saida     date not null,

  -- As parcelas CONGELADAS. Guardadas uma a uma, e não só o total, porque
  -- recibo que não se abre não serve de recibo: seis meses depois ninguém
  -- reconstrói de onde saiu o número, e a conta derivada já terá mudado.
  base           numeric(12,2) not null,
  dias_trabalhados int       not null,
  dias_recesso     int       not null,
  dias_falta       int       not null,
  creditos       numeric(12,2) not null,
  adiantamentos  numeric(12,2) not null,
  total          numeric(12,2) not null,

  pago_por       uuid references auth.users (id),
  pago_em        timestamptz not null default now()
);

comment on table public.rescisoes_pagas is
  'Baixa da rescisão: as parcelas congeladas no instante do pagamento. A ORDEM em si é derivada a cada consulta — esta tabela é o recibo, não a fonte. Append-only.';

comment on column public.rescisoes_pagas.data_saida is
  'A data de saída no momento da baixa. Entra na identidade porque quem é recontratado e sai de novo tem outra rescisão. Corrigir a data DEPOIS de pagar deixa esta linha com a data antiga, e a nova aparece como não paga — de propósito: os números mudaram, e alguém precisa olhar.';

-- Uma baixa por saída. Recontratar e sair de novo gera outra; clicar duas vezes
-- em "Marcar paga" não gera.
create unique index if not exists rescisoes_pagas_pessoa_saida
  on public.rescisoes_pagas (user_id, data_saida);

alter table public.rescisoes_pagas enable row level security;

-- SELECT: o dono lê a própria; RH e C-Level, e as duas funções do financeiro,
-- leem todas. É o mesmo conjunto que enxerga a aba.
drop policy if exists rescisoes_pagas_select on public.rescisoes_pagas;
create policy rescisoes_pagas_select
  on public.rescisoes_pagas for select to authenticated
  using (
    user_id = auth.uid()
    or public.current_papel() in ('rh', 'cfo')
    or public.current_funcao() in ('financeiro', 'aprovador_financeiro')
  );

-- Sem policy de escrita: quem grava é o backend com a service_role.
revoke insert, update, delete on public.rescisoes_pagas from authenticated;

-- Camada 2 da imutabilidade: nem a service_role altera ou apaga.
-- `impede_alteracao()` já existe desde a 0020.
drop trigger if exists rescisoes_pagas_imutavel on public.rescisoes_pagas;
create trigger rescisoes_pagas_imutavel
  before update or delete on public.rescisoes_pagas
  for each row execute function public.impede_alteracao();
