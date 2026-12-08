/**
 * O E-MAIL DO CONVITE DE UMA PESQUISA DA EMPRESA — o link do formulário na
 * caixa de entrada de quem ainda está no quadro.
 *
 * O PEDIDO: o "Link de saída" aparecia em TODA pesquisa, e ele não serve a
 * nenhuma delas além da Entrevista de Desligamento — aquele botão abre a lista
 * de DESLIGADOS e entrega credencial de uso único. Nas demais, o que o RH
 * precisa é o contrário: escolher quem ainda está na empresa e mandar o
 * formulário. É o que este e-mail carrega.
 *
 * ⚠️ ELE NÃO CARREGA CREDENCIAL NENHUMA, e é a diferença inteira entre este
 * arquivo e o `saidaEmail.ts` ao lado:
 *
 *   • QUEM RECEBE JÁ TEM LOGIN. É um colaborador ativo, com conta no portal —
 *     o link abre uma tela que exige a sessão de sempre. Não há token de uso
 *     único, não há senha sorteada, não há nada a revogar depois.
 *   • POR ISSO O LINK É O MESMO PARA TODO MUNDO: ele aponta para a PESQUISA
 *     (`/formulario/<id>`), não para a pessoa. Quem identifica a resposta é a
 *     sessão de quem abriu, conferida no backend — ver `responderPesquisa`.
 *   • E POR ISSO ELE PODE SER REENVIADO à vontade. Mandar de novo não invalida
 *     o anterior e não tranca ninguém do lado de fora.
 *
 * O TEXTO DIZ QUE A RESPOSTA É IDENTIFICADA. O portal grava `user_id` em
 * `pesquisa_respostas` e o RH lê as respostas abertas com o nome ao lado —
 * prometer anonimato aqui seria mentira escrita num e-mail.
 *
 * O TEMPLATE segue a mecânica do `saidaEmail.ts`: tabelas aninhadas, estilo
 * inline, largura 600. Não é gosto — é o que sobrevive ao Outlook, que ignora
 * `<style>` e boa parte de flex/grid. O que diverge é a PINTURA, e ela é a da
 * BRL: azul `#26356e`/`#314898` e o amarelo `#ffcd01` na régua de topo, os
 * mesmos tokens `--navy`/`--blue`/`--yellow` do portal.
 *
 * ESTE ARQUIVO NÃO IMPORTA NADA, pelo mesmo motivo do gêmeo: sem import, as
 * duas cópias (a de `backend/` e a Deno) são IDÊNTICAS, e a suíte do frontend
 * consegue EXECUTAR estas funções — importar qualquer coisa que puxe
 * `config/env.ts` derrubaria o vitest inteiro, porque aquele módulo valida o
 * ambiente no import e chama `process.exit(1)`.
 */

/** Escapa o que vai para dentro do HTML. Mesmo `escaparHtml` do `saidaEmail`. */
function escaparHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

/**
 * O endereço do formulário de uma pesquisa.
 *
 * Gêmeo de `linkDoFormulario` em `frontend/src/modules/pesquisas/lib.ts` — tem
 * de ser, porque o link que sai daqui por e-mail e o endereço que a tela do RH
 * mostra são o MESMO link. A duplicação não é confiada à boa vontade:
 * `convite-de-pesquisa-por-email.test.ts` roda as duas implementações lado a
 * lado.
 *
 * SEM O NOME DA PESSOA no fim, ao contrário do link de saída. Lá o slug existe
 * para o RH reconhecer de quem é cada link antes de mandar um a um; aqui o
 * link é um só, igual para os trinta destinatários — um nome ali seria falso
 * em vinte e nove deles.
 */
export function linkDoFormulario(origem: string, pesquisaId: string): string {
  return `${origem}/formulario/${pesquisaId}`
}

export interface ConviteDePesquisa {
  /** Como a pessoa é chamada no e-mail. */
  nome: string
  /** O nome da pesquisa, como o RH o escreveu. */
  pesquisa: string
  /** A descrição que o RH cadastrou, ou `null` quando não há. */
  descricao: string | null
  /** O endereço do formulário, já montado. */
  link: string
  /** Até quando dá para responder ('AAAA-MM-DD'), ou `null` sem prazo. */
  expiraEm: string | null
}

/**
 * O assunto.
 *
 * O NOME DA PESQUISA no assunto, e não "Conexão RH" nem "Pesquisa interna":
 * numa caixa de entrada com quarenta comunicados, "Clima 2026" é o que faz a
 * mensagem ser aberta. O primeiro nome na frente pelo mesmo motivo do e-mail
 * da saída — mensagem endereçada é mensagem lida.
 */
export function assuntoDoConviteDePesquisa(nome: string, pesquisa: string): string {
  const primeiro = nome.trim().split(/\s+/)[0] || 'Olá'
  return `${primeiro}, a sua resposta na pesquisa “${pesquisa.trim()}”`
}

/** '2026-07-24' → '24/07/2026'. Sem passar por Date: aqui não há fuso a errar. */
function dia(iso: string): string {
  const [ano, mes, d] = iso.split('-')
  return `${d}/${mes}/${ano}`
}

