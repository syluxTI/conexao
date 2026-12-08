-- ============================================================================
-- 0053_funcao_especifica_financeiro.sql — a FUNÇÃO ESPECÍFICA "financeiro".
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- O PROBLEMA:
--   A equipe do financeiro precisa ler a folha e os dados de pagamento dos
--   prestadores. Hoje o portal só sabe conceder isso a quem é `rh` ou `cfo` —
--   e promover um analista a RH lhe daria, de brinde, editar a folha, desligar
--   gente e reescrever ficha.
--
-- O MODELO:
--   `papel` continua sendo UM e principal: a pessoa do financeiro é
--   `colaborador`, pede folga e responde NR-1 como todo mundo. O que ela ganha
--   é uma FUNÇÃO ADICIONAL, num campo separado. Papel e função nunca se
--   misturam: `papel` não aceita 'financeiro' e `funcao_especifica` não aceita
--   'rh'. São dois vocabulários disjuntos, e é essa disjunção que garante que
--   uma concessão de função jamais possa ser lida como concessão de papel.
--
-- POR QUE FUNÇÕES E NÃO POLICIES:
--   A decisão de produto é "o financeiro vê identificação, contrato e dados
--   bancários — e NÃO vê saúde, família, endereço, contato". Isso é recorte de
--   COLUNA, e RLS é linha. Alargar `fichas_select` entregaria `medicacao`,
--   `restricao_alimentar` e `familia` da empresa inteira ao navegador: o
--   `select('*')` da tela de Cadastro traria tudo, e filtrar em React seria
--   teatro — o dado está na aba Network, e um `select` no console dispensa até
--   isso.
--
--   O padrão da casa para isso já existe, em `a360_pessoas_avaliaveis()` (0042)
--   e `adiantamentos_da_gestao()` (0051): uma função SECURITY DEFINER que
--   devolve as colunas permitidas e nada mais. NENHUMA policy existente é
--   tocada aqui.
--
-- ⚠️ ESTA MIGRATION VAI SOZINHA, ANTES DO CÓDIGO.
--   O `requireAuth` lê `profiles` com colunas enumeradas. Código novo pedindo
--   `funcao_especifica` sobre banco antigo faz o select falhar, cair no
--   fallback de `app_metadata` — que quase ninguém tem — e devolver 403
--   "Usuário sem papel definido" para a empresa inteira. O
--   deploy-supabase.yml ordena migrations→functions, mas o frontend é
--   publicado pela integração git da Netlify, fora desse workflow.
-- ============================================================================

-- 1) A coluna -----------------------------------------------------------------
alter table public.profiles
  add column if not exists funcao_especifica text;

-- `add column if not exists` não aceita check inline de forma idempotente:
-- a constraint vai à parte, recriada a cada execução (padrão da 0026).
alter table public.profiles
  drop constraint if exists profiles_funcao_especifica_check;

alter table public.profiles
  add constraint profiles_funcao_especifica_check
  check (funcao_especifica is null or funcao_especifica in ('financeiro'));

comment on column public.profiles.funcao_especifica is
  'Função ADICIONAL ao papel (hoje só "financeiro"), ou NULL. Não substitui `papel` nem é atribuível a ele: os dois vocabulários são disjuntos de propósito. Escrita só por service_role.';

-- Blindagem de escrita: nada a fazer, e isso foi CONFERIDO, não presumido.
-- A 0001 (linhas 69-77) faz `revoke update on public.profiles from
-- authenticated` e devolve só `grant update (nome)`. Privilégio de coluna não
-- se estende a colunas futuras, então a coluna nova nasce fora do alcance da
-- anon key. Não há policy de insert/delete para o usuário final.

-- 2) current_funcao() — o espelho de current_papel() --------------------------
-- Duas recusas embutidas, as duas deliberadas:
--
--   DESLIGADO → NULL. Sem isto, a alavanca única da 0052 deixaria de ser única:
--   quem saiu conservaria a leitura pela função durante a sobrevida do token já
--   emitido (até uma hora), e nem o banimento no Auth nem o `current_papel()`
--   nulo alcançariam esse caminho.
--
--   SENHA PROVISÓRIA → NULL. Aqui a função é ASSIMÉTRICA em relação a
--   `current_papel()`, e é de propósito. A credencial provisória é fraca por
--   construção (no autocadastro é a data de nascimento, que qualquer colega
--   sabe) e nenhuma policy conhece essa flag: quem barra é o `ProtectedRoute` e
--   o `requireAuth`, e o PostgREST não passa por nenhum dos dois. Não vou
--   ampliar essa fresta ao conceder acesso novo. Ninguém perde nada: o acesso
--   da pessoa AOS DADOS DELA continua vindo de `papel` e das cláusulas
--   `user_id = auth.uid()`, que esta função não toca.
create or replace function public.current_funcao()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select p.funcao_especifica
    from public.profiles p
   where p.id = auth.uid()
     and p.senha_provisoria is not true
     and not exists (
       select 1 from public.desligamentos d where d.user_id = p.id
     );
