import dotenv from 'dotenv'

/**
 * Carrega o arquivo de ambiente. Por padrão backend/.env (Supabase hospedado);
 * ENV_FILE aponta para outro arquivo — ex.: `npm run dev:local` usa
 * .env.supabase-local para falar com o stack do Supabase CLI rodando em Docker.
 */
dotenv.config({ path: process.env.ENV_FILE ?? '.env' })

/**
 * Validação fail-fast das variáveis de ambiente.
 * DEVE ser o primeiro import do src/index.ts — o servidor não sobe sem env completa.
 */
const REQUIRED = [
  'SUPABASE_URL',
  'SUPABASE_SERVICE_ROLE_KEY',
  // Chave PÚBLICA (a mesma do frontend). Serve para conferir a senha atual num
  // login descartável antes de trocá-la — ver conta.service.ts.
  'SUPABASE_ANON_KEY',
  'PORT',
  'CORS_ORIGIN',
] as const

type RequiredKey = (typeof REQUIRED)[number]

const missing = REQUIRED.filter((key) => {
  const value = process.env[key]
  return value === undefined || value.trim() === ''
})

if (missing.length > 0) {
  console.error(
    '\n[Conexão RH · backend] ERRO: variáveis de ambiente obrigatórias ausentes:\n' +
      missing.map((k) => `  - ${k}`).join('\n') +
      `\n\nArquivo de ambiente lido: backend/${process.env.ENV_FILE ?? '.env'}` +
      '\nCrie-o (copie de backend/.env.example) e preencha os valores.' +
      '\nA SUPABASE_SERVICE_ROLE_KEY está no painel Supabase → Settings → API (NUNCA a exponha ao frontend).\n',
  )
  process.exit(1)
}

const raw = process.env as Record<RequiredKey, string>

const port = Number(raw.PORT)
if (!Number.isInteger(port) || port <= 0 || port > 65535) {
  console.error(`[Conexão RH · backend] ERRO: PORT inválida ("${raw.PORT}") — use um inteiro entre 1 e 65535.`)
  process.exit(1)
}

/**
 * O E-MAIL TRANSACIONAL — opcional de propósito, e isto não é descuido.
 *
 * Nenhuma destas três entra em `REQUIRED`. O portal TEM de subir sem saber
 * mandar e-mail: o único envio que existe (o acesso da saída, 0123) é
 * best-effort, degrada para `skipped` e o RH cai no plano B de copiar link,
 * login e senha da tela — exatamente o que ele fazia antes. Pôr a chave do
 * Resend em `REQUIRED` transformaria "não configurei e-mail" em "o backend não
 * sobe", e derrubaria todos os outros 20 módulos por causa de um.
 */
const EMAIL_FROM_PADRAO = 'Conexão RH · BRL <noreply@mail.brleducacao.com.br>'

function opcional(chave: string): string {
  return process.env[chave]?.trim() ?? ''
}

/*
 * A raiz dos links que saem por e-mail. Sem APP_URL, vale a PRIMEIRA origem do
 * CORS_ORIGIN — as duas variáveis respondem à mesma pergunta ("por onde o
 * portal é acessado"), e a lista do CORS já é versionada e mantida (ver o passo
 * "Sincronizar CORS_ORIGIN" do deploy-supabase.yml). O literal no fim é a
 * última rede: um link para localhost na caixa de entrada de quem acabou de ser
 * desligado não abre nada.
 */
const appUrl = (
  opcional('APP_URL') ||
  raw.CORS_ORIGIN.split(',')[0]?.trim() ||
  'https://conexaorh.brleducacao.com.br'
).replace(/\/$/, '')

/** Objeto de ambiente tipado e validado. Único ponto de leitura de process.env. */
export const env = {
  SUPABASE_URL: raw.SUPABASE_URL,
  SUPABASE_SERVICE_ROLE_KEY: raw.SUPABASE_SERVICE_ROLE_KEY,
  SUPABASE_ANON_KEY: raw.SUPABASE_ANON_KEY,
  PORT: port,
  CORS_ORIGIN: raw.CORS_ORIGIN,
  /** Chave do Resend. Vazia = o portal não manda e-mail (envio `skipped`). */
  RESEND_API_KEY: opcional('RESEND_API_KEY'),
  EMAIL_FROM: opcional('EMAIL_FROM') || EMAIL_FROM_PADRAO,
  APP_URL: appUrl,
} as const

export type Env = typeof env
