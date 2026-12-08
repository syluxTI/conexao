import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'

/**
 * O FILTRO POR MÊS de "Liderança por líder".
 *
 * O bloco mostrava o ciclo inteiro — e um ciclo é de seis meses. Para saber se
 * a conversa que o RH teve com um líder em agosto mudou alguma coisa, é preciso
 * olhar setembro sozinho, e a média do ciclo não responde isso.
 *
 * Quem recorta é o SERVIDOR (`?mes=`); esta tela manda o parâmetro e mostra o
 * que volta. O que se testa aqui é o contrato entre os dois, e os três jeitos
 * de ele se quebrar sem ninguém notar:
 *
 *   - as opções do seletor virem do recorte, e sumirem ao escolher um mês;
 *   - o detalhe de um líder ignorar o mês e mostrar o ciclo todo;
 *   - o detalhe JÁ BAIXADO sobreviver à troca de mês, e aparecer ao lado de
 *     uma média que é de outro período.
 */

const { apiFetch } = vi.hoisted(() => ({ apiFetch: vi.fn() }))

function consulta() {
  const passo: Record<string, unknown> = {
    select: () => passo,
    eq: () => passo,
    in: () => passo,
    order: () => passo,
    limit: () => passo,
    maybeSingle: () => passo,
    single: () => passo,
    then: (ok: (r: { data: unknown[]; error: null }) => unknown) =>
      Promise.resolve({ data: [], error: null }).then(ok),
  }
  return passo
}

vi.mock('../../../../shared/services/supabaseClient', () => ({
  supabase: { from: () => consulta(), rpc: () => consulta() },
}))
vi.mock('../../../../shared/services/api', () => ({ apiFetch }))
vi.mock('../../../auth/useAuth', () => ({
  useAuth: () => ({ role: 'rh', realRole: 'rh', session: { user: { id: 'u-rh' } } }),
}))

import FeedbackPdiPage from '../FeedbackPdiPage'

/** A página inteira monta dentro do teste; 1s não basta com a suíte em paralelo. */
const ESPERA = { timeout: 5000 }

const CICLO = { id: 'c-1', titulo: '2º semestre de 2026', aberto: true, created_at: '2026-07-01' }

const CONSOLIDADO = {
  ciclo: '2º semestre de 2026',
  respondentes: 4,
  pendentes: 1,
  auto: [4, 4, 4, 4, 4, 4],
  empresa: [4, 4, 4, 4, 4, 4],
  enps: 9,
  minhaLideranca: { respostas: 0, medias: null, liberado: false },
  meusPares: { respostas: 0, medias: null, liberado: false },
}

const MESES = ['2026-09', '2026-08']

/** O que a API devolve para o ciclo inteiro e para cada mês. */
const POR_MES: Record<string, { lideres: unknown[]; meses: string[]; respondentes: number }> = {
  '': {
    lideres: [
      { lider_id: 'l-1', nome: 'Marina Souza', respostas: 3, media: 4.2 },
      { lider_id: 'l-2', nome: 'Otávio Dias', respostas: 2, media: 3.1 },
    ],
    meses: MESES,
    respondentes: 4,
  },
  '2026-09': {
    lideres: [{ lider_id: 'l-1', nome: 'Marina Souza', respostas: 1, media: 4.8 }],
    meses: MESES,
    respondentes: 1,
  },
  '2026-08': { lideres: [], meses: MESES, respondentes: 0 },
}

const AVALIACOES_DO_CICLO = [
  {
    respondente_id: 'p-1',
    nome: 'Caio Prado',
    notas: [5, 4, 5, 4, 3, 5],
    media: 4.3,
    manter: 'As dailies curtas de segunda',
    melhorar: null,
    comentario: null,
  },
  {
    respondente_id: 'p-2',
    nome: 'Helena Rocha',
    notas: [4, 4, 4, 4, 4, 4],
    media: 4,
    manter: null,
    melhorar: 'Dar retorno mais rápido',
    comentario: null,
  },
]

const AVALIACOES_DE_SETEMBRO = [AVALIACOES_DO_CICLO[0]]

/** As URLs que a tela pediu para os líderes — é nelas que o `?mes=` aparece. */
function urlsDeLideres(): string[] {
  return apiFetch.mock.calls
    .map((c) => String(c[0]))
    .filter((u) => u.startsWith('/api/feedback-pdi/a360/lideres'))
}

