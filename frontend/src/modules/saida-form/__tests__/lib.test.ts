import { describe, expect, it } from 'vitest'
import {
  campoLivreDaPergunta,
  cartoesDaPergunta,
  dicaDaPergunta,
  paraItens,
  perguntasEmFalta,
  respondida,
  respondivel,
  respostaVazia,
  pessoasAtivasParaSaida,
  rotuloDaPessoa,
  slugDoNome,
  linkDaSaida,
} from '../lib'
import type { PerguntaSaida } from '../lib'

/**
 * O FORMULÁRIO DE SAÍDA — as regras que não são animação.
 *
 * Uma pergunta por vez, em cartões: o que precisa estar certo aqui é QUAL
 * pergunta vira cartão e o que sai no envio. Um item montado errado é gravado
 * sem erro nenhum — `valor_num` no lugar de `valor_opcao` some da apuração e só
 * aparece meses depois, quando o RH conta as respostas e falta gente.
 */

function pergunta(over: Partial<PerguntaSaida> = {}): PerguntaSaida {
  return {
    id: 'p1',
    ordem: 0,
    texto: 'Pergunta',
    tipo: 'texto',
    escala_min: null,
    escala_max: null,
    opcoes: null,
    ...over,
  }
}

describe('cartoesDaPergunta', () => {
  it('pergunta de escolha vira um cartão por opção', () => {
    const p = pergunta({ tipo: 'multipla_escolha', opcoes: ['Remuneração', 'Liderança'] })
    expect(cartoesDaPergunta(p)).toEqual([
      { valor: 'Remuneração', rotulo: 'Remuneração' },
      { valor: 'Liderança', rotulo: 'Liderança' },
    ])
  })

  it('escala 0–10 vira onze cartões — a ponta de cima entra na conta', () => {
    const p = pergunta({ tipo: 'escala', escala_min: 0, escala_max: 10 })
    const cartoes = cartoesDaPergunta(p)
    expect(cartoes).toHaveLength(11)
    expect(cartoes[0].rotulo).toBe('0')
    expect(cartoes[10].rotulo).toBe('10')
  })

  it('texto livre e data não viram cartão — ali se digita', () => {
    expect(cartoesDaPergunta(pergunta({ tipo: 'resposta_longa' }))).toEqual([])
    expect(cartoesDaPergunta(pergunta({ tipo: 'data' }))).toEqual([])
  })

  it('pergunta de escolha sem opções cadastradas não inventa cartão', () => {
    expect(cartoesDaPergunta(pergunta({ tipo: 'selecao', opcoes: null }))).toEqual([])
  })
})

describe('respondida', () => {
  it('escolha só está respondida com uma opção marcada', () => {
    const p = pergunta({ tipo: 'multipla_escolha', opcoes: ['A', 'B'] })
    expect(respondida(p, respostaVazia())).toBe(false)
    expect(respondida(p, { ...respostaVazia(), opcao: 'A' })).toBe(true)
  })

  it('zero numa escala é resposta, não vazio', () => {
    const p = pergunta({ tipo: 'escala', escala_min: 0, escala_max: 10 })
    expect(respondida(p, { ...respostaVazia(), valor: 0 })).toBe(true)
  })

  it('texto em branco não conta como resposta', () => {
    const p = pergunta({ tipo: 'resposta_longa' })
    expect(respondida(p, { ...respostaVazia(), texto: '   ' })).toBe(false)
    expect(respondida(p, { ...respostaVazia(), texto: 'saí por causa do trajeto' })).toBe(true)
  })

  it('comentário sozinho não responde a pergunta — ele é opcional e acompanha', () => {
    const p = pergunta({ tipo: 'multipla_escolha', opcoes: ['A'] })
    expect(respondida(p, { ...respostaVazia(), comentario: 'queria explicar' })).toBe(false)
  })
})

/**
 * NENHUMA PERGUNTA EM BRANCO — e a exceção que impede a trava de virar
 * armadilha. A entrevista de saída é respondida uma vez só; o que fica em
 * branco ali some da apuração sem que ninguém possa refazer.
 */
