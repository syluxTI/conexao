-- ============================================================================
-- seeds/demo.sql — dados FICTÍCIOS para exercitar todas as telas no stack local.
--
-- Roda sozinho no `npx supabase db reset` (config.toml → [db.seed]) e pode ser
-- aplicado sobre um banco já de pé com `npm run db:seed`.
--
-- Todo usuário é <nome>@demo.test com a senha  Demo@1234
--   rh@demo.test           RH (papel rh)
--   ceo@demo.test          C-Level (papel cfo) — decide a etapa "ceo" das requisições
--   cfo@demo.test          C-Level + função aprovador_financeiro (o "CFO")
--   financeiro@demo.test   colaborador + função financeiro (a mesa financeira)
--   comercial@demo.test    líder do Comercial + função aprovador_cro (o "CRO")
--   marketing@ / ti@ / consultoria@ / cs@demo.test   líderes dos outros setores
--   bruno@, larissa@, diego@, julia@, pedro@, gabriela@, lucas@, beatriz@,
--   vanessa@demo.test      colaboradores (bruno, pedro e vanessa são CLT → ponto)
--   natalia@demo.test      recém-chegada com SENHA PROVISÓRIA (fluxo de primeiro acesso)
--   andre@ / marcelo@demo.test  desligados (login bloqueado; saída e rescisão)
-- Convite de autocadastro aberto: /convite/demo-convite-123
--
-- As datas são relativas a current_date: o mês corrente, o anterior (folha já
-- fechada) e o retrasado. O seed não envelhece.
--
-- NUNCA convive com dado real: se houver ficha de alguém fora do @demo.test
-- (o espelho de produção do `npm run db:espelhar`), o bloco não faz nada.
-- Também não roda duas vezes — rodar de novo sobre um banco já semeado é no-op.
--
-- Dado legado proposital (ver CLAUDE.md, "Dado legado"): a ficha da Larissa tem
-- 'a combinar' no telefone fixo, 'M' na calça e 'Itau' no banco.
-- ============================================================================

-- Auxiliares de sessão (somem ao fim da conexão) ------------------------------

