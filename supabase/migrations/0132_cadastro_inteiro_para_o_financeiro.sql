-- ============================================================================
-- 0132_cadastro_inteiro_para_o_financeiro.sql — a função Financeiro passa a
-- ler o Cadastro INTEIRO, como o C-Level (06/11/2026).
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- O PEDIDO
--
--   A função `financeiro` deve ter acesso a TODAS as seções da aba Cadastro.
--   Até aqui ela via uma aba só ("Prestadores cadastrados") e três blocos da
--   ficha (identificação, contrato, dados bancários), pelas duas RPCs
--   recortadas da 0053 — `prestadores_do_financeiro()` e
--   `fichas_do_financeiro()`. A decisão de produto que motivou aquele recorte
--   foi revista: o Financeiro passa a enxergar o que o C-Level enxerga.
--
-- O QUE MUDA NO BANCO
--
--   As quatro policies de leitura que o Cadastro consulta e que ainda não
--   conheciam a função. Em cada uma a cláusula nova é UMA, e é soma: o que a
--   policy já concedia continua igual.
--
--     1) `fichas`           — a ficha completa (0004).
--     2) `desligamentos`    — a aba Desligados, o Turnover e a Saída (0004).
--     3) `minimo_garantido` — a aba Mínimo garantido (0004).
--     4) `job_descriptions` — as atribuições do cargo, que a aba Contrato cita
--                              na Cláusula Primeira (0021).
--
--   `profiles` (0078/0098), `ausencias` (0078), `saida_checklist` (0079) e
--   `equipamentos` (0109) já listavam a função: nada a fazer nelas.
--
-- O QUE NÃO MUDA, E POR QUÊ
--
--   · Nenhuma ESCRITA é concedida. Cadastrar, editar, desligar, gerar senha e
--     anexar continuam sendo do RH, pelo backend com service_role — as guardas
--     de rota ganham o Financeiro só nos três GETs da foto e dos anexos, no
--     mesmo PR.
--   · As duas RPCs da 0053 FICAM. O módulo Financeiro (folha, diárias, NFs)
--     monta o mapa de nomes com `prestadores_do_financeiro()`, e a prévia
--     "Ver como → Financeiro" do RH as executa. Removê-las quebraria telas que
--     este pedido não menciona. O Cadastro é que deixa de chamá-las.
--   · `solides_perfil` e `solides_competencias` ficam como estão. O relatório
--     comportamental aparece dentro da ficha, mas é RESULTADO DE TESTE, não
--     dado cadastral — e a arquitetura do portal diz que resultado de teste
--     não vira critério financeiro (docs/ARCHITECTURE.md). A tela esconde o
--     slot para esta visão.
--   · `current_funcao()` continua devolvendo NULL para desligado e para senha
--     provisória (0053): as quatro concessões herdam as duas recusas.
--
-- ⚠️ ORDEM DE DEPLOY. Esta migration precisa entrar ANTES do frontend: a tela
--   nova lê `fichas` e `desligamentos` direto, e sobre o banco antigo a policy
--   devolve zero linhas — a lista do Financeiro viria sem um nome sequer. O
--   deploy-supabase.yml ordena migrations→functions, mas o frontend sobe pela
--   integração git da Netlify, fora desse workflow. Se a Netlify chegar
--   primeiro, a tela fica vazia por alguns minutos e se recupera sozinha.
-- ============================================================================

-- 1) fichas: a ficha inteira --------------------------------------------------
-- A expressão vai COMPLETA, com o que a 0004 pôs nela. `drop` + `create` em
-- vez de `alter policy` para o arquivo ser a verdade inteira da policy.
drop policy if exists fichas_select on public.fichas;
create policy fichas_select
  on public.fichas for select to authenticated
  using (
    public.current_papel() in ('rh', 'cfo')
    or user_id = auth.uid()
    or public.current_funcao() = 'financeiro'
  );

-- 2) desligamentos: quem saiu, quando e por quê --------------------------------
drop policy if exists desligamentos_select on public.desligamentos;
create policy desligamentos_select
  on public.desligamentos for select to authenticated
  using (
    public.current_papel() in ('rh', 'cfo')
    or user_id = auth.uid()
    or public.current_funcao() = 'financeiro'
  );

-- 3) minimo_garantido: os acordos de mínimo ----------------------------------
drop policy if exists minimo_garantido_select on public.minimo_garantido;
create policy minimo_garantido_select
  on public.minimo_garantido for select to authenticated
  using (
    public.current_papel() in ('rh', 'cfo')
    or user_id = auth.uid()
    or public.current_funcao() = 'financeiro'
  );

-- 4) job_descriptions: as atribuições que o contrato cita --------------------
drop policy if exists job_descriptions_select on public.job_descriptions;
create policy job_descriptions_select
  on public.job_descriptions for select to authenticated
  using (
    public.current_papel() in ('rh', 'cfo')
    or public.current_funcao() = 'financeiro'
  );

-- 5) O comentário das RPCs deixa de dizer que são o caminho do Cadastro ------
comment on function public.fichas_do_financeiro() is
  'Ficha recortada (identificação, contrato e dados bancários) para a função "financeiro". Desde a 0132 o Cadastro não a usa mais — a função lê `fichas` inteira pela policy. Mantida para o módulo Financeiro e para quem ainda a chamar.';

comment on function public.prestadores_do_financeiro() is
  'Prestadores ATIVOS (id, nome, setor, cargo, data de contratação) para a função "financeiro" e para rh/cfo. É o mapa de nomes do módulo Financeiro. Desde a 0132 o Cadastro lê `profiles` direto e não a chama mais.';

-- ============================================================================
-- FIM 0132.
-- ============================================================================
