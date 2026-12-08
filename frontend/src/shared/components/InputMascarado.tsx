import { useEffect, useLayoutEffect, useRef, type ChangeEvent, type KeyboardEvent } from 'react'
import {
  MAX_DIGITOS,
  aceitaCaractere,
  cabeNaMascara,
  contarSignificativos,
  formatarMascara,
  normalizarMascara,
  posicaoAposDigitos,
  type Mascara,
} from '../lib/mascaras'

export interface InputMascaradoProps {
  id: string
  mascara: Mascara
  maxDigitos: number
  placeholder?: string
  valor: string
  aoMudar: (v: string) => void
  /** Intercepta colagem. Devolve true se tratou (o evento é cancelado). */
  aoColar?: (texto: string) => boolean
}

/**
 * Input mascarado / só-dígitos. O ESTADO guarda o valor canônico (só dígitos);
 * o DOM mostra formatado.
 *
 * Três armadilhas de input controlado tratadas aqui de propósito:
 *
 * 1) CARET. Reescrever o `value` a cada tecla joga o cursor para o fim quando se
 *    edita no MEIO do campo. Contamos quantos dígitos existem ANTES do cursor,
 *    reformatamos e reposicionamos logo após o mesmo N-ésimo dígito. Feito duas
 *    vezes: no handler (o browser move o caret antes do React commitar) e num
 *    useLayoutEffect depois do commit — sem o segundo, o React devolve o cursor
 *    para o fim ao reescrever o value.
 *
 * 2) TECLA REJEITADA. Ao digitar uma letra os dígitos não mudam, o estado não
 *    muda, o React não re-renderiza — e a letra fica visível no DOM. Por isso o
 *    handler escreve `el.value` na mão.
 *
 * 3) BACKSPACE EM CIMA DE SEPARADOR ('123.456.789-|01'): os dígitos não mudariam
 *    e a tecla morreria. Detectamos "encolheu mas os dígitos são os mesmos" e
 *    removemos também o dígito anterior.
 */
export function InputMascarado({
  id,
  mascara,
  maxDigitos,
  placeholder,
  valor,
  aoMudar,
  aoColar,
}: InputMascaradoProps) {
  const ref = useRef<HTMLInputElement>(null)
  const caret = useRef<number | null>(null)
  // Valor legado que não cabe na máscara ('a combinar' num telefone) aparece
  // como está; a conversão só acontece se o RH reescrever o campo.
  const exibido = cabeNaMascara(mascara, valor) ? formatarMascara(mascara, valor) : valor

  useLayoutEffect(() => {
    if (caret.current != null && ref.current != null) {
      ref.current.setSelectionRange(caret.current, caret.current)
      caret.current = null
    }
  })

  /**
   * Barra o caractere ANTES de ele entrar no campo, como primeira linha de
   * defesa — o `mudar` abaixo ainda normaliza tudo, então isto é redundância
   * proposital, não a única proteção.
   *
   * Precisa ser listener NATIVO, não o `onBeforeInput` do React. O React não
   * escuta o evento `beforeinput`: ele sintetiza `onBeforeInput` a partir de
   * `compositionend`/`keypress`/`textInput`/`paste`, e nenhum desses carrega
   * `inputType`. Uma guarda por `inputType` num handler do React sai na primeira
   * linha sempre — era exatamente o que acontecia aqui, e o filtro só funcionava
   * por causa do `mudar`. Com o listener nativo o handler recebe um InputEvent
   * de verdade, e passa a cobrir ditado, arrastar-e-soltar e autofill.
   */
  useEffect(() => {
    const el = ref.current
    if (el == null) return
    function barrar(e: Event) {
      const ev = e as InputEvent
      if (ev.inputType !== 'insertText' || ev.data == null) return
      for (const c of ev.data) {
        if (!aceitaCaractere(mascara, c)) {
          e.preventDefault()
          return
        }
      }
    }
    el.addEventListener('beforeinput', barrar)
    return () => el.removeEventListener('beforeinput', barrar)
  }, [mascara])

  /**
   * Backspace em cima de separador ('123.456.789-|01') apaga o dígito anterior
   * numa tecla só — senão a tecla morreria, já que tirar o separador não muda
   * os dígitos e o valor formatado sai idêntico.
   *
   * Fica no onKeyDown, ANTES do browser mexer no campo: aqui `el.value` é o
   * estado real e atual. A versão anterior comparava com o valor do render
   * passado, que sob digitação rápida já não valia.
   */
  function aoTeclar(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key !== 'Backspace') return
    const el = e.currentTarget
    const ini = el.selectionStart ?? 0
    if (ini === 0 || ini !== (el.selectionEnd ?? 0)) return // seleção: padrão serve
    if (!cabeNaMascara(mascara, el.value)) return // texto legado: não interferir
    const anterior = el.value[ini - 1]
    if (aceitaCaractere(mascara, anterior)) return // apagando dígito: padrão serve

    e.preventDefault()
    const digitos = normalizarMascara(mascara, el.value)
    const n = contarSignificativos(normalizarMascara(mascara, el.value.slice(0, ini)))
    const canonico = digitos.slice(0, Math.max(0, n - 1)) + digitos.slice(n)
    const novo = formatarMascara(mascara, canonico)
    el.value = novo
    const alvo = posicaoAposDigitos(novo, Math.max(0, n - 1))
    el.setSelectionRange(alvo, alvo)
    caret.current = alvo
    aoMudar(canonico)
  }

  /**
   * Só reformata. NÃO depende de nenhum valor do render anterior: tudo sai do
   * `el.value` do momento, que é o que torna o componente estável sob digitação
   * rápida, colagem, autofill e ditado.
   */
  function mudar(e: ChangeEvent<HTMLInputElement>) {
    const el = e.currentTarget
    const pos = el.selectionStart ?? el.value.length
    const antes = contarSignificativos(normalizarMascara(mascara, el.value.slice(0, pos)))
    const canonico = normalizarMascara(mascara, el.value).slice(0, maxDigitos)

    const novo = formatarMascara(mascara, canonico)
    if (el.value !== novo) el.value = novo
    const alvo = posicaoAposDigitos(novo, antes)
    el.setSelectionRange(alvo, alvo)
    caret.current = alvo
    aoMudar(canonico)
  }

  return (
    <input
      ref={ref}
      id={id}
      /* type="text" e não "number": o number recusa os separadores da máscara e
         ignora maxLength. O inputMode dá o teclado numérico no celular; o filtro
         de verdade é o normalizarMascara acima. */
      type="text"
      inputMode="numeric"
      autoComplete="off"
      placeholder={placeholder}
      value={exibido}
      onKeyDown={aoTeclar}
      onPaste={
        aoColar == null
          ? undefined
          : (e) => {
              if (aoColar(e.clipboardData.getData('text'))) e.preventDefault()
            }
      }
      onChange={mudar}
    />
  )
}

