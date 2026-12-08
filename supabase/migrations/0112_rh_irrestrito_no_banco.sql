-- ============================================================================
-- 0112_rh_irrestrito_no_banco.sql — a concessão do RH irrestrito passa a valer
-- também na RLS: o papel `rh` lê e escreve qualquer tabela do schema `public`.
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- O QUE FALTAVA:
--   `backend/src/lib/rhIrrestrito.ts` já diz, desde a sua criação, que o papel
--   `rh` não recebe 403 de guarda de autorização nenhuma — e as 169 guardas do
--   portal herdam isso. Só que o portal não fala com o banco apenas pelo
--   backend: o frontend lê e ESCREVE direto com a anon key, e ali quem autoriza
--   não é guarda de rota, é a RLS. A RLS nunca soube da concessão.
--
--   O resultado era um RH que atravessava o Express e batia na policy. Esta
--   migration fecha essa metade, em duas camadas, porque autorização no Postgres
--   tem duas:
--
--     1. PRIVILÉGIO DE TABELA (`grant`) — vem ANTES da RLS. Policy em tabela
--        sem privilégio não é consultada: o erro é `permission denied`, e
--        várias tabelas do portal tinham `revoke insert, update, delete` como
--        camada extra.
--     2. POLICY (`create policy`) — decide a LINHA. Uma por tabela,
--        `for all`, com `using` e `with check` iguais: `rh_irrestrito()`.
--
--   As duas são necessárias e nenhuma basta.
--
-- INCLUI POR PADRÃO, igual à concessão do código:
--   O laço da seção 4 varre `pg_class`. Tabela NOVA entra na concessão sozinha,
--   sem ninguém precisar lembrar dela — do mesmo jeito que rota nova que use
--   `requireRole` já nasce com a concessão. Para excluir alguma, o nome vai para
--   `rh_irrestrito_excecoes()`, e o motivo tem de estar escrito lá.
--
-- ⚠️ O PREÇO DO `grant`, E POR QUE A SEÇÃO 3 EXISTE:
--   `authenticated` é UM papel do Postgres, compartilhado por todo mundo que
--   está logado — não há papel por pessoa. Então `grant` não concede ao RH:
--   concede a `authenticated` inteiro, e é a RLS que separa. Onde um `revoke`
--   era a ÚNICA coisa segurando a escrita, devolver o privilégio abre a porta
--   para todos. Foi o caso de `profiles`, e lá o buraco era escalonamento de
--   privilégio direto:
--
--     update public.profiles set papel = 'rh' where id = auth.uid();
--
--   A policy `profiles_update_own` (0001) já autoriza essa LINHA — o que
--   impedia a escrita era o privilégio de coluna, `grant update (nome)`. A
--   seção 3 renasce essa trava como trigger antes de qualquer `grant` rodar.
--
--   Conferido tabela por tabela: fora de `profiles`, toda tabela que tinha
--   `revoke insert, update, delete` tem SÓ policy de `select` — para quem não é
--   RH a RLS continua recusando a escrita, agora como camada única.
--
-- ⚠️ AS SEIS TABELAS DE FORA — ver `rh_irrestrito_excecoes()` na seção 2.
--   Quatro por anonimato do NR-1 e duas por valor jurídico. O CLAUDE.md e o
--   §4 do docs/ARCHITECTURE.md tratam anonimato como requisito de arquitetura,
--   não como detalhe de implementação, e uma concessão de papel não revoga um
--   requisito.
--
-- O LIMITE ESTÁ TESTADO em `frontend/src/test/rh-irrestrito-no-banco.test.ts`.
-- ============================================================================


-- ────────────────────────────────────────────────────────────────────────────
-- 1) rh_irrestrito() — o gêmeo no banco de backend/src/lib/rhIrrestrito.ts
--
--    Está numa função só pelo MESMO motivo que a de lá: é o único lugar para
--    revogar. Trocar o corpo por `select false` desliga as 70+ policies de uma
--    vez, sem caçar policy nenhuma.
--
--    `security definer` porque ela chama `current_papel()`, que lê `profiles`
--    ignorando RLS — sem isso, uma policy de `profiles` que a consultasse
--    entraria em recursão (é a mesma razão da 0001).
--    `coalesce` porque `current_papel()` devolve NULL para quem tem linha em
--    `desligamentos` (0052): desligado não herda a concessão.
-- ────────────────────────────────────────────────────────────────────────────
create or replace function public.rh_irrestrito()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(public.current_papel() = 'rh', false);
$$;

