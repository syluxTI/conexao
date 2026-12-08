-- ============================================================================
-- 0056_solicitacoes_financeiras.sql — o EIXO de aprovação do CFO.
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- O PROBLEMA:
--   Premiação, reembolso, diária, nota fiscal e distrato são cinco pedidos
--   diferentes com UM destino comum: a mesa do CFO, que tem 48 horas para
--   aprovar ou reprovar, e um histórico que ninguém pode reescrever depois.
--   Modelados como cinco tabelas, seriam cinco relógios de 48h, cinco
--   trilhas de auditoria e cinco integrações com a folha — cinco lugares para
--   a mesma regra divergir.
--
-- O MODELO:
--   UMA tabela com discriminador `tipo`. O que é comum (quem pediu, para quem,
--   quanto, status, prazo, quem decidiu) são colunas de verdade; o que é de um
--   tipo só entra por `check` condicional. Esta migration abre com `tipo` aceitando
--   só 'premiacao' — os demais entram nas fases seguintes, cada um alargando o
--   check e trazendo o seu próprio `check` de campos obrigatórios.
--
-- POR QUE COLUNAS E NÃO UM `payload jsonb`:
--   O projeto inteiro usa coluna tipada com `check`, e a única exceção
--   (`solides_importacoes.dados_extraidos`) é estágio de parse, não dado de
--   negócio. Num jsonb, "valor" seria texto, o `sum()` da folha precisaria de
--   cast, e nenhum check pegaria um reembolso salvo sem valor.
--
-- POR QUE O CFO É UMA FUNÇÃO, E NÃO UM PAPEL NOVO:
--   `papel = 'cfo'` já existe e já significa C-LEVEL — é o que 52 cláusulas de
--   policy em 25 migrations comparam, e é assim que a tela o chama (ROLE_LABEL
--   em roles.ts diz "C-Level"). O que se quer agora é distinguir, DENTRO do
--   C-Level, a pessoa que assina a aprovação. Isso é exatamente o caso que a
--   0053 resolveu: papel principal + função ADICIONAL em coluna separada.
--
--   O valor não pode se chamar 'cfo': repetiria um valor de `papel` e quebraria
--   a disjunção que a 0053 estabelece como barreira (nenhum valor de um
--   vocabulário é aceito no outro). Daí `aprovador_financeiro` — feio de
--   propósito, porque descreve o que a função CONCEDE, e é isso que a lista de
--   `requireAcesso` do backend vai mostrar em cada rota. Na tela ele se chama
--   "CFO", e isso é assunto do FUNCAO_LABEL.
--
-- ⚠️ ESTA MIGRATION VAI SOZINHA, ANTES DO CÓDIGO — pelo mesmo motivo da 0053.
--   O `requireAuth` lê `profiles.funcao_especifica` a cada request e o backend
--   novo vai recusar rota de aprovação a quem não tiver a função. Conceder a
--   função antes do check existir faz o UPDATE falhar; publicar o código antes
--   do check deixa o CFO sem conseguir aprovar nada.
-- ============================================================================

-- 1) O vocabulário novo -------------------------------------------------------
-- `add column if not exists` não aceita check inline de forma idempotente: a
-- constraint vai à parte, recriada a cada execução (padrão da 0026 e da 0053).
alter table public.profiles
  drop constraint if exists profiles_funcao_especifica_check;

alter table public.profiles
  add constraint profiles_funcao_especifica_check
  check (funcao_especifica is null
         or funcao_especifica in ('financeiro', 'aprovador_financeiro'));

comment on column public.profiles.funcao_especifica is
  'Função ADICIONAL ao papel (financeiro | aprovador_financeiro), ou NULL. Não substitui `papel` nem é atribuível a ele: os dois vocabulários são disjuntos de propósito. "financeiro" lê folha e pagamento; "aprovador_financeiro" é o CFO, e é a única função que decide solicitação. Escrita só por service_role.';

-- Nada a fazer quanto a blindagem de escrita, e isso foi CONFERIDO: a 0001
-- (linhas 69-77) faz `revoke update on public.profiles from authenticated` e
-- devolve só `grant update (nome)`. A coluna já estava fora do alcance da anon
-- key desde a 0053; alargar o `check` não muda privilégio.

-- 2) O ESCOPO DO LÍDER É O GESTOR DIRETO, NÃO O SETOR --------------------------
-- Registrado aqui porque uma versão anterior desta migration usava
-- `sou_lider_do_setor(uuid)` — que NÃO EXISTE MAIS. A 0044 a criou, a 0045 a
-- removeu, e o comentário dela previu exatamente este erro:
--
--   "Função pendurada em migration é a que alguém volta a usar meses depois
--    achando que ainda vale a regra que ela representa."
--
-- A regra que vale é a da 0045: quem lidera enxerga os LIDERADOS
-- (`profiles.gestor_id`), e não o setor. Ela mediu o efeito antes de decidir —
-- em quatro dos cinco setores com líder, "liderados" e "pessoas do setor" são o
-- mesmo conjunto.
--
-- Aqui a regra cai bem por um motivo próprio: quem SOLICITA para alguém já é
-- limitado aos liderados pelo backend (`autorizarPessoa`). Ler pelo setor e
-- escrever pelo gestor deixaria o líder enxergando pedidos sobre os quais não
-- pode fazer nada — "exposição sem propósito", nas palavras da 0045.
--
-- Premiação de TIME não tem pessoa para checar. O líder que a abriu continua a
-- vendo por `solicitante_id = auth.uid()`, que é o caso real; ninguém precisa
-- de uma regra de setor só para isso.

