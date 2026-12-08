-- ============================================================================
-- 0039_a360_lideranca_textos.sql — os dois campos abertos da avaliação de
-- liderança na 360.
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- Contexto:
--   O protótipo pede DUAS caixas de texto por líder avaliado —
--   "O que a liderança deve manter" e "O que a liderança pode melhorar" — e a
--   0033 criou `a360_lideres` com um `comentario` só, que a tela nem exibia.
--
--   As duas perguntas não são a mesma coisa dita de outro jeito. Uma pede
--   reforço e a outra pede mudança; num campo único, quem responde escolhe uma
--   das duas e a outra se perde. É o mesmo motivo pelo qual o bloco de
--   autoavaliação já tem "pontos fortes" e "o que quero desenvolver" separados.
--
-- `comentario` FICA ONDE ESTÁ. Não custa nada mantê-la e evita apagar texto que
-- alguém porventura já tenha escrito. Nenhuma resposta 360 foi gravada até
-- aqui, então esta migration não migra dado nenhum — só abre espaço.
-- ============================================================================

alter table public.a360_lideres
  add column if not exists manter   text,
  add column if not exists melhorar text;

comment on column public.a360_lideres.manter is
  'Resposta aberta: "O que a liderança deve manter". Confidencial como o resto do bloco — o líder avaliado nunca lê linha a linha.';

comment on column public.a360_lideres.melhorar is
  'Resposta aberta: "O que a liderança pode melhorar". Mesma confidencialidade.';

-- RLS inalterada: a 0033 já restringe `a360_lideres` a quem é dono da resposta
-- ou é RH/C-level, e continua SEM policy de escrita — só o backend grava.

-- ============================================================================
-- FIM 0039.
-- ============================================================================
