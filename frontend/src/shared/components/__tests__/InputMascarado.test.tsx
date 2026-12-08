import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { InputMascarado, InputMoeda } from '../InputMascarado'
import { MAX_DIGITOS, type Mascara } from '../../lib/mascaras'

/**
 * O componente é controlado e o estado guarda o valor CANÔNICO (só dígitos),
 * enquanto o DOM mostra o formatado. Sem fechar esse laço num wrapper, o teste
 * exercitaria o DOM sem o React e passaria mesmo com o componente quebrado.
 */
function Campo({
  mascara,
  inicial = '',
  aoMudar,
}: {
  mascara: Mascara
  inicial?: string
  aoMudar?: (v: string) => void
}) {
  const [v, setV] = useState(inicial)
  return (
    <InputMascarado
      id="t"
      mascara={mascara}
      maxDigitos={MAX_DIGITOS[mascara]}
      valor={v}
      aoMudar={(novo) => {
        setV(novo)
        aoMudar?.(novo)
      }}
    />
  )
}

const campo = () => screen.getByRole('textbox') as HTMLInputElement

describe('InputMascarado', () => {
  it('backspace em cima de separador apaga o dígito anterior numa tecla só', () => {
    // Sem o handler a tecla morreria: tirar o '-' não muda os dígitos, o valor
    // reformatado sai idêntico e o React não re-renderiza.
    render(<Campo mascara="cpf" inicial="12345678901" />)
    const el = campo()
    expect(el.value).toBe('123.456.789-01')

    el.setSelectionRange(12, 12) // logo depois do '-'
    fireEvent.keyDown(el, { key: 'Backspace' })

    expect(el.value).toBe('123.456.780-1')
  })

  it('backspace em cima de dígito usa o comportamento padrão do browser', () => {
    // Se esta guarda cair, o handler passa a apagar DOIS dígitos por tecla.
    render(<Campo mascara="cpf" inicial="12345678901" />)
    const el = campo()
    el.setSelectionRange(14, 14) // depois do último dígito

    // fireEvent devolve false quando houve preventDefault.
    expect(fireEvent.keyDown(el, { key: 'Backspace' })).toBe(true)
  })

  it('backspace com texto selecionado não é interceptado', () => {
    render(<Campo mascara="cpf" inicial="12345678901" />)
    const el = campo()
    el.setSelectionRange(0, 5)

    expect(fireEvent.keyDown(el, { key: 'Backspace' })).toBe(true)
  })

  it('backspace em valor legado não interfere', () => {
    // Ficha antiga guarda texto livre. Sem a guarda, o handler normalizaria
    // 'a combinar' para '' na primeira tecla — perda silenciosa.
    render(<Campo mascara="telefone" inicial="a combinar" />)
    const el = campo()
    el.setSelectionRange(2, 2)

    expect(fireEvent.keyDown(el, { key: 'Backspace' })).toBe(true)
    expect(el.value).toBe('a combinar')
  })

  it('valor legado que não cabe na máscara é exibido como está', () => {
    render(<Campo mascara="telefone" inicial="a combinar" />)
    expect(campo().value).toBe('a combinar')
  })

  it('reformata a cada mudança e devolve o canônico ao estado', () => {
    // onChange é o único handler que não depende de teclado — aqui
    // fireEvent.change é legítimo.
    const aoMudar = vi.fn()
    render(<Campo mascara="cpf" aoMudar={aoMudar} />)
    const el = campo()

    fireEvent.change(el, { target: { value: '1234567' } })

    expect(el.value).toBe('123.456.7')
    expect(aoMudar).toHaveBeenLastCalledWith('1234567')
  })

  it('descarta caractere inválido digitado e mantém só os dígitos', () => {
    const aoMudar = vi.fn()
    render(<Campo mascara="cpf" aoMudar={aoMudar} />)

    fireEvent.change(campo(), { target: { value: '12a34' } })

    expect(aoMudar).toHaveBeenLastCalledWith('1234')
  })

  /**
   * O filtro precisa ser listener NATIVO: o React não escuta `beforeinput` —
   * ele sintetiza `onBeforeInput` de compositionend/keypress/textInput/paste, e
   * nenhum deles carrega `inputType`. Um handler do React guardado por
   * `inputType` nunca executa. Estes casos travam essa armadilha.
   *
   * jsdom não implementa edição de texto, então isto é teste de CONTRATO do
   * handler ("cancela para letra, deixa passar dígito"), não ponta-a-ponta.
   */
  describe('filtro de entrada (beforeinput nativo)', () => {
    const inserir = (el: HTMLElement, data: string, inputType = 'insertText') =>
      fireEvent(
        el,
        new InputEvent('beforeinput', { inputType, data, bubbles: true, cancelable: true }),
      )

    it('barra letra antes de ela entrar no campo', () => {
      render(<Campo mascara="cpf" />)
      // fireEvent devolve false quando houve preventDefault.
      expect(inserir(campo(), 'a')).toBe(false)
    })

    it('deixa dígito passar', () => {
      render(<Campo mascara="cpf" />)
      expect(inserir(campo(), '3')).toBe(true)
    })

    it('deixa o X passar no RG, mas não no CPF', () => {
      const { unmount } = render(<Campo mascara="rg" />)
      expect(inserir(campo(), 'X')).toBe(true)
      unmount()

      render(<Campo mascara="cpf" />)
      expect(inserir(campo(), 'X')).toBe(false)
    })

    it('não filtra colagem — ela tem tratamento próprio', () => {
      render(<Campo mascara="cpf" />)
      expect(inserir(campo(), 'R$ 3', 'insertFromPaste')).toBe(true)
    })
  })

  it('trunca no maxDigitos da máscara', () => {
    const aoMudar = vi.fn()
    render(<Campo mascara="cpf" aoMudar={aoMudar} />)

    fireEvent.change(campo(), { target: { value: '123456789012345' } })

    expect(aoMudar).toHaveBeenLastCalledWith('12345678901')
  })
})

