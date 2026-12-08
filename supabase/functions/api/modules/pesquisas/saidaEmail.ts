/**
 * O E-MAIL DO ACESSO DA SAÍDA (0123) — link, login e senha, prontos, na caixa
 * de entrada de quem está sendo desligado.
 *
 * O PEDIDO: no Cadastro, aba "Prestadores cadastrados", ao DESLIGAR alguém, o
 * que até aqui era processo manual — ir à aba Pesquisas, achar a Entrevista de
 * Desligamento, achar a pessoa na lista, gerar o link, copiar link, copiar
 * login, copiar senha e mandar pelo WhatsApp, uma pessoa por vez — passa a
 * acontecer no mesmo clique, por e-mail.
 *
 * ⚠️ ESTE E-MAIL CARREGA UMA CREDENCIAL. É a diferença entre ele e qualquer
 * outra mensagem do portal, e é de onde vem cada cuidado do texto:
 *
 *   • O TEXTO DIZ PARA QUE SERVE E POR QUANTO TEMPO. Quem recebe acabou de ser
 *     desligado e não espera um e-mail com senha; sem o motivo em letras
 *     grandes, a leitura mais provável é "golpe" — e aí o formulário não é
 *     respondido, que é justamente o que o pedido quer resolver.
 *   • O ESCOPO APARECE: este login abre o formulário e NADA MAIS do portal. Não
 *     é gentileza de texto, é o que a 0117 faz de verdade (`saida_pendente`), e
 *     quem recebe precisa saber antes de tentar.
 *   • NADA DO DESLIGAMENTO EM SI. Motivo e observação do RH ficam fora: são
 *     informação interna, e e-mail é o canal menos controlado que existe.
 *
 * O TEMPLATE é o do BRL Labs (`supabase/functions/_shared/welcome-email.ts`):
 * tabelas aninhadas, estilo inline, largura 600 e as cores da marca. Não é
 * gosto — é o que sobrevive ao Outlook, que ignora `<style>` e boa parte de
 * flex/grid. Trocar por `<div>` com classe quebra na caixa de entrada mais
 * provável deste público.
 *
 * ESTE ARQUIVO NÃO IMPORTA NADA, de propósito. Quem lê ambiente é `email.ts`
 * (`process.env` de um lado, `Deno.env` do outro) e quem fala com o banco é
 * `saida.service.ts`. Sem import, as duas cópias deste arquivo são IDÊNTICAS e
 * — o que mais importa — a suíte do frontend consegue EXECUTAR estas funções:
 * importar qualquer coisa que puxe `config/env.ts` derrubaria o vitest inteiro,
 * porque aquele módulo valida o ambiente no import e chama `process.exit(1)`.
 */

/** Escapa o que vai para dentro do HTML. Mesmo `escapeHtml` do BRL Labs. */
function escaparHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

/**
 * O nome da pessoa no fim do endereço do link.
 *
 * Gêmeo de `slugDoNome` em `frontend/src/modules/saida-form/lib.ts` — tem de
 * ser, porque o link que sai daqui por e-mail e o link que o RH copia da tela
 * são o MESMO link, e um `/saida/<token>/<outro-slug>` não casaria com o que o
 * painel de Pesquisas mostra na lista. A duplicação não é confiada à boa
 * vontade: `acesso-da-saida-por-email.test.ts` roda as duas implementações lado
 * a lado, com acento, cedilha e nome vazio.
 */
export function slugDoNome(nome: string): string {
  const limpo = nome
    .normalize('NFD')
    // Remove os diacríticos que o NFD separou das letras (é → e + ´).
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return limpo === '' ? 'colaborador' : limpo
}

/**
 * O endereço completo do link de saída.
 *
 * `origem` é parâmetro, e não uma constante lida do ambiente, exatamente para
 * este arquivo continuar sem imports — quem a tem é `email.ts`
 * (`URL_DO_PORTAL`). É também a MESMA assinatura do gêmeo do frontend, o que
 * permite ao teste comparar os dois resultados sem adaptador no meio.
 */
export function linkDaSaida(origem: string, token: string, nome: string): string {
  return `${origem}/saida/${token}/${slugDoNome(nome)}`
}

export interface AcessoDaSaida {
  /** Como a pessoa é chamada no e-mail. */
  nome: string
  /** O endereço do formulário, já montado. */
  link: string
  /** Em qual campo ela entra — o e-mail da conta no Auth, ou o documento. */
  login: string
  /** A senha do último acesso, sorteada agora. */
  senha: string
  /** Por quantos dias esse acesso vale. */
  prazoDias: number
}

/**
 * O assunto.
 *
 * Primeiro nome e a palavra "acesso" na frente de propósito: na lista de
 * e-mails, é o que faz a mensagem ser aberta em vez de confundida com
 * comunicado. "Desligamento" NÃO entra no assunto — ele aparece na
 * pré-visualização do celular, e ninguém merece descobrir isso por notificação.
 */
