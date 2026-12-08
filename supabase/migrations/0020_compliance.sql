-- ============================================================================
-- 0020_compliance.sql — Módulo Compliance: políticas versionadas + trilha de
-- aceite IMUTÁVEL com valor jurídico.
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo). Também RECONCILIA o esboço criado pela
-- 0002 (aceites_conduta com documento_id), como a 0018 fez com o NR-1.
--
-- ⚠️ VALOR JURÍDICO — as regras inegociáveis deste módulo:
--   1. `politica_versoes` e `aceites_conduta` são IMUTÁVEIS: além de RLS sem
--      policy de escrita + revoke, um trigger BEFORE UPDATE OR DELETE faz
--      `raise exception` — nem o service_role nem o SQL Editor conseguem
--      alterar ou apagar um aceite ou uma versão publicada.
--      (Única exceção, em politica_versoes: preencher um `hash_sha256` que
--      ainda esteja NULL, sem tocar em nenhum outro campo — backfill do hash
--      quando o pgcrypto não estava disponível no seed. O conteúdo, a versão
--      e as datas continuam intocáveis.)
--   2. Cada aceite grava user_id, politica_versao_id, `versao` (snapshot) e
--      `hash_sha256` (snapshot = SHA-256 do `conteudo` da versão aceita),
--      com `aceito_em` timestamptz. Prova de QUEM aceitou O QUÊ e QUANDO.
--   3. Histórico PRESERVADO: publicar nova versão = NOVA linha em
--      `politica_versoes` (nunca sobrescreve); só o ponteiro
--      `politicas.versao_atual_id` muda.
--
-- Convenção (padrão único do banco): escritas EXCLUSIVAS do backend
-- (service_role) atrás de requireAuth/requireRole; leituras via RLS.
-- ============================================================================

-- 0) pgcrypto — para calcular o SHA-256 do conteúdo no seed ------------------
--    Se a extensão não puder ser instalada, o seed grava hash NULL e o
--    backend calcula/persiste no primeiro aceite (via node:crypto).
do $$
begin
  create extension if not exists pgcrypto;
exception when others then
  raise notice 'pgcrypto indisponível — hash_sha256 do seed ficará NULL (o backend preenche).';
end $$;

-- Helper: SHA-256 em hex, tolerante à ausência/localização do pgcrypto.
-- digest(text, text) converte pelo encoding do banco (UTF-8) — o MESMO byte
-- stream que o backend usa no node:crypto (update(conteudo, 'utf8')).
create or replace function public.sha256_hex(p_texto text)
returns text
language plpgsql
immutable
as $$
begin
  return encode(digest(p_texto, 'sha256'), 'hex');
exception when undefined_function then
  begin
    return encode(extensions.digest(p_texto, 'sha256'), 'hex');
  exception when others then
    return null;
  end;
end $$;

-- 1) politicas — o "pai": uma linha por política, com ponteiro p/ versão atual
create table if not exists public.politicas (
  id               uuid primary key default gen_random_uuid(),
  chave            text not null unique,   -- slug estável (ex.: 'etica', 'lgpd')
  titulo           text not null,
  categoria        text,
  obrigatoria      boolean not null default true,
  ativo            boolean not null default true,
  versao_atual_id  uuid,                   -- FK adicionada abaixo (após politica_versoes)
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

alter table public.politicas enable row level security;

-- SELECT: qualquer autenticado (a política é pública dentro da empresa).
drop policy if exists politicas_select on public.politicas;
create policy politicas_select
  on public.politicas for select to authenticated
  using (true);

-- SEM policy de insert/update/delete (tudo via backend service_role, RH).

-- 2) politica_versoes — histórico IMUTÁVEL: cada publicação é uma NOVA linha --
create table if not exists public.politica_versoes (
  id           uuid primary key default gen_random_uuid(),
  politica_id  uuid not null references public.politicas (id) on delete cascade,
  versao       text not null,              -- ex.: '2026.1', '1.0'
  vigencia     date,                       -- início de vigência
  conteudo     text not null,              -- texto integral (markdown simples)
  resumo       text,
  termo        text,                       -- termo de aceite exibido ao assinar
  hash_sha256  text,                       -- SHA-256 do `conteudo` (prova de conteúdo)
  criado_por   uuid references auth.users (id),
  created_at   timestamptz not null default now(),
  unique (politica_id, versao)
);

alter table public.politica_versoes enable row level security;

