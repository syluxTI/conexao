-- 0149 — O pódio dos "Destaques do ano" passa a ser só do RH
--
-- A 0147 abriu `ranking_de_colaboradores()` para todo autenticado, e o Início
-- mostrava o pódio de votos para a empresa inteira. Agora a função só devolve
-- linhas quando quem chama é RH; para os demais papéis, vazio. A tela também
-- deixou de montar o painel fora do RH — mas a trava que vale é esta, porque a
-- função é `security definer` e qualquer um logado pode chamá-la direto.
--
-- Mesmo corpo da 0147, com o filtro de papel. Idempotente.

create or replace function public.ranking_de_colaboradores()
returns table (
  pesquisa_id    uuid,
  pesquisa_nome  text,
  pergunta_id    uuid,
  pergunta_texto text,
  ordem          int,
  user_id        uuid,
  nome           text,
  setor          text,
  votos          bigint,
  tem_foto       boolean
)
language sql
security definer
set search_path = public
stable
as $$
  with votos_validos as materialized (
    select i.pergunta_id as pergunta_id,
           i.valor_opcao as votado_texto
    from public.pesquisa_resposta_itens i
    join public.pesquisa_respostas r on r.id = i.resposta_id
    join public.pesquisa_perguntas q on q.id = i.pergunta_id
    where q.tipo = 'colaborador'
      and i.valor_opcao ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  )
  select
    s.id,
    s.nome,
    q.id,
    q.texto,
    q.ordem,
    p.id,
    p.nome,
    p.setor,
    count(*)::bigint,
    (f.foto_path is not null)
  from public.pesquisa_perguntas q
  join public.pesquisas s on s.id = q.pesquisa_id
  join votos_validos v on v.pergunta_id = q.id
  join public.profiles p on p.id = v.votado_texto::uuid
  left join public.fichas f on f.user_id = p.id
  where q.tipo = 'colaborador'
    -- 0149: o pódio é só do RH. Para qualquer outro papel a função devolve
    -- vazio (e o Início não mostra o painel).
    and public.current_papel() = 'rh'
    and not exists (
      select 1 from public.desligamentos d where d.user_id = p.id
    )
  group by s.id, s.nome, s.created_at, q.id, q.texto, q.ordem, p.id, p.nome, p.setor, f.foto_path
  order by s.created_at desc, q.ordem, count(*) desc, p.nome
$$;
