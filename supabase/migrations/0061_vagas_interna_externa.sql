-- ============================================================================
-- 0061_vagas_interna_externa.sql — o eixo interna × externa, e as 9 vagas.
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- DE ONDE ISTO VEM:
--   Do portal antigo (o protótipo de página única). A 0010 já nasceu dele — as
--   sete etapas batem uma a uma, e `visibilidade = 'sigilosa'` é o cadeado roxo
--   de lá. O que não veio foi o eixo que sustenta a operação da BRL Talentos:
--
--     vaga INTERNA  → contratação da própria BRL;
--     vaga EXTERNA  → recrutamento vendido a um cliente, que gera RECEITA
--                     (um valor na abertura e outro no fechamento).
--
--   Sem esse eixo, a aba "Financeiro BRL Talentos" do original não tem de onde
--   sair, e as duas naturezas de vaga ficam indistinguíveis na mesma lista.
--
-- A REGRA DE VISIBILIDADE DO ORIGINAL, AGORA NO BANCO:
--   O protótipo decide com
--     `if (v.sigilosa) return role==='rh'; return role==='rh' || v.tipo==='interna';`
--   ou seja: vaga externa é do RH, e o líder nunca a vê.
--
--   Lá isso é JavaScript de tela — o líder alcança a lista inteira pelo
--   DevTools. Aqui vira policy: a promessa que o texto da tela já faz ("vagas
--   externas, dos clientes BRL Talentos, são restritas ao RH") passa a ser
--   verdade. É o mesmo movimento que a 0053 fez com o recorte de coluna da
--   ficha: o que é regra de acesso mora no banco, não no React.
--
-- O C-LEVEL ENTRA JUNTO DO RH, e o original não o menciona porque não tem esse
-- papel. Aqui ele já lê a vaga sigilosa desde a 0010, e a receita de cliente é
-- exatamente o tipo de dado que o C-Level acompanha. Manter a dupla `rh, cfo`
-- preserva a coerência do portal.
-- ============================================================================

-- 1) As colunas do eixo ---------------------------------------------------------
alter table public.vagas
  -- Interna é o padrão: o portal existe primeiro para a BRL contratar. Uma vaga
  -- que nasce sem tipo declarado é da casa, não de cliente.
  add column if not exists tipo             text not null default 'interna',
  add column if not exists cliente          text,
  add column if not exists valor_abertura   numeric(12,2),
  add column if not exists valor_fechamento numeric(12,2),
  -- O badge vermelho "PRIORIDADE" do original.
  add column if not exists prioridade       boolean not null default false;

-- `add column if not exists` não aceita check inline de forma idempotente: as
-- constraints vão à parte, recriadas a cada execução (padrão da 0026 e da 0053).
alter table public.vagas drop constraint if exists vagas_tipo_check;
alter table public.vagas
  add constraint vagas_tipo_check check (tipo in ('interna', 'externa'));

-- Vaga externa é, por definição, de um cliente. Sem cliente ela não aparece na
-- aba Financeiro (que agrupa por cliente) e vira receita órfã na planilha de
-- ninguém — erro de digitação que só se descobre no fechamento do mês.
alter table public.vagas drop constraint if exists vagas_externa_tem_cliente;
alter table public.vagas
  add constraint vagas_externa_tem_cliente
  check (tipo <> 'externa' or cliente is not null);

-- Receita não é negativa, e não existe em vaga interna: a BRL não fatura de si
-- mesma. Deixar o valor solto ali produziria um total inflado na aba Financeiro
-- sem nenhuma linha que o explique.
alter table public.vagas drop constraint if exists vagas_valores_coerentes;
alter table public.vagas
  add constraint vagas_valores_coerentes
  check (
    (valor_abertura is null or valor_abertura >= 0)
    and (valor_fechamento is null or valor_fechamento >= 0)
    and (tipo = 'externa' or (valor_abertura is null and valor_fechamento is null))
  );

comment on column public.vagas.tipo is
  'interna (contratação da própria BRL) | externa (recrutamento vendido a cliente, com receita). Externa é restrita a RH/C-Level pela policy de select.';
comment on column public.vagas.cliente is
  'Nome do cliente da BRL Talentos. Obrigatório na vaga externa, nulo na interna.';

-- 2) A visibilidade passa a conhecer o tipo -------------------------------------
-- O líder continua vendo a vaga interna visível, e passa a NÃO ver a externa.
-- Nada muda para RH e C-Level.
drop policy if exists vagas_select on public.vagas;
create policy vagas_select
  on public.vagas for select to authenticated
  using (
    public.current_papel() in ('rh', 'cfo')
    or (
      public.current_papel() = 'lider'
      and visibilidade = 'visivel'
      and tipo = 'interna'
    )
  );

-- Índice da aba Financeiro: ela pergunta "quais externas já fecharam?" a cada
-- abertura. Parcial, no padrão do índice de faltas da 0055.
create index if not exists vagas_externas_fechadas_idx
  on public.vagas (cliente, preenchimento)
  where tipo = 'externa' and status = 'fechada';

-- 3) As nove vagas do portal antigo ---------------------------------------------
-- Dados de negócio, e por isso entram por migration e não por script solto — o
-- mesmo caminho da 0040 (squads) e da 0054 (pesquisas do sistema antigo).
--
-- Transcritas literalmente do seed `var VAGAS=[…]` do protótipo: todas internas,
-- todas abertas, SLA 30, sem líder e sem data de abertura (é o estado real de
-- lá, e inventar datas produziria SLA falso na tela já no primeiro acesso).
--
-- `abertura` fica NULA de propósito, contra o default `current_date` da 0010:
-- com data de hoje, as nove nasceriam com "30d restantes" como se tivessem sido
-- abertas agora. Nulo faz a tela mostrar "Definir abertura", que é a verdade e
-- é acionável pelo RH.
--
-- A chave natural é o CARGO: o protótipo não tem id estável (é 1..9 de um array),
-- e reaproveitá-lo aqui amarraria o Postgres a uma numeração de JavaScript.
insert into public.vagas (cargo, setor, tipo, status, etapa, sla_dias, abertura, visibilidade)
select v.cargo, v.setor, 'interna', 'aberta', 'divulgacao', 30, null, 'visivel'
from (values
  ('Desenvolvedor full stack (pleno ou sênior)', 'Tecnologia'),
  ('Consultor especialista em Marketing',        'Marketing'),
  ('Consultor generalista',                      'Consultoria'),
  ('Produtor de eventos pleno',                  'Eventos'),
  ('Consultor jurídico',                         'Jurídico'),
  ('Gestor de tráfego pago pleno',               'Marketing'),
  ('Analista financeiro',                        'Financeiro'),
  ('Assistente de cobrança',                     'Financeiro'),
  ('Coordenador de Marketing',                   'Marketing')
) as v(cargo, setor)
-- Sem `on conflict` porque não há unique em `cargo` (nem deve haver: a mesma
-- vaga pode reabrir no ano seguinte). O `not exists` dá a idempotência que
-- interessa — reaplicar a migration não duplica as nove.
where not exists (
  select 1 from public.vagas existente where existente.cargo = v.cargo
);

-- 4) O que esta migration NÃO faz ------------------------------------------------
-- * NÃO cria policy de escrita. Toda escrita segue pelo backend com
--   service_role, atrás de `requireRole('rh','cfo')` — como a 0010 deixou.
-- * NÃO mexe em `candidaturas` nem no bucket `curriculos`.
-- * NÃO cria as tabelas de candidatos entregues, banco de talentos ou
--   requisição de vaga: são as fases B e C.

-- ============================================================================
-- FIM 0061.
-- ============================================================================
