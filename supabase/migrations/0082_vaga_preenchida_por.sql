-- ============================================================================
-- 0082_vaga_preenchida_por.sql — quem preencheu a vaga, e o desfazer do clique.
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- O QUE FALTAVA:
--   Fechar uma vaga hoje grava DUAS coisas: `status = 'fechada'` e a data do
--   preenchimento (carimbada em `editarVaga`). Falta a única que a aba
--   "Fechadas" existe para responder: QUEM entrou na posição.
--
--   Sem o nome, a lista de fechadas é um histórico de datas — diz que nove
--   vagas foram preenchidas em 2026 e não diz por quem, e o RH volta ao
--   currículo, ao e-mail ou à memória para saber. A coluna `preenchido_por`
--   põe o nome ao lado da data, que é como a linha se lê inteira.
--
-- POR QUE TEXTO LIVRE, E NÃO FK PARA `profiles` NEM PARA `candidaturas`:
--   * `profiles` só existe depois da admissão, e a vaga fecha ANTES dela — na
--     aceitação da proposta. Uma FK obrigaria o RH a esperar o onboarding para
--     poder fechar a vaga, ou a fechar sem nome.
--   * `candidaturas` cobre só quem veio pelo link público. Indicação, headhunter
--     e movimentação interna não passam por lá, e são boa parte do que a BRL
--     preenche. A FK recusaria justamente esses.
--   É o mesmo raciocínio de `candidatos_entregues.cargo` (0063): o campo existe
--   para registrar um fato, não para amarrar duas tabelas.
--
--   A tela ajuda com SUGESTÕES (os candidatos daquela vaga e os entregues já
--   aprovados) sem transformar a sugestão em regra.
--
-- O DESFAZER:
--   "Preencher" é um botão de uma etapa só, e um clique errado tira a vaga da
--   lista de abertas sem volta pela interface — foi exatamente o que aconteceu
--   com duas vagas. A partir daqui o fechamento pede nome e data (modal), e a
--   reabertura LIMPA os dois no service: vaga aberta não tem quem a preencheu.
--
--   O check abaixo é o que impede a inconsistência de sobreviver a um bug de
--   tela: nome preenchido em vaga aberta é estado que não existe.
-- ============================================================================

-- 1) A coluna ------------------------------------------------------------------
alter table public.vagas
  add column if not exists preenchido_por text;

comment on column public.vagas.preenchido_por is
  'Nome de quem assumiu a posição. Texto livre: a vaga fecha na aceitação da proposta, antes de existir profile, e nem todo contratado veio por candidatura. Limpo na reabertura.';

-- 2) Nome só em vaga fechada ------------------------------------------------------
-- `add column if not exists` não aceita check inline de forma idempotente: a
-- constraint vai à parte, recriada a cada execução (padrão da 0061 e da 0053).
--
-- As linhas que já existem passam: as abertas têm NULL na coluna recém-criada,
-- e as fechadas têm NULL também — nenhuma nasce violando.
alter table public.vagas drop constraint if exists vagas_preenchido_por_so_na_fechada;
alter table public.vagas
  add constraint vagas_preenchido_por_so_na_fechada
  check (status = 'fechada' or preenchido_por is null);

-- 3) O que esta migration NÃO faz ---------------------------------------------------
-- * NÃO exige `preenchido_por` na vaga fechada. As vagas fechadas ANTES desta
--   migration não têm o nome em lugar nenhum do banco, e um `not null` as
--   deixaria impossíveis de editar — a tela mostra "—" nelas e o RH preenche
--   quando reabrir e fechar de novo, se quiser.
-- * NÃO cria policy de escrita: toda escrita segue pelo backend com
--   service_role, atrás de `requireRole('rh','cfo')`, como a 0010 deixou.
-- * NÃO mexe em `preenchimento`: a data continua como está, e quem a zera na
--   reabertura é o service (um check aqui reprovaria vaga legada reaberta).

-- ============================================================================
-- FIM 0082.
-- ============================================================================
