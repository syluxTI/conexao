-- ============================================================================
-- 0087_a360_avaliacao_do_time.sql — tópico 5 da 360, "Avaliação do seu time".
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- O QUE MUDA:
--   `a360_respostas` ganha `equipe`: seis notas de 1 a 5 sobre trabalho em
--   equipe no setor de quem responde, na ordem de `A360_EQUIPE` no frontend.
--
-- POR QUE A COLUNA ACEITA NULL, SE O BLOCO É OBRIGATÓRIO:
--   Porque há respostas gravadas antes do bloco existir, inclusive no ciclo que
--   pode estar aberto agora. Um `not null` aqui faria esta migration falhar na
--   primeira delas. O obrigatório vale para toda resposta NOVA, e quem garante
--   é o backend (`enviarResposta`), que recusa corpo sem as seis notas. Quem já
--   respondeu pode reenviar enquanto o ciclo estiver aberto — o reenvio
--   substitui a resposta inteira, agora com o time.
--
--   O outro NULL possível é o da janela de deploy: a tela nova falando com a
--   função antiga, que ignora o campo. A função nova devolve `equipe: true`
--   no POST e a tela, sem ver isso, avisa que o time não foi gravado.
--
-- O CHECK usa `coalesce(array_length(...), 0)`, e não `array_length(...) = 6`
--   como os da 0033: `array_length` de um array vazio é NULL, e CHECK com NULL
--   passa. `'{}'` seria aceito como "respondeu o time" sem nenhuma nota.
--
-- RLS INALTERADA: a coluna herda as policies da 0033. Lê quem é RH/C-Level ou
--   dono da resposta; escreve só o service_role. O líder não lê nada daqui.
-- ============================================================================

alter table public.a360_respostas
  add column if not exists equipe smallint[];

alter table public.a360_respostas
  drop constraint if exists a360_respostas_equipe_check;

alter table public.a360_respostas
  add constraint a360_respostas_equipe_check
  check (
    equipe is null
    or (coalesce(array_length(equipe, 1), 0) = 6 and equipe <@ array[1,2,3,4,5]::smallint[])
  );

comment on column public.a360_respostas.equipe is
  'Tópico 5 da 360 — trabalho em equipe no setor de quem responde. 6 notas de 1 a 5, na ordem de A360_EQUIPE. NULL só em resposta gravada por servidor anterior ao bloco (0087) — a tela avisa quem precisa reenviar.';

-- ============================================================================
-- FIM 0087.
-- ============================================================================
