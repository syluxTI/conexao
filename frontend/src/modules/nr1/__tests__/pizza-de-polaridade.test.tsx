import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { PERGUNTAS, textoDaPergunta } from '../lib'

/**
 * A PIZZA DE POSITIVAS × NEGATIVAS, NO PAINEL & PLANO DE AÇÃO.
 *
 * Três decisões estão sendo seguradas aqui:
 *
 *   1. TRÊS FATIAS, não duas. "Às vezes" é o meio da escala; empurrá-lo para um
 *      dos lados inflaria esse lado com resposta que ninguém deu.
 *   2. NADA É SÓ COR. O verde e o vermelho da régua do módulo não se separam em
 *      deuteranopia, então a fatia negativa leva hachura, cada fatia leva a
 *      porcentagem escrita e a tabela repete os números.
 *   3. O K-ANONIMATO CONTINUA VALENDO. Ciclo sem afirmação liberada não desenha
 *      pizza vazia — diz que foi suprimido.
 */

const CICLO = {
  id: 'c-1',
  titulo: 'Ciclo 2026.1',
  status: 'aberto',
  data_abertura: '2026-09-01',
  data_fechamento: null,
  created_at: '2026-09-01T12:00:00Z',
}

const KPIS = {
  total: 20,
  indice_medio: 3.1,
  n_alto: 4,
  n_moderado: 10,
  n_baixo: 6,
  n_assedio: 1,
  total_participacao: 20,
}

/**
 * As 18 afirmações agregadas; cada uma com 20 respostas.
 *
 * Três patamares de propósito: a afirmação 1 é a mais dolorida (15 negativas),
 * a 5 vem em seguida (9) e as outras 16 empatam em 4. Sem o patamar do meio, a
 * ordenação da tabela seria indistinguível da ordem do formulário — o empate
 * preserva a ordem de entrada, e o teste passaria sem medir nada.
 */
const PERGUNTAS_AGREGADAS = PERGUNTAS.map((q, i) => {
  const negativas = i === 0 ? 15 : i === 4 ? 9 : 4
  return {
    pergunta: i + 1,
    dimensao: q.d,
    positivas: 20 - negativas - 4,
    neutras: 4,
    negativas,
    n: 20,
  }
})

/**
 * As mesmas 18 afirmações quebradas em dois setores.
 *
 * Tecnologia tem 2 respondentes (o caso que o recorte por setor tornou comum: a
 * empresa tem base suficiente, o setor não) e Comercial tem 18. Os dois somam
 * os 20 de `PERGUNTAS_AGREGADAS`, então o consolidado e o recorte fecham.
 */
const POR_SETOR = PERGUNTAS.flatMap((q, i) => {
  const negTotal = i === 0 ? 15 : i === 4 ? 9 : 4
  // Tecnologia leva 2 das negativas quando há o que levar.
  const negTec = Math.min(2, negTotal)
  return [
    {
      setor: 'Tecnologia',
      pergunta: i + 1,
      dimensao: q.d,
      positivas: 2 - negTec,
      neutras: 0,
      negativas: negTec,
      n: 2,
    },
    {
      setor: 'Comercial',
      pergunta: i + 1,
      dimensao: q.d,
      positivas: 18 - (negTotal - negTec) - 4,
      neutras: 4,
      negativas: negTotal - negTec,
      n: 18,
    },
  ]
})

const { apiFetch, dados } = vi.hoisted(() => ({
  apiFetch: vi.fn(),
  dados: { pergunta: [] as unknown[], perguntaSetor: [] as unknown[] },
}))

function consulta(linhas: () => unknown[]) {
  const passo: Record<string, unknown> = {
    select: () => passo,
    eq: () => passo,
    in: () => passo,
    order: () => passo,
    gte: () => passo,
    lte: () => passo,
    maybeSingle: () => ({
      then: (ok: (r: { data: unknown; error: null }) => unknown) =>
        Promise.resolve({ data: null, error: null }).then(ok),
    }),
    then: (ok: (r: { data: unknown[]; error: null }) => unknown) =>
      Promise.resolve({ data: linhas(), error: null }).then(ok),
  }
  return passo
}

vi.mock('../../../shared/services/supabaseClient', () => ({
  supabase: {
    from: (tabela: string) => consulta(() => (tabela === 'nr1_ciclos' ? [CICLO] : [])),
    rpc: () => consulta(() => []),
  },
}))
vi.mock('../../../shared/services/api', () => ({ apiFetch }))
vi.mock('../../auth/useAuth', () => ({
  useAuth: () => ({
    role: 'rh',
    realRole: 'rh',
    funcao: null,
    session: { user: { id: 'u-1' } },
  }),
}))

const { default: Nr1Page } = await import('../pages/Nr1Page')