export interface InputMoedaProps {
  id: string
  valor: string
  placeholder?: string
  aoMudar: (v: string) => void
}

/**
 * '3500.5' → '350050'. O decimal que veio do banco vira dígitos de CENTAVO.
 *
 * Textual, e não `Number(v) * 100`. Um `Math.round` daria o mesmo resultado
 * aqui — `numeric(12,2)` cabe folgado na precisão de um double, então o erro de
 * ponto flutuante não chega a aparecer. A string é preferível por não precisar
 * desse argumento: ela já tem a resposta, sem passo de arredondamento para
 * alguém revisar num campo de pagamento.
 */
function paraCentavos(valor: string): string {
  // Campo vazio devolve vazio, e não '0,00': senão o placeholder some e o RH
  // não distingue "ainda não informei" de "o valor é zero".
  if (valor.trim() === '') return ''
  const partes = /^(\d*)(?:[.,](\d*))?$/.exec(valor.trim())
  if (partes == null) return ''
  const decimais = (partes[2] ?? '').slice(0, 2).padEnd(2, '0')
  return ((partes[1] ?? '') + decimais).replace(/^0+(?=\d)/, '')
}

/** '350050' → '3500.50'. O caminho de volta: ponto, que é o que `Number()` lê. */
function paraDecimal(digitos: string): string {
  if (digitos === '') return ''
  const d = digitos.padStart(3, '0')
  return `${d.slice(0, -2).replace(/^0+(?=\d)/, '')}.${d.slice(-2)}`
}

/**
 * Campo de dinheiro em reais, com CENTAVOS DIGITÁVEIS: 'R$' à esquerda e o valor
 * preenchendo da direita para a esquerda — o primeiro dígito é centavo, e cada
 * tecla seguinte empurra o número uma casa.
 *
 * Era um campo de reais INTEIROS, com um ',00' decorativo fixo do lado de fora
 * do input. Centavos de registro antigo apareciam ali e não davam para corrigir,
 * e um contrato de R$ 3.500,50 não tinha como ser cadastrado. Agora os centavos
 * moram DENTRO do campo, como em qualquer campo de dinheiro.
 *
 * O `valor` que entra e sai é a string decimal que vai para o banco ('3500.50'),
 * e não o texto formatado. Texto livre de ficha antiga passa INTACTO — sem isto,
 * `Number('a combinar')` era NaN, o componente mandava '' adiante e o dado sumia,
 * contornando justamente o `cabeNaMascara` que existe para impedir isso.
 */
export function InputMoeda({ id, valor, placeholder, aoMudar }: InputMoedaProps) {
  const legado = valor.trim() !== '' && !cabeNaMascara('moeda', valor)

  /**
   * Colar precisa de tratamento próprio, e o erro possível é de 100× nas DUAS
   * direções. "R$ 3.500,00" tem parte decimal, então ela é os centavos; "3500"
   * copiado de planilha é número seco, e lê-lo como centavos daria R$ 35,00 num
   * contrato de três mil e quinhentos — que ninguém confere depois de colar.
   *
   * Um dígito decimal só ('3,5') vale meio real, não cinco centavos: por isso o
   * `padEnd`, e não um corte.
   */
  function aoColar(texto: string): boolean {
    const bruto = texto.trim()
    const decimal = /[.,](\d{1,2})$/.exec(bruto)
    const centavos = decimal == null ? '00' : decimal[1].padEnd(2, '0')
    const inteiros = normalizarMascara('moeda', decimal == null ? bruto : bruto.slice(0, decimal.index))
    aoMudar(paraDecimal(normalizarMascara('moeda', inteiros + centavos)))
    return true
  }

  return (
    <div className="in-pref">
      <span className="in-pref-tag" aria-hidden>
        R$
      </span>
      <InputMascarado
        id={id}
        mascara="moeda"
        maxDigitos={MAX_DIGITOS.moeda}
        placeholder={placeholder}
        valor={legado ? valor : paraCentavos(valor)}
        aoMudar={(digitos) => aoMudar(paraDecimal(digitos))}
        aoColar={aoColar}
      />
    </div>
  )
}
