-- ============================================================================
-- 0113_entrevista_de_desligamento.sql — o questionário novo de desligamento,
-- a múltipla seleção, as perguntas obrigatórias e as anotações do RH.
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- O PEDIDO (07/10/2026, com o PDF "Pesquisa de desligamento"):
--   1. o questionário do PDF no portal — 24 perguntas, todas obrigatórias, com
--      mensagem de abertura e de encerramento;
--   2. as perguntas "pode marcar mais de uma" — o formulário só aceitava uma;
--   3. o bloco "USO INTERNO DO RH", preenchido pelo RH depois da resposta;
--   4. (no People Analytics, sem banco) pizzas das respostas e das anotações.
--
-- 1) MÚLTIPLA SELEÇÃO — o tipo `selecao_multipla`, e as opções marcadas em
--    `pesquisa_resposta_itens.valor_opcoes` (array jsonb). `valor_opcao`, de
--    uma opção só, segue intocado para os outros tipos: as apurações que já
--    existem não mudam de forma.
--
-- 2) OBRIGATÓRIA — `pesquisa_perguntas.obrigatoria`. Default false: as
--    pesquisas que já existem continuam como estão. O backend recusa o envio
--    que deixe uma obrigatória sem resposta.
--
-- 3) A ENTREVISTA NOVA é uma PESQUISA NOVA, com id fixo — a "Pesquisa de
--    Desligamento (Exit Interview)" da 0054 fica como está, com as respostas
--    já dadas (decisão do usuário). Os blocos do PDF viram perguntas na mesma
--    ordem; o que o PDF pedia à mão sai do portal:
--      • identificação (nome, cargo, setor, gestor, admissão, desligamento,
--        data da entrevista) — vem do convite e do Cadastro, na tela do RH;
--      • "Comentário", "Se sim, qual evento?", "Por quê?", "Descreva sua
--        sugestão" e o texto do "Outro" — o comentário que toda pergunta tem.
--    Duas sub-perguntas do PDF viraram perguntas próprias (16b e 17b). A 16b
--    ganhou a opção "Não faltava nada": obrigatória, ela travaria quem tinha
--    todos os recursos.
--
--    As perguntas só são inseridas se a pesquisa ainda não tiver nenhuma:
--    rodar de novo não duplica, e não desfaz o que o RH editar depois.
--
-- 4) ANOTAÇÕES DO RH — `desligamento_anotacoes`, uma linha por link de saída
--    (`convite_id`). As opções são as do PDF, conferidas por check.
--    Leitura: RH e C-Level. Escrita: só o backend, atrás de requireRole('rh').
--
-- ORDEM DE DEPLOY: o job de funções depende deste (deploy-supabase.yml).
-- Função nova sobre banco velho: o tipo novo e as colunas não existem, e o
-- editor e o formulário respondem 500.
-- ============================================================================

-- 1) Perguntas: obrigatória e o tipo de múltipla seleção ---------------------
alter table public.pesquisa_perguntas
  add column if not exists obrigatoria boolean not null default false;

comment on column public.pesquisa_perguntas.obrigatoria is
  'A pergunta precisa de resposta para o envio ser aceito (0113). Default false: as pesquisas anteriores seguem como eram.';

alter table public.pesquisa_perguntas
  drop constraint if exists pesquisa_perguntas_tipo_check;
alter table public.pesquisa_perguntas
  add constraint pesquisa_perguntas_tipo_check
  check (tipo in ('texto', 'numero', 'resposta_curta', 'resposta_longa', 'multipla_escolha',
                  'selecao', 'escala', 'lista_opcao', 'data', 'selecao_multipla'));

-- 2) Itens: as opções marcadas da múltipla seleção ---------------------------
alter table public.pesquisa_resposta_itens
  add column if not exists valor_opcoes jsonb;

alter table public.pesquisa_resposta_itens
  drop constraint if exists pesquisa_resposta_itens_opcoes_array;
alter table public.pesquisa_resposta_itens
  add constraint pesquisa_resposta_itens_opcoes_array
  check (valor_opcoes is null or jsonb_typeof(valor_opcoes) = 'array');

