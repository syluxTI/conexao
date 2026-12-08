-- ============================================================================
-- 0090_testes_lancados_pelo_rh.sql — o RH anexa o resultado de um teste
-- comportamental feito fora do portal (IBC, DISC ou MBTI).
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- ANTES: `teste_resultados` (0017) só tinha o teste AUTORRESPONDIDO — a pessoa
-- respondia no portal e o resultado era dela.
--
-- AGORA o RH também lança: escolhe o colaborador, sobe o relatório (PDF ou
-- imagem) e digita os números. O resultado vai para a MESMA linha
-- (user_id, teste) — o compilado lê um lugar só —, e estas colunas dizem de
-- onde ele veio:
--   origem      → 'autorrespondido' (o de sempre) ou 'rh';
--   lancado_por → quem do RH lançou; NULL no autorrespondido;
--   anexo_path  → key do relatório no bucket privado `documentos-pessoais`,
--                 em <user_id>/testes/<teste>-<uuid>-<nome>. NUNCA é URL: o
--                 acesso sai do backend, que confere quem pode ler e devolve
--                 signed URL de 5 minutos (dono, RH/C-Level, líder direto);
--   anexo_nome  → o nome do arquivo como o RH enviou, para a tela exibir.
--
-- Refazer o teste no portal SOBRESCREVE o lançado (como sempre sobrescreveu o
-- anterior): a linha volta a 'autorrespondido' e o backend apaga o arquivo.
--
-- DADO EXISTENTE: toda linha antiga ganha origem 'autorrespondido', que é o
-- que ela é. Nada mais muda.
--
-- RLS NÃO MUDA, de propósito. A decisão de 28/09/2026 é que o compilado e os
-- gráficos fiquem visíveis para TODOS os colaboradores — mas essa leitura sai
-- do backend (GET /api/testes/compilado), que devolve só nome, setor e o
-- resultado. Abrir esta tabela no RLS entregaria também `respostas` (as
-- respostas brutas do questionário) e `anexo_path`, que ninguém pediu para
-- abrir. A leitura direta segue dono / gestor / RH-C-Level, como na 0017.
--
-- Escrita só pelo backend (service_role): sem policy de insert/update/delete.
--
-- ORDEM DE DEPLOY: o job de funções depende deste (deploy-supabase.yml). Banco
-- novo + função velha: as colunas ficam no default e nada muda.
-- ============================================================================

alter table public.teste_resultados
  add column if not exists origem text not null default 'autorrespondido';

-- `add column if not exists` não aceita check inline de forma idempotente:
-- a constraint vai à parte, recriada a cada execução.
alter table public.teste_resultados
  drop constraint if exists teste_resultados_origem_check;

alter table public.teste_resultados
  add constraint teste_resultados_origem_check
  check (origem in ('autorrespondido', 'rh'));

alter table public.teste_resultados
  add column if not exists lancado_por uuid references auth.users (id);

alter table public.teste_resultados
  add column if not exists anexo_path text;

alter table public.teste_resultados
  add column if not exists anexo_nome text;

comment on column public.teste_resultados.origem is
  'De onde veio o resultado: autorrespondido (a pessoa respondeu no portal) ou rh (o RH anexou o relatório de um teste feito fora e digitou os números).';

comment on column public.teste_resultados.lancado_por is
  'Quem do RH lançou o resultado. NULL no autorrespondido.';

comment on column public.teste_resultados.anexo_path is
  'Key do relatório no bucket privado documentos-pessoais (<user_id>/testes/...). NUNCA é URL: o backend confere quem pode ler e devolve signed URL de 5 minutos.';

comment on column public.teste_resultados.anexo_nome is
  'Nome do arquivo como o RH o enviou, para a tela exibir. A key no Storage é sanitizada e não serve para isso.';

-- ============================================================================
-- FIM 0090.
-- ============================================================================