$$;

comment on function public.current_funcao() is
  'Função específica do usuário da sessão, ou NULL se ele foi desligado ou ainda está com a senha provisória. Mais restritiva que current_papel() de propósito: concede acesso novo, então falha fechado nos dois casos.';

revoke execute on function public.current_funcao() from public, anon;
grant  execute on function public.current_funcao() to authenticated;

-- 3) prestadores_do_financeiro() ----------------------------------------------
-- A lista da aba "Prestadores cadastrados" e o mapa de nomes do módulo
-- Financeiro, numa função só.
--
-- DIVULGAÇÃO MÍNIMA — o que sai daqui: id, nome, setor, cargo, data_contrato.
-- Fica de fora:
--   * `gestor_id` — o organograma não é assunto de quem paga (mesma exclusão
--     que a 0042 faz, e pelo mesmo motivo);
--   * `senha_provisoria` e `senha_provisoria_expira_em` — seria a lista de quem
--     ainda está com a credencial fraca e até quando ela vale, ou seja, uma
--     lista de alvos;
--   * os DESLIGADOS inteiros. A aba do financeiro é "Prestadores cadastrados",
--     e só ela; devolver quem saiu com um booleano ao lado entregaria a lista
--     de demitidos sem que nenhuma tela a peça. Filtra-se aqui, como a 0042.
--
-- Quem executa: a função específica E também rh/cfo. Não é afrouxamento — os
-- dois já leem `profiles` inteira pela policy. É o que torna HONESTA a prévia
-- "Ver como → Financeiro": o RH vê o mesmo recorte que a pessoa vê, em vez de
-- uma tela vazia (a prévia é cosmética, e o banco responde pelo papel real).
create or replace function public.prestadores_do_financeiro()
returns table (
  id            uuid,
  nome          text,
  setor         text,
  cargo         text,
  data_contrato date
)
language sql
stable
security definer
set search_path = public
as $$
  select
    p.id,
    p.nome,
    p.setor,
    p.cargo,
    p.data_contrato
  from public.profiles p
  where (
      public.current_funcao() = 'financeiro'
      or public.current_papel() in ('rh', 'cfo')
    )
    and not exists (
      select 1 from public.desligamentos d where d.user_id = p.id
    )
  order by p.nome
$$;

comment on function public.prestadores_do_financeiro() is
  'Prestadores ATIVOS para quem tem a função específica "financeiro" (e para rh/cfo, que enxergam o mesmo pela prévia): id, nome, setor, cargo e data de contratação. Não expõe gestor_id, papel, as colunas de senha provisória, nem quem foi desligado.';

revoke execute on function public.prestadores_do_financeiro() from public, anon;
grant  execute on function public.prestadores_do_financeiro() to authenticated;

-- 4) fichas_do_financeiro() ---------------------------------------------------
-- O recorte de coluna que dá nome a esta migration. Catorze colunas, digitadas
-- uma a uma — é o ponto todo: um `select *` aqui devolveria a intenção ao
-- ponto de partida, e um `select` novo em `fichas` amanhã não entra nesta lista
-- por acidente.
--
-- Corresponde exatamente aos três blocos aprovados da ficha:
--   Identificação  → email_pessoal, nascimento, genero, rg, cpf, cnpj
--   Contrato       → valor_mensal, tipo_contrato
--   Dados bancários→ banco, agencia, conta, pix, pix_tipo
--
-- NÃO SAEM, e a lista é o contrato desta função: celular, fixo, emergencia,
-- endereco, bairro, cidade, cep, familia, restricao_alimentar,
-- recomendacao_medica, medicacao (dado de saúde — LGPD art. 11), tam_calca,
-- num_calcado, tam_blusa, hobbys, indispensavel, nao_admite,
-- doc_residencia_url, doc_identidade_url, foto_url, foto_path, foto_nome.
--
-- Executa também para rh/cfo, pelo mesmo motivo da função anterior: sustentar a
-- prévia do RH sem duplicar caminho no frontend. Para eles não há concessão
-- nova — `fichas_select` já lhes dá a ficha inteira.
create or replace function public.fichas_do_financeiro()
returns table (
  user_id       uuid,
  email_pessoal text,
  nascimento    date,
  genero        text,
  rg            text,
  cpf           text,
  cnpj          text,
  valor_mensal  numeric(12,2),
  tipo_contrato text,
  banco         text,
  agencia       text,
  conta         text,
  pix           text,
  pix_tipo      text
)
language sql
stable
security definer
set search_path = public
as $$
  select
    f.user_id,
    f.email_pessoal,
    f.nascimento,
    f.genero,
    f.rg,
    f.cpf,
    f.cnpj,
    f.valor_mensal,
    f.tipo_contrato,
    f.banco,
    f.agencia,
    f.conta,
    f.pix,
    f.pix_tipo
  from public.fichas f
  where public.current_funcao() = 'financeiro'
     or public.current_papel() in ('rh', 'cfo')