/**
 * O número em destaque do bloco (% de negativas do recorte).
 *
 * Buscado pela classe, e não por texto: a mesma porcentagem aparece de
 * propósito no destaque, dentro da fatia e na legenda — a redundância é o que
 * torna o gráfico legível sem depender da cor, e `getByText` acharia as três.
 */
function destaque(): string {
  return document.querySelector('.nr1-pz-hero b')?.textContent ?? ''
}

/**
 * As 18 afirmações vindas de `n` respondentes, todas respondidas no mesmo polo.
 *
 * `n` é igual nas 18 de propósito: toda resposta preenche o questionário
 * inteiro, então é assim que o banco devolve — e é de `n` que a tela tira o
 * número de respondentes.
 */
function comRespondentes(n: number, polo: 'positiva' | 'negativa' = 'positiva') {
  return PERGUNTAS.map((q, i) => ({
    pergunta: i + 1,
    dimensao: q.d,
    positivas: polo === 'positiva' ? n : 0,
    neutras: 0,
    negativas: polo === 'negativa' ? n : 0,
    n,
  }))
}

/** O mesmo, num setor só — para o consolidado e o recorte não se contradizerem. */
function comRespondentesNoSetor(n: number, polo: 'positiva' | 'negativa' = 'positiva') {
  return comRespondentes(n, polo).map((l) => ({ ...l, setor: 'Tecnologia' }))
}

/** O caso-limite que a 0095 liberou: um respondente só. */
function umRespondente(polo: 'positiva' | 'negativa' = 'positiva') {
  return comRespondentes(1, polo)
}

async function abrirPainel() {
  render(<Nr1Page />)
  fireEvent.click(await screen.findByRole('button', { name: 'Painel & plano de ação' }))
  await screen.findByText('Positivas × negativas nas 18 afirmações')
}

