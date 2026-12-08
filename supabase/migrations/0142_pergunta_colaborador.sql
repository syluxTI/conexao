-- 0142 — Tipo de pergunta "Colaboradores"
--
-- A resposta é a ESCOLHA DE UM COLABORADOR ativo ("quem mais te ajudou este
-- mês?"). Ela vai em `pesquisa_resposta_itens.valor_opcao`, como as escolhas
-- únicas — mas guardando o ID do perfil, e não um texto: nome repetido não se
-- confunde e trocar de setor não quebra a apuração. Quem traduz o ID em
-- "Nome · Setor" é o servidor, nos resultados.
--
-- A pergunta não tem `opcoes`: a lista é a dos colaboradores ativos no momento
-- da resposta, servida por `GET /api/pesquisas/:id/colaboradores`.
--
-- Idempotente: pode rodar de novo, inclusive colado no SQL Editor.

alter table public.pesquisa_perguntas
  drop constraint if exists pesquisa_perguntas_tipo_check;
alter table public.pesquisa_perguntas
  add constraint pesquisa_perguntas_tipo_check
  check (tipo in ('texto', 'numero', 'resposta_curta', 'resposta_longa', 'multipla_escolha',
                  'selecao', 'escala', 'lista_opcao', 'data', 'selecao_multipla', 'colaborador'));
