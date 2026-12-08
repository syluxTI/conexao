-- ============================================================================
-- 0043_agenda_eventos.sql — o calendário do mapa do time vira dado editável.
-- Cole este arquivo inteiro no Supabase → SQL Editor → New query → Run.
-- Idempotente (pode rodar de novo).
--
-- O QUE MUDA:
--   Os eventos do mapa (eventos de submarca, feriados e RH Days) viviam numa
--   constante do frontend, `folgas/agenda.ts`. Mudar um evento exigia PR e
--   deploy — e havia um prazo de validade embutido: as funções de consulta
--   devolvem vazio fora de 2026 (`ANO_AGENDA`), então em janeiro de 2027 o
--   calendário esvaziaria sozinho, sem ninguém ser avisado.
--
--   Agora é tabela: o RH adiciona e remove pela tela, e a data é `date` de
--   verdade — sem ano fixo, sem prazo de validade.
--
-- QUEM PODE O QUÊ:
--   LER: qualquer pessoa autenticada. É o calendário institucional, o mesmo
--   que já aparecia para todo mundo no mapa do time.
--
--   ESCREVER: ninguém, por policy. INSERT/UPDATE/DELETE ficam SEM policy, então
--   a anon key não escreve nem com o token de um RH. A escrita passa pelo
--   backend, que usa service_role depois de conferir `requireRole('rh')` — a
--   mesma forma das outras tabelas administrativas do projeto.
--
--   Isso é de propósito: o papel do usuário vive em `profiles`, e uma policy que
--   precise consultá-lo dispara a RLS de `profiles` (ver o comentário da 0001).
--   Deixar a autorização na rota mantém a regra num lugar só e legível.
-- ============================================================================

