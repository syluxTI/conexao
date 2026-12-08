-- ============================================================================
-- 0071_documentos_gerados_e_estado.sql — numeração estável do NDA e a UF na ficha.
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- O PEDIDO:
--   O módulo Cadastro passa a gerar o Contrato e o NDA em .docx. Duas coisas
--   faltavam no banco para isso.
--
-- 1) `fichas.estado` — a UF de quem assina.
--
--    O NDA qualifica a PARTE RECEPTORA com endereço, bairro, cidade, estado e
--    CEP. A ficha tinha tudo menos o estado, e o sistema antigo resolvia
--    escrevendo "Brasília" e "DF" FIXOS no documento de todo mundo — inclusive
--    de quem mora em Valparaíso de Goiás, que é vizinha e comum entre os
--    prestadores. Errar a UF é errar a qualificação da parte num termo assinado.
--
--    A coluna nasce NULA nas fichas existentes, e é assim que tem de ser: o
--    documento sai com o estado em branco até alguém preencher a ficha, em vez
--    de sair com uma UF inventada. Ver a regra de dado legado no CLAUDE.md.
--
-- 2) `documentos_gerados` — o número do NDA, estável.
--
--    O sistema antigo numera pela POSIÇÃO da pessoa na lista alfabética de
--    ativos: `ndaNum(i)` é o índice da linha. Quando alguém é desligado, ou
--    entra alguém cujo nome ordena antes, o número de todo mundo depois dela
--    muda. Um NDA assinado e arquivado como nº 007/2026 passa a aparecer como
--    008/2026 no portal — o papel na gaveta e a tela discordam, e não há como
--    saber qual está certo.
--
--    Aqui o número nasce na PRIMEIRA emissão e fica. Reemitir o mesmo NDA
--    devolve o mesmo número, quantas vezes for.
--
-- POR QUE APPEND-ONLY, no molde de `aceites_conduta` (0020):
--    O número de um documento assinado não é dado editável. A tabela recusa
--    UPDATE e DELETE em duas camadas — `revoke` para o usuário final e o
--    trigger `impede_alteracao()`, que barra até a service_role. Corrigir um
--    número passa a exigir uma migration, com rastro, que é o ponto.
--
-- O QUE ESTA MIGRATION NÃO FAZ:
--    Não guarda o ARQUIVO gerado. O .docx é montado no navegador e baixado; o
--    documento que importa é o ASSINADO, e esse o RH já reenvia como anexo da
--    ficha (`ficha_arquivos`, 0028). Guardar o não-assinado criaria duas
--    versões do mesmo contrato na mesma tela.
-- ============================================================================

-- 1) fichas.estado -----------------------------------------------------------
alter table public.fichas
  add column if not exists estado text;

comment on column public.fichas.estado is
  'UF de duas letras. Nasceu com a geração do NDA (0071); nula nas fichas anteriores — o documento sai com o campo em branco até alguém preencher, em vez de inventar "DF".';

-- 2) documentos_gerados ------------------------------------------------------
create table if not exists public.documentos_gerados (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  tipo        text not null check (tipo in ('nda', 'contrato')),
  numero      int  not null,
  ano         int  not null,
  gerado_por  uuid references auth.users (id),
  gerado_em   timestamptz not null default now()
);

comment on table public.documentos_gerados is
  'Número de documento por prestador e tipo. Nasce na PRIMEIRA emissão e nunca muda: é o número que vai para o papel assinado. Append-only.';

-- Um número por pessoa e tipo: é o que torna a reemissão idempotente.
create unique index if not exists documentos_gerados_pessoa_tipo
  on public.documentos_gerados (user_id, tipo);

-- E o número não se repete dentro do ano — a rede que pega uma corrida entre
-- dois RH clicando ao mesmo tempo, caso a trava abaixo falhe.
create unique index if not exists documentos_gerados_sequencia
  on public.documentos_gerados (tipo, ano, numero);

alter table public.documentos_gerados enable row level security;

-- SELECT: o dono lê o próprio número; RH e C-Level leem todos.
drop policy if exists documentos_gerados_select on public.documentos_gerados;
create policy documentos_gerados_select
  on public.documentos_gerados for select to authenticated
  using ( user_id = auth.uid() or public.current_papel() in ('rh', 'cfo') );

-- Sem policy de escrita: quem grava é o backend com a service_role.
revoke insert, update, delete on public.documentos_gerados from authenticated;

-- Camada 2 da imutabilidade: nem a service_role altera ou apaga.
-- `impede_alteracao()` já existe desde a 0020.
drop trigger if exists documentos_gerados_imutavel on public.documentos_gerados;
create trigger documentos_gerados_imutavel
  before update or delete on public.documentos_gerados
  for each row execute function public.impede_alteracao();

-- 3) numero_do_documento() ---------------------------------------------------
-- Devolve o número JÁ EMITIDO desta pessoa para este tipo; se não houver,
-- aloca o próximo do ano e grava.
--
-- A trava de transação existe porque `max(numero) + 1` lido por dois RH ao
-- mesmo tempo dá o mesmo número para os dois. Ela é por (tipo, ano), então não
-- serializa emissões de tipos ou anos diferentes.
--
-- Reemitir NÃO gasta número novo, e por isso uma geração que falhe depois da
-- alocação (ficha incompleta, por exemplo) não abre buraco na sequência: a
-- próxima tentativa da mesma pessoa reusa a linha que já existe.
create or replace function public.numero_do_documento(
  pessoa   uuid,
  tipo_doc text,
  autor    uuid
)
returns table (numero int, ano int)
language plpgsql
security definer
set search_path = public
as $$
declare
  ja        record;
  ano_atual int := extract(year from current_date)::int;
  proximo   int;
begin
  if tipo_doc not in ('nda', 'contrato') then
    raise exception 'Tipo de documento inválido: %', tipo_doc;
  end if;

  select d.numero, d.ano into ja
    from public.documentos_gerados d
   where d.user_id = pessoa and d.tipo = tipo_doc;

  if found then
    numero := ja.numero;
    ano    := ja.ano;
    return next;
    return;
  end if;

  perform pg_advisory_xact_lock(hashtext(tipo_doc || ':' || ano_atual::text));

  select coalesce(max(d.numero), 0) + 1 into proximo
    from public.documentos_gerados d
   where d.tipo = tipo_doc and d.ano = ano_atual;

  insert into public.documentos_gerados (user_id, tipo, numero, ano, gerado_por)
  values (pessoa, tipo_doc, proximo, ano_atual, autor);

  numero := proximo;
  ano    := ano_atual;
  return next;
end $$;

comment on function public.numero_do_documento(uuid, text, uuid) is
  'Número estável de documento: devolve o já emitido ou aloca o próximo do ano. Idempotente por (pessoa, tipo).';

-- Só o backend chama, com a service_role. O navegador não precisa disto.
revoke execute on function public.numero_do_documento(uuid, text, uuid) from public, anon, authenticated;