describe('respondivel', () => {
  it('pergunta de escolha sem opções cadastradas não tem como ser respondida', () => {
    expect(respondivel(pergunta({ tipo: 'selecao', opcoes: null }))).toBe(false)
    expect(respondivel(pergunta({ tipo: 'selecao', opcoes: [] }))).toBe(false)
    expect(respondivel(pergunta({ tipo: 'selecao_multipla', opcoes: [] }))).toBe(false)
  })

  it('com opções, e em todo tipo que não é de escolha, a pergunta é respondível', () => {
    expect(respondivel(pergunta({ tipo: 'selecao', opcoes: ['A'] }))).toBe(true)
    expect(respondivel(pergunta({ tipo: 'resposta_longa' }))).toBe(true)
    expect(respondivel(pergunta({ tipo: 'numero' }))).toBe(true)
    expect(respondivel(pergunta({ tipo: 'data' }))).toBe(true)
  })
})

describe('campoLivreDaPergunta', () => {
  /**
   * O número com caixa de TEXTO era uma porta trancada: `respondida` cobra
   * `valor`, que só o campo numérico escreve — o botão de avançar ficava
   * desabilitado para sempre, com a pessoa já desligada presa na tela.
   */
  it('número abre campo de número, não caixa de texto', () => {
    expect(campoLivreDaPergunta(pergunta({ tipo: 'numero' }))).toBe('numero')
  })

  it('escala sem as pontas cadastradas vale como número — não há cartão para montar', () => {
    expect(campoLivreDaPergunta(pergunta({ tipo: 'escala' }))).toBe('numero')
  })

  it('data abre o calendário, e o resto é texto livre', () => {
    expect(campoLivreDaPergunta(pergunta({ tipo: 'data' }))).toBe('data')
    expect(campoLivreDaPergunta(pergunta({ tipo: 'resposta_longa' }))).toBe('texto')
    expect(campoLivreDaPergunta(pergunta({ tipo: 'texto' }))).toBe('texto')
  })
})

describe('dicaDaPergunta', () => {
  it('diz o gesto que libera o avanço, e que a pergunta é obrigatória', () => {
    expect(dicaDaPergunta(pergunta({ tipo: 'selecao_multipla', opcoes: ['A', 'B'] }))).toMatch(
      /ao menos uma opção.*obrigatória/i,
    )
    expect(dicaDaPergunta(pergunta({ tipo: 'escala', escala_min: 0, escala_max: 10 }))).toMatch(
      /uma nota.*obrigatória/i,
    )
    expect(dicaDaPergunta(pergunta({ tipo: 'selecao', opcoes: ['A'] }))).toMatch(
      /uma opção.*obrigatória/i,
    )
    expect(dicaDaPergunta(pergunta({ tipo: 'resposta_longa' }))).toMatch(/obrigatória/i)
  })
})

describe('perguntasEmFalta', () => {
  const escolha = pergunta({ id: 'q1', tipo: 'multipla_escolha', opcoes: ['Remuneração'] })
  const livre = pergunta({ id: 'q2', tipo: 'resposta_curta' })

  it('aponta a primeira que ficou em branco', () => {
    expect(
      perguntasEmFalta([escolha, livre], { q1: { ...respostaVazia(), opcao: 'Remuneração' } }).map(
        (p) => p.id,
      ),
    ).toEqual(['q2'])
  })

  it('tudo respondido não falta nada', () => {
    expect(
      perguntasEmFalta([escolha, livre], {
        q1: { ...respostaVazia(), opcao: 'Remuneração' },
        q2: { ...respostaVazia(), texto: 'o café' },
      }),
    ).toEqual([])
  })

  it('comentário sozinho não tira a pergunta da lista do que falta', () => {
    expect(
      perguntasEmFalta([escolha], { q1: { ...respostaVazia(), comentario: 'queria explicar' } }),
    ).toHaveLength(1)
  })

  it('a pergunta sem opções cadastradas não entra na conta — exigi-la prenderia a pessoa', () => {
    const semOpcoes = pergunta({ id: 'q3', tipo: 'selecao', opcoes: [] })
    expect(perguntasEmFalta([semOpcoes], {})).toEqual([])
  })
})

