-- ============================================================================
-- 0081_convite_saida.sql — o link de uso único do formulário de saída.
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- O QUE ESTE LINK É:
--   O RH escolhe uma pessoa ATIVA numa lista, o portal gera um endereço
--   nominal, e é por ele que ela responde o formulário de saída. Ao terminar —
--   e só então — a conta é desligada: linha em `desligamentos`, banimento no
--   Auth e senha trocada. O link morre no mesmo movimento.
--
--   Ou seja: ESTA TABELA É O GATILHO DE UM DESLIGAMENTO. Não é um convite de
--   pesquisa com um efeito colateral. Toda coluna aqui existe para responder,
--   meses depois, "quem tirou o acesso de quem, quando, e por qual link".
--
-- POR QUE SÓ O HASH DO TOKEN:
--   Igual à 0030 (`convites_cadastro`): `token_hash` guarda o sha256 e o token
--   cru NUNCA é gravado — ele existe uma vez só, na resposta do POST que o
--   criou. Aqui o motivo é mais forte que lá: um dump que virasse molho de
--   chaves não abriria cadastros, abriria DESLIGAMENTOS.
--
-- USO ÚNICO, E O MOMENTO EM QUE ELE QUEIMA:
--   Queima na CONCLUSÃO, não no primeiro acesso. A pessoa pode abrir o link,
--   perder a conexão no meio das catorze perguntas e voltar; o que ela não pode
--   é responder duas vezes, nem reabrir depois de encerrado. Quem garante isso
--   é o claim atômico do backend, no mesmo formato da 0030:
--     update ... set concluido_em = now()
--      where token_hash = $1 and concluido_em is null and revogado_em is null
--   O Postgres serializa o row lock, então de dois envios simultâneos o segundo
--   reavalia o predicado depois do commit do primeiro e afeta zero linhas —
--   que é o que impede dois desligamentos para a mesma pessoa.
--
-- POR QUE A IDENTIDADE VEM COPIADA (nome, cpf, cnpj, e-mail, cargo, setor):
--   Mesma decisão da 0079 no checklist de saída e da 0056 no setor da
--   solicitação: é RASTRO HISTÓRICO. O CPF vive em `fichas`, que a pessoa pode
--   editar, e a ficha inteira pode ser apagada com a conta (`on delete
--   cascade`). Se a trilha do desligamento lesse por join, ela contaria a
--   verdade de HOJE sobre um ato de ONTEM — e, no dia em que a conta sumisse,
--   não contaria nada. Copiado no instante da geração, o registro continua
--   dizendo de quem era aquele link.
--
-- `respondido_em` E `concluido_em` SÃO COISAS DIFERENTES:
--   `respondido_em` é o fim do questionário: as respostas estão gravadas.
--   `concluido_em` é o clique em "Ok, obrigado" na tela de agradecimento — o
--   instante em que o acesso é revogado. Entre um e outro a pessoa ainda entra
--   no portal, e é de propósito: quem fecha o navegador antes do último clique
--   não fica com o questionário respondido E a conta no limbo. O RH vê a
--   diferença na tela e encerra pela ficha, como já fazia.
--
-- RLS: leitura para RH/CFO (a tela lê direto do Supabase, como o resto do
-- módulo). NENHUMA policy de escrita — tudo pelo backend com service_role. E
-- nenhuma para `anon`: a rota pública lê com service_role.
-- ============================================================================