-- id determinístico de cada pessoa do seed: u(1) … u(21)
create or replace function pg_temp.u(n int) returns uuid
language sql immutable as $f$
  select ('de000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid
$f$;

-- id determinístico de cada solicitação financeira do seed
create or replace function pg_temp.s(n int) returns uuid
language sql immutable as $f$
  select ('de5f0000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid
$f$;

-- CPF com dígitos verificadores válidos (o autocadastro confere o DV)
create or replace function pg_temp.cpf(n int) returns text
language plpgsql immutable as $f$
declare
  b text := lpad((123456000 + n * 37)::text, 9, '0');
  s int; d int; i int;
begin
  s := 0;
  for i in 1..9 loop s := s + substr(b, i, 1)::int * (11 - i); end loop;
  d := (s * 10) % 11; if d = 10 then d := 0; end if;
  b := b || d;
  s := 0;
  for i in 1..10 loop s := s + substr(b, i, 1)::int * (12 - i); end loop;
  d := (s * 10) % 11; if d = 10 then d := 0; end if;
  return b || d;
end
$f$;

-- CNPJ com dígitos verificadores válidos
create or replace function pg_temp.cnpj(n int) returns text
language plpgsql immutable as $f$
declare
  b  text  := lpad((40000000 + n * 131)::text, 8, '0') || '0001';
  w1 int[] := array[5,4,3,2,9,8,7,6,5,4,3,2];
  w2 int[] := array[6,5,4,3,2,9,8,7,6,5,4,3,2];
  s int; r int; i int;
begin
  s := 0;
  for i in 1..12 loop s := s + substr(b, i, 1)::int * w1[i]; end loop;
  r := s % 11; b := b || (case when r < 2 then 0 else 11 - r end);
  s := 0;
  for i in 1..13 loop s := s + substr(b, i, 1)::int * w2[i]; end loop;
  r := s % 11;
  return b || (case when r < 2 then 0 else 11 - r end);
end
$f$;

-- primeiro dia útil (seg–sex) a partir de d
create or replace function pg_temp.util(d date) returns date
language sql immutable as $f$
  select d + case extract(isodow from d)::int when 6 then 2 when 7 then 1 else 0 end
$f$;

-- primeiro sábado a partir de d
create or replace function pg_temp.sabado(d date) returns date
language sql immutable as $f$
  select d + ((6 - extract(dow from d)::int + 7) % 7)
$f$;

-- valor 1..5 → rótulo do enum da NR-1
create or replace function pg_temp.freq(v int) returns public.nr1_frequencia
language sql immutable as $f$
  select (array['Nunca','Raramente','Às vezes','Frequentemente','Sempre'])[v]::public.nr1_frequencia
$f$;


do $seed$
declare
  hoje  date := current_date;
  m0    date := date_trunc('month', current_date)::date;               -- mês corrente
  m1    date := (date_trunc('month', current_date) - interval '1 month')::date;
  m2    date := (date_trunc('month', current_date) - interval '2 month')::date;
  m3    date := (date_trunc('month', current_date) - interval '3 month')::date;
  mes   int  := extract(month from current_date)::int;
  ano   int  := extract(year from current_date)::int;

  saida_andre   date := current_date - 12;
  saida_marcelo date := (date_trunc('month', current_date) - interval '2 month')::date + 14;

  v_ciclo_a360 uuid;
  v_nr1_a      uuid;
  v_nr1_b      uuid;
  v_pesq_pulso uuid := 'de7e0000-0000-4000-8000-000000000001';
  v_vaga_ext   uuid := 'de7a0000-0000-4000-8000-000000000001';
  v_vaga_fech  uuid := 'de7a0000-0000-4000-8000-000000000002';
  v_vaga_sig   uuid := 'de7a0000-0000-4000-8000-000000000003';
  v_vaga_req   uuid := 'de7a0000-0000-4000-8000-000000000004';
  v_pdi        uuid;
  v_post1      uuid;
  v_post2      uuid;
  v_post3      uuid;
  v_com        uuid;
  v_ata        uuid;
  v_imp        uuid;
  v_adesao     uuid;
  v_req        uuid;
  v_resp       uuid;
  v_dims       text[] := array['demanda','controle','apoio','reconhecimento','assedio','equilibrio'];
  v_itens      smallint[];
  v           int;
  r           record;
  k           int;
  p           int;
  d           date;
begin
  -- Guardas ------------------------------------------------------------------
  if exists (
    select 1 from public.fichas f join auth.users au on au.id = f.user_id
    where au.email not like '%@demo.test'
  ) then
    raise notice 'seed demo: há fichas reais neste banco (espelho de produção?) — nada foi semeado.';
    return;
  end if;

  if exists (select 1 from auth.users where id = pg_temp.u(1)) then
    raise notice 'seed demo: já semeado — nada a fazer.';
    return;
  end if;

  -- ==========================================================================
  -- 1. Pessoas: auth.users + identities + profiles + fichas
  -- ==========================================================================
  create temp table _p (
    n int primary key, email text, nome text, papel text, setor text, cargo text,
    funcao text, gestor int, contrato date, nasc date, genero text,
    vinculo text, salario numeric, cidade text, uf text
  ) on commit drop;

  insert into _p values
    ( 1,'rh@demo.test',          'Renata Moraes',      'rh',          'RH',               'Gerente de RH',               null,                   2, date '2022-03-14', make_date(1986, mes, 18),  'Feminino',  'pj',  12000, 'Brasília',       'DF'),
    ( 2,'ceo@demo.test',         'Carlos Mendes',      'cfo',         'Diretoria',        'CEO',                         null,                null, date '2019-01-07', date '1975-04-02',       'Masculino', 'pj',  30000, 'Brasília',       'DF'),
    ( 3,'cfo@demo.test',         'Helena Prado',       'cfo',         'Diretoria',        'CFO',                         'aprovador_financeiro', 2, date '2020-06-01', date '1980-09-21',       'Feminino',  'pj',  25000, 'Brasília',       'DF'),
    ( 4,'financeiro@demo.test',  'Fábio Nunes',        'colaborador', 'Financeiro',       'Analista financeiro',         'financeiro',           3, date '2023-02-01', date '1993-11-03',       'Masculino', 'pj',   6500, 'Goiânia',        'GO'),
    ( 5,'comercial@demo.test',   'Rodrigo Teixeira',   'lider',       'Comercial',        'Diretor comercial (CRO)',     'aprovador_cro',        2, date '2021-05-03', date '1984-07-15',       'Masculino', 'pj',  18000, 'Brasília',       'DF'),
    ( 6,'marketing@demo.test',   'Mariana Costa',      'lider',       'Marketing',        'Coordenadora de marketing',   null,                   2, date '2022-08-01', make_date(1990, mes, 27),  'Feminino',  'pj',  11000, 'São Paulo',      'SP'),
    ( 7,'ti@demo.test',          'Thiago Rocha',       'lider',       'TI',               'Tech lead',                   null,                   2, date '2021-11-08', date '1988-02-10',       'Masculino', 'pj',  14000, 'Brasília',       'DF'),
    ( 8,'consultoria@demo.test', 'Paula Ribeiro',      'lider',       'Consultoria',      'Gerente de consultoria',      null,                   2, date '2020-10-19', date '1985-12-01',       'Feminino',  'pj',  13000, 'Belo Horizonte', 'MG'),
    ( 9,'cs@demo.test',          'Camila Duarte',      'lider',       'Customer Success', 'Coordenadora de CS',          null,                   2, date '2023-04-03', date '1991-05-22',       'Feminino',  'pj',   9500, 'Brasília',       'DF'),
    (10,'bruno@demo.test',       'Bruno Almeida',      'colaborador', 'Comercial',        'Executivo de vendas',         null,                   5, date '2024-01-15', date '1995-03-30',       'Masculino', 'clt',  5200, 'Brasília',       'DF'),
    (11,'larissa@demo.test',     'Larissa Pinto',      'colaborador', 'Comercial',        'SDR',                         null,                   5, date '2025-03-10', make_date(1999, mes, 9),   'Feminino',  'pj',   3800, 'Taguatinga',     'DF'),
    (12,'diego@demo.test',       'Diego Martins',      'colaborador', 'Marketing',        'Designer',                    null,                   6, date '2024-06-03', date '1996-08-14',       'Masculino', 'pj',   5000, 'São Paulo',      'SP'),
    (13,'julia@demo.test',       'Júlia Barros',       'colaborador', 'Marketing',        'Analista de conteúdo',        null,                   6, date '2025-08-04', date '1998-01-25',       'Feminino',  'pj',   4200, 'Campinas',       'SP'),
    (14,'pedro@demo.test',       'Pedro Henrique Lopes','colaborador','TI',               'Desenvolvedor full stack',    null,                   7, date '2023-09-11', date '1994-06-06',       'Masculino', 'clt',  8500, 'Brasília',       'DF'),
    (15,'gabriela@demo.test',    'Gabriela Freitas',   'colaborador', 'TI',               'Analista de QA',              null,                   7, (date_trunc('month', current_date))::date, date '1997-03-17', 'Feminino', 'pj', 6000, 'Brasília', 'DF'),
    (16,'lucas@demo.test',       'Lucas Carvalho',     'colaborador', 'Consultoria',      'Consultor',                   null,                   8, date '2022-02-14', date '1989-09-09',       'Masculino', 'pj',   9000, 'Belo Horizonte', 'MG'),
    (17,'beatriz@demo.test',     'Beatriz Souza',      'colaborador', 'Customer Success', 'Analista de CS',              null,                   9, date '2024-11-04', date '1997-12-12',       'Feminino',  'pj',   4800, 'Brasília',       'DF'),
    (18,'vanessa@demo.test',     'Vanessa Lima',       'colaborador', 'RH',               'Analista de RH',              null,                   1, date '2023-07-17', date '1992-04-28',       'Feminino',  'clt',  5500, 'Brasília',       'DF'),
    (19,'andre@demo.test',       'André Ramos',        'colaborador', 'Comercial',        'Executivo de vendas',         null,                   5, date '2023-05-02', date '1990-01-19',       'Masculino', 'pj',   5000, 'Brasília',       'DF'),
    (20,'natalia@demo.test',     'Natália Gomes',      'colaborador', 'Consultoria',      'Consultora júnior',           null,                   8, (date_trunc('month', current_date))::date, date '2000-06-30', 'Feminino', 'pj', 4500, 'Brasília', 'DF'),
    (21,'marcelo@demo.test',     'Marcelo Viana',      'colaborador', 'TI',               'Desenvolvedor',               null,                   7, date '2022-04-04', date '1987-05-05',       'Masculino', 'pj',   7000, 'Brasília',       'DF');

  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at, last_sign_in_at,
    confirmation_token, recovery_token, email_change_token_new, email_change,
    email_change_token_current, phone_change, phone_change_token, reauthentication_token,
    banned_until
  )
  select
    '00000000-0000-0000-0000-000000000000', pg_temp.u(n), 'authenticated', 'authenticated',
    email, extensions.crypt('Demo@1234', extensions.gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    jsonb_build_object('nome', nome),
    contrato::timestamptz, now(), case when n in (19, 21) then null else now() - interval '1 day' end,
    '', '', '', '', '', '', '', '',
    -- o app bane o desligado no Auth (cadastro.service.ts); aqui é o equivalente
    case when n in (19, 21) then now() + interval '100 years' end
  from _p;

  insert into auth.identities (provider_id, user_id, identity_data, provider, created_at, updated_at, last_sign_in_at)
  select pg_temp.u(n)::text, pg_temp.u(n),
         jsonb_build_object('sub', pg_temp.u(n)::text, 'email', email, 'email_verified', true),
         'email', now(), now(), now()
  from _p;

  -- o trigger handle_new_user já criou o profile; completa
  update public.profiles pr set
    nome              = _p.nome,
    papel             = _p.papel,
    setor             = _p.setor,
    cargo             = _p.cargo,
    funcao_especifica = _p.funcao,
    gestor_id         = case when _p.gestor is not null then pg_temp.u(_p.gestor) end,
    data_contrato     = _p.contrato,
    senha_provisoria  = (_p.n = 20),
    senha_provisoria_expira_em = case when _p.n = 20 then now() + interval '7 days' end,
    senha_definida_em = case when _p.n = 20 then null else _p.contrato::timestamptz + interval '1 day' end
  from _p
  where pr.id = pg_temp.u(_p.n);

  insert into public.fichas (
    user_id, email_pessoal, nascimento, genero, rg, cpf, cnpj, valor_mensal, tipo_contrato,
    banco, agencia, conta, pix_tipo, pix, celular, fixo, emergencia, endereco, bairro, cidade,
    estado, cep, familia, restricao_alimentar, recomendacao_medica, medicacao, tam_calca,
    num_calcado, tam_blusa, hobbys, indispensavel, nao_admite, created_at, updated_at
  )
  select
    pg_temp.u(n),
    lower(split_part(nome, ' ', 1)) || '.pessoal' || n || '@exemplo.test',
    nasc, genero,
    lpad((2000000 + n * 4111)::text, 7, '0'),
    pg_temp.cpf(n),
    case when vinculo = 'pj' then pg_temp.cnpj(n) end,
    salario, vinculo,
    (array['341 - Itaú Unibanco','001 - Banco do Brasil','260 - Nu Pagamentos (Nubank)','237 - Bradesco','077 - Banco Inter'])[1 + n % 5],
    lpad((1000 + n * 17)::text, 4, '0'),
    (10000 + n * 371)::text || '-' || (n % 10)::text,
    case when vinculo = 'clt' then 'cpf' else 'email' end,
    case when vinculo = 'clt' then pg_temp.cpf(n) else email end,
    '619' || lpad((81000000 + n * 12347)::text, 8, '0'),
    null,
    'Contato de emergência de ' || split_part(nome, ' ', 1) || ' — 61 99' || lpad((100000 + n * 77)::text, 7, '0'),
    'Quadra ' || (100 + n) || ', Bloco ' || chr(64 + 1 + n % 6) || ', Apto ' || (100 + n * 3),
    (array['Asa Norte','Asa Sul','Águas Claras','Sudoeste','Lago Norte','Centro'])[1 + n % 6],
    cidade, uf,
    lpad((70000000 + n * 1013)::text, 8, '0'),
    case when n % 3 = 0 then 'Casado(a), 1 filho(a)' when n % 3 = 1 then 'Solteiro(a)' else 'União estável' end,
    case when n % 7 = 0 then 'Vegetariano(a)' end,
    null, null,
    (36 + (n % 5) * 2)::text,
    (35 + n % 9)::text,
    (array['PP','P','M','G','GG'])[1 + n % 5],
    (array['Corrida','Leitura','Futebol','Cozinhar','Games','Viagens','Fotografia'])[1 + n % 7],
    (array['Café','Música no fone','Feedback sincero','Autonomia','Organização'])[1 + n % 5],
    (array['Atraso sem aviso','Fofoca','Reunião sem pauta','Falta de respeito'])[1 + n % 4],
    contrato::timestamptz, now()
  from _p;

  -- dado legado: texto livre em campos hoje mascarados (cabeNaMascara)
  update public.fichas set fixo = 'a combinar', tam_calca = 'M', banco = 'Itau'
  where user_id = pg_temp.u(11);

  -- Squads passam a ter líder do seed (lidera() usa lider_id)
  update public.squads s set lider_id = pg_temp.u(x.n), lider = x.nome, vice = null
  from (values ('RH', 1, 'Renata Moraes'), ('Comercial', 5, 'Rodrigo Teixeira'),
               ('Marketing', 6, 'Mariana Costa'), ('TI', 7, 'Thiago Rocha'),
               ('Consultoria', 8, 'Paula Ribeiro'), ('Customer Success', 9, 'Camila Duarte'))
       as x(setor, n, nome)
  where s.setor = x.setor;

  -- ==========================================================================
  -- 2. Ponto (só CLT: Bruno, Pedro, Vanessa)
  -- ==========================================================================
  insert into public.ponto_config (user_id, horas_semana, dias_trabalho, tolerancia_min)
  values (pg_temp.u(10), 44, '{1,2,3,4,5}', 10),
         (pg_temp.u(14), 40, '{1,2,3,4,5}', 10),
         (pg_temp.u(18), 44, '{1,2,3,4,5}', 15);

  for d in select g::date from generate_series(hoje - 15, hoje - 1, interval '1 day') g loop
    continue when extract(isodow from d) > 5;
    insert into public.ponto_registros (user_id, data, entrada, saida_intervalo, retorno, saida)
    values (pg_temp.u(10), d, '08:02', '12:00', '13:01', '17:52'),
           (pg_temp.u(14), d,
              case when extract(isodow from d) = 1 then time '09:25' else time '09:00' end,
              '12:30', '13:30', '18:05');
    -- Vanessa: um dia sem marcação (aparece como falta no ponto) e um dia de hora extra
    if extract(isodow from d) <> 3 then
      insert into public.ponto_registros (user_id, data, entrada, saida_intervalo, retorno, saida)
      values (pg_temp.u(18), d, '07:58',
              '12:00', '13:00',
              case when extract(isodow from d) = 4 then time '19:30' else time '17:50' end);
    end if;
  end loop;

  -- ==========================================================================
  -- 3. Folgas / ausências
  -- ==========================================================================
  insert into public.ausencias (user_id, tipo, data_inicio, data_fim, periodo, dias, motivo, status, decidido_por, justificativa, decidido_em, origem, created_at) values
    (pg_temp.u(10), 'folga',     pg_temp.util(hoje + 5),  pg_temp.util(hoje + 5),  null, 1,   'Aniversário do meu filho', 'pendente', null, null, null, 'colaborador', now() - interval '1 day'),
    (pg_temp.u(14), 'liberacao', pg_temp.util(hoje + 2),  pg_temp.util(hoje + 2),  'manha', 0.5, 'Consulta médica',     'pendente', null, null, null, 'colaborador', now() - interval '2 hours'),
    (pg_temp.u(17), 'recesso',   hoje + 20, hoje + 29, null, 10, 'Viagem de férias',            'pendente', null, null, null, 'colaborador', now() - interval '3 days'),
    (pg_temp.u(12), 'recesso',   m1 + 6,    m1 + 10,   null, 5,  'Recesso de meio de ano',      'aprovada', pg_temp.u(6), null, (m1 - 10)::timestamptz, 'colaborador', (m1 - 15)::timestamptz),
    (pg_temp.u(13), 'recesso',   hoje + 3,  hoje + 9,  null, 7,  'Viagem em família',           'recusada', pg_temp.u(6), 'Semana de lançamento da campanha; vamos remarcar para o mês que vem.', now() - interval '2 days', 'colaborador', now() - interval '4 days'),
    (pg_temp.u(16), 'falta',     m1 + 14,   m1 + 14,   null, 1,  'Falta sem justificativa',     'aprovada', pg_temp.u(1), null, (m1 + 16)::timestamptz, 'rh_retroativo', (m1 + 16)::timestamptz),
    (pg_temp.u(15), 'folga',     pg_temp.util(hoje + 8), pg_temp.util(hoje + 8), null, 1, 'Mudança de apartamento', 'cancelada', null, null, null, 'colaborador', now() - interval '1 day'),
    (pg_temp.u(18), 'folga',     pg_temp.util(m1 + 3), pg_temp.util(m1 + 3), null, 1, 'Folga de banco de horas', 'aprovada', pg_temp.u(1), null, (m1)::timestamptz, 'colaborador', (m1 - 2)::timestamptz),
    (pg_temp.u(1),  'folga',     pg_temp.util(hoje + 12), pg_temp.util(hoje + 12), null, 1, 'Compromisso pessoal', 'aprovada', pg_temp.u(1), null, now(), 'colaborador', now()),
    (pg_temp.u(11), 'liberacao', pg_temp.util(hoje - 6), pg_temp.util(hoje - 6), 'tarde', 0.5, 'Prova da faculdade', 'aprovada', pg_temp.u(5), null, now() - interval '8 days', 'colaborador', now() - interval '9 days');

  -- ==========================================================================
  -- 4. Desligamentos, saída, equipamentos, documentos gerados, convites
  -- ==========================================================================
  insert into public.desligamentos (user_id, motivo, data, obs, decidido_por, created_at) values
    (pg_temp.u(19), 'a_pedido_prestador', saida_andre,   'Recebeu proposta de outra empresa. Saída amigável.', pg_temp.u(1), saida_andre::timestamptz),
    (pg_temp.u(21), 'a_pedido_empresa',   saida_marcelo, 'Reestruturação do time de TI.',                     pg_temp.u(1), saida_marcelo::timestamptz);

  -- checklist copiado do modelo (o backend faz isso no POST /saida/:id/abrir)
  insert into public.saida_checklist (user_id, modelo_id, ordem, titulo, descricao, responsavel, obrigatorio, status, observacao, concluido_por, concluido_em)
  select pg_temp.u(19), m.id, m.ordem, m.titulo, m.descricao, m.responsavel, m.obrigatorio,
         case when m.pos <= 3 then 'concluido' when m.titulo ilike '%plano de sa%' then 'nao_aplica' else 'pendente' end,
         case when m.pos = 1 then 'Acessos revogados no Google e no CRM.'
              when m.titulo ilike '%plano de sa%' then 'Não aderiu ao plano.' end,
         case when m.pos <= 3 then pg_temp.u(1) end,
         case when m.pos <= 3 then now() - interval '5 days' end
  from (select *, row_number() over (order by ordem) as pos
        from public.saida_itens_modelo where ativo) m;

  insert into public.saida_checklist (user_id, modelo_id, ordem, titulo, descricao, responsavel, obrigatorio, status, concluido_por, concluido_em)
  select pg_temp.u(21), m.id, m.ordem, m.titulo, m.descricao, m.responsavel, m.obrigatorio,
         'concluido', pg_temp.u(1), saida_marcelo::timestamptz + interval '3 days'
  from public.saida_itens_modelo m where m.ativo;

  insert into public.equipamentos (user_id, descricao, quantidade, numero_serie, valor, entregue_em, estado_entrega, status, devolvido_em, estado_devolucao, observacao, registrado_por, baixa_por) values
    (pg_temp.u(14), 'Notebook Dell Latitude 5440', 1, 'DL5440-8XK2Q1', 6890.00, date '2023-09-11', 'novo',    'em_uso',        null, null, null, pg_temp.u(1), null),
    (pg_temp.u(14), 'Monitor LG 27" 4K',           2, 'LG27UL-3341',   1899.90, date '2023-09-11', 'novo',    'em_uso',        null, null, 'Dois monitores na mesa 14.', pg_temp.u(1), null),
    (pg_temp.u(7),  'MacBook Pro 14" M3',          1, 'C02MBP14M3-77', 14999.00,date '2024-02-01', 'novo',    'em_uso',        null, null, null, pg_temp.u(1), null),
    (pg_temp.u(12), 'MacBook Air 13" M2',          1, 'C02MBA13M2-12', 8999.00, date '2024-06-03', 'novo',    'em_uso',        null, null, null, pg_temp.u(1), null),
    (pg_temp.u(12), 'Mesa digitalizadora Wacom',   1, 'WCM-INT-5521',  1450.00, date '2024-06-10', 'bom',     'em_uso',        null, null, null, pg_temp.u(1), null),
    (pg_temp.u(10), 'Headset Jabra Evolve2 40',    1, 'JBR-E240-0091', 690.00,  date '2024-01-15', 'novo',    'em_uso',        null, null, null, pg_temp.u(1), null),
    (pg_temp.u(15), 'Notebook Lenovo ThinkPad E14',1, 'LNV-E14-55T1',  5490.00, m0,                'novo',    'em_uso',        null, null, 'Entregue no primeiro dia.', pg_temp.u(1), null),
    (pg_temp.u(19), 'Notebook Dell Inspiron 15',   1, 'DLI15-22PL0',   4290.00, date '2023-05-02', 'bom',     'em_uso',        null, null, 'Aguardando devolução — saída em andamento.', pg_temp.u(1), null),
    (pg_temp.u(21), 'Notebook Dell Latitude 5420', 1, 'DL5420-ZZ81',   5990.00, date '2022-04-04', 'novo',    'devolvido',     saida_marcelo + 2, 'bom', null, pg_temp.u(1), pg_temp.u(1)),
    (pg_temp.u(21), 'Headset Logitech H390',       1, null,            199.90,  date '2022-04-04', 'novo',    'nao_devolvido', null, null, 'Não devolvido; valor descontado no distrato.', pg_temp.u(1), pg_temp.u(1));

  insert into public.documentos_gerados (user_id, tipo, numero, ano, gerado_por, gerado_em) values
    (pg_temp.u(14), 'nda',      1, ano, pg_temp.u(1), now() - interval '60 days'),
    (pg_temp.u(14), 'contrato', 1, ano, pg_temp.u(1), now() - interval '60 days'),
    (pg_temp.u(13), 'nda',      2, ano, pg_temp.u(1), now() - interval '45 days'),
    (pg_temp.u(13), 'contrato', 2, ano, pg_temp.u(1), now() - interval '45 days'),
    (pg_temp.u(15), 'nda',      3, ano, pg_temp.u(1), now() - interval '3 days'),
    (pg_temp.u(15), 'contrato', 3, ano, pg_temp.u(1), now() - interval '3 days');

  insert into public.convites_cadastro (token_hash, nome, tipo_contrato, cargo, setor, data_contrato, valor_mensal, expira_em, usado_em, revogado_em, user_id, criado_por, created_at) values
    (encode(extensions.digest('demo-convite-123', 'sha256'), 'hex'),       'Rafael Moreira', 'pj',  'SDR',               'Comercial',   hoje + 7, 3800, null, null, null, null, pg_temp.u(1), now() - interval '1 day'),
    (encode(extensions.digest('demo-convite-usado', 'sha256'), 'hex'),     'Natália Gomes',  'pj',  'Consultora júnior', 'Consultoria', m0,       4500, null, now() - interval '2 days', null, pg_temp.u(20), pg_temp.u(1), now() - interval '6 days'),
    (encode(extensions.digest('demo-convite-revogado', 'sha256'), 'hex'),  'Otávio Reis',    'clt', 'Assistente administrativo', 'Financeiro', hoje + 15, 2800, null, null, now() - interval '1 day', null, pg_temp.u(1), now() - interval '10 days');

  -- formulário de saída do André (pesquisa de desligamento)
  insert into public.convites_saida (token_hash, pesquisa_id, user_id, nome, cpf, cnpj, email, cargo, setor, papel, criado_por, created_at, respondido_em, concluido_em, desligado_em)
  values (encode(extensions.digest('demo-saida-andre', 'sha256'), 'hex'), '5e1d0000-0000-4000-a000-000000000001',
          pg_temp.u(19), 'André Ramos', pg_temp.cpf(19), pg_temp.cnpj(19), 'andre@demo.test', 'Executivo de vendas', 'Comercial', 'colaborador',
          pg_temp.u(1), saida_andre::timestamptz - interval '2 days', saida_andre::timestamptz, saida_andre::timestamptz, saida_andre::timestamptz);

  -- convite de saída ainda aberto (link /saida/demo-saida-aberta)
  insert into public.convites_saida (token_hash, pesquisa_id, user_id, nome, cpf, email, cargo, setor, papel, criado_por, created_at)
  values (encode(extensions.digest('demo-saida-aberta', 'sha256'), 'hex'), '5e1d0000-0000-4000-a000-000000000001',
          pg_temp.u(11), 'Larissa Pinto', pg_temp.cpf(11), 'larissa@demo.test', 'SDR', 'Comercial', 'colaborador',
          pg_temp.u(1), now() - interval '1 hour');
  -- (a Larissa continua ativa: o convite só desliga quando o formulário é concluído)

  -- ==========================================================================
  -- 5. Financeiro: adiantamentos, folha, mínimo garantido, comissões
  -- ==========================================================================
  insert into public.adiantamentos (user_id, valor, salario_base, percentual, motivo, justificativa, recebimento_desejado, status, data_pagamento, competencia_desconto, justificativa_rh, decidido_por, created_at) values
    (pg_temp.u(10), 1000, 5200, 19.23, 'saude',    null,                         hoje + 7,  'solicitado', null,       null, null, null,          now() - interval '1 day'),
    (pg_temp.u(12), 1500, 5000, 30.00, 'moradia',  null,                         m0 + 18,   'agendado',   m0 + 19,    m0,   null, pg_temp.u(4), now() - interval '5 days'),
    (pg_temp.u(16), 4000, 9000, 44.44, 'outro',    'Viagem pessoal planejada.', hoje + 3,  'recusado',   null,       null, 'Valor acima do que a política permite neste mês. Podemos rever em 60 dias.', pg_temp.u(3), now() - interval '3 days'),
    (pg_temp.u(17),  800, 4800, 16.67, 'educacao', null,                         m1 + 19,   'agendado',   m1 + 20,    m1,   null, pg_temp.u(4), (m1 + 5)::timestamptz),
    (pg_temp.u(11),  600, 3800, 15.79, 'imprevisto', null,                       hoje + 10, 'solicitado', null,       null, null, null,          now() - interval '3 hours');

  insert into public.folha_status (competencia, status, fechada_em, fechada_por) values
    (m2, 'fechada', (m1 + 4)::timestamptz, pg_temp.u(4)),
    (m1, 'fechada', (m0 + 4)::timestamptz, pg_temp.u(4));

  insert into public.folha_ajustes (user_id, competencia, va, vt, premio, bonificacao, comissao, outros, descontos_extra, obs) values
    (pg_temp.u(10), m1, 600, 220, 0,   0,   0, 0,  0,   null),
    (pg_temp.u(14), m1, 600, 180, 300, 0,   0, 0,  0,   'Prêmio pela entrega do módulo de ponto.'),
    (pg_temp.u(18), m1, 600, 200, 0,   0,   0, 0,  50,  'Desconto de crachá extraviado.'),
    (pg_temp.u(16), m1, 0,   0,   0,   500, 0, 0,  0,   'Bonificação por renovação de contrato com cliente.'),
    (pg_temp.u(10), m0, 600, 220, 0,   0,   0, 0,  0,   null),
    (pg_temp.u(14), m0, 600, 180, 0,   0,   0, 120, 0,  'Ressarcimento de curso.');

  insert into public.minimo_garantido (user_id, valor, valido_ate, fixo_apos)
  values (pg_temp.u(11), 4000, (m0 + interval '3 month' - interval '1 day')::date, '3800');

  insert into public.comissao_importacoes (competencia, arquivo_path, arquivo_nome, enviado_por, created_at, total_linhas, total_valor)
  values (m2, 'comissoes/' || to_char(m2, 'YYYY-MM') || '/planilha-demo.xlsx', 'comissoes-' || to_char(m2, 'YYYY-MM') || '.xlsx',
          pg_temp.u(4), (m1 + 2)::timestamptz, 2, 2100)
  returning id into v_imp;
  insert into public.comissao_itens (importacao_id, user_id, valor, linha_planilha) values
    (v_imp, pg_temp.u(10), 1500, 2),
    (v_imp, pg_temp.u(11),  600, 3);

  -- ==========================================================================
  -- 6. Solicitações financeiras (todos os tipos e estados) + histórico
  -- ==========================================================================
  insert into public.solicitacoes_financeiras (
    id, tipo, solicitante_id, beneficiario_id, equipe, setor, valor, motivo, motivo_outro, observacao,
    status, prazo_em, decidido_por, decidido_em, justificativa_decisao, recebida_por, recebida_em,
    created_at, data_ocorrencia, categoria, contexto, comprovante_path, comprovante_nome,
    competencia_folha, vencimento_dias, quantidade, aceita_por, aceita_em, evento,
    aprovada_cro_por, aprovada_cro_em, comprovantes, comprovantes_pagamento
  ) values
  -- premiação ---------------------------------------------------------------
  (pg_temp.s(1), 'premiacao', pg_temp.u(6), pg_temp.u(12), null, 'Marketing', 200, 'pix_200', null,
   'Peças da campanha de outubro entregues antes do prazo.', 'aguardando_aprovacao', now() + interval '30 hours',
   null, null, null, null, null, now() - interval '18 hours', null, null, null, null, null, null, null, null, null, null, false, null, null, '[]', '[]'),
  (pg_temp.s(2), 'premiacao', pg_temp.u(5), null, 'Time Comercial (Águias)', 'Comercial', null, 'spa_day', null,
   'Bateu 120% da meta do trimestre.', 'aprovada', now() - interval '2 days',
   pg_temp.u(3), now() - interval '3 days', null, null, null, now() - interval '5 days', null, null, null, null, null, null, null, null, null, null, false, null, null, '[]', '[]'),
  (pg_temp.s(3), 'premiacao', pg_temp.u(8), pg_temp.u(16), null, 'Consultoria', 500, 'pix_500', null,
   'Salvou a renovação do maior cliente da carteira.', 'recebida', (m1 + 3)::timestamptz,
   pg_temp.u(3), (m1 + 2)::timestamptz, null, pg_temp.u(4), (m1 + 6)::timestamptz, (m1 + 1)::timestamptz, null, null, null, null, null, null, null, null, null, null, false, null, null, '[]', '[]'),
  (pg_temp.s(4), 'premiacao', pg_temp.u(9), pg_temp.u(17), null, 'Customer Success', null, 'voucher_ricco', null,
   'NPS da carteira subiu 15 pontos.', 'reprovada', now() - interval '1 day',
   pg_temp.u(3), now() - interval '2 days', 'Já houve premiação para a mesma entrega neste mês.', null, null, now() - interval '3 days', null, null, null, null, null, null, null, null, null, null, false, null, null, '[]', '[]'),
  -- reembolso ---------------------------------------------------------------
  (pg_temp.s(5), 'reembolso', pg_temp.u(5), pg_temp.u(10), null, 'Comercial', 86.40, 'uber', null,
   'Uber ida e volta para reunião no cliente Grupo Horizonte.', 'aguardando_aprovacao', now() + interval '40 hours',
   null, null, null, null, null, now() - interval '8 hours', hoje - 2, null, null,
   pg_temp.u(10)::text || '/demo-uber.pdf', 'uber-reuniao.pdf', null, null, null, null, null, false, null, null,
   jsonb_build_array(jsonb_build_object('path', pg_temp.u(10)::text || '/demo-uber.pdf', 'nome', 'uber-reuniao.pdf')), '[]'),
  (pg_temp.s(6), 'reembolso', pg_temp.u(8), pg_temp.u(16), null, 'Consultoria', 45.00, 'estacionamento', null,
   'Estacionamento no workshop presencial.', 'aprovada', (m1 + 12)::timestamptz,
   pg_temp.u(3), (m1 + 11)::timestamptz, null, null, null, (m1 + 10)::timestamptz, m1 + 9, null, null,
   pg_temp.u(16)::text || '/demo-estacionamento.pdf', 'estacionamento.pdf', m1, null, null, null, null, false, null, null,
   jsonb_build_array(jsonb_build_object('path', pg_temp.u(16)::text || '/demo-estacionamento.pdf', 'nome', 'estacionamento.pdf')), '[]'),
  (pg_temp.s(7), 'reembolso', pg_temp.u(6), pg_temp.u(13), null, 'Marketing', 132.90, 'papelaria', null,
   'Material para o mural de cultura.', 'reprovada', now() - interval '4 days',
   pg_temp.u(4), now() - interval '5 days', 'Compra de papelaria passa pela solicitação de compra.', null, null, now() - interval '6 days', hoje - 7, null, null,
   pg_temp.u(13)::text || '/demo-papelaria.pdf', 'papelaria.pdf', null, null, null, null, null, false, null, null,
   jsonb_build_array(jsonb_build_object('path', pg_temp.u(13)::text || '/demo-papelaria.pdf', 'nome', 'papelaria.pdf')), '[]'),
  -- diária ------------------------------------------------------------------
  (pg_temp.s(8), 'diaria', pg_temp.u(7), pg_temp.u(14), null, 'TI', 125, 'turbo', null,
   null, 'aprovada', (m1 + 9)::timestamptz,
   pg_temp.u(3), (m1 + 8)::timestamptz, null, null, null, (m1 + 7)::timestamptz, pg_temp.util(m1 + 5), 'operacao', 'interno_dia_util',
   null, null, m1, null, null, null, null, false, null, null, '[]', '[]'),
  (pg_temp.s(9), 'diaria', pg_temp.u(5), pg_temp.u(11), null, 'Comercial', 500, 'experience', null,
   null, 'aguardando_cro', now() + interval '36 hours',
   null, null, null, null, null, now() - interval '12 hours', pg_temp.sabado(hoje - 7), 'producao', 'externo_ou_fds',
   null, null, null, null, null, null, null, true, null, null, '[]', '[]'),
  (pg_temp.s(10), 'diaria', pg_temp.u(5), pg_temp.u(10), null, 'Comercial', 450, 'match', null,
   null, 'aguardando_aprovacao', now() + interval '20 hours',
   null, null, null, null, null, now() - interval '28 hours', pg_temp.util(hoje - 9), 'operacao', 'viagem',
   null, null, null, null, null, null, null, true, pg_temp.u(5), now() - interval '20 hours', '[]', '[]'),
  (pg_temp.s(11), 'diaria', pg_temp.u(1), pg_temp.u(18), null, 'RH', 100, 'fechamento', null,
   null, 'reprovada', now() - interval '1 day',
   pg_temp.u(3), now() - interval '2 days', 'Data duplicada com outra diária já paga.', null, null, now() - interval '3 days', pg_temp.util(hoje - 10), 'limpeza', 'interno_dia_util',
   null, null, null, null, null, null, null, false, null, null, '[]', '[]'),
  (pg_temp.s(12), 'diaria', pg_temp.u(9), pg_temp.u(17), null, 'Customer Success', 300, 'outros', null,
   'Coordenação do evento de clientes no sábado.', 'aguardando_aprovacao', now() + interval '44 hours',
   null, null, null, null, null, now() - interval '4 hours', pg_temp.sabado(hoje - 7), 'lideranca', 'externo_ou_fds',
   null, null, null, null, null, null, null, false, null, null, '[]', '[]'),
  -- nota fiscal -------------------------------------------------------------
  (pg_temp.s(13), 'nota_fiscal', pg_temp.u(16), pg_temp.u(16), null, 'Consultoria', 9000, 'servico_mensal', null,
   'NF de serviço do mês.', 'aguardando_aprovacao', now() + interval '40 hours',
   null, null, null, null, null, now() - interval '8 hours', null, null, null,
   pg_temp.u(16)::text || '/demo-nf-' || to_char(m0, 'YYYY-MM') || '.pdf', 'NF-' || to_char(m0, 'YYYY-MM') || '.pdf', null, null, null, null, null, false, null, null,
   jsonb_build_array(jsonb_build_object('path', pg_temp.u(16)::text || '/demo-nf-' || to_char(m0, 'YYYY-MM') || '.pdf', 'nome', 'NF-' || to_char(m0, 'YYYY-MM') || '.pdf')), '[]'),
  (pg_temp.s(14), 'nota_fiscal', pg_temp.u(12), pg_temp.u(12), null, 'Marketing', 5000, 'servico_mensal', null,
   'NF de serviço do mês anterior.', 'paga', (m1 + 5)::timestamptz,
   pg_temp.u(4), (m0 + 5)::timestamptz, null, null, null, (m1 + 3)::timestamptz, null, null, null,
   pg_temp.u(12)::text || '/demo-nf-' || to_char(m1, 'YYYY-MM') || '.pdf', 'NF-' || to_char(m1, 'YYYY-MM') || '.pdf', null, null, null, null, null, false, null, null,
   jsonb_build_array(jsonb_build_object('path', pg_temp.u(12)::text || '/demo-nf-' || to_char(m1, 'YYYY-MM') || '.pdf', 'nome', 'NF-' || to_char(m1, 'YYYY-MM') || '.pdf')),
   jsonb_build_array(jsonb_build_object('path', 'pagamentos/' || pg_temp.u(12)::text || '/demo-pix.pdf', 'nome', 'comprovante-pix.pdf'))),
  -- distrato ----------------------------------------------------------------
  (pg_temp.s(15), 'distrato', pg_temp.u(1), pg_temp.u(21), null, 'TI', 3067, 'a_pedido_empresa', null,
   'Distrato por reestruturação. Rescisão de R$ 3.267 menos R$ 200 do headset não devolvido.', 'paga', (saida_marcelo + 3)::timestamptz,
   pg_temp.u(3), (saida_marcelo + 2)::timestamptz, null, null, null, (saida_marcelo + 1)::timestamptz, saida_marcelo, null, null,
   null, null, null, 10, null, null, null, false, null, null, '[]',
   jsonb_build_array(jsonb_build_object('path', 'pagamentos/' || pg_temp.u(21)::text || '/demo-distrato.pdf', 'nome', 'comprovante-distrato.pdf'))),
  (pg_temp.s(16), 'distrato', pg_temp.u(1), pg_temp.u(19), null, 'Comercial', 1900, 'a_pedido_prestador', null,
   'Distrato a pedido do prestador, sem multa.', 'aguardando_aprovacao', now() + interval '24 hours',
   null, null, null, null, null, now() - interval '1 day', saida_andre, null, null,
   null, null, null, 15, null, null, null, false, null, null, '[]', '[]'),
  -- compra ------------------------------------------------------------------
  (pg_temp.s(17), 'compra', pg_temp.u(15), pg_temp.u(15), null, 'TI', null, null, null,
   'Monitor 27" para a estação de testes', 'aguardando_financeiro', now() + interval '46 hours',
   null, null, null, null, null, now() - interval '2 hours', null, null, null,
   null, null, null, null, 1, null, null, false, null, null, '[]', '[]'),
  (pg_temp.s(18), 'compra', pg_temp.u(13), pg_temp.u(13), null, 'Marketing', null, null, null,
   'Ring light para gravação de vídeos', 'aguardando_aprovacao', now() + interval '30 hours',
   null, null, null, null, null, now() - interval '1 day', null, null, null,
   null, null, null, null, 1, pg_temp.u(4), now() - interval '20 hours', false, null, null, '[]', '[]'),
  (pg_temp.s(19), 'compra', pg_temp.u(10), pg_temp.u(10), null, 'Comercial', null, null, null,
   'Cadeira ergonômica', 'aprovada', now() - interval '5 days',
   pg_temp.u(3), now() - interval '6 days', null, null, null, now() - interval '8 days', null, null, null,
   null, null, null, null, 1, pg_temp.u(4), now() - interval '7 days', false, null, null, '[]', '[]'),
  -- comissão ----------------------------------------------------------------
  (pg_temp.s(20), 'comissao', pg_temp.u(4), pg_temp.u(10), null, 'Comercial', 1250, 'comissao', null,
   'Fechamento do contrato Grupo Horizonte.', 'aprovada', (m1 + 13)::timestamptz,
   pg_temp.u(3), (m1 + 12)::timestamptz, null, null, null, (m1 + 11)::timestamptz, m1 + 10, null, null,
   null, null, m1, null, null, null, null, false, null, null, '[]', '[]'),
  (pg_temp.s(21), 'comissao', pg_temp.u(4), pg_temp.u(11), null, 'Comercial', 600, 'comissao', null,
   'Três reuniões qualificadas convertidas.', 'aguardando_aprovacao', now() + interval '40 hours',
   null, null, null, null, null, now() - interval '8 hours', hoje - 3, null, null,
   null, null, null, null, null, null, null, false, null, null, '[]', '[]');

  -- histórico (o backend grava em registrarEvento; aqui é à mão)
  insert into public.solicitacoes_eventos (solicitacao_id, autor_id, acao, status_anterior, status_novo, valor_novo, created_at)
  select id, solicitante_id, 'criada', null,
         case when tipo = 'compra' then 'aguardando_financeiro'
              when evento and aprovada_cro_por is not null then 'aguardando_cro'
              when evento then 'aguardando_cro'
              else 'aguardando_aprovacao' end,
         valor, created_at
  from public.solicitacoes_financeiras where id in (select pg_temp.s(g) from generate_series(1, 21) g);

  insert into public.solicitacoes_eventos (solicitacao_id, autor_id, acao, status_anterior, status_novo, observacao, created_at) values
    (pg_temp.s(2),  pg_temp.u(3), 'aprovada',     'aguardando_aprovacao',  'aprovada',  null, now() - interval '3 days'),
    (pg_temp.s(3),  pg_temp.u(3), 'aprovada',     'aguardando_aprovacao',  'aprovada',  null, (m1 + 2)::timestamptz),
    (pg_temp.s(3),  pg_temp.u(4), 'recebida',     'aprovada',              'recebida',  null, (m1 + 6)::timestamptz),
    (pg_temp.s(4),  pg_temp.u(3), 'reprovada',    'aguardando_aprovacao',  'reprovada', 'Já houve premiação para a mesma entrega neste mês.', now() - interval '2 days'),
    (pg_temp.s(6),  pg_temp.u(3), 'aprovada',     'aguardando_aprovacao',  'aprovada',  null, (m1 + 11)::timestamptz),
    (pg_temp.s(7),  pg_temp.u(4), 'reprovada',    'aguardando_aprovacao',  'reprovada', 'Compra de papelaria passa pela solicitação de compra.', now() - interval '5 days'),
    (pg_temp.s(8),  pg_temp.u(3), 'aprovada',     'aguardando_aprovacao',  'aprovada',  null, (m1 + 8)::timestamptz),
    (pg_temp.s(10), pg_temp.u(5), 'aprovada_cro', 'aguardando_cro',        'aguardando_aprovacao', null, now() - interval '20 hours'),
    (pg_temp.s(11), pg_temp.u(3), 'reprovada',    'aguardando_aprovacao',  'reprovada', 'Data duplicada com outra diária já paga.', now() - interval '2 days'),
    (pg_temp.s(14), pg_temp.u(4), 'paga',         'aguardando_aprovacao',  'paga',      null, (m0 + 5)::timestamptz),
    (pg_temp.s(15), pg_temp.u(3), 'aprovada',     'aguardando_aprovacao',  'aprovada',  null, (saida_marcelo + 2)::timestamptz),
    (pg_temp.s(15), pg_temp.u(4), 'paga',         'aprovada',              'paga',      null, (saida_marcelo + 3)::timestamptz),
    (pg_temp.s(18), pg_temp.u(4), 'aceita',       'aguardando_financeiro', 'aguardando_aprovacao', null, now() - interval '20 hours'),
    (pg_temp.s(19), pg_temp.u(4), 'aceita',       'aguardando_financeiro', 'aguardando_aprovacao', null, now() - interval '7 days'),
    (pg_temp.s(19), pg_temp.u(3), 'aprovada',     'aguardando_aprovacao',  'aprovada',  null, now() - interval '6 days'),
    (pg_temp.s(20), pg_temp.u(3), 'aprovada',     'aguardando_aprovacao',  'aprovada',  null, (m1 + 12)::timestamptz);

  -- rescisão já paga (Marcelo); a do André fica calculada e aguardando
  insert into public.rescisoes_pagas (user_id, data_saida, base, dias_trabalhados, dias_falta, creditos, adiantamentos, total, pago_por, pago_em)
  values (pg_temp.u(21), saida_marcelo, 7000, 14, 0, 0, 0, 3267, pg_temp.u(4), (saida_marcelo + 3)::timestamptz);

  -- ==========================================================================
  -- 7. Plano de saúde
  -- ==========================================================================
  insert into public.plano_saude_adesao (user_id, email, nascimento, celular, vinculo, cnpj, abertura_cnpj, estado_civil, produto, confirmado, status, status_obs, decidido_por, created_at)
  values (pg_temp.u(14), 'pedro@demo.test', date '1994-06-06', '61981172839', 'clt', null, null, 'Casado(a)', 'prata_nacional_qc', true, 'ativo', 'Carteirinha enviada por e-mail.', pg_temp.u(1), now() - interval '40 days')
  returning id into v_adesao;
  insert into public.plano_saude_dependente (adesao_id, nome, parentesco, data_nascimento, cpf)
  values (v_adesao, 'Clara Lopes', 'Filha', date '2021-02-11', pg_temp.cpf(90)),
         (v_adesao, 'Marina Lopes', 'Cônjuge', date '1995-09-02', pg_temp.cpf(91));

  insert into public.plano_saude_adesao (user_id, email, nascimento, celular, vinculo, cnpj, abertura_cnpj, estado_civil, produto, confirmado, status, status_obs, decidido_por, created_at) values
    (pg_temp.u(16), 'lucas@demo.test',   date '1989-09-09', '61982370523', 'pj', pg_temp.cnpj(16), date '2021-11-03', 'Solteiro(a)',   's750_nacional_apto', true, 'em_cotacao', 'Cotação enviada à corretora.', pg_temp.u(1), now() - interval '6 days'),
    (pg_temp.u(17), 'beatriz@demo.test', date '1997-12-12', '61983000060', 'pj', pg_temp.cnpj(17), date '2024-10-20', 'União estável', 'bronze_regional',    true, 'solicitado', null, null, now() - interval '1 day'),
    (pg_temp.u(13), 'julia@demo.test',   date '1998-01-25', '61981160511', 'pj', pg_temp.cnpj(13), date '2025-07-15', 'Solteiro(a)',   'outro',              true, 'recusado',   'CNPJ com menos de 6 meses na data da cotação.', pg_temp.u(1), now() - interval '20 days');
  update public.plano_saude_adesao set produto_outro = 'Plano odontológico apenas' where user_id = pg_temp.u(13);

  -- ==========================================================================
  -- 8. Destaques
  -- ==========================================================================
  insert into public.destaques (user_id, autor_id, setor, justificativa, competencia, categoria, created_at) values
    (pg_temp.u(10), pg_temp.u(5), 'Comercial',        'Maior volume de contratos fechados do mês.',              m1, 'desempenho',  (m1 + 25)::timestamptz),
    (pg_temp.u(11), pg_temp.u(5), 'Comercial',        'Ajudou o time inteiro a organizar o CRM.',               m1, 'colaboracao', (m1 + 25)::timestamptz),
    (pg_temp.u(14), pg_temp.u(7), 'TI',               'Assumiu o plantão e resolveu o incidente do fim de semana.', m1, 'superacao', (m1 + 26)::timestamptz),
    (pg_temp.u(18), pg_temp.u(1), 'RH',               'Conduziu a integração dos novos com cuidado exemplar.', m1, 'valores',     (m1 + 27)::timestamptz),
    (pg_temp.u(16), pg_temp.u(3), 'Consultoria',      'Renovação do maior cliente da carteira.',                 m1, 'desempenho',  (m1 + 27)::timestamptz),
    (pg_temp.u(13), pg_temp.u(6), 'Marketing',        'Campanha com o melhor engajamento do ano.',               m0, 'desempenho',  now() - interval '1 day'),
    (pg_temp.u(17), pg_temp.u(9), 'Customer Success', 'Atendimento impecável a um cliente em crise.',            m0, 'valores',     now() - interval '2 hours');

  -- ==========================================================================
  -- 9. Metas (individuais e de setor; ≥5 por setor no Comercial e na TI para o
  --    resumo por setor, que olha a última folha fechada)
  -- ==========================================================================
  insert into public.metas (user_id, setor, autor_id, titulo, descricao, data_venc, status, observacao, concluida_em, baixa_por, baixa_em, created_at) values
    (pg_temp.u(10), null, pg_temp.u(5), 'Novos contratos',     'Fechar 6 novos contratos no trimestre.',                   m1 + 27, 'cumprida',   'Fechou 7.', m1 + 25, pg_temp.u(5), (m1 + 25)::timestamptz, (m2 + 3)::timestamptz),
    (pg_temp.u(10), null, pg_temp.u(5), 'Ticket médio',        'Aumentar o ticket médio em 10%.',                          m1 + 20, 'atrasada',   'Chegou a 10% só no dia 28.', m1 + 28, pg_temp.u(5), (m1 + 28)::timestamptz, (m2 + 3)::timestamptz),
    (pg_temp.u(10), null, pg_temp.u(5), 'Follow-up em 24h',    'Responder todo lead quente em até 24h.',                   m0 + 25, 'andamento',  null, null, null, null, (m2 + 3)::timestamptz),
    (pg_temp.u(11), null, pg_temp.u(5), 'Reuniões qualificadas','Agendar 30 reuniões qualificadas no mês.',                m1 + 27, 'inconclusa', 'Mudança de ICP no meio do mês.', null, pg_temp.u(5), (m1 + 28)::timestamptz, (m2 + 4)::timestamptz),
    (pg_temp.u(11), null, pg_temp.u(5), 'Cadência de prospecção','Rodar a cadência nova em 100% da base.',               m1 + 5,  'andamento',  null, null, null, null, (m2 + 4)::timestamptz),
    (null, 'Comercial',   pg_temp.u(5), 'Meta do time',        'Faturamento recorrente de R$ 400 mil no trimestre.',       m0 + 28, 'andamento',  null, null, null, null, (m2 + 2)::timestamptz),
    (pg_temp.u(14), null, pg_temp.u(7), 'Cobertura de testes', 'Levar a cobertura de testes do backend a 70%.',            m1 + 25, 'cumprida',   null, m1 + 22, pg_temp.u(7), (m1 + 22)::timestamptz, (m2 + 5)::timestamptz),
    (pg_temp.u(14), null, pg_temp.u(7), 'Migração de deploy',  'Migrar o deploy das funções para o pipeline novo.',       m0 + 15, 'andamento',  null, null, null, null, (m2 + 5)::timestamptz),
    (pg_temp.u(15), null, pg_temp.u(7), 'Plano de testes',     'Escrever o plano de testes do módulo financeiro.',        m0 + 20, 'andamento',  null, null, null, null, (m2 + 6)::timestamptz),
    (null, 'TI',          pg_temp.u(7), 'Disponibilidade',     'Manter 99,5% de disponibilidade no mês.',                  m1 + 29, 'cumprida',   null, m1 + 29, pg_temp.u(7), (m1 + 29)::timestamptz, (m2 + 1)::timestamptz),
    (null, 'TI',          pg_temp.u(1), 'Chamados',            'Zerar chamados abertos há mais de 7 dias.',               m1 + 15, 'atrasada',   null, m1 + 24, pg_temp.u(7), (m1 + 24)::timestamptz, (m2 + 1)::timestamptz),
    (pg_temp.u(12), null, pg_temp.u(6), 'Identidade visual',   'Entregar o novo manual da marca.',                         m0 + 10, 'andamento',  null, null, null, null, (m1 + 2)::timestamptz),
    (pg_temp.u(13), null, pg_temp.u(6), 'Calendário editorial','Publicar 12 posts no blog no trimestre.',                  m0 + 25, 'andamento',  null, null, null, null, (m1 + 2)::timestamptz),
    (pg_temp.u(16), null, pg_temp.u(8), 'NPS da carteira',     'Atingir NPS 70 nos clientes da carteira.',                 m1 + 28, 'cumprida',   null, m1 + 26, pg_temp.u(8), (m1 + 26)::timestamptz, (m2 + 2)::timestamptz),
    (pg_temp.u(17), null, pg_temp.u(9), 'Onboarding de clientes','Concluir o onboarding de 8 clientes novos.',             m0 + 18, 'andamento',  null, null, null, null, (m1 + 3)::timestamptz),
    (pg_temp.u(18), null, pg_temp.u(1), 'Integração',          'Revisar a trilha de onboarding de todos os setores.',     m0 + 22, 'andamento',  null, null, null, null, (m1 + 5)::timestamptz);

  -- ==========================================================================
  -- 10. Feedbacks e PDI
  -- ==========================================================================
  insert into public.feedbacks (user_id, autor_id, tipo, situacao, comportamento, impacto, pergunta, fortes, desenvolver, plano, prazo_retorno, prox_conversa, percepcao, created_at) values
    (pg_temp.u(10), pg_temp.u(5), 'reconhecimento', 'Fechamento do contrato Grupo Horizonte.', 'Preparou a proposta com dados do cliente e antecipou objeções.', 'Contrato fechado em uma reunião.', 'O que você acha? Como posso te apoiar?', 'Preparação e escuta.', 'Delegar a parte operacional.', 'Acompanhar 2 reuniões do Rodrigo por mês.', m0 + 20, m0 + 25, 'Concordo. Quero aprender a negociar contratos maiores.', now() - interval '6 days'),
    (pg_temp.u(11), pg_temp.u(5), 'melhoria',       'Reuniões de alinhamento semanais.', 'Chegou atrasada em 3 de 4 reuniões.', 'O time começou sem o status da prospecção.', 'O que você acha? Como posso te apoiar?', 'Volume de prospecção.', 'Pontualidade e organização da agenda.', 'Bloquear a agenda 10 min antes das reuniões.', m0 + 14, m0 + 15, 'Entendi. A faculdade apertou meus horários; vou ajustar.', now() - interval '3 days'),
    (pg_temp.u(14), pg_temp.u(7), 'continuo',       'Sprint de outubro.', 'Revisões de código detalhadas e gentis.', 'Menos retrabalho no QA.', 'O que você acha? Como posso te apoiar?', 'Qualidade técnica.', 'Estimativas mais realistas.', 'Quebrar tarefas acima de 2 dias.', m0 + 28, m0 + 21, null, now() - interval '1 day'),
    (pg_temp.u(13), pg_temp.u(6), 'reconhecimento', 'Campanha de outubro.', 'Testou três versões de chamada antes de publicar.', 'Melhor engajamento do ano.', 'O que você acha? Como posso te apoiar?', 'Criatividade com método.', 'Planejamento de longo prazo.', null, null, m0 + 27, 'Obrigada! Quero puxar o calendário editorial.', now() - interval '2 days'),
    (pg_temp.u(17), pg_temp.u(9), 'continuo',       'Atendimento aos clientes da carteira.', 'Registra tudo no CRM.', 'Histórico completo para o time.', 'O que você acha? Como posso te apoiar?', 'Organização.', 'Comunicação proativa com clientes em risco.', 'Ritual semanal de revisão de saúde da carteira.', m1 + 28, m0 + 12, 'Concordo, vou montar o ritual.', (m1 + 14)::timestamptz),
    (pg_temp.u(18), pg_temp.u(1), 'melhoria',       'Fechamento da folha.', 'Enviou a planilha sem conferir os ajustes.', 'Retrabalho do financeiro.', 'O que você acha? Como posso te apoiar?', 'Agilidade.', 'Conferência antes do envio.', 'Checklist de conferência da folha.', m0 + 10, m0 + 10, null, (m1 + 6)::timestamptz);

  -- PDI ativo e completo (Pedro)
  insert into public.pdi_planos (user_id, autor_id, ciclo, cargo, perfil, status, etapa, data_inicio, comentario_colaborador, created_at, updated_at)
  values (pg_temp.u(14), pg_temp.u(7), ano || '.2', 'Desenvolvedor full stack', 'Planejador Analista', 'ativo', 'execucao', m1 + 1,
          'Quero chegar a sênior em 12 meses.', (m1 + 1)::timestamptz, now() - interval '5 days')
  returning id into v_pdi;
  insert into public.pdi_metas (pdi_id, categoria, ponto_atencao, descricao, trilha, origem, status, ordem) values
    (v_pdi, 'tecnica',       'Arquitetura',           'Desenhar a arquitetura do módulo de equipamentos e apresentar ao time.', '30_dias', 'manual',      'concluida',    1),
    (v_pdi, 'comportamental','Comunicação',           'Conduzir a daily por duas semanas.',                                    '30_dias', 'a360',        'concluida',    2),
    (v_pdi, 'tecnica',       'Observabilidade',       'Implantar alertas para as edge functions.',                             '60_dias', 'manual',      'em_andamento', 3),
    (v_pdi, 'comportamental','Delegação',             'Mentorar a Gabriela no primeiro mês.',                                  '60_dias', 'solides_gap', 'em_andamento', 4),
    (v_pdi, 'tecnica',       'Performance',           'Reduzir em 30% o tempo da folha calculada.',                            '90_dias', 'manual',      'a_iniciar',    5);
  insert into public.pdi_checkins (pdi_id, marco, data, texto) values
    (v_pdi, 'Início',  m1 + 1,  'Conversa 1:1 feita. Metas combinadas e registradas.'),
    (v_pdi, '30 dias', m1 + 31, 'Arquitetura apresentada; daily conduzida com segurança.');

  insert into public.pdi_planos (user_id, autor_id, ciclo, cargo, perfil, status, etapa, data_inicio, created_at)
  values (pg_temp.u(10), pg_temp.u(5), ano || '.2', 'Executivo de vendas', 'Comunicador Executor', 'ativo', 'plano', m0 + 1, now() - interval '4 days')
  returning id into v_pdi;
  insert into public.pdi_metas (pdi_id, categoria, ponto_atencao, descricao, trilha, origem, status, ordem) values
    (v_pdi, 'tecnica',        'Negociação', 'Curso de negociação avançada.',              '30_dias', 'manual',      'a_iniciar', 1),
    (v_pdi, 'comportamental', 'Paciência',  'Esperar o cliente terminar antes de propor.', '60_dias', 'solides_gap', 'a_iniciar', 2);

  insert into public.pdi_planos (user_id, autor_id, ciclo, cargo, perfil, status, etapa, data_inicio, created_at)
  values (pg_temp.u(13), pg_temp.u(6), ano || '.2', 'Analista de conteúdo', 'Comunicador', 'rascunho', 'diagnostico', null, now() - interval '1 day');

  insert into public.pdi_planos (user_id, autor_id, ciclo, cargo, perfil, status, etapa, data_inicio, aval_entregas, aval_desenvolvimento, aval_recomendacao, comentario_colaborador, created_at, updated_at)
  values (pg_temp.u(16), pg_temp.u(8), ano || '.1', 'Consultor', 'Analista Planejador', 'encerrado', 'fechamento', date_trunc('year', current_date)::date + 14,
          'Entregou todas as metas técnicas.', 'Evoluiu muito na apresentação para diretoria.', 'Promoção a consultor sênior no próximo ciclo.',
          'Ciclo muito bom, obrigado pelo apoio.', date_trunc('year', current_date) + interval '14 days', m2::timestamptz)
  returning id into v_pdi;
  insert into public.pdi_metas (pdi_id, categoria, ponto_atencao, descricao, trilha, origem, status, ordem) values
    (v_pdi, 'tecnica',        'Power BI',     'Montar o painel de indicadores do cliente.', '30_dias', 'manual', 'concluida', 1),
    (v_pdi, 'comportamental', 'Apresentação', 'Apresentar resultados à diretoria do cliente.', '90_dias', 'manual', 'concluida', 2);
  insert into public.pdi_checkins (pdi_id, marco, data, texto) values
    (v_pdi, 'Início',       date_trunc('year', current_date)::date + 14, 'Plano combinado.'),
    (v_pdi, '90 dias',      date_trunc('year', current_date)::date + 104, 'Metas em dia.'),
    (v_pdi, 'Encerramento', m2, 'Ciclo encerrado com todas as metas concluídas.');

  -- ==========================================================================
  -- 11. Avaliação 360 (ciclo aberto que a migration já cria)
  -- ==========================================================================
  select id into v_ciclo_a360 from public.a360_ciclos where aberto limit 1;
  if v_ciclo_a360 is null then
    insert into public.a360_ciclos (titulo, aberto, criado_por) values ('Ciclo ' || ano || '.2', true, pg_temp.u(1))
    returning id into v_ciclo_a360;
  end if;

  for r in select n, gestor from _p where n between 4 and 18 and n not in (1, 2, 3) loop
    insert into public.a360_respostas (ciclo_id, user_id, auto, auto_fortes, auto_desenvolver, empresa, empresa_comentario, enps, equipe, created_at)
    values (v_ciclo_a360, pg_temp.u(r.n),
            array[3 + (r.n) % 3, 3 + (r.n + 1) % 3, 3 + (r.n + 2) % 3, 3 + (r.n) % 2, 4, 3 + (r.n + 1) % 3]::smallint[],
            'Compromisso com prazos e boa relação com o time.',
            'Preciso melhorar a comunicação por escrito.',
            array[2 + (r.n) % 4, 2 + (r.n + 1) % 4, 3 + (r.n) % 3, 2 + (r.n + 2) % 4, 3, 4 + (r.n) % 2]::smallint[],
            case when r.n % 3 = 0 then 'Gostaria de mais clareza sobre o plano de carreira.' end,
            5 + (r.n % 6),
            array[3 + (r.n) % 3, 2 + (r.n) % 4, 3, 2 + (r.n + 1) % 4, 3 + (r.n + 2) % 3, 4]::smallint[],
            now() - (r.n || ' hours')::interval)
    returning id into v_resp;

    -- avalia o próprio gestor
    insert into public.a360_lideres (resposta_id, lider_id, notas, comentario, manter, melhorar)
    values (v_resp, pg_temp.u(r.gestor),
            array[3 + (r.n + r.gestor) % 3, 3 + (r.n) % 3, 4, 3 + (r.n + 1) % 3, 3 + (r.gestor) % 3, 4]::smallint[],
            case when r.n % 2 = 0 then 'Liderança presente e acessível.' end,
            'As 1:1 quinzenais.', 'Dar feedback com mais frequência.');

    -- líderes também avaliam um líder par (lateral) → 3 avaliações para alguns
    if r.n between 5 and 9 then
      insert into public.a360_lideres (resposta_id, lider_id, notas, manter, melhorar)
      values (v_resp, pg_temp.u(case when r.n = 9 then 5 else r.n + 1 end),
              array[4, 3, 4, 4, 3, 4]::smallint[], 'Parceria entre áreas.', 'Alinhar prioridades mais cedo.');
    end if;
    -- colaboradores avaliam também o C-Level
    if r.gestor <> 2 then
      insert into public.a360_lideres (resposta_id, lider_id, notas)
      values (v_resp, pg_temp.u(2), array[4, 3, 3 + r.n % 2, 4, 3, 3 + (r.n + 1) % 3]::smallint[]);
    end if;
  end loop;

  insert into public.a360_pares (resposta_id, par_id, notas)
  select ar.id, pg_temp.u(x.par), x.notas::smallint[]
  from (values (11, 10, '{5,4,5,4}'), (17, 10, '{4,4,5,4}'), (5, 10, '{5,5,4,4}'),
               (15, 14, '{5,5,5,4}'), (7, 14, '{4,5,5,5}'), (18, 14, '{4,4,5,4}'),
               (14, 15, '{4,4,4,3}'), (12, 13, '{5,4,4,5}'), (13, 12, '{4,3,4,4}'),
               (6, 12, '{4,4,4,4}'), (10, 11, '{3,4,3,4}'))
       as x(quem, par, notas)
  join public.a360_respostas ar on ar.ciclo_id = v_ciclo_a360 and ar.user_id = pg_temp.u(x.quem);

  -- ==========================================================================
  -- 12. NR-1 — um ciclo encerrado (com setores acima do k-anonimato = 5) e um aberto
  -- ==========================================================================
  insert into public.nr1_ciclos (titulo, status, data_abertura, data_fechamento, criado_por, created_at)
  values ('NR-1 · 1º semestre ' || ano, 'encerrado', m3, m2 + 10, pg_temp.u(1), m3::timestamptz)
  returning id into v_nr1_a;
  insert into public.nr1_ciclos (titulo, status, data_abertura, criado_por, created_at)
  values ('NR-1 · 2º semestre ' || ano, 'aberto', m0, pg_temp.u(1), m0::timestamptz)
  returning id into v_nr1_b;

  for r in select * from (values ('Comercial', 5, 1), ('Tecnologia', 5, 0), ('Consultoria', 5, 0),
                                 ('Marketing', 2, 1), ('Sucesso do Cliente', 2, 0)) as s(setor, qtd, carga) loop
    for k in 1..r.qtd loop
      insert into public.nr1_respostas (ciclo_id, setor, vinculo, dims, created_at)
      values (v_nr1_a, r.setor, case when k % 3 = 0 then 'clt' else 'pj' end, '{}'::jsonb, m3 + k + 2)
      returning id into v_resp;
      for p in 1..18 loop
        v := case
               when p between 13 and 15 then 1 + (k + p) % 2                     -- assédio: baixo
               when p between 1 and 3   then least(5, 2 + (k + p) % 3 + r.carga) -- demanda: mais alta onde há carga
               else 1 + (k * 7 + p * 3) % 4
             end;
        insert into public.nr1_respostas_itens (resposta_id, pergunta, dimensao, valor)
        values (v_resp, p, v_dims[(p - 1) / 3 + 1], pg_temp.freq(v));
      end loop;
    end loop;
  end loop;

  insert into public.nr1_participacao (user_id, ciclo_id, respondeu_em)
  -- 19 participantes para 19 respostas (Gabriela e Natália ainda não tinham chegado)
  select pg_temp.u(n), v_nr1_a, m3 + 3 + n % 10 from _p where n not in (15, 20);

  -- ciclo aberto: quem respondeu vê o próprio resultado (nr1_meu_resultado)
  for r in select n, case setor when 'TI' then 'Tecnologia' when 'Customer Success' then 'Sucesso do Cliente'
                                when 'RH' then 'Recursos Humanos' else setor end as setor_nr1
           from _p where n in (10, 12, 14, 16, 17, 18) loop
    v_itens := array[]::smallint[];
    for p in 1..18 loop
      v_itens := v_itens || (case when p between 13 and 15 then 1 else 1 + (r.n + p * 2) % 5 end)::smallint;
    end loop;
    insert into public.nr1_respostas (ciclo_id, setor, vinculo, dims, created_at)
    values (v_nr1_b, r.setor_nr1, 'pj', '{}'::jsonb, hoje - (r.n % 4))
    returning id into v_resp;
    insert into public.nr1_respostas_itens (resposta_id, pergunta, dimensao, valor)
    select v_resp, g.q, v_dims[(g.q - 1) / 3 + 1], pg_temp.freq(v_itens[g.q]) from generate_series(1, 18) as g(q);
    insert into public.nr1_participacao (user_id, ciclo_id, respondeu_em) values (pg_temp.u(r.n), v_nr1_b, hoje - (r.n % 4));
    insert into public.nr1_meu_resultado (user_id, ciclo_id, itens) values (pg_temp.u(r.n), v_nr1_b, v_itens);
  end loop;

  -- dims e overall coerentes com os itens (média por dimensão, 2 casas)
  update public.nr1_respostas nr set
    dims    = x.dims,
    overall = x.overall
  from (
    select resposta_id,
           jsonb_object_agg(dimensao, media) as dims,
           round(avg(media), 2) as overall
    from (
      select i.resposta_id, i.dimensao,
             round(avg(array_position(enum_range(null::public.nr1_frequencia), i.valor)), 2) as media
      from public.nr1_respostas_itens i
      group by i.resposta_id, i.dimensao
    ) por_dim
    group by resposta_id
  ) x
  where nr.id = x.resposta_id and nr.ciclo_id in (v_nr1_a, v_nr1_b);

  insert into public.nr1_plano_acao (ciclo_id, dimensao, medida, responsavel, prazo, status) values
    (v_nr1_a, 'demanda',        'Revisar a distribuição de carteira do Comercial.', 'Rodrigo Teixeira', m0 + 20, 'em_andamento'),
    (v_nr1_a, 'reconhecimento', 'Ritual mensal de reconhecimento por squad.',      'Renata Moraes',    m1 + 25, 'concluido'),
    (v_nr1_a, 'equilibrio',     'Política de não enviar mensagens após 20h.',      'Renata Moraes',    m0 + 30, 'pendente');

  -- ==========================================================================
  -- 13. Pesquisas internas
  -- ==========================================================================
  -- Clima (…002): 9 respostas
  for r in select n, case setor when 'TI' then 'Tecnologia' when 'Customer Success' then 'Sucesso do Cliente' else setor end as setor_p
           from _p where n between 10 and 18 loop
    insert into public.pesquisa_respostas (pesquisa_id, user_id, created_at)
    values ('5e1d0000-0000-4000-a000-000000000002', pg_temp.u(r.n), (m1 + 5 + r.n % 10)::timestamptz)
    returning id into v_resp;
    insert into public.pesquisa_resposta_itens (resposta_id, pergunta_id, valor_num, valor_texto, valor_opcao)
    select v_resp, q.id,
           case when q.tipo = 'escala' then 5 + (r.n + q.ordem) % 6 end,
           case when q.ordem = 13 and r.n % 2 = 0 then 'Autonomia e o time.'
                when q.ordem = 14 and r.n % 3 = 0 then 'Mais clareza no plano de carreira.' end,
           case when q.tipo = 'lista_opcao' then r.setor_p end
    from public.pesquisa_perguntas q
    where q.pesquisa_id = '5e1d0000-0000-4000-a000-000000000002'
      and (q.tipo <> 'resposta_longa' or (q.ordem = 13 and r.n % 2 = 0) or (q.ordem = 14 and r.n % 3 = 0));
  end loop;

  -- eNPS (…003): 12 respostas (pula a ordem 6, que não tem opções)
  for r in select n from _p where n between 4 and 18 and n not in (5, 7, 9) loop
    insert into public.pesquisa_respostas (pesquisa_id, user_id, created_at)
    values ('5e1d0000-0000-4000-a000-000000000003', pg_temp.u(r.n), (m2 + 10 + r.n % 8)::timestamptz)
    returning id into v_resp;
    insert into public.pesquisa_resposta_itens (resposta_id, pergunta_id, valor_num, valor_texto)
    select v_resp, q.id,
           case q.ordem when 1 then (array[10,9,9,8,7,10,6,9,5,8,10,9,7,9,10])[r.n - 3]
                        when 5 then 6 + r.n % 5 end,
           case q.ordem when 2 then 'Gosto do time e da liberdade para propor.'
                        when 3 then 'As pessoas.'
                        when 4 then 'Plano de carreira mais claro.' end
    from public.pesquisa_perguntas q
    where q.pesquisa_id = '5e1d0000-0000-4000-a000-000000000003' and q.ordem between 1 and 5;
  end loop;

  -- Desligamento (…001): a resposta do André (pula ordens 1 e 3, sem opções)
  insert into public.pesquisa_respostas (pesquisa_id, user_id, created_at)
  values ('5e1d0000-0000-4000-a000-000000000001', pg_temp.u(19), saida_andre::timestamptz)
  returning id into v_resp;
  insert into public.pesquisa_resposta_itens (resposta_id, pergunta_id, valor_num, valor_texto, valor_opcao)
  select v_resp, q.id,
         case when q.tipo = 'escala' then 6 + q.ordem % 4 end,
         case q.ordem when 12 then 'Um plano de carreira com faixas salariais claras.'
                      when 13 then 'Saio grato pelo aprendizado. Time excelente.'
                      when 14 then to_char(saida_andre, 'YYYY-MM-DD') end,
         case q.ordem when 2 then 'Nova oportunidade' when 11 then 'Outra empresa' end
  from public.pesquisa_perguntas q
  where q.pesquisa_id = '5e1d0000-0000-4000-a000-000000000001' and q.ordem not in (1, 3);

  -- Uma pesquisa nova, de setor, usando os outros tipos de pergunta
  insert into public.pesquisas (id, nome, descricao, alvo, setor, data_expiracao, status, criado_por, mensagem_inicial, mensagem_final, created_at)
  values (v_pesq_pulso, 'Pulso do time de TI', 'Pesquisa rápida sobre ferramentas e rituais.', 'setor', 'TI',
          m0 + 25, 'ativa', pg_temp.u(1), 'Leva 2 minutos. Obrigado!', 'Valeu! Vamos compartilhar o resultado na próxima retro.', now() - interval '3 days');
  insert into public.pesquisa_perguntas (pesquisa_id, ordem, texto, tipo, escala_min, escala_max, opcoes) values
    (v_pesq_pulso, 1, 'Quanto as nossas ferramentas ajudam o seu trabalho?', 'escala', 1, 5, null),
    (v_pesq_pulso, 2, 'Quais rituais funcionam bem?', 'multipla_escolha', null, null, '["Daily", "Retro", "Planning", "1:1"]'),
    (v_pesq_pulso, 3, 'Quantas horas por semana você passa em reunião?', 'numero', null, null, null),
    (v_pesq_pulso, 4, 'Uma palavra para descrever o time', 'resposta_curta', null, null, null),
    (v_pesq_pulso, 5, 'Quando foi a sua última 1:1?', 'data', null, null, null),
    (v_pesq_pulso, 6, 'Você prefere trabalho', 'selecao', null, null, '["Remoto", "Híbrido", "Presencial"]');
  for r in select n from _p where n in (7, 14) loop
    insert into public.pesquisa_respostas (pesquisa_id, user_id) values (v_pesq_pulso, pg_temp.u(r.n)) returning id into v_resp;
    insert into public.pesquisa_resposta_itens (resposta_id, pergunta_id, valor_num, valor_texto, valor_opcao)
    select v_resp, q.id,
           case q.ordem when 1 then 3 + r.n % 2 when 3 then 4 + r.n % 3 end,
           case q.ordem when 4 then case r.n when 7 then 'Parceiro' else 'Focado' end
                        when 5 then to_char(hoje - r.n, 'YYYY-MM-DD') end,
           case q.ordem when 2 then case r.n when 7 then 'Retro' else 'Daily' end
                        when 6 then 'Híbrido' end
    from public.pesquisa_perguntas q where q.pesquisa_id = v_pesq_pulso;
  end loop;

  -- ==========================================================================
  -- 14. Testes comportamentais e Sólides
  -- ==========================================================================
  insert into public.teste_resultados (user_id, teste, respostas, resultado, origem, lancado_por, created_at) values
    (pg_temp.u(10), 'perfil', '{"0":0,"1":1,"2":0,"3":0,"4":1,"5":0,"6":2,"7":0,"8":1,"9":0,"10":3,"11":1}',
     '{"chart":"radar","dims":["Executor","Comunicador","Planejador","Analista"],"vals":{"Executor":50,"Comunicador":33,"Planejador":8,"Analista":8},"top":"Executor"}', 'autorrespondido', null, now() - interval '30 days'),
    (pg_temp.u(14), 'perfil', '{"0":2,"1":3,"2":2,"3":3,"4":2,"5":0,"6":3,"7":2,"8":1,"9":3,"10":2,"11":3}',
     '{"chart":"radar","dims":["Executor","Comunicador","Planejador","Analista"],"vals":{"Executor":8,"Comunicador":8,"Planejador":42,"Analista":42},"top":"Planejador"}', 'autorrespondido', null, now() - interval '60 days'),
    (pg_temp.u(12), 'perfil', '{"0":1,"1":1,"2":0,"3":1,"4":1,"5":2,"6":1,"7":3,"8":1,"9":0,"10":1,"11":2}',
     '{"chart":"radar","dims":["Executor","Comunicador","Planejador","Analista"],"vals":{"Executor":17,"Comunicador":58,"Planejador":17,"Analista":8},"top":"Comunicador"}', 'autorrespondido', null, now() - interval '12 days'),
    (pg_temp.u(10), 'disc', '{"0":0,"1":0,"2":1,"3":0,"4":1,"5":0,"6":2,"7":1,"8":0,"9":3,"10":0,"11":1}',
     '{"chart":"radar","dims":["Dominância","Influência","Estabilidade","Conformidade"],"vals":{"Dominância":50,"Influência":33,"Estabilidade":8,"Conformidade":8},"top":"Dominância"}', 'autorrespondido', null, now() - interval '29 days'),
    (pg_temp.u(17), 'disc', '{"0":2,"1":2,"2":1,"3":2,"4":3,"5":2,"6":2,"7":1,"8":2,"9":3,"10":2,"11":0}',
     '{"chart":"radar","dims":["Dominância","Influência","Estabilidade","Conformidade"],"vals":{"Dominância":8,"Influência":17,"Estabilidade":58,"Conformidade":17},"top":"Estabilidade"}', 'autorrespondido', null, now() - interval '20 days'),
    (pg_temp.u(14), 'mbti', '{"0":2,"1":4,"2":3,"3":4,"4":2,"5":4,"6":4,"7":3,"8":5,"9":2,"10":4,"11":4,"12":2,"13":3,"14":4,"15":5}',
     '{"chart":"bipolar","type":"INTJ","scores":{"E":38,"I":62,"S":44,"N":56,"T":63,"F":37,"J":69,"P":31}}', 'autorrespondido', null, now() - interval '58 days'),
    (pg_temp.u(13), 'mbti', null,
     '{"chart":"bipolar","type":"ENFP","scores":{"E":66,"I":34,"S":35,"N":65,"T":40,"F":60,"J":42,"P":58}}', 'rh', pg_temp.u(1), now() - interval '15 days'),
    (pg_temp.u(12), 'ie', '{"0":4,"1":4,"2":5,"3":3,"4":4,"5":5,"6":4,"7":3,"8":4,"9":5,"10":4,"11":4,"12":3,"13":4,"14":5}',
     '{"chart":"radar","dims":["Autoconsciência","Autocontrole","Empatia","Habilidades sociais","Motivação"],"vals":{"Autoconsciência":78,"Autocontrole":65,"Empatia":85,"Habilidades sociais":80,"Motivação":72},"shorts":{"Autoconsciência":"Autoconsc.","Autocontrole":"Autocont.","Empatia":"Empatia","Habilidades sociais":"Hab. sociais","Motivação":"Motivação"},"top":"Empatia","overall":76}', 'autorrespondido', null, now() - interval '11 days'),
    (pg_temp.u(18), 'ie', null,
     '{"chart":"radar","dims":["Autoconsciência","Autocontrole","Empatia","Habilidades sociais","Motivação"],"vals":{"Autoconsciência":70,"Autocontrole":82,"Empatia":88,"Habilidades sociais":75,"Motivação":69},"shorts":{"Autoconsciência":"Autoconsc.","Autocontrole":"Autocont.","Empatia":"Empatia","Habilidades sociais":"Hab. sociais","Motivação":"Motivação"},"top":"Empatia","overall":77}', 'rh', pg_temp.u(1), now() - interval '40 days');

  insert into public.solides_perfil (user_id, perfil, fator_executor, fator_comunicador, fator_planejador, fator_analista, talento, aderentes, atualizado_em, arquivo_path, arquivo_nome, importado_por, importado_em) values
    (pg_temp.u(10), 'Comunicador Executor', 34, 38, 15, 13, 'Vendedor · Motivador', 'Comercial · Atendimento',        now() - interval '90 days', pg_temp.u(10)::text || '/solides/demo-bruno.pdf', 'solides-bruno.pdf', pg_temp.u(1), now() - interval '88 days'),
    (pg_temp.u(14), 'Planejador Analista',  12, 14, 38, 36, 'Especialista · Técnico', 'Tecnologia · Engenharia',       now() - interval '70 days', pg_temp.u(14)::text || '/solides/demo-pedro.pdf', 'solides-pedro.pdf', pg_temp.u(1), now() - interval '69 days'),
    (pg_temp.u(16), 'Analista Planejador',  15, 17, 30, 38, 'Estrategista · Controlador', 'Consultoria · Finanças',   now() - interval '120 days', pg_temp.u(16)::text || '/solides/demo-lucas.pdf', 'solides-lucas.pdf', pg_temp.u(1), now() - interval '118 days'),
    (pg_temp.u(7),  'Executor Analista',    40, 12, 18, 30, 'Comandante · Estrategista', 'Tecnologia · Gestão',       now() - interval '200 days', pg_temp.u(7)::text || '/solides/demo-thiago.pdf', 'solides-thiago.pdf', pg_temp.u(1), now() - interval '199 days');

  insert into public.solides_competencias (user_id, nome, nivel, eh_forca, eh_gap_critico) values
    (pg_temp.u(10), 'Sociabilidade',               'MUITO ALTA',  true,  false),
    (pg_temp.u(10), 'Orientado por resultado',     'ALTA',        true,  false),
    (pg_temp.u(10), 'Extroversão',                 'ALTA',        true,  false),
    (pg_temp.u(10), 'Detalhismo',                  'BAIXA',       false, true),
    (pg_temp.u(10), 'Tolerância',                  'NORMAL BAIXA',false, true),
    (pg_temp.u(14), 'Planejamento',                'MUITO ALTO',  true,  false),
    (pg_temp.u(14), 'Concentração',                'ALTA',        true,  false),
    (pg_temp.u(14), 'Perfil Técnico',              'MUITO ALTO',  true,  false),
    (pg_temp.u(14), 'Sociabilidade',               'BAIXA',       false, true),
    (pg_temp.u(14), 'Dinamismo',                   'NORMAL BAIXO',false, true),
    (pg_temp.u(16), 'Organização',                 'ALTA',        true,  false),
    (pg_temp.u(16), 'Rigorosidade',                'MUITO ALTA',  true,  false),
    (pg_temp.u(16), 'Extroversão',                 'NORMAL BAIXA',false, true),
    (pg_temp.u(7),  'Dominância',                  'ALTA',        true,  false),
    (pg_temp.u(7),  'Proatividade',                'MUITO ALTA',  true,  false),
    (pg_temp.u(7),  'Capacidade de ouvir',         'BAIXA',       false, true);

  insert into public.solides_importacoes (arquivo_nome, arquivo_path, nome_no_pdf, email_no_pdf, realizado_em, user_id, confianca, status, erro, dados_extraidos, enviado_por, created_at, aplicada_em) values
    ('solides-pedro.pdf', 'importacoes/solides/demo-pedro.pdf', 'Pedro Henrique Lopes', 'pedro@demo.test', (now() - interval '70 days')::date, pg_temp.u(14), 'email', 'aplicada', null,
     '{"nome":"Pedro Henrique Lopes","email":"pedro@demo.test","modelo":"REGULAR","perfil":"Planejador Analista","perfilDominante":"Planejador","fatores":{"Executor":12,"Comunicador":14,"Planejador":38,"Analista":36},"competencias":[{"nome":"Planejamento","nivel":"MUITO ALTO","escore":7}],"talentos":[{"nome":"Especialista","nivel":"ALTO","escore":6}],"textoIncompleto":false}',
     pg_temp.u(1), now() - interval '69 days', now() - interval '69 days'),
    ('solides-diego.pdf', 'importacoes/solides/demo-diego.pdf', 'Diego Martins', null, (now() - interval '5 days')::date, pg_temp.u(12), 'nome', 'pendente', null,
     '{"nome":"Diego Martins","email":null,"modelo":"REGULAR","perfil":"Comunicador","perfilDominante":"Comunicador","fatores":{"Executor":18,"Comunicador":44,"Planejador":22,"Analista":16},"competencias":[{"nome":"Sociabilidade","nivel":"ALTA","escore":6},{"nome":"Detalhismo","nivel":"NORMAL BAIXA","escore":4}],"talentos":[{"nome":"Motivador","nivel":"MUITO ALTO","escore":7}],"textoIncompleto":false}',
     pg_temp.u(1), now() - interval '1 day', null),
    ('solides-ilegivel.pdf', 'importacoes/solides/demo-ilegivel.pdf', null, null, null, null, 'nenhuma', 'erro', 'PDF digitalizado sem camada de texto.', null,
     pg_temp.u(1), now() - interval '1 day', null);

  -- ==========================================================================
  -- 15. Blog interno
  -- ==========================================================================
  insert into public.blog_posts (titulo, texto, autor, criado_por, conteudo, comentarios_abertos, created_at)
  values ('Bem-vindos, Gabriela e Natália!',
          'Chegaram duas pessoas novas Gabriela no time de TI e Natália na Consultoria. Deem as boas-vindas!',
          'Renata Moraes', pg_temp.u(1),
          '{"type":"doc","content":[{"type":"heading","attrs":{"level":2,"textAlign":null},"content":[{"type":"text","text":"Chegaram duas pessoas novas"}]},{"type":"paragraph","attrs":{"textAlign":null},"content":[{"type":"text","text":"Gabriela","marks":[{"type":"bold"}]},{"type":"text","text":" no time de TI e "},{"type":"text","text":"Natália","marks":[{"type":"bold"}]},{"type":"text","text":" na Consultoria."}]},{"type":"bulletList","content":[{"type":"listItem","content":[{"type":"paragraph","attrs":{"textAlign":null},"content":[{"type":"text","text":"Passem na mesa delas para um café"}]}]},{"type":"listItem","content":[{"type":"paragraph","attrs":{"textAlign":null},"content":[{"type":"text","text":"Convidem para o almoço de sexta"}]}]}]},{"type":"paragraph","attrs":{"textAlign":null},"content":[{"type":"text","text":"Deem as boas-vindas!"}]}]}',
          true, now() - interval '2 days')
  returning id into v_post1;

  insert into public.blog_posts (titulo, texto, autor, criado_por, conteudo, capa_tipo, capa_video_provedor, capa_video_id, comentarios_abertos, created_at)
  values ('Resultados da campanha de outubro',
          'A campanha teve o melhor engajamento do ano. O que funcionou Testes de chamada antes de publicar. Conteúdo feito com o time comercial.',
          'Mariana Costa', pg_temp.u(6),
          '{"type":"doc","content":[{"type":"paragraph","attrs":{"textAlign":null},"content":[{"type":"text","text":"A campanha teve o "},{"type":"text","text":"melhor engajamento do ano","marks":[{"type":"highlight"}]},{"type":"text","text":"."}]},{"type":"heading","attrs":{"level":3,"textAlign":null},"content":[{"type":"text","text":"O que funcionou"}]},{"type":"orderedList","content":[{"type":"listItem","content":[{"type":"paragraph","attrs":{"textAlign":null},"content":[{"type":"text","text":"Testes de chamada antes de publicar."}]}]},{"type":"listItem","content":[{"type":"paragraph","attrs":{"textAlign":null},"content":[{"type":"text","text":"Conteúdo feito com o time comercial."}]}]}]}]}',
          'video_link', 'youtube', 'dQw4w9WgXcQ', true, now() - interval '5 days')
  returning id into v_post2;

  insert into public.blog_posts (titulo, texto, autor, criado_por, conteudo, comentarios_abertos, created_at, updated_at, editado_por)
  values ('Recado da diretoria: planejamento ' || (ano + 1),
          'Vamos abrir o ciclo de planejamento do próximo ano. Cada squad apresenta três prioridades.',
          'Carlos Mendes', pg_temp.u(2),
          '{"type":"doc","content":[{"type":"paragraph","attrs":{"textAlign":null},"content":[{"type":"text","text":"Vamos abrir o ciclo de planejamento do próximo ano."}]},{"type":"blockquote","content":[{"type":"paragraph","attrs":{"textAlign":null},"content":[{"type":"text","text":"Cada squad apresenta três prioridades.","marks":[{"type":"italic"}]}]}]}]}',
          false, now() - interval '9 days', now() - interval '8 days', pg_temp.u(1))
  returning id into v_post3;

  insert into public.blog_reacoes (post_id, user_id, user_nome, emoji)
  select v_post1, pg_temp.u(n), nome, (array['👍','❤️','👏'])[1 + n % 3] from _p where n between 3 and 18;
  insert into public.blog_reacoes (post_id, user_id, user_nome, emoji)
  select v_post2, pg_temp.u(n), nome, (array['👏','💡','😮'])[1 + n % 3] from _p where n in (2, 5, 10, 11, 12, 13, 17);
  insert into public.blog_reacoes (post_id, user_id, user_nome, emoji)
  select v_post3, pg_temp.u(n), nome, '👍' from _p where n in (1, 3, 5, 6, 7, 8, 9);

  insert into public.blog_comentarios (post_id, user_id, user_nome, texto, created_at)
  values (v_post1, pg_temp.u(7), 'Thiago Rocha', 'Bem-vinda, Gabriela! O time de TI está animado.', now() - interval '40 hours')
  returning id into v_com;
  insert into public.blog_comentario_reacoes (comentario_id, post_id, user_id, user_nome, emoji) values
    (v_com, v_post1, pg_temp.u(15), 'Gabriela Freitas', '❤️'),
    (v_com, v_post1, pg_temp.u(14), 'Pedro Henrique Lopes', '👍');
  insert into public.blog_comentarios (post_id, user_id, user_nome, texto, created_at) values
    (v_post1, pg_temp.u(8),  'Paula Ribeiro',  'Natália, conte com a gente na Consultoria!', now() - interval '38 hours'),
    (v_post1, pg_temp.u(15), 'Gabriela Freitas','Obrigada pela recepção, pessoal!',         now() - interval '30 hours'),
    (v_post2, pg_temp.u(5),  'Rodrigo Teixeira','Parceria que deu muito certo. Bora repetir!', now() - interval '4 days');

  -- ==========================================================================
  -- 16. Squads: avaliações mensais
  -- ==========================================================================
  insert into public.squad_avaliacoes (squad_id, competencia, notas, destaque, conquistas, dificuldades, autor_id)
  select s.id, x.comp, x.notas::smallint[], x.destaque, x.conquistas, x.dificuldades, s.lider_id
  from (values
    ('Comercial', m1, '{9,8,9,7,6,9,8,9,7}', 'Bruno Almeida',        'Meta do mês batida em 112%.',             'Pipeline do próximo mês está curto.'),
    ('Comercial', m2, '{8,8,7,7,6,8,7,8,7}', 'Larissa Pinto',        'CRM organizado.',                         'Rotatividade de leads.'),
    ('TI',        m1, '{8,9,8,9,8,9,9,8,8}', 'Pedro Henrique Lopes', 'Módulo de ponto em produção.',            'Muitas demandas urgentes.'),
    ('TI',        m2, '{7,8,7,8,7,8,9,8,7}', 'Thiago Rocha',         'Pipeline de deploy automatizado.',        'Débito técnico no financeiro.'),
    ('Marketing', m1, '{8,9,8,8,9,9,8,9,8}', 'Júlia Barros',         'Campanha com recorde de engajamento.',    'Dependência de fornecedor de vídeo.'),
    ('Customer Success', m1, '{7,8,8,8,7,9,8,8,8}', 'Beatriz Souza', 'Zero churn no mês.',                      'Onboardings atrasados.'),
    ('Consultoria', m1, '{9,9,8,8,8,8,8,9,9}', 'Lucas Carvalho',     'Renovação do maior cliente.',             'Equipe enxuta para a demanda.')
  ) as x(setor, comp, notas, destaque, conquistas, dificuldades)
  join public.squads s on s.setor = x.setor;

  -- ==========================================================================
  -- 17. Denúncias (anônimas: sem user_id)
  -- ==========================================================================
  insert into public.denuncias (tema, area, ocorrencia_texto, descricao, status, resposta, resposta_data, created_at) values
    ('assedio_moral', 'Comercial', 'Reuniões de resultado', 'Gritos frequentes nas reuniões de resultado quando a meta não é batida.', 'em_apuracao', null, null, hoje - 9),
    ('vazamento_dados', 'TI', null, 'Planilha com CPFs de clientes compartilhada em grupo de WhatsApp.', 'concluida', 'Apurado. Acesso revogado, planilha removida e treinamento de LGPD agendado para o setor.', hoje - 20, hoje - 35),
    ('outros', null, null, 'Sugestão: ter um canal para dúvidas sobre o plano de saúde.', 'recebida', null, null, hoje - 1);

  -- ==========================================================================
  -- 18. Atas de reunião, treinamentos, aceites de políticas
  -- ==========================================================================
  insert into public.atas_reuniao (tema, data, setor, notas, decisoes, prox_data, autor_id, created_at)
  values ('Planejamento do trimestre', m1 + 3, 'Comercial', 'Revisão do pipeline e da meta.', 'Meta de R$ 400 mil; cadência nova de prospecção.', m0 + 3, pg_temp.u(5), (m1 + 3)::timestamptz)
  returning id into v_ata;
  insert into public.ata_participantes (ata_id, user_id) values (v_ata, pg_temp.u(5)), (v_ata, pg_temp.u(10)), (v_ata, pg_temp.u(11)), (v_ata, pg_temp.u(19));

  insert into public.atas_reuniao (tema, data, setor, notas, decisoes, prox_data, autor_id, created_at)
  values ('Comitê de pessoas', hoje - 4, null, 'Resultados do NR-1 e plano de ação.', 'Política de mensagens após 20h; ritual de reconhecimento por squad.', hoje + 26, pg_temp.u(1), now() - interval '4 days')
  returning id into v_ata;
  insert into public.ata_participantes (ata_id, user_id) values (v_ata, pg_temp.u(1)), (v_ata, pg_temp.u(2)), (v_ata, pg_temp.u(3)), (v_ata, pg_temp.u(18));

  insert into public.treinamentos (nome, carga, formato, validade, lider_responsavel, setor, data, participantes_label, n_participantes, objetivo, conteudo, criado_por) values
    ('LGPD na prática',            '4h', 'virtual',    '12_meses', 'Renata Moraes',    null,        m1 + 12, 'Toda a empresa', 18, 'Tratar dado pessoal com segurança.', 'Bases legais; incidentes; boas práticas.', pg_temp.u(1)),
    ('Negociação consultiva',      '8h', 'presencial', '12_meses', 'Rodrigo Teixeira', 'Comercial', m0 + 15, 'Time Comercial', 4,  'Aumentar o ticket médio.', 'SPIN selling; ancoragem; fechamento.', pg_temp.u(5)),
    ('Prevenção ao assédio (NR-1)','2h', 'virtual',    '6_meses',  'Renata Moraes',    null,        m2 + 20, 'Lideranças', 7,     'Reconhecer e prevenir assédio.', 'Conceitos; canal de denúncia; acolhimento.', pg_temp.u(1));

  insert into public.aceites_conduta (user_id, politica_id, politica_versao_id, versao, hash_sha256, aceito_em)
  select pg_temp.u(x.n), pol.id, v2.id, v2.versao, v2.hash_sha256, now() - ((x.n % 20) || ' days')::interval
  from (select n from _p where n between 1 and 18 and n <> 15) x
  cross join public.politicas pol
  join public.politica_versoes v2 on v2.id = pol.versao_atual_id
  -- as duas últimas políticas ficam pendentes para metade do time
  where pol.chave in ('etica', 'assedio', 'anticorrupcao', 'conflito')
     or x.n % 2 = 0;

  -- ==========================================================================
  -- 19. Recrutamento: vagas, candidaturas, requisições, entregas
  -- ==========================================================================
  insert into public.vagas (id, cargo, setor, descricao, requisitos, responsabilidades, tipo_contrato, modelo_trabalho, faixa_salarial, lider_responsavel, sla_dias, etapa, status, visibilidade, abertura, preenchimento, criado_por, tipo, cliente, valor_abertura, valor_fechamento, prioridade, preenchido_por) values
    (v_vaga_ext,  'Gerente comercial', 'Comercial', 'Vaga para cliente do serviço de recrutamento.', '5 anos em vendas B2B.', 'Liderar time de 8 vendedores.', 'clt', 'hibrido', 'R$ 12.000 a R$ 15.000', 'Renata Moraes', 30, 'entrevistas', 'aberta', 'visivel', hoje - 18, null, pg_temp.u(1), 'externa', 'Grupo Horizonte', 8000, null, true, null),
    (v_vaga_fech, 'Analista de QA', 'TI', 'Qualidade de software do produto.', 'Testes automatizados.', 'Plano e execução de testes.', 'pj', 'remoto', 'R$ 5.500 a R$ 6.500', 'Thiago Rocha', 30, 'proposta', 'fechada', 'visivel', m2 + 5, m0, pg_temp.u(1), 'interna', null, null, null, false, 'Gabriela Freitas'),
    (v_vaga_sig,  'Head de operações', 'Diretoria', 'Posição confidencial.', 'Experiência em gestão de operações.', 'Estruturar a área.', 'pj', 'presencial', 'A combinar', 'Carlos Mendes', 30, 'triagem', 'aberta', 'sigilosa', hoje - 6, null, pg_temp.u(1), 'interna', null, null, null, true, null),
    (v_vaga_req,  'Executivo de vendas', 'Comercial', 'Reposição no time comercial.', 'Vendas consultivas.', 'Prospecção e fechamento.', 'pj', 'hibrido', 'R$ 4.500 a R$ 5.500', 'Rodrigo Teixeira', 15, 'triagem', 'aberta', 'visivel', hoje - 4, null, pg_temp.u(1), 'interna', null, null, null, true, null);

  insert into public.candidaturas (vaga_id, nome, email, whatsapp, area, cv_path, cv_nome, created_at) values
    (v_vaga_ext, 'Sérgio Albuquerque', 'sergio@exemplo.test', '61991110001', 'Comercial', 'demo/cv-sergio.pdf', 'cv-sergio.pdf', now() - interval '10 days'),
    (v_vaga_ext, 'Priscila Andrade',   'priscila@exemplo.test', '61991110002', 'Comercial', 'demo/cv-priscila.pdf', 'cv-priscila.pdf', now() - interval '8 days'),
    (v_vaga_req, 'Igor Fonseca',       'igor@exemplo.test', '61991110003', 'Comercial', 'demo/cv-igor.pdf', 'cv-igor.pdf', now() - interval '2 days'),
    (v_vaga_req, 'Tatiane Rezende',    'tatiane@exemplo.test', '61991110004', 'Comercial', 'demo/cv-tatiane.pdf', 'cv-tatiane.pdf', now() - interval '1 day'),
    -- banco de talentos (sem vaga)
    (null, 'Henrique Batista', 'henrique@exemplo.test', '61991110005', 'Tecnologia', 'demo/cv-henrique.pdf', 'cv-henrique.pdf', now() - interval '20 days'),
    (null, 'Aline Queiroz',    'aline@exemplo.test',    '61991110006', 'Marketing',  'demo/cv-aline.pdf',    'cv-aline.pdf',    now() - interval '12 days'),
    (null, 'Rogério Pacheco',  'rogerio@exemplo.test',  '61991110007', 'Financeiro', 'demo/cv-rogerio.pdf',  'cv-rogerio.pdf',  now() - interval '3 days');
  -- candidaturas para as vagas que as migrations já trazem
  insert into public.candidaturas (vaga_id, nome, email, whatsapp, area, cv_path, cv_nome, created_at)
  select v.id, x.nome, x.email, x.zap, v.setor, 'demo/' || x.arq, x.arq, now() - (x.d || ' days')::interval
  from (values ('Desenvolvedor full stack (pleno ou sênior)', 'Caio Mendonça', 'caio@exemplo.test', '61991110008', 'cv-caio.pdf', 6),
               ('Desenvolvedor full stack (pleno ou sênior)', 'Luana Farias',  'luana@exemplo.test', '61991110009', 'cv-luana.pdf', 4),
               ('Analista financeiro', 'Everton Lima', 'everton@exemplo.test', '61991110010', 'cv-everton.pdf', 9),
               ('Coordenador de Marketing', 'Bianca Torres', 'bianca@exemplo.test', '61991110011', 'cv-bianca.pdf', 2))
       as x(cargo, nome, email, zap, arq, d)
  join public.vagas v on v.cargo = x.cargo;

  -- Requisições de pessoal, uma em cada estado
  insert into public.requisicoes_vaga (numero, solicitante_id, created_at, area, sla_dias, cargo, faixa_min, faixa_max, tipo_movimentacao, substituido, data_desligamento, posicoes, data_inicio, regime, modelo_trabalho, disc, requisitos, responsabilidades, justificativa, meta, impacto, risco, excecao, status, etapa_atual, enviada_em, decidida_em, decidida_por, justificativa_decisao, vaga_id)
  values ('RP-' || ano || '-0001', pg_temp.u(5), now() - interval '9 days', 'Comercial', 15, 'Executivo de vendas', 4500, 5500, 'reposicao', 'André Ramos', saida_andre, 1, hoje + 15, 'pj', 'hibrido', 'Executor',
          'Vendas consultivas B2B.', 'Prospecção e fechamento.', 'Reposição da saída do André.', 'Manter a capacidade de fechamento do time.', 'Sem reposição, a meta do trimestre fica em risco.', 'Perda de carteira.', false,
          'aprovada', null, now() - interval '9 days', now() - interval '4 days', pg_temp.u(2), 'Aprovada. Prioridade alta.', v_vaga_req)
  returning id into v_req;
  insert into public.requisicao_eventos (requisicao_id, autor_id, acao, etapa, status_anterior, status_novo, observacao, created_at) values
    (v_req, pg_temp.u(5), 'criada',      null,  null,           'rascunho',     null, now() - interval '9 days' - interval '1 hour'),
    (v_req, pg_temp.u(5), 'enviada',     'rh',  'rascunho',     'em_aprovacao', null, now() - interval '9 days'),
    (v_req, pg_temp.u(1), 'aprovada',    'rh',  'em_aprovacao', 'em_aprovacao', 'Ok pelo RH.', now() - interval '7 days'),
    (v_req, pg_temp.u(2), 'aprovada',    'ceo', 'em_aprovacao', 'aprovada',     'Aprovada. Prioridade alta.', now() - interval '4 days'),
    (v_req, pg_temp.u(1), 'vaga_criada', null,  'aprovada',     'aprovada',     null, now() - interval '4 days');

  insert into public.requisicoes_vaga (numero, solicitante_id, created_at, area, sla_dias, cargo, faixa_min, faixa_max, tipo_movimentacao, posicoes, data_inicio, regime, modelo_trabalho, disc, requisitos, responsabilidades, justificativa, meta, impacto, risco, excecao, status, etapa_atual, enviada_em)
  values ('RP-' || ano || '-0002', pg_temp.u(9), now() - interval '2 days', 'Customer Success', 30, 'Analista de CS', 4000, 5000, 'aumento', 2, m0 + 40, 'pj', 'remoto', 'Planejador',
          'Experiência com SaaS.', 'Onboarding e retenção de clientes.', 'Carteira cresceu 40% no semestre.', 'Atender 100% dos clientes novos em 7 dias.', 'Churn menor.', 'Onboardings atrasados.', false,
          'em_aprovacao', 'rh', now() - interval '2 days')
  returning id into v_req;
  insert into public.requisicao_eventos (requisicao_id, autor_id, acao, etapa, status_anterior, status_novo, created_at) values
    (v_req, pg_temp.u(9), 'criada',  null, null,       'rascunho',     now() - interval '2 days' - interval '1 hour'),
    (v_req, pg_temp.u(9), 'enviada', 'rh', 'rascunho', 'em_aprovacao', now() - interval '2 days');

  insert into public.requisicoes_vaga (numero, solicitante_id, created_at, area, sla_dias, cargo, faixa_min, faixa_max, tipo_movimentacao, posicoes, data_inicio, regime, modelo_trabalho, disc, nova_funcao, requisitos, responsabilidades, justificativa, meta, impacto, risco, excecao, status, etapa_atual, enviada_em)
  values ('RP-' || ano || '-0003', pg_temp.u(7), now() - interval '6 days', 'TI', 30, 'Engenheiro de dados', 9000, 12000, 'nova', 1, m0 + 45, 'pj', 'remoto', 'Analista', 'Engenharia de dados',
          'SQL avançado; pipelines.', 'Montar o data warehouse.', 'People Analytics e financeiro dependem de dados consolidados.', 'Painéis automáticos até o fim do trimestre.', 'Decisões mais rápidas.', 'Relatórios manuais e lentos.', false,
          'em_aprovacao', 'ceo', now() - interval '6 days')
  returning id into v_req;
  insert into public.requisicao_eventos (requisicao_id, autor_id, acao, etapa, status_anterior, status_novo, observacao, created_at) values
    (v_req, pg_temp.u(7), 'criada',   null,  null,           'rascunho',     null, now() - interval '6 days' - interval '1 hour'),
    (v_req, pg_temp.u(7), 'enviada',  'rh',  'rascunho',     'em_aprovacao', null, now() - interval '6 days'),
    (v_req, pg_temp.u(1), 'aprovada', 'rh',  'em_aprovacao', 'em_aprovacao', null, now() - interval '5 days'),
    (v_req, pg_temp.u(3), 'aprovada', 'cfo', 'em_aprovacao', 'em_aprovacao', 'Cabe no orçamento do trimestre.', now() - interval '3 days');

  insert into public.requisicoes_vaga (numero, solicitante_id, created_at, area, cargo, tipo_movimentacao, posicoes, excecao, status, justificativa)
  values ('RP-' || ano || '-0004', pg_temp.u(6), now() - interval '1 day', 'Marketing', 'Social media', 'aumento', 1, false, 'rascunho', null)
  returning id into v_req;
  insert into public.requisicao_eventos (requisicao_id, autor_id, acao, status_novo, created_at)
  values (v_req, pg_temp.u(6), 'criada', 'rascunho', now() - interval '1 day');

  insert into public.requisicoes_vaga (numero, solicitante_id, created_at, area, sla_dias, cargo, faixa_min, faixa_max, tipo_movimentacao, posicoes, regime, modelo_trabalho, disc, requisitos, responsabilidades, justificativa, excecao, salario_pretendido, justificativa_excecao, status, etapa_atual, enviada_em, decidida_em, decidida_por, justificativa_decisao)
  values ('RP-' || ano || '-0005', pg_temp.u(8), now() - interval '15 days', 'Consultoria', 30, 'Consultor sênior', 10000, 13000, 'nova', 1, 'pj', 'hibrido', 'Analista',
          'Consultoria financeira.', 'Projetos de reestruturação.', 'Demanda de dois clientes novos.', true, 16000, 'Mercado paga acima da faixa para esse perfil.',
          'reprovada', 'cfo', now() - interval '15 days', now() - interval '11 days', pg_temp.u(3), 'Fora do orçamento; rever no próximo trimestre.')
  returning id into v_req;
  insert into public.requisicao_eventos (requisicao_id, autor_id, acao, etapa, status_anterior, status_novo, observacao, created_at) values
    (v_req, pg_temp.u(8), 'criada',    null,  null,           'rascunho',     null, now() - interval '15 days' - interval '1 hour'),
    (v_req, pg_temp.u(8), 'enviada',   'rh',  'rascunho',     'em_aprovacao', null, now() - interval '15 days'),
    (v_req, pg_temp.u(1), 'aprovada',  'rh',  'em_aprovacao', 'em_aprovacao', null, now() - interval '13 days'),
    (v_req, pg_temp.u(3), 'reprovada', 'cfo', 'em_aprovacao', 'reprovada',    'Fora do orçamento; rever no próximo trimestre.', now() - interval '11 days');

  insert into public.candidatos_entregues (nome, cargo, data_entrega, status, motivo_reprovacao, registrado_por, decidido_por, decidido_em, created_at) values
    ('Igor Fonseca',     'Executivo de vendas', hoje - 2,  'pendente',  null, pg_temp.u(1), null, null, now() - interval '2 days'),
    ('Tatiane Rezende',  'Executivo de vendas', hoje - 1,  'pendente',  null, pg_temp.u(1), null, null, now() - interval '1 day'),
    ('Gabriela Freitas', 'Analista de QA',      m1 + 20,   'aprovado',  null, pg_temp.u(1), pg_temp.u(7), (m1 + 22)::timestamptz, (m1 + 20)::timestamptz),
    ('Rafael Sampaio',   'Analista de QA',      m1 + 18,   'reprovado', 'Sem experiência com testes automatizados.', pg_temp.u(1), pg_temp.u(7), (m1 + 21)::timestamptz, (m1 + 18)::timestamptz);

  -- ==========================================================================
  -- 20. Agenda e documentos institucionais
  -- ==========================================================================
  insert into public.agenda_eventos (data, tipo, titulo, cor, emoji, criado_por) values
    (pg_temp.util(hoje + 3),  'rh_day',   'RH Day: plano de saúde e benefícios', '#0F766E', '🩺', pg_temp.u(1)),
    (pg_temp.util(hoje + 17), 'contexto', 'Fechamento da folha',                  '#26356E', '📑', pg_temp.u(1));

  insert into public.documentos (titulo, descricao, categoria, arquivo_path, arquivo_nome, ordem, criado_por) values
    ('Organograma ' || ano,          'Estrutura atual por squad.',         'Institucional', null, null, 1, pg_temp.u(1)),
    ('Modelo de termo de equipamento','Termo de responsabilidade padrão.', 'Modelos',       null, null, 1, pg_temp.u(1)),
    ('Formulário de reembolso',      'Para despesas fora do app.',         'Formulários',   null, null, 1, pg_temp.u(1));

  raise notice 'seed demo: 21 pessoas e dados de todos os módulos semeados. Senha: Demo@1234';
end
$seed$;
