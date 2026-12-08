import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'

/**
 * QUALQUER PESSOA AVALIA QUALQUER LÍDER — e não só o do próprio setor.
 *
 * A lista nunca filtrou por setor (`a360_pessoas_avaliaveis()` devolve o quadro
 * ativo inteiro, e `lideresAvaliaveis` só olha quem lidera), mas a TELA dizia o
 * contrário: o bloco 2 se chamava "Sua percepção sobre o seu líder direto" e o
 * select perguntava "Quem é o seu líder?". Quem é de Comercial lia aquilo como
 * "escolha o SEU líder" e nem procurava o líder de TI na lista — e o líder de
 * outro setor, com quem a pessoa trabalha todo dia, ficava sem retorno nenhum.
 *
 * Os líderes continuam sendo os mesmos: quem entra na lista é decisão de
 * `ehAvaliavelComoLider`, e esta mudança não afrouxa isso. O que muda é que a
 * tela deixa de sugerir uma restrição de setor que não existe, e passa a
 * mostrar o setor de cada líder — sem ele, dois nomes parecidos de setores
 * diferentes são a mesma linha na lista.
 */

const { apiFetch, ELENCO } = vi.hoisted(() => ({
  apiFetch: vi.fn(),
  ELENCO: [
    {
      id: 'u-ana',
      nome: 'Ana Souza',
      cargo: 'Consultora',
      setor: 'Comercial',
      papel: 'colaborador',
      lidera_alguem: false,
    },
    {
      id: 'u-thiago',
      nome: 'Thiago Valentin',
      cargo: 'Coordenador',
      setor: 'TI',
      papel: 'lider',
      lidera_alguem: true,
    },
    {
      id: 'u-dulce',
      nome: 'Dulce Ribeiro',
      cargo: 'Diretora de RH',
      setor: 'RH',
      papel: 'rh',
      lidera_alguem: true,
    },
    {
      id: 'u-ravell',
      nome: 'Ravell Nava',
      cargo: 'CEO',
      setor: null,
      papel: 'cfo',
      lidera_alguem: false,
    },
    {
      id: 'u-victoria',
      nome: 'Victoria Rodrigues',
      cargo: 'Assistente de RH',
      setor: 'RH',
      papel: 'rh',
      lidera_alguem: false,
    },
  ],
}))

/** Encadeamento mínimo do supabase-js: todo passo devolve um thenable. */
function consulta(dados: unknown[] = []) {
  const passo: Record<string, unknown> = {
    select: () => passo,
    eq: () => passo,
    in: () => passo,
    order: () => passo,
    limit: () => passo,
    maybeSingle: () => passo,
    single: () => passo,
    then: (ok: (r: { data: unknown[]; error: null }) => unknown) =>
      Promise.resolve({ data: dados, error: null }).then(ok),
  }
  return passo
}

vi.mock('../../../../shared/services/supabaseClient', () => ({
  supabase: {
    from: () => consulta(),
    rpc: (nome: string) => consulta(nome === 'a360_pessoas_avaliaveis' ? ELENCO : []),
  },
}))

vi.mock('../../../../shared/services/api', () => ({ apiFetch }))

/** Quem responde é a Ana, do Comercial — e não lidera ninguém. */
vi.mock('../../../auth/useAuth', () => ({
  useAuth: () => ({
    role: 'colaborador',
    realRole: 'colaborador',
    session: { user: { id: 'u-ana' } },
  }),
}))

import FeedbackPdiPage from '../FeedbackPdiPage'

/** O padrão do findBy é 1s, e a página inteira monta dentro deste teste. */
const ESPERA = { timeout: 5000 }

const CICLO = { id: 'c-1', titulo: '2º semestre de 2026', aberto: true, created_at: '2026-07-01' }

const CONSOLIDADO = {
  ciclo: '2º semestre de 2026',
  respondentes: 2,
  pendentes: null,
  auto: null,
  empresa: null,
  equipe: null,
  enps: null,
  minhaLideranca: { respostas: 0, medias: null, liberado: false },
  meusPares: { respostas: 0, medias: null, liberado: false },
}

beforeEach(() => {
  apiFetch.mockReset()
  apiFetch.mockImplementation((url: string) => {
    if (url.startsWith('/api/feedback-pdi/a360/ciclo')) return Promise.resolve({ ciclo: CICLO })
    if (url.startsWith('/api/feedback-pdi/a360/consolidado')) {
      return Promise.resolve({ consolidado: CONSOLIDADO })
    }
    return Promise.resolve({})
  })
})

/** Abre a aba e devolve o select de líder do primeiro bloco. */
async function selectDeLider(): Promise<HTMLElement> {
  render(<FeedbackPdiPage />)
  fireEvent.click(screen.getByRole('button', { name: 'Avaliação 360' }))
  return await screen.findByRole('combobox', { name: /Qual líder você está avaliando/ }, ESPERA)
}

describe('avaliar líder de qualquer setor', () => {
  it('oferece a quem é do Comercial o líder de TI', async () => {
    const select = await selectDeLider()
    expect(within(select).getByRole('option', { name: 'Thiago Valentin · TI' })).toBeInTheDocument()
  })

  it('oferece também a Diretora de RH, de outro setor ainda', async () => {
    const select = await selectDeLider()
    expect(within(select).getByRole('option', { name: 'Dulce Ribeiro · RH' })).toBeInTheDocument()
  })

  it('mostra o CEO sem setor pelo nome, sem sobra de separador', async () => {
    // Quem lidera por posição não tem setor na ficha; o rótulo não pode virar
    // "Ravell Nava · " só porque o campo veio nulo.
    const select = await selectDeLider()
    expect(within(select).getByRole('option', { name: 'Ravell Nava' })).toBeInTheDocument()
  })

  it('não passa a oferecer quem não lidera ninguém — os líderes são os mesmos', async () => {
    const select = await selectDeLider()
    expect(within(select).queryByRole('option', { name: /Victoria Rodrigues/ })).toBeNull()
    expect(within(select).queryByRole('option', { name: /Ana Souza/ })).toBeNull()
  })

  it('diz na tela que o líder avaliado pode ser de qualquer setor', async () => {
    // O bloco dizia "Sua percepção sobre o seu líder direto". Era essa frase, e
    // não a lista, que fazia a pessoa parar no líder do próprio setor.
    await selectDeLider()
    expect(screen.getByText(/qualquer líder da empresa, de qualquer setor/i)).toBeInTheDocument()
    expect(screen.queryByText('Sua percepção sobre o seu líder direto')).toBeNull()
  })
})
