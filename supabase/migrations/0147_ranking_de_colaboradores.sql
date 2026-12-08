create index if not exists pesquisa_resposta_itens_pergunta_idx
  on public.pesquisa_resposta_itens (pergunta_id);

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
    and not exists (
      select 1 from public.desligamentos d where d.user_id = p.id
    )
  group by s.id, s.nome, s.created_at, q.id, q.texto, q.ordem, p.id, p.nome, p.setor, f.foto_path
  order by s.created_at desc, q.ordem, count(*) desc, p.nome
$$;

comment on function public.ranking_de_colaboradores() is
  'Pódio do Início: para cada pergunta de tipo ''colaborador'' (0142), quem RECEBEU voto e quantos, para TODA a empresa. NUNCA sai quem votou: pesquisa_respostas.user_id não aparece em coluna nenhuma nem em group by que permita deduzi-lo — o voto é anônimo, e isso é requisito de arquitetura, não detalhe de implementação. Devolve nome e setor de quem foi votado e um booleano de foto — nunca o caminho da foto, que é assinado pelo backend, que confere o alvo. Quem tem linha em desligamentos fica fora, a mesma régua do mural_do_mes (0068), do organograma e do destaques_do_mes (0145). O voto é lido de valor_opcao, que é text livre: a CTE materializada filtra o formato UUID ANTES do cast, porque ::uuid em string inválida (pergunta que já foi de outro tipo, dado importado) derrubaria a função inteira e com ela o Início de todo mundo. Escopo deliberadamente mais amplo que as policies da 0137, que continuam restritas ao próprio respondente e ao RH: é esta função, e não um or novo nelas, que abre o agregado — alargar a policy abriria a LINHA inteira da resposta para qualquer select de qualquer tela.';

revoke execute on function public.ranking_de_colaboradores() from public, anon;
grant  execute on function public.ranking_de_colaboradores() to authenticated;
