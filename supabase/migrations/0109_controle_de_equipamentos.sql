-- ============================================================================
-- 0109_controle_de_equipamentos.sql — o que a pessoa recebeu ao entrar, e o
-- que devolveu ao sair, num registro só.
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- O PROBLEMA:
--   A 0079 criou `saida_equipamentos`: a lista do que a pessoa tem a devolver,
--   DIGITADA NA SAÍDA. A entrega, na admissão, não tinha registro nenhum — e a
--   lista da saída dependia da memória de quem conduzia o desligamento.
--
-- O MODELO — UM ITEM, DA ENTREGA À DEVOLUÇÃO:
--   `equipamentos` tem uma linha por item entregue. Nasce `em_uso` na entrada
--   e termina `devolvido` ou `nao_devolvido` na saída. A aba Saída do Cadastro
--   passa a ler ESTA tabela: o que foi entregue e não voltou já aparece na
--   lista de devolução, sem ninguém redigitar.
--
--   `entregue_em` NULL é "não registrado na entrada": o item que só apareceu
--   na saída, ou que veio da `saida_equipamentos` antiga (seção 4).
--
-- POR QUE A FK É PARA `auth.users`, E NÃO PARA `desligamentos` (como a 0079):
--   Porque o item existe ANTES da saída. E `reverter` um desligamento apaga a
--   linha de `desligamentos` — com a FK de lá, o notebook de quem voltou para a
--   empresa sumiria do registro, e ele continua com a pessoa.
--
-- QUEM LÊ E QUEM ESCREVE:
--   RH, C-Level e a função Financeiro — os três leem E escrevem (decisão do
--   usuário). A escrita passa pelo backend com service_role, atrás de
--   `requireAcesso`; o banco só tem a policy de leitura.
--
--   A função CFO (`aprovador_financeiro`) NÃO entra, ao contrário da 0079: o
--   pedido foi "visível apenas para C-Level, RH e Financeiro". O que ela lia de
--   equipamento era pela `saida_equipamentos`, que nenhuma tela dela consulta.
--
-- O QUE ESTA MIGRATION NÃO FAZ:
--   * NÃO apaga `saida_equipamentos`. As linhas são COPIADAS para cá com o
--     mesmo id (seção 4), e a tabela antiga fica como estava, só sem escrita
--     nova. Apagar dado é decisão separada, e irreversível.
--   * NÃO cria cadastro de ativos/patrimônio. O item continua texto livre; o
--     nº de série é um campo, não uma chave.
--   * NÃO cria policy de escrita, nem no bucket.
-- ============================================================================

-- 1) Os equipamentos ----------------------------------------------------------
create table if not exists public.equipamentos (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,

  descricao   text not null,
  quantidade  int  not null default 1 check (quantidade > 0),
  -- Nº de série ou de patrimônio. Texto livre: cada fabricante tem um formato.
  numero_serie text,
  -- Valor do item, para o Financeiro descontar ou cobrar o que não voltar.
  valor       numeric(12,2) check (valor is null or valor >= 0),

  -- A ENTREGA. Data NULL = não registrado na entrada (ver o cabeçalho).
  entregue_em     date,
  estado_entrega  text check (estado_entrega is null
                              or estado_entrega in ('novo', 'bom', 'regular', 'avariado')),
  -- O termo de entrega assinado: key no bucket privado `equipamentos-termos`,
  -- NUNCA URL (§6 da ARCHITECTURE) — o backend assina por 5 minutos.
  termo_path  text,
  termo_nome  text,

  -- A DEVOLUÇÃO.
  status      text not null default 'em_uso'
              check (status in ('em_uso', 'devolvido', 'nao_devolvido')),
  devolvido_em      date,
  estado_devolucao  text check (estado_devolucao is null
                                or estado_devolucao in ('novo', 'bom', 'regular', 'avariado')),

  observacao  text,

  registrado_por  uuid references auth.users (id),
  -- Quem deu a baixa (devolvido ou não devolvido). NULL enquanto em uso.
  baixa_por       uuid references auth.users (id),

  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),

  -- Data e estado de devolução só existem no item devolvido. Em uso ou não
  -- devolvido, uma data de devolução é a contradição que faz alguém desconfiar
  -- do registro inteiro — o service limpa, e o banco recusa se ele esquecer.
  constraint equipamentos_devolucao_coerente
    check (status = 'devolvido' or (devolvido_em is null and estado_devolucao is null))
);