-- SELECT: qualquer autenticado (precisa ler o texto para aceitar).
drop policy if exists politica_versoes_select on public.politica_versoes;
create policy politica_versoes_select
  on public.politica_versoes for select to authenticated
  using (true);

-- IMUTABILIDADE camada 1: sem policy de escrita + revoke do privilégio.
revoke insert, update, delete on public.politica_versoes from authenticated;

-- FK do ponteiro politicas.versao_atual_id → politica_versoes(id).
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'politicas_versao_atual_id_fkey'
      and conrelid = 'public.politicas'::regclass
  ) then
    alter table public.politicas
      add constraint politicas_versao_atual_id_fkey
      foreign key (versao_atual_id) references public.politica_versoes (id);
  end if;
end $$;

-- 3) Triggers de imutabilidade (camada 2 — bloqueia ATÉ o service_role) -------

-- Genérico: qualquer UPDATE/DELETE explode. Usado em aceites_conduta.
create or replace function public.impede_alteracao()
returns trigger
language plpgsql
as $$
begin
  raise exception 'Registro imutável (%).', TG_TABLE_NAME;
end $$;

-- Específico de politica_versoes: idem, com UMA exceção — preencher um
-- hash_sha256 que ainda é NULL, sem alterar NENHUM outro campo (backfill do
-- hash quando o pgcrypto não rodou no seed). Conteúdo/versão/datas: imutáveis.
create or replace function public.politica_versoes_imutavel()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'UPDATE'
     and old.hash_sha256 is null
     and new.hash_sha256 is not null
     and row(new.id, new.politica_id, new.versao, new.vigencia, new.conteudo,
             new.resumo, new.termo, new.criado_por, new.created_at)
       is not distinct from
         row(old.id, old.politica_id, old.versao, old.vigencia, old.conteudo,
             old.resumo, old.termo, old.criado_por, old.created_at)
  then
    return new;
  end if;
  raise exception 'Registro imutável (%).', TG_TABLE_NAME;
end $$;

drop trigger if exists politica_versoes_imutavel on public.politica_versoes;
create trigger politica_versoes_imutavel
  before update or delete on public.politica_versoes
  for each row execute function public.politica_versoes_imutavel();

-- 4) aceites_conduta — trilha de aceite (append-only, valor jurídico) ---------
--    Formato novo. Se a 0002 já criou o esboço (com documento_id), a
--    reconciliação abaixo adiciona as colunas novas e afrouxa as antigas.
create table if not exists public.aceites_conduta (
  id                  uuid primary key default gen_random_uuid(),
  user_id             uuid not null references auth.users (id),
  politica_id         uuid not null references public.politicas (id),
  politica_versao_id  uuid not null references public.politica_versoes (id),
  versao              text,          -- snapshot da versão aceita
  hash_sha256         text,          -- snapshot do SHA-256 do conteúdo aceito
  aceito_em           timestamptz not null default now()
);

-- Reconciliação com o esboço da 0002 (documento_id/versao/hash not null).
do $$
begin
  -- Colunas novas (no-op quando a tabela já nasceu no formato novo).
  alter table public.aceites_conduta
    add column if not exists politica_id uuid references public.politicas (id);
  alter table public.aceites_conduta
    add column if not exists politica_versao_id uuid references public.politica_versoes (id);
  alter table public.aceites_conduta add column if not exists versao      text;
  alter table public.aceites_conduta add column if not exists hash_sha256 text;
  alter table public.aceites_conduta
    add column if not exists aceito_em timestamptz not null default now();

  -- O esboço exigia documento_id/versao/hash not null — afrouxa (o histórico
  -- antigo, se existir, é preservado como está; nada é apagado).
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'aceites_conduta'
      and column_name = 'documento_id'
  ) then
    alter table public.aceites_conduta alter column documento_id drop not null;
  end if;
  alter table public.aceites_conduta alter column versao      drop not null;
  alter table public.aceites_conduta alter column hash_sha256 drop not null;

  -- politica_id/politica_versao_id NOT NULL só quando não há linhas legadas
  -- (linhas da 0002 não têm como ser migradas sem apagar — e apagar é vedado).
  if not exists (select 1 from public.aceites_conduta where politica_id is null) then
    alter table public.aceites_conduta alter column politica_id set not null;
  end if;
  if not exists (select 1 from public.aceites_conduta where politica_versao_id is null) then
    alter table public.aceites_conduta alter column politica_versao_id set not null;
  end if;
end $$;

alter table public.aceites_conduta enable row level security;

