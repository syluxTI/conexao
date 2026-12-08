-- ============================================================================
-- 0125_acesso_da_saida_na_tela.sql — o link, o e-mail e a senha do acesso de
-- saída passam a ser GUARDADOS, para o RH poder vê-los de novo na tela.
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- O PEDIDO (22/10/2026): na aba Pesquisas, listar os desligados e, ao clicar em
-- cada um, abrir uma sanfona com três botões de copiar — link, e-mail e senha.
-- "Esses dados já existem, pois no momento do desligamento é gerado um (link,
-- email e senha) e enviado ao usuário; quero somente mostrar esses dados na
-- tela."
--
-- ⚠️ ELES NÃO EXISTIAM. É por isso que esta migration existe, e é a única coisa
-- que ela faz.
--
--   • O LINK nunca foi gravado. A 0081 guarda `token_hash` (sha256) e diz, no
--     comentário da coluna, "o token cru NUNCA é gravado": a validação compara
--     hashes, e um dump do banco não vira um chaveiro.
--   • A SENHA nunca foi gravada. `reabrirAcessoParaResponder` (0118) sorteia e
--     entrega ao Auth, que a guarda cifrada. Nem o RH a recuperava.
--   • O E-MAIL, sim — `convites_saida.email` copia o do Auth desde a 0081.
--
-- Ou seja: a tela pedida mostraria o e-mail e dois campos vazios. Para ela
-- existir, os dois precisam ser guardados em claro em algum lugar — e essa
-- decisão foi tomada de forma explícita, sabendo do custo. Esta migration é o
-- registro dela.
--
-- O QUE SE PERDE, dito sem rodeio: enquanto um acesso está vivo, existe no
-- banco uma credencial legível que abre a conta daquela pessoa (o formulário de
-- saída, e só ele — ver 0117). Um dump, um backup ou um `select` indevido é o
-- suficiente. As três mitigações abaixo existem por causa disso, e nenhuma é
-- opcional:
--
--   1. TABELA SEPARADA, não colunas novas em `convites_saida`. A policy daquela
--      tabela libera leitura para `rh` E `cfo` (0081), e o CFO não tem o que
--      fazer com a senha de ninguém. A policy desta libera só `rh`. RLS é por
--      LINHA, não por coluna — guardar ali teria entregado a credencial ao CFO
--      junto com o resto da linha, sem ninguém notar.
--   2. A LINHA MORRE COM O ACESSO. `fecharAcessoDoDesligado` (concluir ou
--      cancelar) e `cancelarConviteAberto` (reverter o desligamento) apagam a
--      linha daquela pessoa. A credencial guardada vale, no máximo, os sete dias
--      do último acesso — depois disso ela não serviria de nada E não está mais
--      lá.
--   3. ESCRITA SÓ PELO BACKEND. Nenhuma policy de insert/update/delete: quem
--      grava é o service_role, como no resto deste módulo.
-- ============================================================================

create table if not exists public.convites_saida_acesso (
  -- 1:1 com o convite. `on delete cascade`: convite apagado leva a credencial.
  convite_id uuid primary key references public.convites_saida (id) on delete cascade,

  /*
   * O dono, DESNORMALIZADO de propósito.
   *
   * Sem ele, apagar "todo acesso guardado desta pessoa" — o que o encerramento
   * e o cancelamento fazem, e os dois só conhecem o `user_id` — exigiria ler
   * `convites_saida` antes para descobrir os ids. Duas idas ao banco no caminho
   * em que a pessoa está sendo desligada, para economizar uma coluna.
   */
  user_id uuid not null references auth.users (id) on delete cascade,

  -- O token CRU do link. O par hasheado continua em convites_saida.token_hash:
  -- quem valida o link continua comparando sha256, este campo é só para a tela.
  token text not null,

  -- A senha do último acesso (0118). NULL quando não houve reabertura — pessoa
  -- que ainda estava no quadro entra com a senha de sempre.
  senha text,

  -- Em qual campo a pessoa entra: o e-mail da conta no Auth, ou o documento.
  login text,

  criado_em timestamptz not null default now()
);

create index if not exists convites_saida_acesso_do_usuario
  on public.convites_saida_acesso (user_id);

alter table public.convites_saida_acesso enable row level security;

-- SÓ O RH. Diferente de `convites_saida`, que libera 'rh' e 'cfo' — ver a
-- mitigação 1 no cabeçalho. Não junte os dois numa policy só "por simetria".
drop policy if exists convites_saida_acesso_select on public.convites_saida_acesso;
create policy convites_saida_acesso_select
  on public.convites_saida_acesso for select to authenticated
  using ( public.current_papel() = 'rh' );

-- SEM policy de insert/update/delete: escrita é service_role, pelo backend.

comment on table public.convites_saida_acesso is
  'O acesso de saída EM CLARO (link, login, senha), para o RH reexibi-lo na aba Pesquisas (0125). Credencial legível: a linha é apagada quando o acesso morre (concluir, cancelar ou reverter o desligamento). Leitura só do RH.';

comment on column public.convites_saida_acesso.token is
  'Token CRU do link de saída. O sha256 dele continua em convites_saida.token_hash, que é quem valida o link.';

comment on column public.convites_saida_acesso.senha is
  'Senha do último acesso sorteada em reabrirAcessoParaResponder (0118). NULL quando não houve reabertura.';

comment on column public.convites_saida_acesso.login is
  'Em qual campo a pessoa entra: o e-mail da conta no Auth, ou o CPF/CNPJ da ficha quando não há e-mail.';