export function montarEmailDoConviteDePesquisa(convite: ConviteDePesquisa): string {
  const primeiro = escaparHtml(convite.nome.trim().split(/\s+/)[0] || 'Olá')
  const pesquisa = escaparHtml(convite.pesquisa.trim())
  const link = escaparHtml(convite.link)
  const descricao = (convite.descricao ?? '').trim()

  /*
   * O PRAZO SÓ APARECE QUANDO EXISTE. Pesquisa sem `data_expiracao` fica aberta
   * até o RH encerrar, e escrever "responda até —" num e-mail é pior do que não
   * escrever prazo nenhum.
   */
  const prazo =
    convite.expiraEm == null
      ? ''
      : `
          <p style="margin:16px 0 0;padding-top:16px;border-top:1px solid #e7eaf3;font-size:13px;color:#8a91a6;line-height:1.5;">Dá para responder até <strong style="font-weight:600;color:#5b6273;">${escaparHtml(dia(convite.expiraEm))}</strong>.</p>`

  const sobre =
    descricao === ''
      ? ''
      : `
          <p style="margin:8px 0 0;font-size:15px;color:#5b6273;line-height:1.6;">${escaparHtml(descricao)}</p>`

  return `<!DOCTYPE html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"></head>
<body style="margin:0;padding:0;background-color:#f4f6fb;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif;-webkit-font-smoothing:antialiased;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#f4f6fb;">
<tr><td align="center" style="padding:40px 16px 48px;">

  <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;">
    <tr><td style="padding:0 4px 18px;">
      <span style="font-size:15px;font-weight:700;color:#26356e;letter-spacing:-0.2px;">Conexão RH</span>
      <span style="font-size:14px;color:#c7ceea;">&nbsp;·&nbsp;</span>
      <span style="font-size:11px;font-weight:700;color:#8a91a6;letter-spacing:1.4px;text-transform:uppercase;">BRL Educação</span>
    </td></tr>
  </table>

  <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;background-color:#ffffff;border:1px solid #e7eaf3;border-radius:16px;overflow:hidden;">
    <tr><td style="padding:0;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
        <td width="68%" height="4" style="height:4px;line-height:4px;font-size:0;background-color:#26356e;">&nbsp;</td>
        <td width="22%" height="4" style="height:4px;line-height:4px;font-size:0;background-color:#314898;">&nbsp;</td>
        <td width="10%" height="4" style="height:4px;line-height:4px;font-size:0;background-color:#ffcd01;">&nbsp;</td>
      </tr></table>
    </td></tr>

    <tr><td style="padding:38px 40px 0;">
      <p style="margin:0 0 14px;font-size:11px;font-weight:700;color:#a2a9ba;letter-spacing:1.6px;text-transform:uppercase;">Pesquisa interna</p>
      <h1 style="margin:0 0 16px;font-size:27px;font-weight:600;color:#1b2340;line-height:1.25;letter-spacing:-0.6px;">${primeiro}, o RH quer ouvir você</h1>
      <p style="margin:0;font-size:16px;color:#5b6273;line-height:1.65;">Você foi convidado a responder uma pesquisa aqui no portal. São poucos minutos, e a sua resposta chega direto ao RH.</p>
    </td></tr>

    <tr><td style="padding:24px 40px 0;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
        <td style="background-color:#f7f8fb;border:1px solid #eceff7;border-radius:12px;padding:22px 24px;">
          <p style="margin:0;font-size:17px;font-weight:600;color:#26356e;line-height:1.35;letter-spacing:-0.2px;">${pesquisa}</p>${sobre}${prazo}
        </td>
      </tr></table>
    </td></tr>

    <tr><td align="center" style="padding:28px 40px 0;">
      <table role="presentation" cellpadding="0" cellspacing="0"><tr>
        <td align="center" style="background-color:#26356e;border-radius:10px;">
          <a href="${link}" style="display:inline-block;padding:15px 38px;font-size:15px;font-weight:600;color:#ffffff;text-decoration:none;letter-spacing:0.1px;">Responder agora</a>
        </td>
      </tr></table>
    </td></tr>

    <tr><td align="center" style="padding:16px 40px 0;">
      <p style="margin:0 0 4px;font-size:12px;color:#a2a9ba;line-height:1.5;">Se o botão não abrir, use este endereço:</p>
      <p style="margin:0;font-size:12px;line-height:1.5;word-break:break-all;"><a href="${link}" style="color:#314898;text-decoration:none;">${link}</a></p>
    </td></tr>

    <tr><td style="padding:28px 40px 34px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
        <td style="border-top:1px solid #eceff7;padding-top:20px;">
          <p style="margin:0 0 8px;font-size:13px;color:#8a91a6;line-height:1.6;">Entre com o seu login de sempre do portal — não há senha nova neste e-mail.</p>
          <p style="margin:0;font-size:13px;color:#8a91a6;line-height:1.6;">A resposta fica registrada no seu nome, é lida pelo RH e pela diretoria, e cada pessoa responde uma vez só.</p>
        </td>
      </tr></table>
    </td></tr>
  </table>

  <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;">
    <tr><td align="center" style="padding:24px 24px 0;">
      <p style="margin:0;font-size:12px;color:#a2a9ba;line-height:1.6;">Enviado pelo Conexão RH, o portal de pessoas da BRL Educação. Recebeu por engano? Responda este e-mail ou fale com o RH.</p>
    </td></tr>
  </table>

</td></tr>
</table>
</body></html>`
}