comment on function public.rh_irrestrito() is
  'A concessão do RH irrestrito no banco — o gêmeo de backend/src/lib/rhIrrestrito.ts. Usada no using/with check da policy rh_irrestrito_total de toda tabela do schema public, menos as de rh_irrestrito_excecoes(). Para revogar a concessão INTEIRA, troque o corpo por `select false`.';

revoke all on function public.rh_irrestrito() from public, anon;
grant execute on function public.rh_irrestrito() to authenticated, service_role;


-- ────────────────────────────────────────────────────────────────────────────
-- 2) rh_irrestrito_excecoes() — as seis que a concessão NÃO alcança
--
--    A lista vive no banco, e não solta dentro do laço, para que a consulta
--    "o que o RH não alcança?" tenha resposta em SQL, auditável, em vez de
--    depender de alguém reler esta migration.
--
--    ANONIMATO NR-1 (§4 do ARCHITECTURE, cabeçalhos das 0018/0091/0096):
--      nr1_respostas        — a resposta crua. A saída do RH é o agregado com
--                             k-anonimato (n >= 5), nunca a linha.
--      nr1_respostas_itens  — as 18 afirmações, uma a uma. Um vetor de 18
--                             posições em escala de 5 é praticamente único: quem
--                             souber como UMA pessoa respondeu acha a linha dela
--                             e lê o resto.
--      nr1_participacao     — quem respondeu, e em que data. É a outra ponta da
--                             correlação; sozinha ela é inofensiva, junto com a
--                             resposta crua ela identifica.
--      nr1_meu_resultado    — a ÚNICA tabela do módulo que liga pessoa a
--                             resposta, e existe só para a pessoa reler o
--                             PRÓPRIO resultado. A 0096 diz, em letras
--                             garrafais, que não há policy para rh/cfo e que
--                             "isso é deliberado e é o ponto todo da tabela".
--                             As afirmações 13, 14 e 15 são as de assédio.
--
--    VALOR JURÍDICO (§7 e §15, 0002 e 0020):
--      aceites_conduta      — prova de que a pessoa aceitou AQUELA versão
--                             daquele documento, com hash. Prova editável não é
--                             prova. O trigger `impede_alteracao()` da 0020
--                             recusa até o service_role, e continua intacto.
--      politica_versoes     — a versão aceita, do outro lado do aceite. Alterar
--                             o conteúdo de uma versão já aceita faria o aceite
--                             passar a provar outra coisa.
--
--    O que NÃO está aqui, e por quê:
--      denuncias            — a tabela não tem NENHUMA coluna de identidade
--                             (0009), e `created_at` é DATE sem hora. O
--                             anonimato dela é estrutural: não há o que o RH
--                             possa ler ali que revele quem denunciou. Então a
--                             concessão a alcança, e serve para o RH responder,
--                             reclassificar e concluir o relato.
-- ────────────────────────────────────────────────────────────────────────────
create or replace function public.rh_irrestrito_excecoes()
returns text[]
language sql
immutable
as $$
  select array[
    'nr1_respostas',
    'nr1_respostas_itens',
    'nr1_participacao',
    'nr1_meu_resultado',
    'aceites_conduta',
    'politica_versoes'
  ]::text[];
$$;

comment on function public.rh_irrestrito_excecoes() is
  'As tabelas do schema public que a concessão do RH irrestrito NÃO alcança: quatro por anonimato do NR-1 e duas por valor jurídico append-only. Acrescentar nome aqui exclui a tabela do laço da 0112 e do grant; o motivo tem de ir junto, no comentário da seção 2 da 0112.';


-- ────────────────────────────────────────────────────────────────────────────
-- 3) AS TRAVAS QUE SOBREVIVEM À CONCESSÃO — antes de qualquer `grant`
--
--    Esta seção vem ANTES da 4 de propósito: a 4 devolve o privilégio de
--    escrita, e estas duas triggers são o que impede esse privilégio de virar
--    buraco. Na ordem inversa, existiria uma janela com a porta aberta.
--
--    As duas valem para o USUÁRIO FINAL, não para o service_role: a condição é
--    `auth.uid() is null`, que é o caso do backend (`supabaseAdmin`, chave
--    service_role sem JWT de pessoa), do SQL Editor e da trigger
--    `handle_new_user` do Auth. São esses três que marcam `protegido` e
--    administram papel — trava que pegasse eles quebraria o próprio portal.
-- ────────────────────────────────────────────────────────────────────────────