create table if not exists public.convites_saida (
  id             uuid primary key default gen_random_uuid(),
  -- sha256 hex do token; o token cru não vive aqui
  token_hash     text not null unique,
  pesquisa_id    uuid not null references public.pesquisas (id) on delete cascade,
  user_id        uuid not null references auth.users (id) on delete cascade,

  -- Identidade COPIADA no instante da geração (rastro histórico; ver o topo).
  nome           text not null,
  cpf            text,
  cnpj           text,
  email          text,
  cargo          text,
  setor          text,
  papel          text,

  criado_por     uuid references auth.users (id),
  created_at     timestamptz not null default now(),

  -- questionário respondido (as respostas estão em `pesquisa_respostas`)
  respondido_em  timestamptz,
  -- clique em "Ok, obrigado": o instante da revogação. Queima o link.
  concluido_em   timestamptz,
  -- o RH desistiu antes de a pessoa responder
  revogado_em    timestamptz,

  /*
   * O QUE A REVOGAÇÃO CONSEGUIU FAZER.
   *
   * São três atos em sistemas diferentes (linha em `desligamentos`, senha e
   * banimento no Auth) e nenhum deles é transacional com os outros. Quando um
   * falha, o texto do erro fica AQUI em vez de virar só um 500 na tela de
   * alguém que está sendo desligado e não pode fazer nada a respeito. É o que
   * permite ao RH ver "respondeu, encerrou, mas o banimento não pegou".
   */
  desligado_em   timestamptz,
  falha_revogacao text
);

comment on table public.convites_saida is
  'Link nominal de uso único do formulário de saída. Concluí-lo DESLIGA a pessoa (desligamentos + ban + senha). Guarda só o sha256 do token.';

comment on column public.convites_saida.token_hash is
  'sha256 hex do token do link. O token cru NUNCA é gravado.';

comment on column public.convites_saida.respondido_em is
  'Fim do questionário (respostas gravadas). Ainda NÃO revoga o acesso.';

comment on column public.convites_saida.concluido_em is
  'Clique em "Ok, obrigado": queima o link e revoga o acesso. É o claim atômico do uso único.';

comment on column public.convites_saida.falha_revogacao is
  'Texto do erro quando algum dos três atos da revogação falhou (linha de desligamento, senha, banimento). NULL = tudo certo.';

/*
 * UM LINK ABERTO POR PESSOA.
 *
 * Sem isto, dois cliques no botão dariam dois links vivos para o mesmo
 * colaborador — e o segundo a ser concluído tentaria desligar alguém já
 * desligado. O índice é parcial porque o histórico precisa acumular: quem foi
 * desligado, voltou e saiu de novo tem duas linhas aqui, e as duas contam.
 */
create unique index if not exists convites_saida_um_aberto
  on public.convites_saida (user_id)
  where concluido_em is null and revogado_em is null;

create index if not exists convites_saida_recentes
  on public.convites_saida (created_at desc);

alter table public.convites_saida enable row level security;

drop policy if exists convites_saida_select on public.convites_saida;
create policy convites_saida_select
  on public.convites_saida for select to authenticated
  using ( public.current_papel() in ('rh', 'cfo') );

-- SEM policy de insert/update/delete: escrita é service_role, pelo backend.

-- ============================================================================
-- O COMENTÁRIO OPCIONAL DE CADA RESPOSTA
--
-- O formulário de saída mostra uma pergunta por vez, e embaixo das opções há um
-- campo livre "quer comentar?". Isso não cabia em `valor_texto`: numa pergunta
-- de escolha, `valor_opcao` guarda a alternativa e `valor_texto` está vago —
-- usá-lo para o comentário faria a apuração (`resultadosPesquisa`) somar maçãs
-- com laranjas, porque para os tipos de texto `valor_texto` É a resposta.
--
-- Coluna separada, então: o comentário é sempre comentário, em qualquer tipo de
-- pergunta, e a apuração pode listá-lo ao lado da contagem sem desfazer nada.
-- ============================================================================
alter table public.pesquisa_resposta_itens
  add column if not exists comentario text;

comment on column public.pesquisa_resposta_itens.comentario is
  'Comentário livre e OPCIONAL que acompanha a resposta, em qualquer tipo de pergunta. Diferente de `valor_texto`, que é a própria resposta nos tipos de texto.';

-- ============================================================================
-- FIM 0081.
-- ============================================================================
