-- ============================================================================
-- 0040_squads_dados_reais.sql — as squads DE VERDADE, corrigindo a 0037.
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- POR QUE ESTA MIGRATION EXISTE — o erro que ela conserta:
--
--   A 0037 importou as squads lendo `fonte/template.html`, e ali só havia duas
--   com conteúdo: Comercial → "Águias" e Marketing → "Impacto". Eu concluí, e
--   escrevi na PR, que as outras cinco "não tinham identidade escrita".
--
--   Estava errado. O protótipo guarda as squads em `localStorage`
--   (`brlrh:squads`), não no arquivo: o que está no HTML é só o default de
--   fábrica, congelado em algum ponto do passado. O sistema em uso tem CINCO
--   squads com identidade completa, e nenhuma delas bate com o que eu importei:
--
--     Comercial   → Águias    · cor #c0392b (a 0037 gravou #A67C00)
--     Marketing   → HUNTERS   · a 0037 gravou "Impacto", que não existe mais
--     RH          → Gigantes  · não existia no arquivo
--     TI          → Corvos    · não existia no arquivo
--     Consultoria → Leões     · não existia no arquivo
--
--   Financeiro e Customer Success seguem sem identidade — isso a 0037 acertou.
--
-- O QUE ESTA MIGRATION FAZ COM O QUE A 0037 GRAVOU:
--   Corrige Comercial e Marketing, mas SÓ se o nome ainda for o que a 0037
--   deixou ("Águias" e "Impacto"). Se alguém renomeou pela tela, a squad passou
--   a ter dono humano e este arquivo não encosta nela. A regra da 0037 — "nunca
--   sobrescrever o que passou pela mão de alguém" — continua valendo; o que
--   muda é que agora existe um caso em que o dono do dado era eu, e errado.
--
-- BANDEIRAS: as cinco imagens vêm no repositório (`docs/squads/*.jpg`) e são
-- enviadas ao bucket pelo deploy, antes deste SQL rodar (ver o passo
-- "Subir as bandeiras das squads" em .github/workflows/deploy-supabase.yml).
-- `bandeira_path` aponta para `squads/<slug>-bandeira.jpg`. Se o envio falhar, o
-- card cai no gradiente da cor — a tela já trata bandeira ausente.
-- ============================================================================

-- Comercial → Águias: a 0037 semeou aqui o default do arquivo-fonte, que estava
-- desatualizado. Só corrige se o nome ainda for o que EU gravei — se alguém
-- renomeou pela tela, a squad passou a ter dono humano e este bloco não encosta.
update public.squads set
  nome = $sq$Águias$sq$,
  slogan = $sq$Sempre à frente$sq$,
  cor = $sq$#c0392b$sq$,
  missao = $sq$Conquistar cada cliente com excelência, fechar com convicção e superar metas com consistência ·
porque Águia não para até cravar o alvo.$sq$,
  valores = $sq$1. Garra · Dificuldade não paralisa. Acelera.
2. Excelência · Entrega acima do esperado, sempre.
3. Responsabilidade · Meta é compromisso, não sugestão.
4. União · Um voa alto, todos voam mais alto.
5. Fome · Quem é Águia acorda com sede de resultado.$sq$,
  postura = $sq$▸  Entra em toda reunião preparado e presente
▸  Fala com confiança, escuta com atenção
▸  Não terceiriza culpa, assume e resolve
▸  Trata o cliente como prioridade, não como número
▸  Representa o time dentro e fora do trabalho$sq$,
  dna = $sq$Águia não segue o vento · ela usa o vento. Não reclama da tempestade · voa acima dela. Não espera oportunidade · ela cria. Não aceita mediano · porque mediano não é Águia.  Aqui a cultura é simples: fecha, evolui e repete.$sq$,
  grito = $sq$Líder: Time Águias, o que é que você faz? Time:  CAI DE CIMA, FECHA TUDO E NÃO OLHA PRA TRÁS! Líder: Time Águias, qual é sua missão? Time:  BATER CADA META COM SANGUE E DETERMINAÇÃO!$sq$,
  lider = $sq$Matheus Santana Ramão Cavalcante$sq$,
  vice = null,
  bandeira_path = $sq$squads/aguias-bandeira.jpg$sq$
 where setor = $sq$Comercial$sq$ and nome = $sq$Águias$sq$;

insert into public.squads (setor, nome, slogan, cor, missao, valores, postura, dna, grito, lider, vice, bandeira_path, ordem)
select $sq$Comercial$sq$, $sq$Águias$sq$, $sq$Sempre à frente$sq$, $sq$#c0392b$sq$, $sq$Conquistar cada cliente com excelência, fechar com convicção e superar metas com consistência ·
porque Águia não para até cravar o alvo.$sq$, $sq$1. Garra · Dificuldade não paralisa. Acelera.
2. Excelência · Entrega acima do esperado, sempre.
3. Responsabilidade · Meta é compromisso, não sugestão.
4. União · Um voa alto, todos voam mais alto.
5. Fome · Quem é Águia acorda com sede de resultado.$sq$,
       $sq$▸  Entra em toda reunião preparado e presente
