alter table public.job_descriptions
  add column if not exists anuncio text;

comment on column public.job_descriptions.anuncio is
  'Texto do anúncio de vaga escrito à mão pelo RH. NULO (ou vazio) = o anúncio é GERADO do Job Description, que é o comportamento padrão (ver frontend/src/modules/vagas/anuncio.ts); PREENCHIDO = é este texto que a tela mostra e copia, ignorando o gerado. Limpar a coluna volta ao texto padrão — é o que faz o botão "Voltar ao texto padrão", e é por isso que não existe uma coluna de flag ao lado. Leitura pela policy job_descriptions_select (0021), restrita a RH e CFO; escrita só pelo backend com service_role, atrás do requireRole(''rh'') do PUT /api/jd/:id.';