-- 3a) profiles — a trava de PRIVILÉGIO DE COLUNA renasce como trigger ---------
--
-- A 0001 fez `revoke update on profiles from authenticated` seguido de
-- `grant update (nome)`, e a 0029 avisa em letras garrafais para NUNCA conceder
-- update às colunas de senha provisória: sem isso a pessoa zera a própria flag
-- com a anon key e sai do gate de primeira senha sozinha. A 0074 depende do
-- mesmo mecanismo para `protegido`.
--
-- O `grant update` que o RH precisa apaga as três de uma vez. A trigger as
-- devolve com a MESMA regra de antes — quem não é RH altera só `nome` — e a
-- compara pelo registro INTEIRO menos `nome`, não por lista de colunas. Coluna
-- nova nasce protegida, como nascia no esquema de privilégio: era essa a
-- propriedade boa da 0001, e ela não podia se perder na tradução.
create or replace function public.profiles_trava_administrativa()
returns trigger
language plpgsql
security definer
set search_path = public, auth
as $$
begin
  -- Sem usuário final por trás: service_role, SQL Editor ou a trigger do Auth.
  if auth.uid() is null then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;

  if tg_op = 'DELETE' then
    -- 0074: apagar a conta de administração tranca o portal para fora, e quem
    -- consertaria é ela. O backend recusa isso em `recusarSeProtegida`, que de
    -- propósito NÃO consulta a concessão; pela anon key o RH não passaria lá.
    if old.protegido then
      raise exception 'A conta de administração do portal não pode ser excluída pelo portal (ver 0074).';
    end if;
    return old;
  end if;

  if tg_op = 'INSERT' then
    if new.protegido then
      raise exception 'A marca `protegido` só é posta por migration (ver 0074).';
    end if;
    return new;
  end if;

  -- UPDATE de quem não tem a concessão: só `nome`, como na 0001.
  if not public.rh_irrestrito() then
    if to_jsonb(new) - 'nome' <> to_jsonb(old) - 'nome' then
      raise exception 'Só o próprio nome pode ser alterado aqui. Papel, setor, função e as colunas de credencial são administrativos (ver 0001 e 0029).';
    end if;
    return new;
  end if;

  -- E o que nem a concessão alcança (0074): a marca em si nunca muda pela
  -- tela, e a conta marcada não tem o acesso dela alterado. "Se o RH pudesse
  -- desmarcar pela tela, a proteção valeria dois cliques em vez de um."
  if new.protegido is distinct from old.protegido then
    raise exception 'A marca `protegido` só muda por migration, com rastro (ver 0074).';
  end if;

  if old.protegido and (
       new.papel             is distinct from old.papel
    or new.setor             is distinct from old.setor
    or new.funcao_especifica is distinct from old.funcao_especifica
  ) then
    raise exception 'A conta de administração do portal não pode ter o perfil de acesso alterado (ver 0074).';
  end if;

  return new;
end $$;

comment on function public.profiles_trava_administrativa() is
  'Substitui, como trigger, a trava de privilégio de coluna da 0001 (`grant update (nome)`), que a 0112 precisou derrubar para o RH escrever em papel/setor. Quem não tem a concessão altera só `nome`; nem quem tem escreve em `protegido` nem mexe no acesso da conta protegida. Vale só para usuário final — service_role e SQL Editor passam.';

drop trigger if exists profiles_trava_administrativa on public.profiles;
create trigger profiles_trava_administrativa
  before insert or update or delete on public.profiles
  for each row execute function public.profiles_trava_administrativa();

-- 3b) desligamentos — a conta protegida não é desligada pelo portal -----------
--
-- Desligar banha a conta no Auth por 100 anos e, como `current_papel()` devolve
-- NULL para quem tem linha aqui, a pessoa perde o papel de RH no mesmo instante
-- e não consegue reverter — a rota exige `requireRole('rh')`. É a primeira das
-- três ações que a 0074 recusa, e a única que se faz escrevendo em OUTRA tabela.
create or replace function public.desligamentos_respeita_protegido()
returns trigger
language plpgsql
security definer
set search_path = public, auth
as $$
begin
  if auth.uid() is null then
    return new;
  end if;

  if exists (
    select 1 from public.profiles p
     where p.id = new.user_id
       and p.protegido
  ) then
    raise exception 'A conta de administração do portal não pode ser desligada pelo portal (ver 0074).';
  end if;

  return new;
end $$;

comment on function public.desligamentos_respeita_protegido() is
  'Espelha no banco o `recusarSeProtegida` do backend para a ação de desligar — necessário porque a 0112 dá ao RH escrita direta em desligamentos pela anon key, sem passar pelo service. Vale só para usuário final.';

drop trigger if exists desligamentos_respeita_protegido on public.desligamentos;
create trigger desligamentos_respeita_protegido
  before insert or update on public.desligamentos
  for each row execute function public.desligamentos_respeita_protegido();