export function assuntoDoAcessoDaSaida(nome: string): string {
  const primeiro = nome.trim().split(/\s+/)[0] || 'Olá'
  return `${primeiro}, seu acesso à entrevista de saída`
}

/** Uma linha "rótulo / valor" do bloco de credenciais, em caixa monoespaçada. */
function credencial(rotulo: string, valor: string): string {
  return `
            <tr><td style="padding:0 0 12px;">
              <p style="margin:0 0 4px;font-size:12px;font-weight:700;color:#6b7785;text-transform:uppercase;letter-spacing:0.4px;">${escaparHtml(rotulo)}</p>
              <p style="margin:0;font-size:15px;font-weight:700;color:#1f2733;font-family:Consolas,Menlo,monospace;word-break:break-all;">${escaparHtml(valor)}</p>
            </td></tr>`
}

export function montarEmailDoAcessoDaSaida(acesso: AcessoDaSaida): string {
  const primeiro = escaparHtml(acesso.nome.trim().split(/\s+/)[0] || 'Olá')
  const link = escaparHtml(acesso.link)
  const prazo = acesso.prazoDias === 1 ? '1 dia' : `${acesso.prazoDias} dias`

  return `<!DOCTYPE html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"></head>
<body style="margin:0;padding:0;background-color:#eceef0;font-family:Arial,Helvetica,system-ui,-apple-system,sans-serif;-webkit-font-smoothing:antialiased;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#eceef0;">
<tr><td align="center" style="padding:24px 16px 40px;">

  <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;">
    <tr><td align="center" style="padding:20px 0 24px;">
      <span style="font-size:22px;font-weight:800;color:#2f3a4a;letter-spacing:-0.3px;">Conexão RH</span>
      <span style="display:block;margin-top:4px;font-size:12px;font-weight:700;color:#6b7785;letter-spacing:1px;text-transform:uppercase;">BRL Educação</span>
    </td></tr>
  </table>

  <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;background-color:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 1px 3px rgba(0,0,0,0.06);">
    <tr><td style="padding:36px 40px 0;">
      <h1 style="margin:0 0 16px;font-size:21px;font-weight:800;color:#1f2733;line-height:1.3;">${primeiro}, falta só a entrevista de saída</h1>
      <p style="margin:0 0 20px;font-size:15px;color:#51606e;line-height:1.6;">O seu desligamento foi registrado no portal, e o RH pede que você responda a <strong>entrevista de desligamento</strong> — é a sua chance de dizer, com as suas palavras, como foi a sua passagem pela empresa.</p>
      <p style="margin:0 0 20px;font-size:15px;color:#51606e;line-height:1.6;">Preparamos um acesso só para isso. Ele vale por <strong>${prazo}</strong> e abre <strong>apenas o formulário</strong> — nenhuma outra parte do portal.</p>
    </td></tr>

    <tr><td style="padding:0 40px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
        <td style="background:#e9edf1;border-radius:8px;padding:22px 26px 10px;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0">${credencial('Login', acesso.login)}${credencial('Senha', acesso.senha)}
          </table>
        </td>
      </tr></table>
    </td></tr>

    <tr><td align="center" style="padding:28px 40px 8px;">
      <table role="presentation" cellpadding="0" cellspacing="0"><tr>
        <td align="center" style="background-color:#2f3a4a;border-radius:8px;">
          <a href="${link}" style="display:inline-block;padding:14px 32px;font-size:15px;font-weight:700;color:#ffffff;text-decoration:none;">Responder a entrevista</a>
        </td>
      </tr></table>
    </td></tr>

    <tr><td style="padding:14px 40px 0;">
      <p style="margin:0 0 6px;font-size:12px;color:#6b7785;line-height:1.5;">Se o botão não funcionar, copie este endereço no navegador:</p>
      <p style="margin:0;font-size:12px;color:#51606e;line-height:1.5;word-break:break-all;"><a href="${link}" style="color:#2f3a4a;">${link}</a></p>
    </td></tr>

    <tr><td style="padding:24px 40px 36px;">
      <p style="margin:0;font-size:13px;color:#6b7785;line-height:1.6;">Ao enviar as suas respostas, este acesso é encerrado — então responda de uma vez, com calma. Guardar a senha depois disso não serve para nada.</p>
    </td></tr>
  </table>

  <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;">
    <tr><td align="center" style="padding:22px 24px 0;">
      <p style="margin:0;font-size:12px;color:#8a949f;line-height:1.6;">Esta mensagem foi enviada pelo Conexão RH, o portal de pessoas da BRL Educação. Não reconhece este desligamento, ou não era você quem deveria receber? Responda este e-mail ou fale com o RH antes de usar o acesso.</p>
    </td></tr>
  </table>

</td></tr>
</table>
</body></html>`
}
