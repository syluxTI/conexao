drop policy if exists pesquisa_respostas_select on public.pesquisa_respostas;
create policy pesquisa_respostas_select
  on public.pesquisa_respostas for select to authenticated
  using (
    user_id = auth.uid()
    or public.current_papel() = 'rh'
  );

drop policy if exists pesquisa_resposta_itens_select on public.pesquisa_resposta_itens;
create policy pesquisa_resposta_itens_select
  on public.pesquisa_resposta_itens for select to authenticated
  using (
    exists (
      select 1 from public.pesquisa_respostas r
      where r.id = resposta_id
        and (
          r.user_id = auth.uid()
          or public.current_papel() = 'rh'
        )
    )
  );

drop policy if exists pesquisa_apuracao_select on public.pesquisa_apuracao;
create policy pesquisa_apuracao_select
  on public.pesquisa_apuracao for select to authenticated
  using ( public.current_papel() = 'rh' );

drop policy if exists pesquisa_apuracao_itens_select on public.pesquisa_apuracao_itens;
create policy pesquisa_apuracao_itens_select
  on public.pesquisa_apuracao_itens for select to authenticated
  using ( public.current_papel() = 'rh' );

drop policy if exists convites_saida_select on public.convites_saida;
create policy convites_saida_select
  on public.convites_saida for select to authenticated
  using ( public.current_papel() = 'rh' );
