-- ============================================================================
-- 0123_acesso_da_saida_por_email.sql — desligar alguém passa a MANDAR para ela
-- o acesso da entrevista de saída (link, login e senha) por e-mail.
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- O PEDIDO (21/10/2026): no Cadastro, aba "Prestadores cadastrados", ao
-- DESLIGAR um usuário, que o processo de geração do link de saída — link, senha
-- e e-mail — seja enviado para o e-mail da pessoa que está sendo desligada, já
-- pronto, "cortando assim a necessidade de criar este processo um a um pela
-- pesquisa da empresa".
--
-- O QUE ERA O PROCESSO MANUAL: a 0118 pôs o painel de links de saída dentro do
-- formulário, na aba Pesquisas. Para cada pessoa, o RH abria a Entrevista de
-- Desligamento, achava o nome na lista de desligados, confirmava o aviso
-- vermelho, gerava o link, e então copiava TRÊS campos que aparecem uma única
-- vez — link, login e senha — para colar num WhatsApp. Uma pessoa por vez, numa
-- tela que não é a do desligamento.
--
-- O QUE PASSA A ACONTECER: o clique em Desligar já faz tudo. A 0117 criou, ali,
-- o convite de saída da pessoa (`abrirConviteDeSaida`) e DESCARTAVA o token —
-- naquela porta ela chegava pelo login de sempre, e link não era preciso. Agora
-- o token volta junto, o backend sorteia a senha do último acesso pelo mesmo
-- `reabrirAcessoParaResponder` da 0118, monta o endereço e manda os três no
-- corpo de um e-mail. O RH não copia mais nada.
--
-- O QUE ESTA MIGRATION ACRESCENTA, E POR QUE SÓ ISSO:
--   Três colunas de TRILHA em `convites_saida`. A regra inteira é backend.
--
--   Elas existem porque um e-mail é a única parte deste fluxo que o portal não
--   consegue mostrar depois. O link e a senha, por desenho, aparecem uma vez e
--   nunca mais; se ninguém registrar que a mensagem saiu, para qual caixa e com
--   qual erro, a pergunta "ela recebeu?" não tem resposta em lugar nenhum — nem
--   na tela, nem no banco, nem no Resend (que conhece o e-mail, não a pessoa).
--
--   É também o par do `acesso_reaberto_em` da 0118: aquela coluna diz que o RH
--   abriu a porta, estas dizem se a chave chegou a quem devia.
--
-- PARA ONDE O E-MAIL VAI: `fichas.email_pessoal` primeiro, e só depois o e-mail
-- da conta no Auth. O do Auth é quase sempre o corporativo — a mesma caixa que
-- o TI desativa no dia do desligamento. Ver `emailDeContato`.
--
-- O QUE ESTA MIGRATION NÃO FAZ: não liga o envio. O portal continua sem SMTP no
-- Auth (recuperação de senha segue sendo o RH), e este envio é NOSSO, por fora,
-- com a conta Resend e o domínio já verificados pelo BRL Labs. Sem o segredo
-- `RESEND_API_KEY` na função, `email_falha` grava `no_resend_key` e o RH cai no
-- plano B: a tela do desligamento mostra link, login e senha para copiar.
-- ============================================================================

alter table public.convites_saida
  add column if not exists email_enviado_em timestamptz,
  add column if not exists email_destino    text,
  add column if not exists email_falha      text;

comment on column public.convites_saida.email_enviado_em is
  'Quando o e-mail com link, login e senha foi aceito pelo Resend (0123). NULL = não saiu; o motivo está em email_falha.';

comment on column public.convites_saida.email_destino is
  'Para qual caixa o acesso foi (ou iria) — fichas.email_pessoal quando existe, senão o e-mail da conta no Auth (0123).';

comment on column public.convites_saida.email_falha is
  'Por que o e-mail não saiu (0123): sem_email, sem_login, link_ja_gerado, no_resend_key ou o erro cru do Resend. NULL quando saiu.';
