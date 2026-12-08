import { describe, expect, it } from 'vitest'
import {
  MODALIDADES_DE_COMPRA,
  MODALIDADE_COMPRA_LABEL,
  PREMIOS,
  STATUS_LABEL,
  ehPrazoDeDecisao,
  modalidadeDaCompra,
  nomeDoPremio,
  situacaoDoPrazo,
  textoDoPrazoDeDecisao,
  valorDoPremio,
} from '../premiacoes'

/**
 * As regras de premiação que o backend também aplica. Vivem em dois lugares
 * porque só o frontend tem suíte — o mesmo arranjo de `descontoDeFaltas` no
 * módulo Financeiro. Se o catálogo divergir, é aqui que se percebe.
 */

/** 12/08/2026 às 10h — a referência de "agora" de todos os testes de prazo. */
const AGORA = new Date(2026, 7, 12, 10, 0, 0)

/** `AGORA` mais N horas, em ISO — o formato que vem da coluna `prazo_em`. */
function daquiA(horas: number): string {
  return new Date(AGORA.getTime() + horas * 3600000).toISOString()
}

describe('catálogo de prêmios', () => {
  it('dá valor em dinheiro só aos PIX', () => {
    const comValor = PREMIOS.filter((p) => p.valor != null).map((p) => p.chave)
    expect(comValor).toEqual(['pix_100', 'pix_200', 'pix_250', 'pix_500'])
  })

  it('lê o valor do catálogo, e não do que a tela mandar', () => {
    expect(valorDoPremio('pix_250')).toBe(250)
  })

  it('deixa Spa Day e voucher sem valor em vez de zerá-los', () => {
    // Zero diria "a empresa não gastou nada"; o que se quer dizer é que o
    // prêmio não se mede em reais.
    expect(valorDoPremio('spa_day')).toBeNull()
    expect(valorDoPremio('voucher_ricco')).toBeNull()
    expect(valorDoPremio('voucher_soho')).toBeNull()
  })

  it('mostra o texto digitado quando o prêmio é "outro"', () => {
    expect(nomeDoPremio('outro', 'Curso de fotografia')).toBe('Curso de fotografia')
  })

  it('ignora o texto do "outro" quando o prêmio veio da lista', () => {
    // Guarda contra uma linha antiga que tenha os dois campos preenchidos:
    // manda quem está no catálogo.
    expect(nomeDoPremio('pix_100', 'Curso de fotografia')).toBe('PIX R$ 100')
  })

  it('não inventa nome para um prêmio que saiu do catálogo', () => {
    expect(nomeDoPremio('pix_999', null)).toBe('pix_999')
  })
})

describe('prazo de 48 horas do CFO', () => {
  it('está no prazo enquanto faltar mais de 12 horas', () => {
    expect(situacaoDoPrazo(daquiA(13), AGORA)).toBe('no_prazo')
  })

  it('avisa que está vencendo nas últimas 12 horas', () => {
    expect(situacaoDoPrazo(daquiA(11), AGORA)).toBe('vencendo')
  })

  it('considera vencendo a virada exata das 12 horas restantes', () => {
    // A fronteira pertence ao alerta: um pedido com exatamente 12h de vida
    // restante já é urgente.
    expect(situacaoDoPrazo(daquiA(12), AGORA)).toBe('vencendo')
  })

  it('expira quando o prazo passa', () => {
    expect(situacaoDoPrazo(daquiA(-1), AGORA)).toBe('expirada')
  })

  it('expira no instante exato do prazo, sem faixa neutra entre os dois', () => {
    expect(situacaoDoPrazo(daquiA(0), AGORA)).toBe('expirada')
  })

  it('conta as horas que faltam enquanto o prazo corre', () => {
    expect(textoDoPrazoDeDecisao(daquiA(30), AGORA)).toBe('faltam 30h')
  })

  it('fala em horas, e não em dias, mesmo com o prazo inteiro pela frente', () => {
    // O prazo é de 48h; "faltam 2 dias" arredondaria a única unidade que
    // importa para quem tem de assinar hoje.
    expect(textoDoPrazoDeDecisao(daquiA(48), AGORA)).toBe('faltam 48h')
  })

  it('diz há quanto tempo o prazo estourou', () => {
    expect(textoDoPrazoDeDecisao(daquiA(-5), AGORA)).toBe('atrasada há 5h')
  })

  it('não diz "faltam 0h" na última hora', () => {
    expect(textoDoPrazoDeDecisao(daquiA(0.5), AGORA)).toBe('falta menos de 1h')
  })
})

describe('relógio só corre para quem ainda espera decisão', () => {
  it('cobra prazo de quem está aguardando aprovação', () => {
    expect(ehPrazoDeDecisao('aguardando_aprovacao')).toBe(true)
  })

  it('para de cobrar prazo depois de decidida', () => {
    // Uma premiação aprovada com atraso não deve seguir pintada de vermelha
    // para sempre: o prazo era da decisão, e a decisão saiu.
    expect(ehPrazoDeDecisao('aprovada')).toBe(false)
    expect(ehPrazoDeDecisao('reprovada')).toBe(false)
    expect(ehPrazoDeDecisao('recebida')).toBe(false)
  })
})

describe('rótulos de status', () => {
  it('nomeia os quatro estados em português', () => {
    expect(STATUS_LABEL.aguardando_aprovacao).toBe('Aguardando aprovação')
    expect(STATUS_LABEL.aprovada).toBe('Aprovada')
    expect(STATUS_LABEL.reprovada).toBe('Reprovada')
    expect(STATUS_LABEL.recebida).toBe('Recebida')
  })
})

/**
 * AS DUAS MODALIDADES DA COMPRA (0122) — e o que uma compra ANTIGA é.
 *
 * O par desta função vive no service (as duas cópias), e é por isso que ela tem
 * teste: NULL lido como 'pagamento' faria a tela prometer uma nota fiscal que a
 * linha não tem, e oferecer um botão de baixar que devolveria 404.
 */
describe('a modalidade da compra', () => {
  it('oferece solicitar compra e anexar pagamento, nessa ordem', () => {
    // A ordem é a da tela: o pedido primeiro, porque é o caso comum.
    expect(MODALIDADES_DE_COMPRA.map((m) => m.chave)).toEqual(['solicitacao', 'pagamento'])
  })

  it('lê a compra já paga como pagamento', () => {
    expect(modalidadeDaCompra({ modalidade: 'pagamento' })).toBe('pagamento')
    expect(MODALIDADE_COMPRA_LABEL[modalidadeDaCompra({ modalidade: 'pagamento' })]).toBe(
      'Pagamento com NF',
    )
  })

  it('lê como solicitação a compra sem modalidade — a anterior à 0122', () => {
    expect(modalidadeDaCompra({ modalidade: null })).toBe('solicitacao')
    expect(modalidadeDaCompra({})).toBe('solicitacao')
  })

  it('valor desconhecido não vira pagamento', () => {
    // Só a string exata 'pagamento' pede nota fiscal. Qualquer outra coisa é um
    // dado que a tela não conhece, e o lado seguro dela é o pedido.
    expect(modalidadeDaCompra({ modalidade: 'Pagamento' })).toBe('solicitacao')
    expect(modalidadeDaCompra({ modalidade: 'nf' })).toBe('solicitacao')
  })
})