-- O INSERT direto do esboço da 0002 sai de cena: escrita SÓ pelo backend.
drop policy if exists aceites_insert_own on public.aceites_conduta;

-- SELECT: o dono vê os próprios aceites; RH/CFO veem todos (trilha).
drop policy if exists aceites_select_own on public.aceites_conduta;
create policy aceites_select_own
  on public.aceites_conduta for select to authenticated
  using ( user_id = auth.uid() or public.current_papel() in ('rh', 'cfo') );

-- IMUTABILIDADE camada 1: revoke (reafirma a 0002, agora incluindo insert).
revoke insert, update, delete on public.aceites_conduta from authenticated;

-- IMUTABILIDADE camada 2: trigger — nem service_role altera/apaga um aceite.
drop trigger if exists aceites_conduta_imutavel on public.aceites_conduta;
create trigger aceites_conduta_imutavel
  before update or delete on public.aceites_conduta
  for each row execute function public.impede_alteracao();

-- Índices de consulta da trilha.
create index if not exists aceites_conduta_user_idx
  on public.aceites_conduta (user_id, politica_id, aceito_em desc);
create index if not exists aceites_conduta_politica_idx
  on public.aceites_conduta (politica_id, politica_versao_id);

-- ============================================================================
-- 5) SEED — políticas portadas do material institucional (template BRL) + a
--    1ª versão de cada. Idempotente: só insere se a `chave` ainda não existe
--    (on conflict do nothing como rede extra). O hash é calculado do próprio
--    `conteudo` via sha256_hex (NULL se pgcrypto indisponível — o backend
--    preenche no primeiro aceite).
-- ============================================================================
do $seed$
declare
  v_pol      uuid;
  v_ver      uuid;
  v_conteudo text;
begin

  -- ── Código de Ética e Conduta ──────────────────────────────────────────────
  if not exists (select 1 from public.politicas where chave = 'etica') then
    v_conteudo := $ct$## 01 · Objetivo e abrangência

Estabelece os princípios, valores e regras que norteiam todas as atividades da BRL Educação. Aplica-se a colaboradores, lideranças, consultores, parceiros, prestadores de serviço e terceiros, independentemente do vínculo jurídico ou do tempo de relação com a organização. Ao atuar em nome da BRL, a pessoa assume o compromisso de conhecer e respeitar este Código.

## 02 · Princípios e valores

- Transparência: agir de forma clara e honesta, com informações verdadeiras e verificáveis.
- Lealdade institucional: zelar pelos interesses e pela imagem da BRL em qualquer contexto.
- Confiança mútua: relações baseadas em coerência, previsibilidade e respeito à palavra dada.
- Respeito à dignidade humana: tratar todas as pessoas com cordialidade, empatia e igualdade.
- Sigilo e confidencialidade: proteger informações sensíveis de clientes, parceiros e da organização.
- Comprometimento, valorização das pessoas e reconhecimento por mérito e contribuição.

## 03 · Condutas esperadas

- Atuar com integridade, urbanidade e profissionalismo em todas as interações.
- Respeitar hierarquias, atribuições e colegiados da organização.
- Utilizar recursos corporativos apenas para fins autorizados e prestar contas com documentação fidedigna.
- Preservar a confidencialidade das informações, inclusive no ambiente digital e nas redes sociais.
- Cumprir integralmente as horas e os compromissos de prestação de serviço.

## 04 · A responsabilidade de quem lidera

Liderar na BRL é um compromisso ampliado: além de responder pelos próprios atos, a liderança é referência viva dos valores, mantém prestação de contas periódica e cultiva o feedback contínuo. Omitir-se diante de uma infração é, também, uma falta.

## 05 · Condutas proibidas e tolerância zero

São incompatíveis com os valores da BRL e sujeitas a sanção: assédio, discriminação ou violência de qualquer natureza; uso de recursos da empresa para fins pessoais; nepotismo e favorecimento indevido; recebimento de brindes ou vantagens indevidas; manipulação de registros e informações. São de tolerância zero, com rescisão imediata e responsabilização civil e criminal: assédio moral, sexual ou psicológico; corrupção, propina ou benefício ilícito; vazamento de dados estratégicos ou sensíveis; retaliação contra denunciantes de boa-fé; e denúncias falsas com dolo de prejudicar.

## 06 · Sistema de sanções