-- 3) A solicitação -------------------------------------------------------------
create table if not exists public.solicitacoes_financeiras (
  id              uuid primary key default gen_random_uuid(),

  -- O discriminador. Cresce a cada fase; hoje só premiação.
  tipo            text not null check (tipo in ('premiacao')),

  solicitante_id  uuid not null references auth.users (id),

  -- O beneficiário é UMA PESSOA ou UM TIME, nunca os dois e nunca nenhum
  -- (constraint XOR mais abaixo). Time é texto livre de propósito: não existe
  -- entidade "equipe" no portal — o que existe são setores e squads, e premiar
  -- "o time do Focus" não cabe em nenhum dos dois.
  beneficiario_id uuid references auth.users (id),
  equipe          text,

  -- Setor do beneficiário. Para pessoa vem copiado do profile no momento do
  -- pedido (rastro histórico: quem muda de área depois não reescreve o passado);
  -- para time é escolhido por quem solicita.
  setor           text,

  -- NULL quando o prêmio não é dinheiro (Spa Day, voucher). Não é "zero": zero
  -- diria que a empresa gastou nada, e o que se quer dizer é "não se mede assim".
  valor           numeric(12,2) check (valor is null or valor >= 0),

  -- `motivo` é o mesmo SLOT em todos os tipos: a escolha feita numa lista curta.
  -- Para premiação é o PRÊMIO (pix_100…voucher_soho|outro); nas próximas fases
  -- será Uber/Estacionamento no reembolso e Turbo/Focus na diária. O vocabulário
  -- de cada tipo é validado no service, não aqui — um check com a união de todos
  -- os vocabulários deixaria 'uber' passar numa premiação.
  motivo          text,
  motivo_outro    text,

  -- O texto corrido: por que esta pessoa merece, como o valor foi gasto.
  observacao      text,

  status          text not null default 'aguardando_aprovacao'
                  check (status in ('aguardando_aprovacao', 'aprovada', 'reprovada', 'recebida')),

  -- O relógio das 48h. Default no BANCO, não no service: é o único jeito de a
  -- linha nunca nascer sem prazo, inclusive num insert feito à mão pelo SQL
  -- Editor. "Vencendo" e "expirada" são comparações com now() na LEITURA — não
  -- há job que vire status, e não deve haver: um pedido que passou do prazo
  -- continua aguardando aprovação, só que atrasado.
  prazo_em        timestamptz not null default (now() + interval '48 hours'),

  decidido_por    uuid references auth.users (id),
  decidido_em     timestamptz,
  justificativa_decisao text,

  -- §1: depois que o funcionário recebe o prêmio, o RH sinaliza. É um quinto
  -- estado do MESMO pedido, não uma tabela de entrega.
  recebida_por    uuid references auth.users (id),
  recebida_em     timestamptz,

  created_at      timestamptz not null default now(),

  -- Pessoa OU time. `<>` entre dois booleanos é XOR, e recusa os dois casos
  -- errados de uma vez: nenhum beneficiário, e beneficiário duplo.
  constraint solicitacoes_beneficiario_xor
    check ((beneficiario_id is null) <> (equipe is null)),

  -- Premiação sem prêmio não é premiação. E 'outro' sem o texto do "outro" é
  -- um prêmio que ninguém sabe qual é.
  constraint solicitacoes_premiacao_tem_premio
    check (tipo <> 'premiacao' or motivo is not null),
  constraint solicitacoes_outro_tem_texto
    check (motivo is distinct from 'outro' or motivo_outro is not null)
);

alter table public.solicitacoes_financeiras enable row level security;

comment on table public.solicitacoes_financeiras is
  'Eixo único das solicitações que dependem da aprovação do CFO. Uma linha por pedido, discriminada por `tipo`. Toda escrita passa pelo backend com service_role — não há policy de insert/update/delete.';