create table if not exists public.agenda_eventos (
  id         uuid primary key default gen_random_uuid(),
  -- Data cheia, e não (mês, dia): é o que tira o ano fixo do caminho.
  data       date not null,
  tipo       text not null check (tipo in ('marca', 'contexto', 'rh_day')),
  titulo     text not null,
  -- Cor do chip no calendário, em hex. Escolhida pelo RH na paleta do Branding
  -- Kit — antes ela era derivada da submarca, o que amarrava a aparência a um
  -- campo que a tela nem mostrava.
  cor        text not null default '#26356E',
  -- Emoji do chip. Vem da lista fixa do original; texto livre no banco porque
  -- validar emoji em SQL é briga perdida (a lista é conferida na rota).
  emoji      text not null default '✦',
  -- `on delete set null`: o evento sobrevive à saída de quem o criou. Sem isso
  -- a FK impede apagar a conta de quem já lançou um evento — e o desligamento
  -- de um RH falharia com erro de constraint, num lugar sem relação nenhuma
  -- com o calendário. Quem criou é rastro de auditoria, não dono do dado.
  criado_por uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

comment on table public.agenda_eventos is
  'Calendário institucional do mapa do time: eventos de submarca, datas de contexto (feriados, eleições) e RH Days. Leitura para todo autenticado; escrita só pelo backend com service_role, após requireRole(rh).';

-- O calendário é sempre consultado por intervalo de mês.
create index if not exists agenda_eventos_data_idx on public.agenda_eventos (data);

alter table public.agenda_eventos enable row level security;

drop policy if exists agenda_eventos_select on public.agenda_eventos;
create policy agenda_eventos_select
  on public.agenda_eventos for select to authenticated
  using (true);

-- INSERT/UPDATE/DELETE sem policy => negados para a anon key, de qualquer papel.

-- ── Semente: a agenda que estava em `folgas/agenda.ts` ─────────────────────
--
-- Só semeia se a tabela estiver VAZIA. Sem isso, rodar de novo depois de o RH
-- ter apagado um evento o traria de volta — a migration desfaria, em silêncio,
-- uma decisão que alguém tomou pela tela.
insert into public.agenda_eventos (data, tipo, titulo, cor, emoji)
select * from (values
  (date '2026-07-03', 'marca', 'Festa Junina', '#C0392B', '✦'),
  (date '2026-07-10', 'marca', 'Turbo', '#E67E22', '✦'),
  (date '2026-07-11', 'marca', 'Turbo', '#E67E22', '✦'),
  (date '2026-07-12', 'marca', 'Turbo', '#E67E22', '✦'),
  (date '2026-07-14', 'marca', 'Jogo com Comunidade', '#C0392B', '✦'),
  (date '2026-07-17', 'marca', '2º Encontro', '#C0392B', '✦'),
  (date '2026-07-18', 'marca', '2º Encontro', '#C0392B', '✦'),
  (date '2026-07-20', 'marca', 'BRL Show', '#C79A2E', '✦'),
  (date '2026-07-21', 'marca', 'Iron Times', '#C0392B', '✦'),
  (date '2026-07-24', 'marca', 'Turbo', '#E67E22', '✦'),
  (date '2026-07-25', 'marca', 'Turbo', '#E67E22', '✦'),
  (date '2026-07-26', 'marca', 'Turbo', '#E67E22', '✦'),
  (date '2026-07-29', 'marca', 'Match · 2º Encontro', '#8E44AD', '✦'),
  (date '2026-08-14', 'marca', 'Salus', '#2f8f57', '✦'),
  (date '2026-08-15', 'marca', 'Salus', '#2f8f57', '✦'),
  (date '2026-08-16', 'marca', 'Salus', '#2f8f57', '✦'),
  (date '2026-08-18', 'marca', 'BRL Show', '#C79A2E', '✦'),
  (date '2026-08-19', 'marca', 'Iron Times', '#C0392B', '✦'),
  (date '2026-08-25', 'marca', 'Match · 3º Encontro', '#8E44AD', '✦'),
  (date '2026-08-28', 'marca', 'Salus', '#2f8f57', '✦'),
  (date '2026-08-29', 'marca', 'Salus', '#2f8f57', '✦'),
  (date '2026-08-30', 'marca', 'Salus', '#2f8f57', '✦'),
  (date '2026-09-11', 'marca', 'Focus', '#314898', '✦'),
  (date '2026-09-12', 'marca', 'Focus', '#314898', '✦'),
  (date '2026-09-13', 'marca', 'Focus', '#314898', '✦'),
  (date '2026-09-16', 'marca', 'BRL Ladies', '#D6336C', '✦'),
  (date '2026-09-22', 'marca', 'Iron Times', '#C0392B', '✦'),
  (date '2026-09-23', 'marca', 'BRL Show', '#C79A2E', '✦'),
  (date '2026-09-25', 'marca', 'Turbo', '#E67E22', '✦'),
  (date '2026-09-26', 'marca', 'Turbo', '#E67E22', '✦'),
  (date '2026-09-27', 'marca', 'Turbo', '#E67E22', '✦'),
  (date '2026-09-29', 'marca', 'Match · 4º Encontro', '#8E44AD', '✦'),
  (date '2026-10-07', 'marca', 'BRL Show', '#C79A2E', '✦'),
  (date '2026-10-09', 'marca', 'BRL Kids', '#2E86DE', '✦'),
  (date '2026-10-16', 'marca', 'Salus', '#2f8f57', '✦'),
  (date '2026-10-17', 'marca', 'Salus', '#2f8f57', '✦'),
  (date '2026-10-18', 'marca', 'Salus', '#2f8f57', '✦'),
  (date '2026-10-20', 'marca', 'Iron Times', '#C0392B', '✦'),
  (date '2026-10-22', 'marca', 'Salus', '#2f8f57', '✦'),
  (date '2026-10-23', 'marca', 'Salus', '#2f8f57', '✦'),
  (date '2026-10-24', 'marca', 'Salus', '#2f8f57', '✦'),
  (date '2026-10-25', 'marca', 'Iron Trip · Itália', '#C0392B', '✦'),
  (date '2026-10-26', 'marca', 'Iron Trip · Itália', '#C0392B', '✦'),
  (date '2026-10-27', 'marca', 'Iron Trip · Itália', '#C0392B', '✦'),
  (date '2026-10-27', 'marca', 'Match · 5º Encontro', '#8E44AD', '✦'),
  (date '2026-10-28', 'marca', 'Iron Trip · Itália', '#C0392B', '✦'),
  (date '2026-10-29', 'marca', 'Iron Trip · Itália', '#C0392B', '✦'),
  (date '2026-10-30', 'marca', 'Iron Trip · Itália', '#C0392B', '✦'),
  (date '2026-10-31', 'marca', 'Iron Trip · Itália', '#C0392B', '✦'),
  (date '2026-11-01', 'marca', 'Iron Trip · Itália', '#C0392B', '✦'),
  (date '2026-11-06', 'marca', 'Salus', '#2f8f57', '✦'),
  (date '2026-11-07', 'marca', 'Salus', '#2f8f57', '✦'),
  (date '2026-11-08', 'marca', 'Salus', '#2f8f57', '✦'),
  (date '2026-11-13', 'marca', '3º Encontro', '#C0392B', '✦'),
  (date '2026-11-14', 'marca', '3º Encontro', '#C0392B', '✦'),
  (date '2026-11-17', 'marca', 'Iron Times', '#C0392B', '✦'),
  (date '2026-11-18', 'marca', 'BRL Show', '#C79A2E', '✦'),
  (date '2026-11-24', 'marca', 'Match · 6º Encontro', '#8E44AD', '✦'),
  (date '2026-11-27', 'marca', 'Experience', '#16A085', '✦'),
  (date '2026-11-28', 'marca', 'Experience', '#16A085', '✦'),
  (date '2026-12-15', 'marca', 'Iron Times', '#C0392B', '✦'),
  (date '2026-12-16', 'marca', 'Match · 7ª Turma', '#8E44AD', '✦'),
  (date '2026-12-18', 'marca', 'Focus', '#314898', '✦'),
  (date '2026-12-19', 'marca', 'Focus', '#314898', '✦'),
  (date '2026-12-20', 'marca', 'Focus', '#314898', '✦'),
  (date '2026-12-22', 'marca', 'BRL Show', '#C79A2E', '✦'),
  (date '2026-07-19', 'contexto', 'Final da Copa do Mundo', '#5B5F6B', '📍'),
  (date '2026-08-09', 'contexto', 'Dia dos Pais', '#5B5F6B', '📍'),
  (date '2026-08-16', 'contexto', 'Início da propaganda eleitoral', '#5B5F6B', '📍'),
  (date '2026-09-07', 'contexto', 'Independência (feriado)', '#5B5F6B', '📍'),
  (date '2026-09-15', 'contexto', 'Dia do Cliente', '#5B5F6B', '📍'),
  (date '2026-10-04', 'contexto', 'Eleições · 1º turno', '#5B5F6B', '📍'),
  (date '2026-10-12', 'contexto', 'N. Sra. Aparecida / Dia das Crianças', '#5B5F6B', '📍'),
  (date '2026-10-15', 'contexto', 'Dia dos Professores', '#5B5F6B', '📍'),
  (date '2026-10-25', 'contexto', 'Eleições · 2º turno', '#5B5F6B', '📍'),
  (date '2026-11-02', 'contexto', 'Finados (feriado)', '#5B5F6B', '📍'),
  (date '2026-11-15', 'contexto', 'Proclamação da República', '#5B5F6B', '📍'),
  (date '2026-11-20', 'contexto', 'Consciência Negra', '#5B5F6B', '📍'),
  (date '2026-11-27', 'contexto', 'Black Friday', '#5B5F6B', '📍'),
  (date '2026-11-30', 'contexto', 'Cyber Monday', '#5B5F6B', '📍'),
  (date '2026-12-25', 'contexto', 'Natal (feriado)', '#5B5F6B', '📍'),
  (date '2026-12-31', 'contexto', 'Réveillon', '#5B5F6B', '📍'),
  (date '2026-08-03', 'rh_day', 'RH Day', '#E6B800', '🎉'),
  (date '2026-09-01', 'rh_day', 'RH Day', '#E6B800', '🎉'),
  (date '2026-10-01', 'rh_day', 'RH Day', '#E6B800', '🎉'),
  (date '2026-11-03', 'rh_day', 'RH Day', '#E6B800', '🎉'),
  (date '2026-12-11', 'rh_day', 'RH Day', '#E6B800', '🎉')
) as v(data, tipo, titulo, cor, emoji)
where not exists (select 1 from public.agenda_eventos);

-- ============================================================================
-- FIM 0043.
-- ============================================================================