describe('paraItens', () => {
  const escolha = pergunta({ id: 'q1', tipo: 'multipla_escolha', opcoes: ['Remuneração'] })
  const escala = pergunta({ id: 'q2', tipo: 'escala', escala_min: 0, escala_max: 10 })
  const livre = pergunta({ id: 'q3', tipo: 'resposta_longa' })

  it('cada tipo vai no campo que a apuração lê', () => {
    const itens = paraItens(
      [escolha, escala, livre],
      {
        q1: { ...respostaVazia(), opcao: 'Remuneração' },
        q2: { ...respostaVazia(), valor: 8 },
        q3: { ...respostaVazia(), texto: 'obrigado por tudo' },
      },
    )
    expect(itens).toEqual([
      { pergunta_id: 'q1', valor_opcao: 'Remuneração' },
      { pergunta_id: 'q2', valor_num: 8 },
      { pergunta_id: 'q3', valor_texto: 'obrigado por tudo' },
    ])
  })

  it('o comentário viaja junto da resposta, e só quando existe', () => {
    const itens = paraItens([escolha], {
      q1: { ...respostaVazia(), opcao: 'Remuneração', comentario: '  faltou reajuste  ' },
    })
    expect(itens[0]).toEqual({
      pergunta_id: 'q1',
      valor_opcao: 'Remuneração',
      comentario: 'faltou reajuste',
    })
  })

  it('pergunta não respondida fica de fora do envio, não vai vazia', () => {
    expect(paraItens([escolha, livre], { q1: { ...respostaVazia(), opcao: 'Remuneração' } })).toEqual(
      [{ pergunta_id: 'q1', valor_opcao: 'Remuneração' }],
    )
  })
})

describe('o endereço do link', () => {
  it('termina com o nome da pessoa, legível no próprio endereço', () => {
    expect(linkDaSaida('https://portal.brl', 'tok123', 'Maria Eduarda de Souza')).toBe(
      'https://portal.brl/saida/tok123/maria-eduarda-de-souza',
    )
  })

  it('tira acento e pontuação do nome — o que sobra tem que caber numa URL', () => {
    expect(slugDoNome('José Antônio D’Ávila Jr.')).toBe('jose-antonio-d-avila-jr')
  })

  it('nome vazio não deixa o link terminar em barra solta', () => {
    expect(linkDaSaida('https://portal.brl', 'tok123', '   ')).toBe(
      'https://portal.brl/saida/tok123/colaborador',
    )
  })
})

describe('pessoasAtivasParaSaida', () => {
  const pessoas = [
    { id: 'b', nome: 'Beatriz', cargo: 'Analista' },
    { id: 'a', nome: 'Ana', cargo: null },
    { id: 'p', nome: 'Portal (admin)', protegido: true },
    { id: 'd', nome: 'Diego' },
  ]

  it('ordena por nome — é uma lista para achar gente, não para ler data de cadastro', () => {
    expect(pessoasAtivasParaSaida(pessoas, []).map((p) => p.nome)).toEqual([
      'Ana',
      'Beatriz',
      'Diego',
    ])
  })

  it('tira quem já está desligado: ativo é perfil sem linha em desligamentos', () => {
    expect(pessoasAtivasParaSaida(pessoas, [{ user_id: 'b' }]).map((p) => p.id)).toEqual(['a', 'd'])
  })

  it('a conta protegida nunca aparece — oferecê-la seria convidar ao erro', () => {
    expect(pessoasAtivasParaSaida(pessoas, []).some((p) => p.id === 'p')).toBe(false)
  })
})

describe('rotuloDaPessoa', () => {
  it('mostra o cargo junto quando existe, para desempatar nomes iguais', () => {
    expect(rotuloDaPessoa({ id: 'x', nome: 'Ana Souza', cargo: 'Consultora' })).toBe(
      'Ana Souza · Consultora',
    )
    expect(rotuloDaPessoa({ id: 'x', nome: 'Ana Souza', cargo: null })).toBe('Ana Souza')
  })
})
