-- ============================================================================
-- 0026_fichas_pix_tipo.sql — Tipo da chave Pix + normalização de documentos.
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- Contexto:
--   A ficha (0004) tinha só `pix text` em texto livre. Não dava para saber se a
--   chave era CPF, CNPJ, telefone, e-mail ou aleatória, e por isso o formulário
--   do RH não conseguia mascarar nem validar nada — o mesmo valia para CPF,
--   CNPJ e CEP, gravados como o RH digitasse. `pix_tipo` passa a dirigir a
--   máscara do campo `pix` no frontend, e os documentos passam a ter formato
--   canônico.
--
-- CONTRATO DE ARMAZENAMENTO (frontend e backend seguem exatamente este):
--   pix_tipo NULL                    → chave LEGADA: `pix` fica como está
--   pix_tipo in (cpf,cnpj,telefone)  → `pix` guarda SÓ DÍGITOS ('12345678901')
--   pix_tipo in (email,aleatoria)    → `pix` guarda o texto como digitado
--   cpf / cnpj / cep                 → SÓ DÍGITOS (11 / 14 / 8)
--   celular / fixo                   → SÓ DÍGITOS (10 ou 11)
--   rg                               → dígitos + X final opcional (DV de SP)
--   tam_calca / num_calcado          → SÓ DÍGITOS (até 2)
--   tam_blusa                        → PP | P | M | G | GG | XG
--   banco                            → '<COMPE> - <Nome>' (ex.: '341 - Itaú Unibanco')
--                                      ou texto livre quando o RH escolhe "Outro…"
--
--   Os três últimos NÃO ganham check constraint: a coluna é `text` livre e há
--   dado legado que ainda não segue o formato. O formulário converge tudo no
--   próximo save, e o backend normaliza como defesa em profundidade.
--
-- NENHUMA linha existente tem `pix_tipo` inferido, de propósito: 11 dígitos são
-- ambíguos entre CPF e celular, e errar aqui corromperia dado de pagamento.
-- NULL faz o formulário exibir a chave legada em texto livre, sem máscara e sem
-- risco — o RH classifica quando reabrir a ficha.
--
-- RLS: `fichas` já tem policy de SELECT por linha (0004) e NENHUMA policy de
-- escrita (gravação é service_role, via backend). A coluna nova é coberta
-- automaticamente. Nada a mudar aqui.
--
-- ANTES DE RODAR, audite o que a normalização NÃO consegue converter (o
-- formulário grava NULL nesses campos no próximo save do RH):
--
--   select user_id, cpf, cnpj, cep, celular, fixo, tam_calca, num_calcado
--     from public.fichas
--    where (cpf         is not null and length(regexp_replace(cpf,     '\D','','g')) not in (0, 11))
--       or (cnpj        is not null and length(regexp_replace(cnpj,    '\D','','g')) not in (0, 14))
--       or (cep         is not null and length(regexp_replace(cep,     '\D','','g')) not in (0, 8))
--       or (celular     is not null and length(regexp_replace(celular, '\D','','g')) not in (0, 10, 11))
--       or (fixo        is not null and length(regexp_replace(fixo,    '\D','','g')) not in (0, 10, 11))
--       or (tam_calca   ~ '[^0-9]')
--       or (num_calcado ~ '[^0-9]');
-- ============================================================================

-- 1) Coluna do tipo da chave Pix ----------------------------------------------
alter table public.fichas
  add column if not exists pix_tipo text;

-- `add column if not exists` não aceita check inline de forma idempotente:
-- a constraint vai à parte, recriada a cada execução.
alter table public.fichas
  drop constraint if exists fichas_pix_tipo_check;

alter table public.fichas
  add constraint fichas_pix_tipo_check
  check (pix_tipo is null or pix_tipo in ('cpf', 'cnpj', 'telefone', 'email', 'aleatoria'));

comment on column public.fichas.pix_tipo is
  'Tipo da chave Pix (cpf|cnpj|telefone|email|aleatoria). NULL = chave legada em texto livre. Quando cpf/cnpj/telefone, a coluna `pix` guarda SÓ dígitos.';

comment on column public.fichas.pix is
  'Chave Pix. Formato conforme `pix_tipo`: só dígitos para cpf/cnpj/telefone; texto como digitado para email/aleatoria; texto livre quando pix_tipo é NULL.';

comment on column public.fichas.banco is
  'Banco no formato ''<COMPE> - <Nome>'' (ex.: ''341 - Itaú Unibanco'') ou texto livre quando o RH escolhe "Outro…" no formulário.';

-- 2) Normalização dos documentos já gravados ----------------------------------
-- Só toca em linhas JÁ COMPLETAS (11/14/8 dígitos). Valor atípico fica intacto
-- para o RH revisar — ver a query de auditoria no cabeçalho.
update public.fichas
   set cpf = regexp_replace(cpf, '\D', '', 'g')
 where cpf is not null
   and cpf <> regexp_replace(cpf, '\D', '', 'g')
   and length(regexp_replace(cpf, '\D', '', 'g')) = 11;

update public.fichas
   set cnpj = regexp_replace(cnpj, '\D', '', 'g')
 where cnpj is not null
   and cnpj <> regexp_replace(cnpj, '\D', '', 'g')
   and length(regexp_replace(cnpj, '\D', '', 'g')) = 14;

update public.fichas
   set cep = regexp_replace(cep, '\D', '', 'g')
 where cep is not null
   and cep <> regexp_replace(cep, '\D', '', 'g')
   and length(regexp_replace(cep, '\D', '', 'g')) = 8;

update public.fichas
   set celular = regexp_replace(celular, '\D', '', 'g')
 where celular is not null
   and celular <> regexp_replace(celular, '\D', '', 'g')
   and length(regexp_replace(celular, '\D', '', 'g')) in (10, 11);

update public.fichas
   set fixo = regexp_replace(fixo, '\D', '', 'g')
 where fixo is not null
   and fixo <> regexp_replace(fixo, '\D', '', 'g')
   and length(regexp_replace(fixo, '\D', '', 'g')) in (10, 11);

-- ============================================================================
-- FIM 0026.
-- ============================================================================
