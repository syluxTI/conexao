-- ============================================================================
-- limpar_backfill_cultura.sql — remove o conteúdo semeado/backfillado de
-- Onboarding e Squads, para recriar do zero pelo app.
-- Cole no Supabase → SQL Editor → Run (rode UMA vez).
--
-- Apaga TODAS as trilhas de onboarding (as seções caem em cascata) e TODAS as
-- squads. Como nada foi criado manualmente ainda, isto zera as duas áreas.
-- NÃO mexe nos documentos de cultura (as 5 abas nomeadas), no organograma,
-- nem em qualquer outra tabela.
-- ============================================================================

delete from public.onboarding_trilhas;   -- onboarding_secoes cai por ON DELETE CASCADE
delete from public.squads;                -- (bandeiras no Storage, se houver, podem ser removidas pelo RH)