comment on table public.equipamentos is
  'Equipamentos entregues a cada pessoa: uma linha por item, da entrega (em_uso) à devolução (devolvido | nao_devolvido). A aba Saída do Cadastro lê daqui. Substitui `saida_equipamentos` (0079), cujas linhas foram copiadas com o mesmo id.';

comment on column public.equipamentos.status is
  'em_uso | devolvido | nao_devolvido. "nao_devolvido" é TERMINAL e continua visível: é dívida em aberto, o que o Financeiro precisa ver antes do distrato.';

comment on column public.equipamentos.entregue_em is
  'Data da entrega. NULL = não registrado na entrada: item acrescentado só na saída, ou vindo da `saida_equipamentos` antiga.';

comment on column public.equipamentos.termo_path is
  'Key do termo de entrega no bucket privado `equipamentos-termos`. NÃO é URL: o backend confere o acesso e devolve signed URL de 5 minutos.';

alter table public.equipamentos enable row level security;

drop policy if exists equipamentos_select on public.equipamentos;
create policy equipamentos_select
  on public.equipamentos for select to authenticated
  using (
    public.current_papel() in ('rh', 'cfo')
    or public.current_funcao() = 'financeiro'
  );

revoke insert, update, delete on public.equipamentos from authenticated;

-- A pergunta da aba Saída e do Controle: "os itens desta pessoa, na ordem".
create index if not exists equipamentos_pessoa_idx
  on public.equipamentos (user_id, created_at);

-- O filtro do Controle: "o que ainda está com alguém".
create index if not exists equipamentos_status_idx
  on public.equipamentos (status);

-- 2) O `updated_at` -----------------------------------------------------------
create or replace function public.equipamentos_tocar_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists equipamentos_updated_at on public.equipamentos;
create trigger equipamentos_updated_at
  before update on public.equipamentos
  for each row execute function public.equipamentos_tocar_updated_at();

-- 3) O bucket do termo de entrega ---------------------------------------------
--    PRIVADO e SEM POLICY, como `metas-anexos` (0086) e `comprovantes` (0057):
--    o acesso é só pelo backend com service_role. Bucket próprio porque termo
--    de entrega de equipamento não divide prazo de retenção com nota fiscal.
insert into storage.buckets (id, name, public)
values ('equipamentos-termos', 'equipamentos-termos', false)
on conflict (id) do nothing;

-- 4) O que já estava em `saida_equipamentos` -----------------------------------
--    Copiado com o MESMO id, e `on conflict do nothing`: rodar de novo não
--    duplica nem sobrescreve o que já foi editado aqui. 'pendente' (a
--    devolver) vira 'em_uso' — o item ainda está com a pessoa.
--
--    SÓ SE A TABELA EXISTIR. Em produção a 0079 está registrada no histórico,
--    mas `saida_equipamentos` não existe — e o primeiro deploy desta migration
--    abortou aqui, levando junto o deploy das edge functions. O plpgsql só
--    resolve a tabela quando executa o comando, então o ramo que não roda não
--    quebra. Sem a tabela, não há linha antiga a copiar.
do $$
begin
  if to_regclass('public.saida_equipamentos') is null then
    raise notice '0109: saida_equipamentos não existe — nada a copiar.';
    return;
  end if;

  insert into public.equipamentos
    (id, user_id, descricao, quantidade, status, devolvido_em, observacao,
     registrado_por, created_at, updated_at)
  select
    se.id,
    se.user_id,
    se.descricao,
    se.quantidade,
    case se.status when 'pendente' then 'em_uso' else se.status end,
    case when se.status = 'devolvido' then se.devolvido_em end,
    se.observacao,
    se.registrado_por,
    se.created_at,
    se.created_at
  from public.saida_equipamentos se
  on conflict (id) do nothing;

  comment on table public.saida_equipamentos is
    'SUBSTITUÍDA por `equipamentos` (0109), para onde as linhas foram copiadas com o mesmo id. Nada escreve mais aqui; a tabela fica só como registro do que existia antes.';
end;
$$;

-- ============================================================================
-- FIM 0109.
-- ============================================================================