comment on column public.pesquisa_resposta_itens.valor_opcoes is
  'As opções marcadas numa pergunta de múltipla seleção (`selecao_multipla`, 0113): array de textos. Nos outros tipos, NULL — a opção única segue em `valor_opcao`.';

-- 3) A Entrevista de Desligamento --------------------------------------------
insert into public.pesquisas (id, nome, descricao, alvo, setor, data_expiracao, status, mensagem_inicial, mensagem_final)
values (
  '5e1d0000-0000-4000-a000-000000000113',
  $pq$Entrevista de Desligamento$pq$,
  $pq$Questionário de saída da BRL Educação, enviado pelo link de desligamento. Substitui a Exit Interview da 0054 para os links novos.$pq$,
  'empresa',
  null,
  null,
  'ativa',
  $pq$Este questionário tem como objetivo compreender sua experiência na empresa e identificar oportunidades de melhoria em nossos processos, ambiente de trabalho e gestão. Suas respostas são confidenciais e serão utilizadas exclusivamente para fins de desenvolvimento organizacional. Agradecemos desde já sua colaboração e sinceridade.$pq$,
  $pq$Agradecemos sinceramente por todo o tempo, dedicação e profissionalismo demonstrados ao longo da sua trajetória conosco. Sua contribuição foi muito importante para nossa equipe. Desejamos sucesso nos próximos passos da sua carreira e deixamos nossas portas abertas para o futuro.$pq$
)
on conflict (id) do nothing;

