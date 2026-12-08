-- ============================================================================
-- 0126_aniversario_oculto_no_mapa.sql — o RH pode tirar um aniversário do mapa.
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- O QUE MUDA:
--   No mapa do time, o pop-up do dia passou a listar os TRÊS tipos de chip da
--   célula — evento da agenda, ausência e aniversário — e a deixar o RH mexer
--   em todos. Os dois primeiros já tinham por onde: `agenda_eventos` tem rota
--   de criar/editar/remover, e a ausência tem retroativo e cancelamento.
--
--   O aniversário não tinha. Ele é DERIVADO: vem de `fichas.nascimento`, pela
--   função `aniversarios_visiveis()` (0034). Não há linha para apagar, e apagar
--   a data de nascimento da ficha para limpar o calendário seria destruir o
--   cadastro de alguém por um motivo de aparência.
--
--   A saída é esta tabela: uma lista de quem NÃO aparece no mapa. A ficha fica
--   intacta, o Mural do Início (`mural_do_mes`, 0068) segue como está — ele é
--   outra tela, com outro escopo — e o RH pode desfazer.
--
-- QUEM PODE O QUÊ:
--   LER: ninguém pela anon key. A tabela não tem policy de select, e não
--   precisa: quem a consulta é a `aniversarios_visiveis()`, que é
--   `security definer` e por isso atravessa a RLS.
--
--   ESCREVER: ninguém por policy nominal — mas a 0112 (`rh_irrestrito_total`)
--   alcança toda tabela nova do schema `public` que não esteja na lista de
--   exceções, então o RH autenticado escreve direto. Isso é consistente com o
--   resto do portal e inofensivo aqui: o dado é "este bolo não aparece no
--   calendário", reversível e sem conteúdo sensível. A escrita pela TELA
--   continua passando pelo backend com `requireRole('rh')`, como em
--   `agenda_eventos` (0043).
--
-- O ANO CONTINUA NÃO SAINDO. O motivo da 0034 não mudou: devolver a data cheia
-- entregaria a idade do time inteiro a qualquer líder. A coluna nova é um
-- booleano, não uma data.
-- ============================================================================

create table if not exists public.agenda_aniversarios_ocultos (
  -- Um aniversário por pessoa, então a própria pessoa é a chave: ocultar duas
  -- vezes é a mesma linha, e o `on conflict do nothing` da rota não precisa
  -- inventar índice para funcionar.
  user_id    uuid primary key references public.profiles (id) on delete cascade,
  -- `on delete set null`: a ocultação sobrevive à saída de quem a fez — é
  -- rastro de auditoria, não dono do dado (o mesmo de `agenda_eventos.criado_por`).
  oculto_por uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

comment on table public.agenda_aniversarios_ocultos is
  'Aniversários que NÃO aparecem no mapa do time. O aniversário é derivado de fichas.nascimento (ver aniversarios_visiveis, 0034): como não há linha para apagar, ocultar é uma linha aqui — reversível, e sem tocar na ficha. Não afeta o Mural do Início (mural_do_mes, 0068).';

alter table public.agenda_aniversarios_ocultos enable row level security;

-- Sem policy nominal: a leitura é feita pela função `security definer` abaixo, e
-- a escrita pela tela passa pelo backend (service_role, após requireRole('rh')).
-- O RH autenticado alcança a tabela pela policy `rh_irrestrito_total` da 0112.

-- ── `aniversarios_visiveis()` ganha a coluna `oculto` ──────────────────────
--
-- `create or replace` NÃO serve aqui: mudar a lista de colunas de um
-- `returns table` muda a assinatura de retorno, e o Postgres recusa com
-- "cannot change return type of existing function". Tem de dropar primeiro — e
-- é seguro: a única chamadora é a aba Mapa do time, que sobe junto.
drop function if exists public.aniversarios_visiveis();

create function public.aniversarios_visiveis()
returns table (user_id uuid, nome text, dia smallint, mes smallint, oculto boolean)
language sql
security definer
set search_path = public
stable
as $$
  select
    p.id,
    p.nome,
    extract(day   from f.nascimento)::smallint,
    extract(month from f.nascimento)::smallint,
    (o.user_id is not null) as oculto
  from public.profiles p
  join public.fichas f on f.user_id = p.id
  left join public.agenda_aniversarios_ocultos o on o.user_id = p.id
  where f.nascimento is not null
    and (
      p.id = auth.uid()
      or public.current_papel() in ('rh', 'cfo')
      or p.gestor_id = auth.uid()
    )
    and not exists (
      select 1 from public.desligamentos d where d.user_id = p.id
    )
    -- O OCULTO SÓ CHEGA A QUEM PODE RESTAURÁ-LO.
    --
    -- A tela precisa dele para desenhar a linha apagada com o botão "voltar ao
    -- mapa" — sem isso, ocultar seria mão única e só um acesso ao SQL Editor
    -- desfaria. Mas mandá-lo a todo mundo e filtrar no frontend seria entregar
    -- ao líder exatamente o aniversário que o RH acabou de esconder, e o motivo
    -- de esconder pode ter sido um pedido da própria pessoa.
    and (o.user_id is null or public.rh_irrestrito())
$$;

comment on function public.aniversarios_visiveis() is
  'Aniversários para o mapa do time: nome, dia, mês e se está oculto — nunca o ano, para não expor a idade. Escopo idêntico ao de `profiles`: você, a sua equipe direta e, para RH/C-level, todo mundo. Quem está em agenda_aniversarios_ocultos (0126) só é devolvido ao RH, que é quem pode restaurar.';

-- `authenticated` executa; `anon` não. Sem isto a função ficaria acessível ao
-- visitante não logado da rota pública, que não tem nada a ver com o mapa.
revoke execute on function public.aniversarios_visiveis() from public, anon;
grant  execute on function public.aniversarios_visiveis() to authenticated;

-- ============================================================================
-- FIM 0126.
-- ============================================================================