- Nível 1 · Leves: advertência formal.
- Nível 2 · Moderadas: suspensão e multa contratual.
- Nível 3 · Graves: suspensão, multa ou desligamento.
- Nível 4 · Gravíssimas: rescisão imediata e comunicação às autoridades competentes.
- Nenhuma sanção é automática: a dosimetria é feita pelo Comitê de Compliance, caso a caso, sempre com contraditório e ampla defesa.

## 07 · Canal de denúncias e Comitê de Compliance

A BRL mantém um canal independente e sigiloso, com opção de relato anônimo e proibição de retaliação contra denunciantes de boa-fé. A apuração é conduzida pelo Comitê de Compliance com apoio de assessoria jurídica externa, assegurando imparcialidade, contraditório e recurso. Contato de apoio: rh@brleducacao.com.br.

## 08 · Termo de compromisso cultural

Ao aderir a este Código, o signatário declara compreender que a cultura BRL é parte indissociável da forma de atuação, tão relevante quanto as entregas técnicas previstas em contrato. A BRL acredita que resultado é consequência de cultura bem vivida.$ct$;

    insert into public.politicas (chave, titulo, categoria, obrigatoria)
      values ('etica', 'Código de Ética e Conduta', 'Documento institucional', true)
      on conflict (chave) do nothing
      returning id into v_pol;

    insert into public.politica_versoes
        (politica_id, versao, vigencia, conteudo, resumo, termo, hash_sha256)
      values (v_pol, '2026.1', date '2026-07-01', v_conteudo,
        $rs$Os princípios, valores e regras que orientam como agimos, decidimos e nos relacionamos na BRL Educação. Aplica-se a todos que atuam em nome da empresa, independentemente do vínculo jurídico.$rs$,
        $tm$Declaro que li e compreendi o Código de Ética e Conduta da BRL Educação e assumo o compromisso de conhecê-lo, respeitá-lo e aplicá-lo em todas as minhas relações com a empresa, seus clientes e parceiros.$tm$,
        public.sha256_hex(v_conteudo))
      returning id into v_ver;

    update public.politicas set versao_atual_id = v_ver where id = v_pol;
  end if;

  -- ── Política de Prevenção ao Assédio e à Discriminação ────────────────────
  if not exists (select 1 from public.politicas where chave = 'assedio') then
    v_conteudo := $ct$## Compromisso

A BRL Educação não tolera, sob nenhuma hipótese, assédio moral, sexual ou psicológico, nem discriminação ou preconceito de qualquer forma. Todos têm direito a um ambiente de trabalho respeitoso, seguro e livre de constrangimentos, independentemente de cargo, tempo de casa ou vínculo.

## O que caracteriza assédio moral

- Exposição repetida a situações humilhantes ou vexatórias.
- Isolamento, sabotagem ou sobrecarga proposital de tarefas.
- Críticas destrutivas, ameaças ou desqualificação pública e reiterada.

## O que caracteriza assédio sexual

- Investidas, insinuações ou convites de natureza sexual não desejados.
- Contato físico não consentido.
- Condicionamento de vantagens (trabalho, avaliação, oportunidade) a favores de natureza sexual.

## Discriminação

É vedada qualquer distinção, exclusão ou preferência com base em raça, cor, etnia, gênero, orientação sexual, religião, idade, deficiência, origem ou condição social. Decisões sobre pessoas devem se basear em mérito, competência e conduta.

## Como relatar

Relatos podem ser feitos ao Canal de Ética, de forma anônima ou identificada, com sigilo garantido e proibição de retaliação. Lideranças que tomem conhecimento de um caso têm o dever de encaminhá-lo ao Comitê de Compliance. A omissão diante de um desvio é também uma falta.$ct$;

    insert into public.politicas (chave, titulo, categoria, obrigatoria)
      values ('assedio', 'Política de Prevenção ao Assédio e à Discriminação', 'Pessoas & ambiente', true)
      on conflict (chave) do nothing
      returning id into v_pol;

    insert into public.politica_versoes
        (politica_id, versao, vigencia, conteudo, resumo, termo, hash_sha256)
      values (v_pol, '1.0', date '2026-07-01', v_conteudo,
        $rs$Reafirma a tolerância zero da BRL a assédio moral, sexual e a qualquer forma de discriminação, e orienta como identificar, evitar e relatar essas condutas.$rs$,
        $tm$Declaro que li e compreendi a Política de Prevenção ao Assédio e à Discriminação e comprometo-me a manter um ambiente respeitoso, seguro e livre de qualquer forma de assédio ou discriminação.$tm$,
        public.sha256_hex(v_conteudo))
      returning id into v_ver;

    update public.politicas set versao_atual_id = v_ver where id = v_pol;
  end if;

  -- ── Política Anticorrupção, Brindes e Cortesias ───────────────────────────
  if not exists (select 1 from public.politicas where chave = 'anticorrupcao') then
    v_conteudo := $ct$## Princípio