insert into public.pesquisa_perguntas (pesquisa_id, ordem, texto, tipo, opcoes, obrigatoria)
select '5e1d0000-0000-4000-a000-000000000113', v.ordem, v.texto, v.tipo, v.opcoes::jsonb, true
from (values
  (0,  $q$Tipo de desligamento$q$, 'multipla_escolha',
       $o$["Pedido de demissão","Iniciativa da empresa"]$o$),
  -- Bloco 1 | Motivo do desligamento
  (1,  $q$Qual foi o principal motivo que levou você a decidir sair da empresa?$q$, 'multipla_escolha',
       $o$["Remuneração e benefícios","Falta de oportunidade de crescimento","Relação com a liderança direta","Clima ou ambiente de trabalho","Volume ou carga de trabalho","Falta de reconhecimento","Proposta de outra empresa","Mudança de área ou de carreira","Motivos pessoais ou familiares","Saúde física ou emocional","Estudos","Localização, deslocamento ou modelo de trabalho","Decisão da empresa","Outro"]$o$),
  (2,  $q$Essa decisão foi influenciada por algum evento específico? (se sim, conte qual no comentário)$q$, 'multipla_escolha',
       $o$["Não, foi uma decisão construída ao longo do tempo","Sim, um episódio pontual foi decisivo","Sim, uma sequência de situações levou à decisão","Prefiro não responder"]$o$),
  (3,  $q$Houve algo que poderíamos ter feito para que você permanecesse? (pode marcar mais de uma)$q$, 'selecao_multipla',
       $o$["Não, a decisão já estava tomada","Ajuste de salário ou benefícios","Promoção ou plano de carreira claro","Mudança de gestor ou de equipe","Mudança de área ou de função","Mais flexibilidade","Mais reconhecimento pelo trabalho","Melhor distribuição da carga de trabalho","Mais treinamento e desenvolvimento","Outro"]$o$),
  -- Bloco 2 | Ambiente de trabalho e relacionamento
  (4,  $q$Como você avalia o ambiente de trabalho?$q$, 'multipla_escolha',
       $o$["Excelente","Bom","Regular","Ruim","Péssimo"]$o$),
  (5,  $q$Como era o relacionamento com sua equipe?$q$, 'multipla_escolha',
       $o$["Excelente","Bom","Regular","Ruim","Péssimo"]$o$),
  (6,  $q$Você se sentia respeitado(a) e valorizado(a)?$q$, 'multipla_escolha',
       $o$["Sempre","Na maioria das vezes","Às vezes","Raramente","Nunca"]$o$),
  (7,  $q$Houve situações de conflito? Como foram tratadas?$q$, 'multipla_escolha',
       $o$["Não houve situações de conflito","Houve e foram bem tratadas pela liderança","Houve e foram bem tratadas pelo RH","Houve e foram tratadas apenas em parte","Houve e não foram tratadas","Houve e prefiro não detalhar"]$o$),
  -- Bloco 3 | Liderança e gestão
  (8,  $q$Como você avalia sua liderança direta?$q$, 'multipla_escolha',
       $o$["Excelente","Boa","Regular","Ruim","Péssima"]$o$),
  (9,  $q$Você recebia feedbacks frequentes e construtivos?$q$, 'multipla_escolha',
       $o$["Sim, com frequência e de forma construtiva","Sim, mas de forma esporádica","Somente quando havia algum problema","Raramente","Nunca recebi feedback"]$o$),
  (10, $q$Sentia-se apoiado(a) pelo seu gestor?$q$, 'multipla_escolha',
       $o$["Sempre","Na maioria das vezes","Às vezes","Raramente","Nunca"]$o$),
  (11, $q$O que poderia melhorar na gestão da equipe? (pode marcar mais de uma)$q$, 'selecao_multipla',
       $o$["Comunicação mais clara","Feedback mais frequente","Reconhecimento do trabalho","Distribuição mais justa das tarefas","Definição clara de metas e prioridades","Presença e disponibilidade do gestor","Preparo técnico da liderança","Postura e relacionamento da liderança","Autonomia para a equipe decidir","Mais presença do RH","Gestão de conflitos","Nada, a gestão era adequada","Outro"]$o$),
  -- Bloco 4 | Desenvolvimento e carreira
  (12, $q$Você via oportunidades reais de crescimento na empresa?$q$, 'multipla_escolha',
       $o$["Sim, claras e possíveis","Sim, mas pouco claras","Poucas oportunidades","Nenhuma oportunidade","Não sei avaliar"]$o$),
  (13, $q$Recebeu treinamentos adequados para sua função?$q$, 'multipla_escolha',
       $o$["Sim, suficientes desde a integração","Sim, mas insuficientes para o dia a dia","Aprendi na prática, sem treinamento formal","Não recebi treinamento"]$o$),
  (14, $q$A empresa apoiou seu desenvolvimento profissional?$q$, 'multipla_escolha',
       $o$["Sim, de forma consistente","Sim, em parte","Pouco","Não apoiou"]$o$),
  -- Bloco 5 | Processos, recursos e remuneração
  (15, $q$Os processos internos eram claros e eficientes?$q$, 'multipla_escolha',
       $o$["Sim, claros e eficientes","Claros, mas pouco eficientes","Eficientes, mas pouco claros","Confusos e burocráticos","Não existiam processos definidos"]$o$),
  (16, $q$Havia recursos adequados para realizar seu trabalho?$q$, 'multipla_escolha',
       $o$["Sim, todos os recursos necessários","Na maior parte do tempo","Faltavam recursos com frequência","Não havia recursos adequados"]$o$),
  (17, $q$Se faltava algo, o quê? (pode marcar mais de uma)$q$, 'selecao_multipla',
       $o$["Equipamentos","Sistemas e ferramentas","Materiais","Informação","Equipe suficiente","Tempo","Outro","Não faltava nada"]$o$),
  (18, $q$Você considera que sua remuneração era compatível com o mercado?$q$, 'multipla_escolha',
       $o$["Acima do mercado","Compatível com o mercado","Um pouco abaixo do mercado","Muito abaixo do mercado","Não sei avaliar"]$o$),
  (19, $q$E os benefícios?$q$, 'multipla_escolha',
       $o$["Muito bons","Bons","Regulares","Ruins"]$o$),
  -- Bloco 6 | Comunicação interna
  (20, $q$Como você avalia a comunicação interna da empresa?$q$, 'multipla_escolha',
       $o$["Excelente","Boa","Regular","Ruim","Péssima"]$o$),
  (21, $q$As informações chegavam de forma clara e no tempo adequado?$q$, 'multipla_escolha',
       $o$["Sempre","Na maioria das vezes","Às vezes","Raramente","Nunca, eu ficava sabendo por terceiros"]$o$),
  -- Bloco 7 | Percepção geral e sugestões
  (22, $q$O que você mais gostou de trabalhar aqui? (pode marcar mais de uma)$q$, 'selecao_multipla',
       $o$["Colegas e equipe","Liderança","Aprendizado e desafios","Autonomia","Flexibilidade e horários","Estabilidade","Propósito e área de educação","Estrutura e ambiente físico","Benefícios","Outro"]$o$),
  (23, $q$O que menos gostou? (pode marcar mais de uma)$q$, 'selecao_multipla',
       $o$["Remuneração","Falta de plano de carreira","Liderança","Clima entre as equipes","Sobrecarga de trabalho","Processos confusos","Comunicação interna","Falta de reconhecimento","Falta de treinamento","Estrutura ou recursos","Outro"]$o$),
  (24, $q$Que mudanças você sugere para melhorar a empresa? (pode marcar mais de uma; descreva no comentário)$q$, 'selecao_multipla',
       $o$["Revisar salários e benefícios","Criar plano de carreira e critérios de promoção","Capacitar as lideranças","Melhorar a comunicação interna","Organizar processos e fluxos de trabalho","Investir em treinamento e desenvolvimento","Melhorar o programa de integração de novos colaboradores","Ampliar reconhecimento e valorização","Melhorar estrutura e recursos de trabalho","Ter mais flexibilidade de jornada","Outro"]$o$),
  (25, $q$Você recomendaria a empresa para um amigo? (conte o porquê no comentário)$q$, 'multipla_escolha',
       $o$["Com certeza sim","Provavelmente sim","Talvez","Provavelmente não","Com certeza não"]$o$),
  (26, $q$Gostaria de deixar algum comentário adicional?$q$, 'resposta_longa', null)
) as v (ordem, texto, tipo, opcoes)
where not exists (
  select 1 from public.pesquisa_perguntas
   where pesquisa_id = '5e1d0000-0000-4000-a000-000000000113'
);