describe('a pizza de positivas × negativas do painel', () => {
  beforeEach(() => {
    dados.pergunta = PERGUNTAS_AGREGADAS
    dados.perguntaSetor = POR_SETOR
    apiFetch.mockReset()
    apiFetch.mockImplementation((rota: string) => {
      if (rota.startsWith('/api/nr1/agregado')) {
        return Promise.resolve({
          dimensao: [],
          setor: [],
          pergunta: dados.pergunta,
          perguntaSetor: dados.perguntaSetor,
          kpis: KPIS,
        })
      }
      return Promise.resolve({ ok: true })
    })
  })

  it('desenha o gráfico com as três fatias da escala', async () => {
    await abrirPainel()
    const pizza = await screen.findByRole('img', { name: /Polaridade das respostas/ })
    // Um <circle> por fatia — positiva, neutra e negativa.
    expect(pizza.querySelectorAll('circle')).toHaveLength(3)
  })

  /**
   * "Às vezes" não pode ser dissolvido nos outros dois: é resposta que existe e
   * tem significado próprio (acontece, sem virar rotina).
   */
  it('mantém a fatia neutra separada das outras duas', async () => {
    await abrirPainel()
    expect(screen.getByText('Neutra')).toBeInTheDocument()
    expect(screen.getByText('Às vezes')).toBeInTheDocument()
    expect(screen.getByText('Nunca · Raramente')).toBeInTheDocument()
    expect(screen.getByText('Frequentemente · Sempre')).toBeInTheDocument()
  })

  /** A informação não pode existir só na cor — o par verde/vermelho não se separa em deuteranopia. */
  it('marca a fatia negativa com textura, além da cor', async () => {
    await abrirPainel()
    const pizza = await screen.findByRole('img', { name: /Polaridade das respostas/ })
    expect(pizza.querySelector('pattern')).not.toBeNull()
    const comHachura = Array.from(pizza.querySelectorAll('circle')).filter((c) =>
      (c.getAttribute('stroke') ?? '').startsWith('url(#'),
    )
    expect(comHachura).toHaveLength(1)
  })

  it('escreve a porcentagem dentro de cada fatia, não só na legenda', async () => {
    await abrirPainel()
    const pizza = await screen.findByRole('img', { name: /Polaridade das respostas/ })
    const rotulos = Array.from(pizza.querySelectorAll('text')).map((t) => t.textContent)
    expect(rotulos.length).toBeGreaterThan(0)
    for (const r of rotulos) expect(r).toMatch(/^\d+%$/)
  })

  /** O leitor de tela precisa de um resumo: o desenho é uma imagem só. */
  it('descreve o gráfico em texto para quem não o enxerga', async () => {
    await abrirPainel()
    const pizza = await screen.findByRole('img', { name: /Polaridade das respostas/ })
    const rotulo = pizza.getAttribute('aria-label') ?? ''
    expect(rotulo).toMatch(/Positiva \d+%/)
    expect(rotulo).toMatch(/Neutra \d+%/)
    expect(rotulo).toMatch(/Negativa \d+%/)
    expect(rotulo).toMatch(/Total de \d+ respostas/)
  })

  it('soma as 18 afirmações no gráfico consolidado', async () => {
    await abrirPainel()
    // 18 × 20 = 360 respostas. Negativas: 15 + 9 + (16 × 4) = 88, ou 24%.
    expect(destaque()).toBe('24%')
    expect(screen.getByText(/360 respostas/)).toBeInTheDocument()
  })

  it('permite focar o gráfico numa afirmação só', async () => {
    await abrirPainel()
    fireEvent.change(screen.getByLabelText(/Afirmação/), { target: { value: '1' } })
    // A afirmação 1 tem 15 de 20 negativas = 75%.
    expect(destaque()).toBe('75%')
    expect(screen.getByText(/Base: 20 respostas/)).toBeInTheDocument()
  })

  it('repete os números da pizza em texto na legenda', async () => {
    await abrirPainel()
    expect(screen.getByText('Positiva')).toBeInTheDocument()
    expect(screen.getByText('Negativa')).toBeInTheDocument()
    // Contagem absoluta, e não só a fatia proporcional.
    expect(screen.getByText(/88 resp\./)).toBeInTheDocument()
  })

  /** Ciclo sem resposta nenhuma não desenha pizza vazia — diz que está vazio. */
  it('avisa que ninguém respondeu em vez de desenhar um gráfico vazio', async () => {
    dados.pergunta = []
    dados.perguntaSetor = []
    await abrirPainel()
    expect(screen.getByText(/Ninguém respondeu a autoavaliação neste ciclo ainda/)).toBeInTheDocument()
    expect(screen.queryByRole('img', { name: /Polaridade das respostas/ })).toBeNull()
  })

  /* ─────────── Base pequena: o gráfico aparece, e avisa o que é ─────────── */

  /**
   * A decisão de produto da migration 0095: o bloco deixa de suprimir recorte
   * pequeno e passa a aparecer desde a primeira resposta. O piso de 5 continua
   * valendo para a matriz de risco, os KPIs e o recorte por setor.
   */
  it('desenha o gráfico com uma resposta só', async () => {
    dados.pergunta = umRespondente()
    dados.perguntaSetor = comRespondentesNoSetor(1)
    await abrirPainel()
    expect(await screen.findByRole('img', { name: /Polaridade das respostas/ })).toBeInTheDocument()
  })

  /**
   * Com um respondente, as 18 linhas SÃO as respostas dele, item a item — e
   * quem está lendo precisa saber disso antes de olhar os números, não depois.
   */
  it('avisa que o gráfico deixou de ser anônimo quando só uma pessoa respondeu', async () => {
    dados.pergunta = umRespondente()
    dados.perguntaSetor = comRespondentesNoSetor(1)
    await abrirPainel()
    expect(screen.getByText(/Só uma pessoa respondeu este ciclo/)).toBeInTheDocument()
    expect(screen.getByText(/é a resposta dessa pessoa/)).toBeInTheDocument()
  })

  it('mantém o aviso enquanto a base for menor que cinco pessoas', async () => {
    dados.pergunta = comRespondentes(4)
    dados.perguntaSetor = comRespondentesNoSetor(4)
    await abrirPainel()
    expect(screen.getByText(/Apenas 4 pessoas responderam este ciclo/)).toBeInTheDocument()
  })

  /** A partir de 5 o gráfico volta a ser agregado — o aviso sai da frente. */
  it('não avisa nada quando a base já protege o anonimato', async () => {
    dados.pergunta = comRespondentes(5)
    dados.perguntaSetor = comRespondentesNoSetor(5)
    await abrirPainel()
    expect(screen.queryByText(/deixou de ser|não protege mais o anonimato/)).toBeNull()
    expect(await screen.findByRole('img', { name: /Polaridade das respostas/ })).toBeInTheDocument()
  })

  /** Uma resposta = uma fatia só; nada de pizza fatiada em três com zeros. */
  it('desenha uma fatia só quando a única resposta é toda do mesmo polo', async () => {
    dados.pergunta = umRespondente('negativa')
    dados.perguntaSetor = comRespondentesNoSetor(1, 'negativa')
    await abrirPainel()
    const pizza = await screen.findByRole('img', { name: /Polaridade das respostas/ })
    expect(pizza.querySelectorAll('circle')).toHaveLength(1)
    expect(destaque()).toBe('100%')
  })

  it('explica qual resposta conta como negativa', async () => {
    await abrirPainel()
    expect(screen.getByText(/Negativa = “Frequentemente” ou\s*“Sempre”/)).toBeInTheDocument()
  })

  /* ──────────────── O cruzamento setor × afirmação (0097) ───────────────── */

  it('oferece os setores que têm resposta neste ciclo', async () => {
    await abrirPainel()
    const select = screen.getByLabelText('Setor')
    const opcoes = Array.from(select.querySelectorAll('option')).map((o) => o.textContent)
    expect(opcoes).toEqual(['Todos os setores', 'Comercial', 'Tecnologia'])
  })

  /**
   * A lista sai dos DADOS do ciclo, e não da constante `SETORES` da lib: esta
   * oferece onze opções a quem responde, e um setor sem resposta nenhuma viraria
   * uma escolha que só produz gráfico vazio.
   */
  it('não oferece setor que ninguém do ciclo escolheu', async () => {
    await abrirPainel()
    const opcoes = Array.from(
      screen.getByLabelText('Setor').querySelectorAll('option'),
    ).map((o) => o.textContent)
    expect(opcoes).not.toContain('Marketing')
    expect(opcoes).not.toContain('Eventos')
  })

  it('recorta o gráfico pelo setor escolhido', async () => {
    await abrirPainel()
    // Consolidado: 88 negativas de 360 = 24%.
    expect(destaque()).toBe('24%')

    fireEvent.change(screen.getByLabelText('Setor'), { target: { value: 'Tecnologia' } })
    // Tecnologia: 2 pessoas × 18 = 36 respostas; negativas 2+2+(16×2) = 36... a
    // fixture dá min(2, negTotal) por afirmação, então 2 em todas as 18 = 36.
    expect(destaque()).toBe('100%')
    expect(screen.getByText(/Base: 36 respostas/)).toBeInTheDocument()
    expect(screen.getByText(/Setor: Tecnologia/)).toBeInTheDocument()
  })

  /** É o pedido literal: escolho o setor, depois a pergunta, e vejo o gráfico. */
  it('cruza o setor com a afirmação escolhida', async () => {
    await abrirPainel()
    fireEvent.change(screen.getByLabelText('Setor'), { target: { value: 'Comercial' } })
    fireEvent.change(screen.getByLabelText(/Afirmação/), { target: { value: '1' } })
    // Comercial na afirmação 1: 15 negativas no total menos as 2 de Tecnologia
    // = 13, de 18 pessoas = 72%.
    expect(destaque()).toBe('72%')
    expect(screen.getByText(/Base: 18 respostas/)).toBeInTheDocument()
  })

  it('volta ao consolidado ao escolher "Todos os setores"', async () => {
    await abrirPainel()
    fireEvent.change(screen.getByLabelText('Setor'), { target: { value: 'Tecnologia' } })
    expect(destaque()).toBe('100%')
    fireEvent.change(screen.getByLabelText('Setor'), { target: { value: '' } })
    expect(destaque()).toBe('24%')
  })

  /**
   * O caso que o recorte por setor tornou comum: a empresa tem base suficiente
   * (20 pessoas) e o setor não (2). O aviso é do RECORTE, não do ciclo.
   */
  it('avisa quando o SETOR escolhido tem base pequena, mesmo com o ciclo cheio', async () => {
    await abrirPainel()
    expect(screen.queryByText(/não protege mais o anonimato/)).toBeNull()

    fireEvent.change(screen.getByLabelText('Setor'), { target: { value: 'Tecnologia' } })
    expect(screen.getByText(/Apenas 2 pessoas responderam em Tecnologia/)).toBeInTheDocument()
  })

  /**
   * Buscado pela classe, e não por texto: o enunciado também aparece dentro das
   * `<option>` do seletor, então `getByText` acharia a opção e o teste passaria
   * sem o bloco existir.
   */
  it('escreve a afirmação por extenso quando o recorte é de uma só', async () => {
    await abrirPainel()
    expect(document.querySelector('.nr1-pz-texto')).toBeNull()

    fireEvent.change(screen.getByLabelText(/Afirmação/), { target: { value: '7' } })
    const texto = document.querySelector('.nr1-pz-texto')
    expect(texto).not.toBeNull()
    expect(texto?.textContent).toContain(textoDaPergunta(7))
  })

  /* ─────────────── A listagem das 18, que saiu da tela ──────────────────── */

  /**
   * A tabela "as 18 afirmações, uma a uma" foi removida a pedido. O teste fica
   * como trava: ela não deve voltar por acidente junto de outra mudança.
   */
  it('não lista mais as 18 afirmações numa tabela dentro do bloco', async () => {
    await abrirPainel()
    expect(screen.queryByText('As 18 afirmações, uma a uma')).toBeNull()
    expect(document.querySelectorAll('.nr1-pz-barra')).toHaveLength(0)
  })
})