beforeEach(() => {
  apiFetch.mockReset()
  apiFetch.mockImplementation((url: string) => {
    if (url.startsWith('/api/feedback-pdi/a360/ciclo')) return Promise.resolve({ ciclo: CICLO })
    if (url.startsWith('/api/feedback-pdi/a360/consolidado')) {
      return Promise.resolve({ consolidado: CONSOLIDADO })
    }
    if (url === '/api/feedback-pdi/a360/auto') return Promise.resolve({ autoavaliacoes: [] })
    if (url.startsWith('/api/feedback-pdi/a360/respondentes')) {
      return Promise.resolve({ respondentes: [] })
    }
    // O detalhe de um líder: '/lideres/<id>/respostas[?mes=]'
    if (url.includes('/respostas')) {
      return Promise.resolve({
        avaliacoes: url.includes('mes=2026-09') ? AVALIACOES_DE_SETEMBRO : AVALIACOES_DO_CICLO,
      })
    }
    if (url.startsWith('/api/feedback-pdi/a360/lideres')) {
      const mes = new URL(url, 'http://x').searchParams.get('mes') ?? ''
      return Promise.resolve(POR_MES[mes] ?? { lideres: [], meses: MESES, respondentes: 0 })
    }
    return Promise.resolve({})
  })
})

async function abrirA360() {
  render(<FeedbackPdiPage />)
  fireEvent.click(screen.getByRole('button', { name: 'Avaliação 360' }))
  await screen.findByRole('button', { name: /Marina Souza/ }, ESPERA)
}

function seletorDeMes(): HTMLSelectElement {
  return screen.getByRole('combobox', { name: 'Filtrar por mês' }) as HTMLSelectElement
}

describe('o seletor de mês', () => {
  it('oferece o ciclo inteiro e cada mês que teve avaliação', async () => {
    await abrirA360()
    const opcoes = within(seletorDeMes())
      .getAllByRole('option')
      .map((o) => o.textContent)
    expect(opcoes).toEqual(['Todo o ciclo', 'Setembro de 2026', 'Agosto de 2026'])
  })

  it('abre em "todo o ciclo" — é o que a tela mostrava antes de existir filtro', async () => {
    await abrirA360()
    expect(seletorDeMes().value).toBe('')
    expect(urlsDeLideres()[0]).toBe('/api/feedback-pdi/a360/lideres')
  })

  it('escolher um mês refaz a chamada com o recorte', async () => {
    await abrirA360()
    fireEvent.change(seletorDeMes(), { target: { value: '2026-09' } })
    await waitFor(() =>
      expect(urlsDeLideres()).toContain('/api/feedback-pdi/a360/lideres?mes=2026-09'),
    )
  })

  it('as opções NÃO encolhem ao filtrar — senão não haveria volta para os outros meses', async () => {
    await abrirA360()
    fireEvent.change(seletorDeMes(), { target: { value: '2026-09' } })
    await waitFor(() => expect(screen.queryByRole('button', { name: /Otávio/ })).toBeNull())
    expect(within(seletorDeMes()).getAllByRole('option')).toHaveLength(3)
  })

  it('mostra só os líderes avaliados naquele mês', async () => {
    await abrirA360()
    expect(screen.getByRole('button', { name: /Otávio Dias/ })).toBeInTheDocument()
    fireEvent.change(seletorDeMes(), { target: { value: '2026-09' } })
    await waitFor(() => expect(screen.queryByRole('button', { name: /Otávio Dias/ })).toBeNull())
    expect(screen.getByRole('button', { name: /Marina Souza/ })).toBeInTheDocument()
  })

  it('a média mostrada é a do mês, e não a do ciclo', async () => {
    await abrirA360()
    expect(screen.getByRole('button', { name: /Marina Souza/ })).toHaveTextContent('4,2')
    fireEvent.change(seletorDeMes(), { target: { value: '2026-09' } })
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /Marina Souza/ })).toHaveTextContent('4,8'),
    )
  })

  it('mês sem avaliação nenhuma diz isso, nomeando o mês', async () => {
    await abrirA360()
    fireEvent.change(seletorDeMes(), { target: { value: '2026-08' } })
    await waitFor(() =>
      expect(screen.getByText(/Ninguém avaliou líder nenhum em agosto de 2026/)).toBeInTheDocument(),
    )
  })
})

describe('o total de pessoas que avaliaram', () => {
  it('aparece no cabeçalho do bloco', async () => {
    await abrirA360()
    expect(screen.getByText('4 pessoas avaliaram')).toBeInTheDocument()
  })

  it('acompanha o mês escolhido', async () => {
    await abrirA360()
    fireEvent.change(seletorDeMes(), { target: { value: '2026-09' } })
    await waitFor(() => expect(screen.getByText('1 pessoa avaliou')).toBeInTheDocument())
  })

  it('o singular é "pessoa avaliou", e não "1 pessoas avaliaram"', async () => {
    await abrirA360()
    fireEvent.change(seletorDeMes(), { target: { value: '2026-09' } })
    await waitFor(() => expect(screen.queryByText(/^1 pessoas/)).toBeNull())
  })

  it('zero também é resposta: o mês vazio mostra zero, e não some', async () => {
    await abrirA360()
    fireEvent.change(seletorDeMes(), { target: { value: '2026-08' } })
    await waitFor(() => expect(screen.getByText('0 pessoas avaliaram')).toBeInTheDocument())
  })
})