-- 4) Quem lê o quê (§13) -------------------------------------------------------
-- Uma policy só, com os cinco casos em OR, porque é uma decisão só: "esta linha
-- me diz respeito?". Separá-las em cinco policies daria o MESMO resultado (o
-- Postgres já faz OR entre policies permissivas) com cinco lugares para revisar.
--
-- Note que o BENEFICIÁRIO enxerga o próprio pedido desde a criação. É diferente
-- de `destaques`, onde o destacado NÃO vê a indicação — lá o sigilo existe
-- porque a divulgação é um evento do RH. Aqui o dinheiro é da pessoa: esconder
-- dela que existe um pedido em seu nome seria esconder o pagamento dela.
drop policy if exists solicitacoes_financeiras_select on public.solicitacoes_financeiras;
create policy solicitacoes_financeiras_select
  on public.solicitacoes_financeiras for select to authenticated
  using (
    solicitante_id = auth.uid()
    or beneficiario_id = auth.uid()
    or public.current_papel() in ('rh', 'cfo')
    or public.current_funcao() in ('financeiro', 'aprovador_financeiro')
    -- O líder, pelos LIDERADOS — a régua da 0045 (ver a seção 2). `is_gestor`
    -- devolve false para NULL, então a premiação de time não precisa de guarda.
    or public.is_gestor(beneficiario_id)
  );

-- Índices das duas perguntas que a tela faz o tempo todo.
create index if not exists solicitacoes_fila_idx
  on public.solicitacoes_financeiras (status, prazo_em)
  where status = 'aguardando_aprovacao';

create index if not exists solicitacoes_tipo_idx
  on public.solicitacoes_financeiras (tipo, created_at desc);

create index if not exists solicitacoes_beneficiario_idx
  on public.solicitacoes_financeiras (beneficiario_id, created_at desc);

-- 5) O histórico — append-only e IMUTÁVEL (§15) --------------------------------
-- "Nenhuma alteração relevante deverá apagar o histórico anterior" é um
-- requisito, e requisito de imutabilidade que depende de o código se comportar
-- não é imutabilidade. O padrão da casa para isso já existe em
-- `aceites_conduta` (0020): revoke (camada 1) + trigger (camada 2), e a camada 2
-- vale ATÉ para o service_role — que é justamente quem escreve aqui.
create table if not exists public.solicitacoes_eventos (
  id              uuid primary key default gen_random_uuid(),
  solicitacao_id  uuid not null references public.solicitacoes_financeiras (id) on delete cascade,
  autor_id        uuid not null references auth.users (id),

  acao            text not null
                  check (acao in ('criada', 'aprovada', 'reprovada', 'recebida')),

  status_anterior text,
  status_novo     text,
  valor_anterior  numeric(12,2),
  valor_novo      numeric(12,2),
  observacao      text,

  created_at      timestamptz not null default now()
);

alter table public.solicitacoes_eventos enable row level security;

comment on table public.solicitacoes_eventos is
  'Trilha append-only da vida de cada solicitação: quem, quando, o que mudou de/para. Imutável em duas camadas — nem o service_role altera ou apaga uma linha. Quem lê o evento é quem lê a solicitação.';

-- Quem enxerga a solicitação enxerga a trilha dela. Repetir os cinco casos aqui
-- seria duplicar a regra e deixar as duas versões divergirem na primeira
-- mudança; o `exists` delega, e o RLS da tabela referenciada é aplicado dentro
-- dele — a subconsulta só encontra a linha se a policy da seção 4 a liberar.
drop policy if exists solicitacoes_eventos_select on public.solicitacoes_eventos;
create policy solicitacoes_eventos_select
  on public.solicitacoes_eventos for select to authenticated
  using (
    exists (
      select 1 from public.solicitacoes_financeiras s
       where s.id = solicitacoes_eventos.solicitacao_id
    )
  );

-- IMUTABILIDADE camada 1: revoke (o `authenticated` nunca escreveu aqui; isto é
-- explícito para que uma policy futura de insert não baste sozinha).
revoke insert, update, delete on public.solicitacoes_eventos from authenticated;

-- IMUTABILIDADE camada 2: trigger, reusando a função genérica da 0020.
drop trigger if exists solicitacoes_eventos_imutavel on public.solicitacoes_eventos;
create trigger solicitacoes_eventos_imutavel
  before update or delete on public.solicitacoes_eventos
  for each row execute function public.impede_alteracao();

create index if not exists solicitacoes_eventos_trilha_idx
  on public.solicitacoes_eventos (solicitacao_id, created_at);

-- 6) O que esta migration NÃO faz ---------------------------------------------
-- * NÃO cria policy de insert/update/delete em `solicitacoes_financeiras`. Toda
--   escrita passa pelo backend com service_role, atrás de requireAuth +
--   requireRole/requireAcesso, com a autorização revalidada à mão no service —
--   o padrão de `destaques` e `adiantamentos`. A 0025 já mostrou onde dá a
--   única policy de insert do cliente que este projeto já teve: auto-aprovação.
-- * NÃO toca `folha_ajustes`, `computarFolha` nem nada de pagamento. Premiação
--   não entra na folha (PIX e voucher são pagos fora dela); reembolso e diária
--   entram, e isso é a fase 2.
-- * NÃO cria agendador. O prazo de 48h é uma coluna e uma comparação com now();
--   não há pg_cron neste projeto e esta migration não é a hora de introduzir um.
-- * NÃO concede a função a ninguém. Quem atribui é o RH, pela tela de Cadastro,
--   com um UPDATE de service_role — como já acontece com 'financeiro'.

-- ============================================================================
-- FIM 0056.
-- ============================================================================
