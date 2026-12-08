/**
 * COPIAR PARA A ÁREA DE TRANSFERÊNCIA — com plano B.
 *
 * `navigator.clipboard` é o caminho de hoje, mas ele falha mais do que parece:
 * nem EXISTE fora de contexto seguro (o portal aberto por `http://<ip>`), e é
 * recusado por WebViews, por política do navegador e quando o documento não
 * está com o foco. Em todos esses casos o botão "Copiar" virava um aviso de
 * "copie à mão" — e o RH, com um link que aparece uma vez só, ficava sem nada.
 *
 * O plano B é o `execCommand('copy')` sobre uma seleção. Está marcado como
 * obsoleto, mas é o que funciona exatamente onde a API nova falha, e nenhum
 * navegador o removeu.
 *
 * Devolve se copiou. Quem chama decide o que fazer quando nenhum dos dois deu.
 */
export async function copiarTexto(texto: string): Promise<boolean> {
  if (window.isSecureContext && navigator.clipboard?.writeText != null) {
    try {
      await navigator.clipboard.writeText(texto)
      return true
    } catch {
      // Recusado: tenta pela seleção, ainda dentro do clique que pediu a cópia.
    }
  }
  return copiarPorSelecao(texto)
}

/**
 * Seleciona o texto num campo invisível e manda o navegador copiar a seleção.
 *
 * `textarea` e não `input`: preserva quebra de linha. `readonly` para o teclado
 * do celular não abrir, e fonte de 12pt porque abaixo disso o Safari do iPhone
 * dá zoom na página ao focar o campo. O foco e a seleção de quem chamou voltam
 * no fim — o botão clicado não pode perder o foco do teclado por isso.
 */
function copiarPorSelecao(texto: string): boolean {
  const campo = document.createElement('textarea')
  campo.value = texto
  campo.setAttribute('readonly', '')
  campo.setAttribute('aria-hidden', 'true')
  Object.assign(campo.style, {
    position: 'fixed',
    top: '0',
    left: '-9999px',
    fontSize: '12pt',
    opacity: '0',
  })

  const focoAntes = document.activeElement as HTMLElement | null
  const selecao = document.getSelection()
  const intervaloAntes = selecao != null && selecao.rangeCount > 0 ? selecao.getRangeAt(0) : null

  document.body.appendChild(campo)
  campo.select()
  // O `select()` sozinho não seleciona nada no Safari do iPhone.
  campo.setSelectionRange(0, texto.length)

  let copiou = false
  try {
    copiou = document.execCommand('copy')
  } catch {
    copiou = false
  }

  campo.remove()
  focoAntes?.focus()
  if (intervaloAntes != null && selecao != null) {
    selecao.removeAllRanges()
    selecao.addRange(intervaloAntes)
  }
  return copiou
}