É proibido oferecer, prometer, solicitar ou aceitar qualquer vantagem indevida, direta ou indireta, para obter ou manter negócio, influenciar decisão ou obter benefício ilícito, seja no setor privado, seja perante agentes públicos.

## Brindes e cortesias

- São permitidos apenas itens simbólicos, de valor até R$ 150,00, mediante notificação à liderança.
- Qualquer valor ou vantagem acima disso deve ser recusado e comunicado.
- É vedado receber dinheiro, empréstimos ou vantagens pessoais de clientes, fornecedores ou parceiros.

## Relacionamento com terceiros

Pagamentos e cortesias a agentes públicos são vedados. Contratações de fornecedores e parceiros devem observar critérios objetivos, sem favorecimento indevido, conflito de interesses ou intermediação suspeita.

## Registros e prestação de contas

Toda despesa corporativa deve ter documentação completa e fidedigna. É proibido manipular registros, notas ou informações. Na dúvida sobre um gasto ou cortesia, consulte a liderança ou a área financeira antes de agir.$ct$;

    insert into public.politicas (chave, titulo, categoria, obrigatoria)
      values ('anticorrupcao', 'Política Anticorrupção, Brindes e Cortesias', 'Integridade', true)
      on conflict (chave) do nothing
      returning id into v_pol;

    insert into public.politica_versoes
        (politica_id, versao, vigencia, conteudo, resumo, termo, hash_sha256)
      values (v_pol, '1.0', date '2026-07-01', v_conteudo,
        $rs$Define os limites para brindes, cortesias e relacionamento com clientes, parceiros e agentes públicos, em linha com a Lei Anticorrupção (Lei 12.846/2013).$rs$,
        $tm$Declaro que li e compreendi a Política Anticorrupção, Brindes e Cortesias e comprometo-me a não oferecer, solicitar ou aceitar vantagens indevidas em nome da BRL Educação.$tm$,
        public.sha256_hex(v_conteudo))
      returning id into v_ver;

    update public.politicas set versao_atual_id = v_ver where id = v_pol;
  end if;

  -- ── Política de Conflito de Interesses ────────────────────────────────────
  if not exists (select 1 from public.politicas where chave = 'conflito') then
    v_conteudo := $ct$## O que é conflito de interesses

Ocorre quando um interesse pessoal, familiar ou financeiro pode influenciar, ou aparentar influenciar, uma decisão tomada em nome da empresa. O conflito não precisa gerar prejuízo real para exigir declaração e transparência.

## Situações que devem ser declaradas

- Relação familiar ou afetiva com colega, subordinado, cliente ou fornecedor envolvido em uma decisão.
- Participação societária ou interesse financeiro em fornecedor, cliente ou concorrente.
- Exercício de atividade paralela ou concorrente à da BRL.
- Contratação, avaliação ou promoção de pessoa com quem se tenha vínculo pessoal (nepotismo).

## Como proceder

Declare a situação à liderança e ao RH assim que identificada, e afaste-se da decisão correspondente. A transparência prévia protege a pessoa e a organização. A omissão de um conflito conhecido é considerada falta.$ct$;

    insert into public.politicas (chave, titulo, categoria, obrigatoria)
      values ('conflito', 'Política de Conflito de Interesses', 'Integridade', true)
      on conflict (chave) do nothing
      returning id into v_pol;

    insert into public.politica_versoes
        (politica_id, versao, vigencia, conteudo, resumo, termo, hash_sha256)
      values (v_pol, '1.0', date '2026-07-01', v_conteudo,
        $rs$Orienta como identificar e declarar situações em que interesses pessoais possam interferir, ou parecer interferir, nas decisões tomadas em nome da BRL.$rs$,
        $tm$Declaro que li e compreendi a Política de Conflito de Interesses e comprometo-me a declarar previamente qualquer situação de potencial conflito e a não me beneficiar indevidamente da minha atuação na BRL Educação.$tm$,
        public.sha256_hex(v_conteudo))
      returning id into v_ver;

    update public.politicas set versao_atual_id = v_ver where id = v_pol;
  end if;

  -- ── Política de Privacidade e Proteção de Dados (LGPD) ────────────────────
  if not exists (select 1 from public.politicas where chave = 'lgpd') then
    v_conteudo := $ct$## Princípios de tratamento