-- 4) As anotações do RH ("USO INTERNO DO RH") --------------------------------
create table if not exists public.desligamento_anotacoes (
  convite_id           uuid primary key references public.convites_saida (id) on delete cascade,
  motivo_classificado  text check (motivo_classificado in ('Remuneração', 'Liderança', 'Carreira',
                         'Clima / Ambiente', 'Motivo pessoal', 'Proposta externa', 'Comportamental',
                         'Flexibilidade', 'Outro')),
  motivo_outro         text check (motivo_outro is null or char_length(motivo_outro) <= 200),
  evitavel             text check (evitavel in ('Sim', 'Não', 'Parcialmente')),
  recontratacao        text check (recontratacao in ('Sim', 'Não', 'Com ressalvas')),
  risco_conhecimento   text check (risco_conhecimento in ('Alto', 'Médio', 'Baixo')),
  risco_trabalhista    text check (risco_trabalhista in ('Alto', 'Médio', 'Baixo')),
  pontos_atencao       text check (pontos_atencao is null or char_length(pontos_atencao) <= 4000),
  acoes_sugeridas      text check (acoes_sugeridas is null or char_length(acoes_sugeridas) <= 4000),
  encaminhar_para      text check (encaminhar_para in ('Diretoria', 'Gestor da área', 'Somente arquivo RH')),
  atualizado_por       uuid references auth.users (id),
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);

comment on table public.desligamento_anotacoes is
  'O bloco "USO INTERNO DO RH" da entrevista de desligamento (0113): uma linha por link de saída. Preenchido pelo RH depois da resposta; nunca é visto por quem saiu.';

alter table public.desligamento_anotacoes enable row level security;

drop policy if exists desligamento_anotacoes_select on public.desligamento_anotacoes;
create policy desligamento_anotacoes_select
  on public.desligamento_anotacoes for select to authenticated
  using (public.current_papel() in ('rh', 'cfo'));

revoke insert, update, delete on public.desligamento_anotacoes from authenticated;

-- ============================================================================
-- FIM 0113.
-- ============================================================================