-- ────────────────────────────────────────────────────────────────────────────
-- 4) A CONCESSÃO, TABELA POR TABELA
--
--    Varre `pg_class` em vez de listar nomes: é isso que faz tabela nova entrar
--    sozinha. `relkind = 'r'` deixa de fora view e matview, que não têm policy
--    própria — quem decide nelas é a tabela de baixo.
--
--    O `relrowsecurity` não é zelo: policy em tabela SEM RLS não vale nada, mas
--    o `grant` que vem junto vale — e abriria a tabela para `authenticated`
--    inteiro, não só para o RH. Tabela sem RLS é defeito anterior a esta
--    migration, e o lugar de consertar é a migration que a criou; aqui ela é
--    pulada com `warning` em vez de ser escancarada em silêncio.
-- ────────────────────────────────────────────────────────────────────────────
do $$
declare
  r             record;
  n_concedidas  int := 0;
  n_excecoes    int := 0;
  n_sem_rls     int := 0;
begin
  for r in
    select c.relname, c.relrowsecurity
      from pg_class c
      join pg_namespace ns on ns.oid = c.relnamespace
     where ns.nspname = 'public'
       and c.relkind  = 'r'
     order by c.relname
  loop
    if r.relname = any (public.rh_irrestrito_excecoes()) then
      n_excecoes := n_excecoes + 1;
      continue;
    end if;

    if not r.relrowsecurity then
      raise warning 'rh_irrestrito: public.% está SEM RLS — pulada (o grant abriria ela para todo authenticated).', r.relname;
      n_sem_rls := n_sem_rls + 1;
      continue;
    end if;

    execute format('drop policy if exists rh_irrestrito_total on public.%I', r.relname);
    execute format(
      'create policy rh_irrestrito_total on public.%I for all to authenticated '
      'using (public.rh_irrestrito()) with check (public.rh_irrestrito())',
      r.relname
    );
    execute format(
      'grant select, insert, update, delete on public.%I to authenticated',
      r.relname
    );

    n_concedidas := n_concedidas + 1;
  end loop;

  raise notice 'rh_irrestrito: % tabelas na concessão, % exceções, % sem RLS.',
    n_concedidas, n_excecoes, n_sem_rls;
end $$;

-- As sequências que servem de DEFAULT de coluna. `denuncia_seq` é a única hoje,
-- e `gerar_protocolo()` a consome como invoker: sem este privilégio o INSERT do
-- RH em `denuncias` morre em `permission denied for sequence`. Número de
-- sequência não é dado — queimar um não revela nem estraga nada.
grant usage, select on all sequences in schema public to authenticated;


-- ────────────────────────────────────────────────────────────────────────────
-- 5) AS TRILHAS APPEND-ONLY OPERACIONAIS — o trigger passa a admitir o RH
--
--    Quatro tabelas de histórico têm `impede_alteracao()` (0020), que explode em
--    qualquer UPDATE/DELETE, inclusive do service_role. O `grant` da seção 4
--    não as alcança: privilégio e policy são conferidos antes, e o trigger
--    depois. Sem esta seção, o RH levaria `Registro imutável` nelas.
--
--    O trigger não é derrubado — é TROCADO por uma variante que abre exceção
--    para a concessão e para mais ninguém. O service_role continua recusado, e
--    isso é de propósito: o código do portal não tem motivo para reescrever
--    histórico, e a única porta nova é uma pessoa com papel `rh`, autenticada.
--
--    `aceites_conduta` e `politica_versoes` NÃO entram aqui. São as duas
--    exceções de valor jurídico da seção 2, e seguem no trigger original.
-- ────────────────────────────────────────────────────────────────────────────
create or replace function public.impede_alteracao_salvo_rh()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.rh_irrestrito() then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;
  raise exception 'Registro imutável (%).', tg_table_name;
end $$;

comment on function public.impede_alteracao_salvo_rh() is
  'Variante de impede_alteracao() para as trilhas append-only OPERACIONAIS: recusa todo UPDATE/DELETE, inclusive do service_role, menos o de quem tem a concessão do RH irrestrito. As trilhas de valor jurídico (aceites_conduta, politica_versoes) seguem no trigger original, que não abre exceção para ninguém.';

do $$
declare
  t    text;
  nome text;