▸  Fala com confiança, escuta com atenção
▸  Não terceiriza culpa, assume e resolve
▸  Trata o cliente como prioridade, não como número
▸  Representa o time dentro e fora do trabalho$sq$, $sq$Águia não segue o vento · ela usa o vento. Não reclama da tempestade · voa acima dela. Não espera oportunidade · ela cria. Não aceita mediano · porque mediano não é Águia.  Aqui a cultura é simples: fecha, evolui e repete.$sq$, $sq$Líder: Time Águias, o que é que você faz? Time:  CAI DE CIMA, FECHA TUDO E NÃO OLHA PRA TRÁS! Líder: Time Águias, qual é sua missão? Time:  BATER CADA META COM SANGUE E DETERMINAÇÃO!$sq$, $sq$Matheus Santana Ramão Cavalcante$sq$, null, $sq$squads/aguias-bandeira.jpg$sq$, 0
 where not exists (select 1 from public.squads where setor = $sq$Comercial$sq$);

-- Marketing → Hunters: a 0037 semeou aqui o default do arquivo-fonte, que estava
-- desatualizado. Só corrige se o nome ainda for o que EU gravei — se alguém
-- renomeou pela tela, a squad passou a ter dono humano e este bloco não encosta.
update public.squads set
  nome = $sq$Hunters$sq$,
  slogan = $sq$Silent strategy, brutal execution.$sq$,
  cor = $sq$#2E7D32$sq$,
  missao = $sq$Criamos experiências que encantam e geram resultados, com excelência nos detalhes, criatividade e compromisso com a entrega, porque cada detalhe importa para fortalecer o impacto da marca.$sq$,
  valores = $sq$Excelência nos detalhes · cada detalhe fortalece a marca
Criatividade · ideias que encantam e geram resultado
Compromisso com a entrega · da estratégia à execução
Foco no alvo · estratégia silenciosa, execução implacável$sq$,
  postura = $sq$Na estratégia e na criação, o nosso time é execução
Cuidado com cada detalhe, porque tudo comunica a marca
Entrega no prazo, com qualidade e consistência$sq$,
  dna = $sq$Silent strategy, brutal execution. Estratégia silenciosa, execução implacável. Na estratégia e na criação, o nosso time é execução.$sq$,
  grito = $sq$Olho no alvo, sangue quente, Hunters sempre à frente!$sq$,
  lider = $sq$Ana Beatriz Lencastre Fernandes$sq$,
  vice = null,
  bandeira_path = $sq$squads/hunters-bandeira.jpg$sq$
 where setor = $sq$Marketing$sq$ and nome = $sq$Impacto$sq$;

insert into public.squads (setor, nome, slogan, cor, missao, valores, postura, dna, grito, lider, vice, bandeira_path, ordem)
select $sq$Marketing$sq$, $sq$Hunters$sq$, $sq$Silent strategy, brutal execution.$sq$, $sq$#2E7D32$sq$, $sq$Criamos experiências que encantam e geram resultados, com excelência nos detalhes, criatividade e compromisso com a entrega, porque cada detalhe importa para fortalecer o impacto da marca.$sq$, $sq$Excelência nos detalhes · cada detalhe fortalece a marca
Criatividade · ideias que encantam e geram resultado
Compromisso com a entrega · da estratégia à execução
Foco no alvo · estratégia silenciosa, execução implacável$sq$,
       $sq$Na estratégia e na criação, o nosso time é execução
Cuidado com cada detalhe, porque tudo comunica a marca
Entrega no prazo, com qualidade e consistência$sq$, $sq$Silent strategy, brutal execution. Estratégia silenciosa, execução implacável. Na estratégia e na criação, o nosso time é execução.$sq$, $sq$Olho no alvo, sangue quente, Hunters sempre à frente!$sq$, $sq$Ana Beatriz Lencastre Fernandes$sq$, null, $sq$squads/hunters-bandeira.jpg$sq$, 1
 where not exists (select 1 from public.squads where setor = $sq$Marketing$sq$);

insert into public.squads (setor, nome, slogan, cor, missao, valores, postura, dna, grito, lider, vice, bandeira_path, ordem)
select $sq$RH$sq$, $sq$Gigantes$sq$, $sq$Gente em foco. Resultados em movimento.$sq$, $sq$#26356E$sq$, $sq$Atrair, desenvolver, engajar e cuidar das pessoas, fortalecendo uma cultura de alta performance, colaboração e crescimento.$sq$, $sq$As pessoas são o nosso ponto de partida e de chegada
Empatia que acolhe, respeito que fortalece
Protagonismo para fazer acontecer e inspirar mudanças
Confiança construída com ética, transparência e coerência
Aprender, evoluir e desenvolver pessoas todos os dias
Colaboração que conecta talentos e multiplica resultados
Agilidade para agir, responsabilidade para entregar
Cuidar da cultura é cuidar das pessoas$sq$,
       $sq$Escutamos antes de agir