describe('o detalhe de um líder sob o filtro', () => {
  it('leva o mesmo mês da lista', async () => {
    await abrirA360()
    fireEvent.change(seletorDeMes(), { target: { value: '2026-09' } })
    await waitFor(() => expect(screen.queryByRole('button', { name: /Otávio/ })).toBeNull())
    fireEvent.click(screen.getByRole('button', { name: /Marina Souza/ }))
    await waitFor(() =>
      expect(
        apiFetch.mock.calls.some((c) => String(c[0]) === '/api/feedback-pdi/a360/lideres/l-1/respostas?mes=2026-09'),
      ).toBe(true),
    )
  })

  it('mostra quem avaliou naquele mês, e não o ciclo inteiro', async () => {
    await abrirA360()
    fireEvent.change(seletorDeMes(), { target: { value: '2026-09' } })
    await waitFor(() => expect(screen.queryByRole('button', { name: /Otávio/ })).toBeNull())
    fireEvent.click(screen.getByRole('button', { name: /Marina Souza/ }))
    expect(await screen.findByText('Caio Prado', {}, ESPERA)).toBeInTheDocument()
    expect(screen.queryByText('Helena Rocha')).toBeNull()
  })

  it('trocar de mês fecha o líder aberto, em vez de deixar o detalhe antigo na tela', async () => {
    await abrirA360()
    fireEvent.click(screen.getByRole('button', { name: /Marina Souza/ }))
    expect(await screen.findByText('Helena Rocha', {}, ESPERA)).toBeInTheDocument()
    fireEvent.change(seletorDeMes(), { target: { value: '2026-09' } })
    await waitFor(() => expect(screen.queryByText('Helena Rocha')).toBeNull())
  })

  it('reabrir depois de trocar de mês refaz a chamada: o cache é por líder, não por mês', async () => {
    await abrirA360()
    fireEvent.click(screen.getByRole('button', { name: /Marina Souza/ }))
    await screen.findByText('Helena Rocha', {}, ESPERA)
    fireEvent.change(seletorDeMes(), { target: { value: '2026-09' } })
    await waitFor(() => expect(screen.queryByText('Helena Rocha')).toBeNull())
    fireEvent.click(screen.getByRole('button', { name: /Marina Souza/ }))
    // Sem a limpeza do cache, Helena voltaria — ela é de agosto.
    expect(await screen.findByText('Caio Prado', {}, ESPERA)).toBeInTheDocument()
    expect(screen.queryByText('Helena Rocha')).toBeNull()
  })
})

describe('a janela entre os dois deploys', () => {
  /**
   * A Netlify publica o frontend e o Actions publica a edge function, em
   * momentos diferentes. Nessa janela esta tela já pede o filtro a uma API que
   * ainda responde o formato antigo — e ela tem que continuar de pé.
   */
  beforeEach(() => {
    apiFetch.mockImplementation((url: string) => {
      if (url.startsWith('/api/feedback-pdi/a360/ciclo')) return Promise.resolve({ ciclo: CICLO })
      if (url.startsWith('/api/feedback-pdi/a360/consolidado')) {
        return Promise.resolve({ consolidado: CONSOLIDADO })
      }
      if (url === '/api/feedback-pdi/a360/auto') return Promise.resolve({ autoavaliacoes: [] })
      if (url.startsWith('/api/feedback-pdi/a360/respondentes')) {
        return Promise.resolve({ respondentes: [] })
      }
      if (url.includes('/respostas')) return Promise.resolve({ avaliacoes: AVALIACOES_DO_CICLO })
      if (url.startsWith('/api/feedback-pdi/a360/lideres')) {
        // O formato ANTIGO: só `lideres`, sem `meses` nem `respondentes`.
        return Promise.resolve({ lideres: POR_MES[''].lideres })
      }
      return Promise.resolve({})
    })
  })

  it('a lista de líderes continua aparecendo', async () => {
    await abrirA360()
    expect(screen.getByRole('button', { name: /Otávio Dias/ })).toBeInTheDocument()
  })

  it('sem os meses não há seletor — melhor nenhum filtro que um filtro vazio', async () => {
    await abrirA360()
    expect(screen.queryByRole('combobox', { name: 'Filtrar por mês' })).toBeNull()
  })

  it('sem o total, a pílula some em vez de mentir "0 pessoas avaliaram"', async () => {
    await abrirA360()
    expect(screen.queryByText(/pessoas avaliaram|pessoa avaliou/)).toBeNull()
  })
})
