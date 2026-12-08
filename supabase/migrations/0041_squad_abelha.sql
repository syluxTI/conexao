-- ============================================================================
-- 0041_squad_abelha.sql — a squad Abelha (Customer Success).
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- Origem: `Squad_Abelha_Identidade (2).pptx`, 7 slides. O deck traz a
-- identidade inteira, mas NÃO diz o setor nem os nomes de líder e vice.
--   - Setor: Customer Success, confirmado com o RH. Era um dos dois setores
--     ainda sem squad, e o deck é todo sobre cuidar do cliente.
--   - Líder e vice ficam NULOS de propósito: o documento não traz nome nenhum,
--     e inventar quem lidera um time é o tipo de erro que ninguém corrige
--     depois porque parece dado do sistema. O RH preenche pela tela.
--
-- COMO OS SLIDES VIRARAM CAMPOS:
--   slogan   ← slide 7, a frase sob o nome ("Conectamos pessoas…")
--   missao   ← slide 5, "Nosso propósito"
--   valores  ← slide 4, "Nossa cultura": o rótulo de cada valor seguido da
--              PRIMEIRA FRASE da descrição. Os parágrafos completos do deck não
--              cabem num chip — e cortar na primeira frase mantém a palavra
--              deles, ao contrário de resumir. O texto integral segue no .pptx,
--              e o RH pode ampliar pela tela quando quiser.
--   postura  ← slide 6, o Manifesto, linha a linha e sem edição: cada frase de
--              lá já é uma postura ("Trabalhamos juntos.", "Agimos com
--              organização."). É o encaixe mais direto do deck inteiro.
--   dna      ← slides 2 e 3, a escolha do mascote e o "Por que a abelha?"
--   grito    ← slide 6, o fecho do manifesto
--
-- COR #C09040: amostrada da própria bandeira — é o dourado dominante do
-- logotipo, e não um palpite de paleta.
--
-- A BANDEIRA (`docs/squads/abelha-bandeira.jpg`) sobe pelo passo do deploy que
-- semeia `docs/squads/*.jpg` no bucket. ⚠️ Esse passo vem na PR das squads
-- reais (0040): se esta migration entrar ANTES dela, o card fica com o
-- gradiente da cor até aquele deploy rodar — nada quebra, só falta a imagem.
--
-- Idempotência: só insere se o setor ainda não tiver squad (`setor` é unique
-- desde a 0014). Nunca faz update — conteúdo editável pelo RH tem dono humano.
-- ============================================================================

insert into public.squads (setor, nome, slogan, cor, missao, valores, postura, dna, grito, bandeira_path, ordem)
select
  $ab$Customer Success$ab$,
  $ab$Abelha$ab$,
  $ab$Conectamos pessoas. Cultivamos relacionamentos. Geramos resultados.$ab$,
  $ab$#C09040$ab$,
  $ab$Assim como a abelha transforma o néctar em mel, acreditamos que pequenas ações diárias têm o poder de gerar grandes resultados. Nosso trabalho vai além de responder mensagens ou conduzir processos: nós cultivamos relacionamentos, fortalecemos negócios e ajudamos empresas a crescer.$ab$,
  $ab$Colaboração · Na colmeia ninguém trabalha sozinho
Organização · Uma colmeia funciona porque existe método
Protagonismo · Cada abelha entende sua responsabilidade
Agilidade · O cliente não pode esperar
Cuidado com cada cliente · Mais do que atender empresas, cuidamos de pessoas$ab$,
  $ab$Trabalhamos juntos
Compartilhamos conhecimento
Agimos com organização
Assumimos o protagonismo das nossas entregas
Respondemos com agilidade
Cuidamos de cada cliente como único$ab$,
  $ab$Na natureza, as abelhas são um dos maiores exemplos de organização, colaboração e eficiência. Cada uma conhece seu papel, trabalha em sintonia com as demais e entende que o sucesso da colmeia depende do esforço coletivo. Assim como elas polinizam flores e fazem a natureza prosperar, nossa missão é criar conexões, fortalecer relacionamentos e contribuir para o crescimento de cada cliente que passa pela nossa jornada.$ab$,
  $ab$Somos a Squad Abelha. Pequenos gestos. Grandes impactos.$ab$,
  $ab$squads/abelha-bandeira.jpg$ab$,
  5
 where not exists (select 1 from public.squads where setor = $ab$Customer Success$ab$);

-- ============================================================================
-- FIM 0041.
-- ============================================================================
