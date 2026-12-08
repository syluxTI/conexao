-- ============================================================================
-- 0037_squads_conteudo.sql — a identidade das squads que o protótipo já tinha.
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- Contexto:
--   A tabela `squads` existe desde a 0014 e nasceu vazia. O protótipo lista
--   SETE squads (`SQUAD_LIST`: RH, Comercial, Financeiro, TI, Consultoria,
--   Customer Success e Marketing), mas só DUAS têm identidade escrita:
--
--     Comercial  → "Águias"  · slogan, missão, valores, postura, DNA, grito e
--                             líder, além de uma bandeira em imagem
--     Marketing  → "Impacto" · slogan, missão, valores, postura, DNA e grito
--
--   As outras cinco aparecem lá só como nome derivado do setor, com o rótulo
--   "squad a definir" e nenhum conteúdo. Elas NÃO entram aqui: inventar missão
--   e grito de guerra para cinco equipes seria pôr na boca delas palavra que
--   ninguém escreveu. Na nossa tela essas cinco continuam aparecendo como
--   setor sem squad, que é exatamente o que o original mostra.
--
-- A BANDEIRA das Águias não vem nesta migration. `bandeira_path` guarda a chave
-- de um objeto no bucket `documentos`, e SQL não sobe arquivo para o Storage. A
-- imagem está versionada em `docs/squads/aguias-bandeira.jpg` — o RH a anexa
-- pela própria tela (Cultura → Squads → editar → Anexar imagem), que é o
-- caminho que já valida tipo, tamanho e permissão.
--
-- Idempotência: cada squad só entra se ainda não houver squad para o setor
-- (`setor` é unique na 0014). Este arquivo NUNCA faz update — é conteúdo que o
-- RH edita pela tela, e reescrevê-lo a cada deploy apagaria ajuste feito à mão.
-- ============================================================================

insert into public.squads (setor, nome, slogan, cor, missao, valores, postura, dna, grito, lider, vice, ordem)
select $sq$Comercial$sq$, $sq$Águias$sq$, $sq$Águia não para até cravar o alvo$sq$, $sq$#A67C00$sq$, $sq$Conquistar cada cliente com excelência, fechar com convicção e superar metas com consistência, porque Águia não para até cravar o alvo.$sq$, $sq$Garra · dificuldade não paralisa, acelera
Excelência · entrega acima do esperado, sempre
Responsabilidade · meta é compromisso, não sugestão
União · um voa alto, todos voam mais alto
Fome · quem é Águia acorda com sede de resultado$sq$,
       $sq$Entra em toda reunião preparado e presente
Fala com confiança, escuta com atenção
Não terceiriza culpa, assume e resolve
Trata o cliente como prioridade, não como número
Representa o time dentro e fora do trabalho$sq$, $sq$Águia não segue o vento, ela usa o vento.
Não reclama da tempestade, voa acima dela.
Não espera oportunidade, ela cria.
Não aceita mediano, porque mediano não é Águia.
Aqui a cultura é simples: fecha, evolui e repete.$sq$, $sq$Líder: Time Águias, o que é que você faz?
Time: CAI DE CIMA, FECHA TUDO E NÃO OLHA PRA TRÁS!
Líder: Time Águias, qual é sua missão?
Time: BATER CADA META COM SANGUE E DETERMINAÇÃO!
Ritual: bater no peito 3x antes de gritar.$sq$, $sq$Matheus Santana Ramão Cavalcante$sq$, null, 0
 where not exists (select 1 from public.squads where setor = $sq$Comercial$sq$);

insert into public.squads (setor, nome, slogan, cor, missao, valores, postura, dna, grito, lider, vice, ordem)
select $sq$Marketing$sq$, $sq$Impacto$sq$, $sq$Criatividade que gera resultado$sq$, $sq$#E67E22$sq$, $sq$Gerar demanda e fortalecer a marca com criatividade, dados e consistência.$sq$, $sq$Inovação
Colaboração
Transparência
Excelência$sq$,
       $sq$Testar rápido
Medir tudo
Respeitar prazos
Compartilhar aprendizados$sq$, $sq$Resultado é consequência da união.$sq$, $sq$Impacto na veia, resultado na tela!$sq$, null, null, 1
 where not exists (select 1 from public.squads where setor = $sq$Marketing$sq$);

-- ============================================================================
-- FIM 0037.
-- ============================================================================