Atuamos como parceiros do negócio
Somos acessíveis, acolhedores e imparciais
Transformamos desafios em oportunidades
Inspiramos evolução por meio do exemplo$sq$, $sq$Somos a força silenciosa que impulsiona pessoas e resultados. Assim como o elefante, caminhamos juntos, valorizamos cada integrante do time, preservamos a nossa cultura e abrimos caminhos para que todos cresçam. Empresas fortes são construídas por pessoas valorizadas.$sq$, $sq$Gente em foco, resultado em movimento, o RH faz acontecer!$sq$, $sq$Dulce Ribeiro Leite Martins$sq$, $sq$Victoria Rodrigues de Menezes$sq$, $sq$squads/gigantes-bandeira.jpg$sq$, 2
 where not exists (select 1 from public.squads where setor = $sq$RH$sq$);

insert into public.squads (setor, nome, slogan, cor, missao, valores, postura, dna, grito, lider, vice, bandeira_path, ordem)
select $sq$TI$sq$, $sq$Corvos$sq$, $sq$Ninguém nos vê quando tudo funciona, todos chamam quando para.$sq$, $sq$#3A3F4A$sq$, $sq$Prover soluções tecnológicas que permitam a BRL Educação entregar mais valor para seus alunos e clientes com menos fricção operacional.$sq$, $sq$Confiabilidade acima de velocidade · o que entregamos tem que funcionar, rápido e quebrado não serve
Dono do problema · se chegou até nós, é nosso até resolver
Clareza é respeito · falamos direto e documentamos sempre
Construímos para durar · fazemos certo ou refatoramos até ficar
Aprendemos em público · compartilhamos o que quebrou e por quê
Segurança para discordar · a melhor ideia vence, não a mais antiga ou a mais alta
Menos heróis, mais sistema · processos que funcionam sem depender de ninguém ser excepcional$sq$,
       $sq$Entregamos o que prometemos ou avisamos antes de atrasar
Perguntamos o porquê antes de sair fazendo
Discordamos na sala, alinhamos na entrega
Não existe "não é minha área", existe "vou descobrir quem resolve"
Honestidade e respaldo da minha entrega$sq$, $sq$Curiosos por natureza. Criteriosos por princípio. Somos o time que ninguém vê quando tudo funciona e todo mundo chama quando para.$sq$, $sq$Deploy feito, café na mão, que venha o próximo.$sq$, $sq$Matheus Machado da Silva Mota$sq$, null, $sq$squads/corvos-bandeira.jpg$sq$, 3
 where not exists (select 1 from public.squads where setor = $sq$TI$sq$);

insert into public.squads (setor, nome, slogan, cor, missao, valores, postura, dna, grito, lider, vice, bandeira_path, ordem)
select $sq$Consultoria$sq$, $sq$Leões$sq$, $sq$Estratégia de quem domina. Execução de quem entrega.$sq$, $sq$#B8860B$sq$, $sq$Conduzir clientes pequenos, médios e grandes para resultados reais em Marketing, Comercial, Finanças, Planejamento Estratégico e Gestão de Pessoas, entregando consultoria com estratégia, presença e consistência. Porque Leão não caça duas vezes a mesma presa: na primeira, já acerta.$sq$, $sq$Liderança · assume a frente em cada projeto, com dono visível e decisão clara
Excelência · o problema do cliente também é nosso, Leão não abandona território, ele resolve
Responsabilidade · resultado do cliente é compromisso do Leão, não promessa vazia
Alcateia · Marketing, Comercial, Finanças, Pessoas e Planejamento caçam juntos pelo mesmo objetivo
Visão de território · Leão entende o negócio do cliente antes de propor qualquer solução$sq$,
       $sq$Entra em toda reunião com diagnóstico feito e dados na mão
Fala com autoridade técnica, escuta o cliente com atenção total
Não terceiriza o problema do cliente, assume, analisa e resolve
Trata cada cliente, pequeno, médio ou grande, com o mesmo padrão de excelência
Representa o Time Leões com profissionalismo dentro e fora da consultoria$sq$, $sq$Leão não espera a savana ficar fácil, ele domina o território.
Não terceiriza a caça, lidera com estratégia e dados.
Não espera o cliente pedir, antecipa a solução.
Não aceita entrega mediana, porque leão faz acontecer para valer.
Aqui a cultura é simples: diagnostica, entrega resultado e eleva o cliente.$sq$, $sq$Líder: Leões, o que a gente entrega?
Time: RESULTADO!
Líder: Com o quê?
Time: ESTRATÉGIA, DADOS E EXECUÇÃO!
Líder: E quando o cliente chama?
Time: LEÃO JÁ CHEGOU COM A SOLUÇÃO!
Todos: UMA EQUIPE! UMA MISSÃO! UM RUGIDO DE LEÕES!$sq$, $sq$Márcia Rejane da Silva Barreira$sq$, null, $sq$squads/leoes-bandeira.jpg$sq$, 4
 where not exists (select 1 from public.squads where setor = $sq$Consultoria$sq$);

-- ============================================================================
-- FIM 0040.
-- ============================================================================