describe('InputMoeda', () => {
  function Moeda({ inicial, aoMudar }: { inicial: string; aoMudar?: (v: string) => void }) {
    const [v, setV] = useState(inicial)
    return (
      <InputMoeda
        id="m"
        valor={v}
        aoMudar={(novo) => {
          setV(novo)
          aoMudar?.(novo)
        }}
      />
    )
  }

  /** Digita um caractere por vez, como o RH digita. */
  function digitar(teclas: string) {
    for (const tecla of teclas) {
      const el = campo()
      fireEvent.change(el, { target: { value: el.value + tecla } })
    }
  }

  it('os centavos entram primeiro, e cada tecla empurra o número para a esquerda', () => {
    /*
     * O PEDIDO. O campo era de reais inteiros, com um ',00' decorativo fixo: um
     * contrato de R$ 3.500,50 não tinha como ser cadastrado. Agora o primeiro
     * dígito é centavo, como em qualquer campo de dinheiro.
     */
    render(<Moeda inicial="" />)
    digitar('3')
    expect(campo().value).toBe('0,03')
    digitar('5')
    expect(campo().value).toBe('0,35')
    digitar('0')
    expect(campo().value).toBe('3,50')
    digitar('050')
    expect(campo().value).toBe('3.500,50')
  })

  it('o valor que sobe para o banco tem os centavos, e não só os reais', () => {
    const aoMudar = vi.fn()
    render(<Moeda inicial="" aoMudar={aoMudar} />)
    digitar('350050')
    // Decimal com ponto: é o que o `Number()` do backend entende.
    expect(aoMudar).toHaveBeenLastCalledWith('3500.50')
  })

  it('o campo nasce vazio, e não com 0,00 por cima do placeholder', () => {
    render(<Moeda inicial="" />)
    expect(campo().value).toBe('')
  })

  it('registro antigo abre com os centavos DENTRO do campo, editáveis', () => {
    // Antes eles viviam num sufixo decorativo, fora do input: dava para ver e
    // não dava para corrigir.
    render(<Moeda inicial="3500.5" />)
    expect(campo().value).toBe('3.500,50')
  })

  it('valor inteiro do banco abre com os centavos zerados', () => {
    render(<Moeda inicial="3500" />)
    expect(campo().value).toBe('3.500,00')
  })

  it('apagar anda de trás para a frente, sem travar no separador', () => {
    render(<Moeda inicial="3500.50" />)
    const el = campo()
    el.setSelectionRange(el.value.length, el.value.length)
    fireEvent.change(el, { target: { value: el.value.slice(0, -1) } })
    expect(campo().value).toBe('350,05')
  })

  it('colar "R$ 3.500,00" grava 3500.00, e não 35,00 nem 350000', () => {
    /*
     * Os dois erros de 100× possíveis, em direções opostas. O texto TEM parte
     * decimal, então ela é os centavos.
     */
    const aoMudar = vi.fn()
    render(<Moeda inicial="" aoMudar={aoMudar} />)
    fireEvent.paste(campo(), { clipboardData: { getData: () => 'R$ 3.500,00' } })
    expect(aoMudar).toHaveBeenLastCalledWith('3500.00')
  })

  it('colar "3500" sem decimal é três mil e quinhentos reais, não trinta e cinco', () => {
    // Copiado de planilha, número seco. Ler como centavos daria R$ 35,00 num
    // contrato de R$ 3.500 — e ninguém confere o que acabou de colar.
    const aoMudar = vi.fn()
    render(<Moeda inicial="" aoMudar={aoMudar} />)
    fireEvent.paste(campo(), { clipboardData: { getData: () => '3500' } })
    expect(aoMudar).toHaveBeenLastCalledWith('3500.00')
  })

  it('não apaga valor legado não numérico', () => {
    // Number('a combinar') é NaN, e o componente passava '' adiante —
    // contornando o cabeNaMascara que existe justamente para isto.
    render(<Moeda inicial="a combinar" />)
    expect(campo().value).toBe('a combinar')
  })
})
