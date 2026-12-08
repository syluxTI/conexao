alter table public.solicitacoes_financeiras
  add column if not exists meia_diaria boolean not null default false;

comment on column public.solicitacoes_financeiras.meia_diaria is
  'Diária lançada PELA METADE (0134): o valor gravado é metade do que a tabela do §8 manda para o par (categoria, contexto) na data — inclusive no fim de semana, onde a metade incide sobre o valor já corrigido pela regra de dia útil. Só existe na diária. Quem determina o valor continua sendo o servidor, nunca o corpo da requisição. A coluna existe porque o valor é derivado e recalculado a cada edição: sem ela, a primeira correção devolveria a meia diária ao valor inteiro.';

alter table public.solicitacoes_financeiras
  drop constraint if exists solicitacoes_financeiras_meia_so_diaria;
alter table public.solicitacoes_financeiras
  add constraint solicitacoes_financeiras_meia_so_diaria
  check (not meia_diaria or tipo = 'diaria');
