-- ============================================================================
-- 0088_destaques_escopo_do_setor.sql — o líder volta a ter nomes no select de
-- "Indicar destaque" e "Solicitar premiação".
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- POR QUE 0088, SE ELA NASCEU 0085 (E FOI 0087):
--   Ela nasceu em paralelo à `0085_a360_avaliacao_do_time.sql`, com o MESMO
--   número. PRODUÇÃO REGISTROU A 0085 COM ESTE SQL — e, depois de renumerado
--   para 0087, registrou a 0087 também com ele (deploy do PR #179). Em 28/09
--   foi renumerado de novo, para 0088, e a a360 ficou com a 0087.
--   O SQL é idempotente, então rodar aqui uma terceira vez não muda nada.
--   A história completa — e por que a 0085 precisa continuar existindo como
--   arquivo — está no cabeçalho de `0085_versao_ja_registrada_em_producao.sql`.
--   O teste `frontend/src/test/migracoes-numeradas.test.ts` guarda as regras.
--
-- O BUG QUE ESTA FUNÇÃO CONSERTA — é o MESMO da 0042, noutra tela:
--   Os dois formulários de Destaques do mês montam o `<select>` de colaborador
--   com um `select` em `profiles` feito pelo navegador, com a anon key. A
--   policy `profiles_select_own` (0001 → 0003 → 0045 → 0069 → 0078) devolve ao
--   líder as linhas de `gestor_id = auth.uid()` e mais nada.
--
--   Onde o `gestor_id` do time não está preenchido — e ele não está: é campo da
--   ficha, mexido no Cadastro, não obrigatório em lugar nenhum — o líder recebe
--   ZERO linhas e os dois selects nascem vazios. Sem erro na tela, sem log:
--   ele abre "Indicar destaque", não acha o próprio time na lista e vai embora.
--
--   Não dá para afrouxar a policy de `profiles` para resolver isso. Ela também
--   protege `gestor_id`, `data_contrato` e as colunas da senha provisória, e é
--   dela que dependem Folgas, PDI e Financeiro.
--
-- O ESCOPO QUE ESTA FUNÇÃO DESENHA — liderados MAIS o próprio setor:
--
--     RH / C-Level / Financeiro / CFO  →  todo mundo ativo, menos ele mesmo.
--     líder                            →  quem tem `gestor_id` apontando para
--                                         ele, MAIS quem é do setor dele.
--     qualquer outro                   →  ninguém.
--
--   O acréscimo é o SETOR, e ele não é folga: é a régua que a 0056 já usa para
--   premiar um TIME (`autorizarEquipe`: "o líder premia o time do setor dele,
--   e é ele quem responde por esse setor"). Premiar o time inteiro do Comercial
--   já era permitido; premiar UMA pessoa do Comercial é que não era. A régua da
--   pessoa passa a ser a mesma da equipe.
--
--   O que fica de fora continua sendo o essencial: o líder do Comercial não
--   alcança o Marketing, por `gestor_id` nem por setor.
--
-- POR QUE NÃO ALARGAR TAMBÉM FOLGAS, PDI E REEMBOLSO:
--   A 0045 estreitou aquelas telas de propósito, e o motivo dela continua de
--   pé: lá o líder DECIDE sobre a pessoa (aprova a ausência, escreve o PDI,
--   autoriza a despesa), e quem decide tem de ser o gestor direto. Aqui ele só
--   RECONHECE, e quem decide a premiação é o CFO, na fila dele, com 48h. Esta
--   migration não toca em policy nenhuma justamente para não arrastar aquelas
--   telas junto.
--
-- DIVULGAÇÃO MÍNIMA — o que sai daqui:
--   id, nome e setor. Nada mais. Fica de fora `gestor_id` (o organograma),
--   `data_contrato`, `papel` e qualquer campo de `fichas` — as mesmas exclusões
--   da 0042 e da 0053, pelo mesmo motivo. Os três campos que saem são os que os
--   cards de Squads e a Cultura já mostram para a empresa inteira.
--
-- ORDEM DE DEPLOY (as duas direções são seguras):
--   banco novo + frontend velho → a função fica sem chamador; a tela segue
--     filtrando `gestor_id` por conta própria e nada muda.
--   frontend novo + banco velho → a chamada falha, a tela cai no filtro antigo
--     (`pessoasElegiveis` trata `null` como "RPC indisponível") e volta a ser o
--     que é hoje. Degrada para o bug, não para uma tela quebrada.
-- ============================================================================

create or replace function public.destaques_pessoas_elegiveis()
returns table (id uuid, nome text, setor text)
language sql
security definer
set search_path = public
stable
as $$
  -- Quem está chamando, com o setor dele. Sem linha aqui — chamador sem perfil
  -- — o `join` abaixo não produz nada, e a função devolve zero linhas.
  with eu as (
    select p.id, p.setor
      from public.profiles p
     where p.id = auth.uid()
  )
  select p.id, p.nome, p.setor
    from public.profiles p
    cross join eu
   -- O gate de sessão, como na 0083: sem ele um chamador sem `auth.uid()`
   -- dependeria só do `execute` negado ao `anon`. Duas trancas na mesma porta.
   where auth.uid() is not null
     -- Ninguém se destaca nem se premia. No backend isso é regra explícita
     -- (`autorizarAlvo` e `autorizarPessoa` com `siMesmo = 'nunca'`); aqui é o
     -- que impede o select de OFERECER o que o servidor vai recusar.
     and p.id <> eu.id
     -- Quem saiu da empresa não recebe prêmio nem vira destaque do mês.
     and not exists (
       select 1 from public.desligamentos d where d.user_id = p.id
     )
     and (
       -- `current_papel()` já devolve NULL para quem foi desligado (0052), e
       -- `current_funcao()` também para quem está na senha provisória (0053).
       -- Um líder desligado cai no `else` desta cadeia e não recebe ninguém.
       public.current_papel() in ('rh', 'cfo')
       or public.current_funcao() in ('financeiro', 'aprovador_financeiro')
       or (
         public.current_papel() = 'lider'
         and (
           p.gestor_id = eu.id
           -- `eu.setor is not null` é a guarda que evita o pior caso silencioso:
           -- sem ela, um líder SEM setor na ficha casaria com todo mundo que
           -- também está sem setor — um grupo que não é time de ninguém.
           or (eu.setor is not null and p.setor = eu.setor)
         )
       )
     )
   order by p.nome
$$;

comment on function public.destaques_pessoas_elegiveis() is
  'Quem o usuário da sessão pode indicar como destaque ou premiar: id, nome e setor. RH/C-Level/Financeiro/CFO recebem todo mundo ativo; o líder recebe os liderados mais o próprio setor (a mesma régua que a 0056 já usa para premiar um time); os demais, ninguém. Nunca a própria pessoa, nunca quem foi desligado. Não expõe gestor_id nem data_contrato.';

-- `authenticated` executa; `anon` não. Destaques é módulo interno, e a rota
-- pública de vagas não tem nada que ver com esta lista.
revoke execute on function public.destaques_pessoas_elegiveis() from public, anon;
grant  execute on function public.destaques_pessoas_elegiveis() to authenticated;

-- ============================================================================
-- O QUE ESTA MIGRATION NÃO FAZ
--   * NÃO toca policy nenhuma — `profiles` continua exatamente como a 0078 a
--     deixou, e Folgas/PDI/Financeiro não mudam de escopo.
--   * NÃO expõe `gestor_id`: quem lidera quem continua fora do alcance da tela.
--   * NÃO autoriza escrita. Quem autoriza o destaque é `autorizarAlvo`
--     (destaques.service.ts) e a premiação é `autorizarPessoa`
--     (solicitacoes.service.ts), os dois sobre a service_role. Esta função só
--     faz o select oferecer o que aqueles dois aceitam — um select generoso
--     sem o backend junto seria só um 403 mais tarde.
-- FIM 0088.
-- ============================================================================