begin
  foreach t in array array[
    'solicitacoes_eventos',   -- 0056, histórico da solicitação financeira
    'requisicao_eventos',     -- 0062, histórico da requisição de vaga
    'documentos_gerados',     -- 0071, contrato/NDA/distrato emitidos
    'rescisoes_pagas'         -- 0072, rescisão já paga
  ]::text[]
  loop
    if to_regclass(format('public.%I', t)) is null then
      raise warning 'rh_irrestrito: public.% não existe — trigger não trocado.', t;
      continue;
    end if;

    nome := t || '_imutavel';
    execute format('drop trigger if exists %I on public.%I', nome, t);
    execute format(
      'create trigger %I before update or delete on public.%I '
      'for each row execute function public.impede_alteracao_salvo_rh()',
      nome, t
    );
  end loop;
end $$;


-- ────────────────────────────────────────────────────────────────────────────
-- 6) AS EXCEÇÕES, REAFIRMADAS
--
--    O laço da seção 4 já as pula, então nada aqui muda o estado de hoje. Elas
--    estão escritas de novo porque um `grant ... on all tables in schema public`
--    numa migration futura — a forma mais natural de alguém "simplificar" a
--    seção 4 — pegaria as seis sem passar pelo laço e sem erro nenhum. Este
--    bloco é o que torna isso visível: fica junto da lista, e o teste
--    `rh-irrestrito-no-banco.test.ts` exige que cada nome apareça aqui.
--
-- ⚠️ CADA UM PASSA POR `to_regclass` ANTES DE RODAR, e não é zelo.
--    Versão registrada no histórico do CLI não garante tabela existindo: em
--    produção a 0079 está registrada e `saida_equipamentos` não existe, e foi
--    isso que abortou o primeiro deploy da 0109 em 06/10/2026 — levando junto o
--    deploy das edge functions, que depende do job de migrations. `revoke` numa
--    tabela ausente é exatamente o mesmo erro. A 0096 (`nr1_meu_resultado`) é a
--    candidata óbvia aqui: ela é bem mais nova que o último estado conhecido do
--    remoto. `execute` com a string literal, e não `format`, para o nome da
--    tabela continuar legível no arquivo — é por ele que o teste confere.
-- ────────────────────────────────────────────────────────────────────────────
do $$
begin
  -- NR-1 — o cru nunca sai; a saída é o agregado com k-anonimato.
  if to_regclass('public.nr1_respostas') is not null then
    execute 'revoke all on public.nr1_respostas from authenticated, anon';
  end if;

  if to_regclass('public.nr1_respostas_itens') is not null then
    execute 'revoke all on public.nr1_respostas_itens from authenticated, anon';
  end if;

  -- Quem respondeu e em que data: select só do dono (0018), escrita do backend.
  if to_regclass('public.nr1_participacao') is not null then
    execute 'revoke insert, update, delete on public.nr1_participacao from authenticated, anon';
  end if;

  -- A cópia identificada do próprio resultado: select só do dono (0096).
  if to_regclass('public.nr1_meu_resultado') is not null then
    execute 'revoke insert, update, delete on public.nr1_meu_resultado from authenticated, anon';
  end if;

  -- Trilhas de valor jurídico: select de trilha, escrita só do backend, e o
  -- trigger da 0020 recusando UPDATE/DELETE até dele.
  if to_regclass('public.aceites_conduta') is not null then
    execute 'revoke insert, update, delete on public.aceites_conduta from authenticated';
  end if;

  if to_regclass('public.politica_versoes') is not null then
    execute 'revoke insert, update, delete on public.politica_versoes from authenticated';
  end if;
end $$;

do $$
declare t text;
begin
  foreach t in array public.rh_irrestrito_excecoes()
  loop
    if to_regclass(format('public.%I', t)) is not null then
      execute format('drop policy if exists rh_irrestrito_total on public.%I', t);
    end if;
  end loop;
end $$;


-- ────────────────────────────────────────────────────────────────────────────
-- 7) Conferência — o que rodou
-- ────────────────────────────────────────────────────────────────────────────
do $$
declare
  n_pol  int;
  n_exc  int;
begin
  select count(*) into n_pol
    from pg_policies
   where schemaname = 'public' and policyname = 'rh_irrestrito_total';

  n_exc := array_length(public.rh_irrestrito_excecoes(), 1);

  raise notice '----------------------------------------------------------';
  raise notice 'RH irrestrito no banco: % tabelas com a policy, % exceções.', n_pol, n_exc;
  raise notice 'Para revogar TUDO: troque o corpo de public.rh_irrestrito()';
  raise notice 'por `select false` — as % policies param de autorizar juntas.', n_pol;
  raise notice '----------------------------------------------------------';

  if n_pol = 0 then
    raise warning 'NENHUMA policy criada — confira os warnings de RLS acima.';
  end if;
end $$;

-- ============================================================================
-- FIM 0112.
-- ============================================================================
