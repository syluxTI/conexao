/**
 * O ENVIO DE E-MAIL DO PORTAL — transporte, e só isso. (Cópia Deno.)
 *
 * Gêmeo de `backend/src/lib/email.ts`. A regra é a mesma e está documentada
 * lá; o que diverge aqui é só a LEITURA DO AMBIENTE — o `backend/` tem o
 * `config/env.ts` como único ponto de `process.env`, e no Edge Runtime a fonte
 * é `Deno.env.get`. Tudo o que depende de ambiente mora neste par de arquivos
 * justamente para que `saidaEmail.ts`, que monta a mensagem, possa ser idêntico
 * nas duas pontas.
 *
 * ⚠️ OS SEGREDOS SÃO DA FUNÇÃO, não do repositório:
 *   supabase secrets set RESEND_API_KEY=re_xxx --project-ref kjcxoyipmxcnigrduirc
 * Sem eles o envio devolve `skipped`/`no_resend_key` — a função sobe e o
 * desligamento funciona, só não manda e-mail. É de propósito: ver o cabeçalho
 * do gêmeo.
 */

const EMAIL_FROM =
  Deno.env.get('EMAIL_FROM')?.trim() ||
  'Conexão RH · BRL <noreply@mail.brleducacao.com.br>'

const RESEND_KEY = Deno.env.get('RESEND_API_KEY')?.trim() ?? ''

/** O endereço público do portal — ver o gêmeo para o porquê do fallback. */
export const URL_DO_PORTAL = (
  Deno.env.get('APP_URL')?.trim() ||
  Deno.env.get('CORS_ORIGIN')?.split(',')[0]?.trim() ||
  'https://conexaorh.brleducacao.com.br'
).replace(/\/$/, '')

export type StatusDoEnvio = 'sent' | 'skipped' | 'failed'

export interface ResultadoDoEnvio {
  status: StatusDoEnvio
  /** O motivo, quando não foi. `no_resend_key` no `skipped`. */
  error: string | null
}

/** Dá para mandar e-mail neste ambiente? A tela usa isto para avisar o RH. */
export function envioConfigurado(): boolean {
  return RESEND_KEY !== ''
}

export async function enviarEmail(
  para: string,
  assunto: string,
  html: string,
): Promise<ResultadoDoEnvio> {
  if (RESEND_KEY === '') return { status: 'skipped', error: 'no_resend_key' }

  try {
    const resp = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${RESEND_KEY}`,
      },
      body: JSON.stringify({ from: EMAIL_FROM, to: [para], subject: assunto, html }),
    })
    if (resp.ok) return { status: 'sent', error: null }
    return { status: 'failed', error: (await resp.text()).slice(0, 300) }
  } catch (e) {
    return { status: 'failed', error: e instanceof Error ? e.message : 'erro desconhecido' }
  }
}