A BRL trata dados pessoais apenas para finalidades legítimas, específicas e informadas, limitando-se ao mínimo necessário (minimização) e mantendo-os apenas pelo tempo requerido. Todo tratamento deve ter base legal adequada (consentimento, execução de contrato, obrigação legal ou legítimo interesse).

## Dados sensíveis

Dados de saúde, biométricos, bancários e documentos pessoais recebem proteção reforçada. O acesso é restrito a quem precisa deles para a função e é vedado o compartilhamento não autorizado, interno ou externo.

## Deveres de quem trata dados

- Acessar apenas os dados necessários à sua função.
- Não copiar, exportar ou compartilhar dados pessoais sem autorização e finalidade legítima.
- Usar senhas fortes e não compartilhar credenciais de acesso.
- Comunicar imediatamente ao RH qualquer incidente, perda ou vazamento suspeito.

## Direitos dos titulares

Titulares podem solicitar confirmação, acesso, correção, anonimização ou eliminação de seus dados, e revogar consentimento. Solicitações devem ser encaminhadas ao RH, responsável por coordenar a resposta dentro dos prazos legais.$ct$;

    insert into public.politicas (chave, titulo, categoria, obrigatoria)
      values ('lgpd', 'Política de Privacidade e Proteção de Dados (LGPD)', 'Dados & privacidade', true)
      on conflict (chave) do nothing
      returning id into v_pol;

    insert into public.politica_versoes
        (politica_id, versao, vigencia, conteudo, resumo, termo, hash_sha256)
      values (v_pol, '1.0', date '2026-07-01', v_conteudo,
        $rs$Estabelece como a BRL trata dados pessoais de colaboradores, candidatos, clientes e parceiros, em conformidade com a Lei Geral de Proteção de Dados (Lei 13.709/2018).$rs$,
        $tm$Declaro que li e compreendi a Política de Privacidade e Proteção de Dados e comprometo-me a tratar dados pessoais apenas para finalidades legítimas, com segurança e confidencialidade, conforme a LGPD.$tm$,
        public.sha256_hex(v_conteudo))
      returning id into v_ver;

    update public.politicas set versao_atual_id = v_ver where id = v_pol;
  end if;

  -- ── Política de Segurança da Informação e Uso de Recursos ─────────────────
  if not exists (select 1 from public.politicas where chave = 'seginfo') then
    v_conteudo := $ct$## Uso de recursos corporativos

- Utilizar sistemas, acessos e recursos da empresa apenas para fins autorizados.
- Não ceder nem transferir credenciais, meios de pagamento ou acessos a terceiros.
- Zelar pelos equipamentos e informações sob sua responsabilidade.

## Segurança da informação

- Usar senhas fortes e individuais; não reutilizar nem compartilhar credenciais.
- Manter a confidencialidade das informações da empresa, também no ambiente digital.
- Reportar imediatamente qualquer suspeita de acesso indevido, phishing ou vazamento.

## Conduta digital e redes sociais

O que se publica em ambiente digital tem alcance amplo e permanente e também representa a BRL. É vedado veicular conteúdos que prejudiquem a empresa, seus clientes ou parceiros, associar a imagem pessoal à marca em contextos de polêmica, ou expor informações confidenciais. A comunicação institucional não deve ser usada para manifestações político-partidárias, religiosas ou ideológicas de caráter pessoal.$ct$;

    insert into public.politicas (chave, titulo, categoria, obrigatoria)
      values ('seginfo', 'Política de Segurança da Informação e Uso de Recursos', 'Segurança', true)
      on conflict (chave) do nothing
      returning id into v_pol;

    insert into public.politica_versoes
        (politica_id, versao, vigencia, conteudo, resumo, termo, hash_sha256)
      values (v_pol, '1.0', date '2026-07-01', v_conteudo,
        $rs$Define o uso responsável de sistemas, dados, acessos e recursos corporativos, e a conduta digital esperada de quem atua em nome da BRL.$rs$,
        $tm$Declaro que li e compreendi a Política de Segurança da Informação e Uso de Recursos e comprometo-me a usar os recursos e acessos da BRL de forma responsável, segura e restrita às finalidades da empresa.$tm$,
        public.sha256_hex(v_conteudo))
      returning id into v_ver;

    update public.politicas set versao_atual_id = v_ver where id = v_pol;
  end if;

end $seed$;

-- ============================================================================
-- FIM 0020.
-- ============================================================================