$$;

comment on function public.fichas_do_financeiro() is
  'Ficha recortada para a função específica "financeiro": identificação, contrato e dados bancários. Saúde, família, endereço, contato, uniforme, cultura e os anexos NÃO saem daqui — o recorte é de coluna, e por isso vive no banco, não na tela.';

revoke execute on function public.fichas_do_financeiro() from public, anon;
grant  execute on function public.fichas_do_financeiro() to authenticated;

-- 5) adiantamentos_da_gestao() — deixar o financeiro entrar -------------------
-- Recriada da 0051 com duas mudanças, e só elas:
--
--   a) o `where` aceita a função específica;
--   b) `justificativa_rh` passa a sair NULO para o financeiro.
--
-- O item (b) merece nota. `justificativa` (do prestador) e `justificativa_rh`
-- (do RH, ao recusar) têm nomes parecidos e destinos diferentes: a 0051 anulava
-- só a primeira, e o C-Level lê a segunda até hoje. Isso NÃO muda para o
-- C-Level — a condição nova é sobre a função, não sobre o papel.
--
-- A assinatura de retorno é idêntica à da 0051; `create or replace` basta, sem
-- precisar de `drop function` (que falharia contra a dependência de nada, mas
-- exigiria recriar os grants).
create or replace function public.adiantamentos_da_gestao()
returns table (
  id                   uuid,
  user_id              uuid,
  valor                numeric(12,2),
  salario_base         numeric(12,2),
  percentual           numeric(5,2),
  motivo               text,
  justificativa        text,
  recebimento_desejado date,
  status               text,
  data_pagamento       date,
  competencia_desconto date,
  justificativa_rh     text,
  decidido_por         uuid,
  created_at           timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
  select
    a.id,
    a.user_id,
    a.valor,
    -- Salário e percentual FICAM: o C-level já os enxerga na folha, que é a
    -- rota `/api/financeiro/folha` liberada para rh e cfo desde a 0007 — e
    -- agora também para a função financeiro, que existe justamente para lê-la.
    a.salario_base,
    a.percentual,
    case when public.current_papel() = 'rh' then a.motivo end,
    case when public.current_papel() = 'rh' then a.justificativa end,
    a.recebimento_desejado,
    a.status,
    a.data_pagamento,
    a.competencia_desconto,
    -- O texto da RECUSA. Sai para rh e cfo, como sempre saiu; não sai para o
    -- financeiro, que contabiliza o valor e não precisa da conversa.
    case when public.current_funcao() is distinct from 'financeiro'
         then a.justificativa_rh end,
    a.decidido_por,
    a.created_at
  from public.adiantamentos a
  where public.current_papel() in ('rh', 'cfo')
     or public.current_funcao() = 'financeiro'
$$;

comment on function public.adiantamentos_da_gestao() is
  'Adiantamentos para RH, C-level e a função específica financeiro. Motivo e justificativa do prestador saem NULOS para quem não é RH; a justificativa da recusa sai NULA para o financeiro. O C-level contabiliza o valor, e o financeiro também — nenhum dos dois precisa saber por que a pessoa pediu.';

revoke execute on function public.adiantamentos_da_gestao() from public, anon;
grant  execute on function public.adiantamentos_da_gestao() to authenticated;

-- 6) O que esta migration NÃO faz --------------------------------------------
-- Nenhuma policy é criada, alterada ou removida. Em particular ficam INTACTAS
-- `fichas_select`, `profiles_select_own`, `desligamentos_select`,
-- `minimo_garantido_select`, `folha_ajustes_select` e `folha_status_select`.
--
-- As duas últimas nem precisariam existir na conversa: o frontend não lê
-- `folha_ajustes` nem `folha_status` direto: a aba Pagamentos inteira vem de
-- `GET /api/financeiro/folha`, computada com service_role. Alargá-las daria
-- acesso cru por PostgREST a tabelas que o app não consulta — superfície nova
-- com valor de feature zero.
--
-- `minimo_garantido` também fica de fora: a aba correspondente não é do
-- financeiro, e a folha computada já aplica o mínimo dentro da base.

-- ============================================================================
-- FIM 0053.
-- ============================================================================
