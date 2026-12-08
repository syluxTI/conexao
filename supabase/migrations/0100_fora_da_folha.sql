-- ============================================================================
-- 0100_fora_da_folha.sql — conta que não é prestador não entra na folha de
-- pagamentos.
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- O PROBLEMA:
--   A folha NÃO É UMA TABELA. Ela é derivada a cada consulta em
--   `computarFolha`, e a lista de linhas é "todo perfil que não tem linha em
--   `desligamentos`" — só isso, de propósito (ver `folha-sem-salario.test.tsx`:
--   quem estava ativo sem salário cadastrado não aparecia, a folha fechava
--   bonita com uma pessoa a menos, e ninguém tinha como descobrir olhando).
--
--   Duas contas caem nessa rede sem serem prestadores: a de TI que administra
--   o portal e a mouseLab. As duas têm perfil, nenhuma tem desligamento, e por
--   isso as duas aparecem todo mês numa folha em que não têm o que receber.
--   Quem fecha a folha confere duas linhas que nunca vão ser pagas.
--
-- POR QUE NÃO DESLIGAR AS CONTAS:
--   `desligamentos` banha a conta no Auth por 100 anos e zera o papel
--   (`current_papel()` devolve NULL para quem tem linha lá). Tiraria da folha
--   tirando o acesso — é a 0074 ao contrário.
--
-- POR QUE NÃO REUSAR `protegido` (0074):
--   `protegido` responde "não pode ser desligada, rebaixada nem ter a senha
--   redefinida por dentro do portal". São perguntas diferentes, e juntá-las
--   custaria caro na primeira vez em que alguém proteger uma conta de alguém
--   que TRABALHA: a pessoa sairia da folha sozinha, sem aviso, e a folha
--   fecharia sem ela. A folha já pagou esse bug uma vez e ele é o mais caro
--   desta tela — não se reintroduz de carona numa coluna que significa outra
--   coisa. Duas colunas, dois motivos, cada marca auditável em SQL.
--
-- POR QUE CADA CONTA É CASADA DE UM JEITO:
--   `profiles` não guarda e-mail. A de TI é casada pelo e-mail em `auth.users`,
--   que é único e o Auth não deixa repetir. Da mouseLab não se tem o e-mail,
--   então ela é casada por `profiles.nome` — que NÃO é chave: é texto livre, e
--   `authenticated` tem `grant update (nome)` desde a 0001.
--
--   Daí as duas precauções abaixo. O nome é comparado NORMALIZADO (`lower` +
--   `btrim`), senão 'MouseLab ' não casa e a migration roda verde sem marcar
--   ninguém. E a comparação é de IGUALDADE, nunca `like '%...%'`: um curinga
--   varre homônimo, e homônimo aqui é uma pessoa que trabalha e para de ser
--   paga. O bloco final conta cada marca EM SEPARADO justamente por isso — um
--   total agregado esconderia tanto a marca que não pegou quanto a que pegou
--   gente demais.
--
-- POR QUE NÃO HÁ TELA PARA LIGAR E DESLIGAR ISTO:
--   Mesmo argumento da 0074, com a aposta mais alta. Se o RH pudesse marcar
--   pela tela, tirar uma pessoa que trabalha do pagamento seriam dois cliques,
--   sem rastro e sem erro — a folha só ficaria com um nome a menos. Marcar ou
--   desmarcar exige migration.
--
-- ORDEM DE DEPLOY:
--   Esta migration vem ANTES da edge function que lê a coluna — é a ordem que
--   o `deploy-supabase.yml` já garante. Ao contrário, o `select` de `profiles`
--   pede uma coluna que não existe, o PostgREST recusa a consulta inteira e a
--   folha para de abrir para todo mundo.
-- ============================================================================

alter table public.profiles
  add column if not exists fora_da_folha boolean not null default false;

comment on column public.profiles.fora_da_folha is
  'Conta que não é prestador: fica fora da folha de pagamentos derivada (computarFolha). Não afeta acesso, papel nem desligamento — para isso existem `protegido` (0074) e `desligamentos`. Só migration marca ou desmarca: pela tela, tirar alguém do pagamento seria dois cliques sem rastro.';

-- A conta de TI que esta migration também marcava foi removida do portal pela
-- 0148; o que resta aqui é a mouseLab.
--
-- A mouseLab. Casada pelo nome, normalizado e por igualdade — ver a seção
--    "POR QUE CADA CONTA É CASADA DE UM JEITO" no cabeçalho.
update public.profiles p
   set fora_da_folha = true
 where lower(btrim(p.nome)) = 'mouselab'
   and p.fora_da_folha = false;

do $$
declare
  n_ml    int;
  n_total int;
  nomes   text;
begin
  select count(*) into n_ml
    from public.profiles p
   where lower(btrim(p.nome)) = 'mouselab'
     and p.fora_da_folha;

  select count(*), coalesce(string_agg(coalesce(nome, '(sem nome)'), ', ' order by nome), '—')
    into n_total, nomes
    from public.profiles
   where fora_da_folha;

  raise notice 'fora da folha: % conta(s) — %', n_total, nomes;

  -- Cada marca tem o seu aviso: o que cala aqui vira uma linha a mais na folha
  -- (marca que não pegou) ou uma a menos (homônimo), e as duas são descobertas
  -- só no fechamento, quando o número já foi conferido por alguém.
  if n_ml = 0 then
    raise warning 'Nenhum perfil chamado "mouseLab" — confira o nome exato em profiles.nome.';
  end if;
  if n_ml > 1 then
    raise warning 'ATENÇÃO: % perfis chamados "mouseLab" saíram da folha. Se algum for pessoa, desmarque com: update public.profiles set fora_da_folha = false where id = ''<uuid>'';', n_ml;
  end if;
end $$;

-- Sem `grant update` nenhum: o `grant update (nome)` da 0001 continua sendo o
-- único que `authenticated` tem em `profiles`. Quem lê a coluna é o service_role
-- ao computar a folha; quem a escreve é migration, e mais nada.
