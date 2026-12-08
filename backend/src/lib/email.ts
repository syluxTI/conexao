import { env } from '../config/env'

/**
 * O ENVIO DE E-MAIL DO PORTAL — transporte, e só isso.
 *
 * Copiado do padrão já estabelecido no BRL Labs (`supabase/functions/_shared/
 * welcome-email.ts` e `cs-send-client-invite/index.ts`): `fetch` cru na API do
 * Resend, sem SDK, sem dependência nova. Os dois projetos são Supabase
 * SEPARADOS (brllabs `blrufsaciiefiujeeifn`, Conexão RH `kjcxoyipmxcnigrduirc`),
 * então não há serviço do outro lado para chamar — o que se reaproveita é a
 * conta Resend, o domínio já verificado e este contrato.
 *
 * ⚠️ ESTE É O PRIMEIRO E-MAIL TRANSACIONAL DO PORTAL, e ele nasce ao lado de
 * três comentários que dizem "não há recuperação por e-mail no portal (SMTP
 * desligado)" — `cadastro.service.ts`, `CadastroPage.tsx`, `MinhaContaPage.tsx`.
 * Aqueles seguem verdadeiros: o Auth do projeto continua sem SMTP, e quem
 * destrava senha perdida continua sendo o RH. O que passa a existir é um envio
 * NOSSO, por fora do Auth, para um caso em que a pessoa não pode ser atendida
 * pelo RH no balcão — ela está saindo da empresa.
 *
 * O CONTRATO, igual ao do BRL Labs e por igual motivo: NUNCA LANÇA. Devolve
 * `sent | skipped | failed` e deixa quem chamou decidir. Do outro lado deste
 * envio está um desligamento já gravado no banco; uma exceção aqui transformaria
 * "o e-mail não saiu" em "o desligamento falhou", que é mentira e manda o RH
 * tentar de novo um ato que já aconteceu.
 *
 * `skipped` = sem chave configurada. É o estado de um ambiente que não manda
 * e-mail (dev, ou produção antes de o segredo ser posto), e é POR ISSO que ele
 * é um status e não um erro: a tela precisa distinguir "não mandei porque não
 * sei mandar" de "tentei e o Resend recusou" — nos dois casos o RH cai no plano
 * B de copiar à mão, mas só um deles é problema de configuração.
 */

/**
 * O ENDEREÇO PÚBLICO DO PORTAL — a raiz dos links que saem por e-mail.
 *
 * Mora aqui porque é a outra coisa que só o ambiente sabe, e porque é o módulo
 * que as duas pontas (`backend/` e a Edge Function) implementam cada uma do seu
 * jeito. Quem monta o link (`saidaEmail.ts`) fica livre de `process.env` e de
 * `Deno.env`, e por isso as duas cópias DELE podem ser idênticas.
 *
 * O fallback é a PRIMEIRA origem do CORS_ORIGIN, e não `localhost`: as duas
 * variáveis respondem à mesma pergunta ("por onde o portal é acessado"), e a
 * lista do CORS já é versionada e mantida (ver o passo "Sincronizar
 * CORS_ORIGIN" do deploy). Um link apontando para localhost chegaria na caixa
 * de entrada de alguém que acabou de ser desligado — e não abriria nada.
 */
export const URL_DO_PORTAL = env.APP_URL

/** O remetente. Mesmo domínio verificado no Resend que o BRL Labs usa. */
const EMAIL_FROM = env.EMAIL_FROM

const RESEND_KEY = env.RESEND_API_KEY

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
    // 300 caracteres: o bastante para o erro do Resend ("domain not verified",
    // "invalid to address") caber na tela do RH sem virar um parágrafo.
    return { status: 'failed', error: (await resp.text()).slice(0, 300) }
  } catch (e) {
    return { status: 'failed', error: e instanceof Error ? e.message : 'erro desconhecido' }
  }
}
