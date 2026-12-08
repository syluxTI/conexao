-- ============================================================================
-- 0117_desligado_responde_antes_de_sair.sql — quem o RH desliga entra uma
-- última vez, só para responder a pesquisa de desligamento.
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- O PEDIDO (08/10/2026): o usuário com status "desligado", ao logar, vê SOMENTE
-- a pesquisa de desligamento dele; depois de respondê-la, perde completamente o
-- acesso à plataforma.
--
-- O QUE MUDA, E ONDE:
--   Até aqui, `desligarPrestador` gravava a linha em `desligamentos` e BANIA a
--   conta na mesma hora: a pessoa nunca mais entrava, e a entrevista de saída
--   só acontecia se o RH tivesse gerado o link nominal (0081) ANTES de desligar.
--   Agora o desligamento pela ficha abre um convite de saída para a pessoa
--   (`convites_saida`, a mesma tabela do link) e NÃO bane. A pessoa entra com o
--   login de sempre, cai na pesquisa — e só nela — e, ao clicar "Ok, obrigado",
--   o encerramento faz o que o link já fazia: senha trocada e banimento.
--
--   O banco já está quase pronto para isso. A 0052 faz `current_papel()`
--   devolver NULL para quem tem linha em `desligamentos`, então a pessoa que
--   entra nessa janela lê só o que é dela (`user_id = auth.uid()`) e nada dos
--   outros — a pesquisa em si passa pelo backend com service_role. O que falta
--   é a pergunta que o frontend precisa fazer no login: "tenho pesquisa
--   pendente?". É só isso que esta migration acrescenta.
--
-- POR QUE UMA FUNÇÃO, E NÃO UMA POLICY EM `convites_saida`:
--   A policy liberaria a linha inteira ao dono, inclusive `token_hash`. O hash
--   sozinho não abre nada, mas também não há motivo para entregá-lo. A função
--   devolve um booleano e nada mais — e é o mesmo predicado que o backend usa
--   no `requireAuth`, escrito uma vez só.
--
-- O QUE "PENDENTE" SIGNIFICA, exatamente: linha em `desligamentos` E convite
--   de saída ABERTO (nem concluído, nem revogado). Quem tem convite aberto mas
--   ainda NÃO foi desligado (o RH gerou o link e a pessoa segue no quadro) não
--   entra aqui — o link continua funcionando como antes, sem trancar ninguém.
--
-- ORDEM DE DEPLOY: o job de funções depende deste (deploy-supabase.yml). Com o
-- frontend novo e o banco velho, o `rpc` falha e a tela trata como "sem
-- pendência" — e quem barra, nesse caso, é o backend (403 `saida_pendente`).
-- ============================================================================

create or replace function public.saida_pendente()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
      from public.desligamentos d
      join public.convites_saida c on c.user_id = d.user_id
     where d.user_id = auth.uid()
       and c.concluido_em is null
       and c.revogado_em is null
  );
$$;

comment on function public.saida_pendente() is
  'A pessoa da sessão foi desligada e tem a pesquisa de desligamento em aberto? Enquanto for true, o portal mostra só a pesquisa (0117). O backend usa o mesmo predicado no requireAuth.';

revoke all on function public.saida_pendente() from public;
grant execute on function public.saida_pendente() to authenticated;

-- ============================================================================
-- O QUE ESTA MIGRATION **NÃO** FAZ:
--
--   Não desfaz o banimento de quem já foi desligado antes dela. Essas pessoas
--   saíram sem pesquisa, e reabrir o acesso delas agora seria uma decisão de
--   RH, não um efeito colateral de deploy. Quem quiser a entrevista de alguém
--   já banido reverte o desligamento na ficha e desliga de novo.
-- ============================================================================
-- FIM 0117.
-- ============================================================================
