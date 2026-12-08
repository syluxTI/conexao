import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'

/**
 * TÓPICO 5 DA 360 — "Avaliação do seu time", bloco de trabalho em equipe.
 *
 * Seis afirmações sobre o SETOR de quem responde, na mesma escala de 1 a 5 dos
 * outros blocos. É obrigatório como a autoavaliação e a empresa: é percepção do
 * coletivo, e um bloco que metade do time pula devolve média de quem quis
 * responder, não do time.
 *
 * As perguntas estão escritas aqui por extenso, e não importadas de `lib.ts`:
 * o texto é o que o RH pediu, e o teste é o que segura a redação.
 */

const { apiFetch, auth, ELENCO } = vi.hoisted(() => ({
  apiFetch: vi.fn(),
  auth: { role: 'colaborador', realRole: 'colaborador', session: { user: { id: 'u-1' } } },
  ELENCO: [
    {
      id: 'u-lider',
      nome: 'Marina Souza',
      cargo: 'Coordenadora',
      setor: 'Comercial',
      papel: 'lider',
      lidera_alguem: true,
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

vi.mock('../../../auth/useAuth', () => ({ useAuth: () => auth }))

import FeedbackPdiPage from '../FeedbackPdiPage'

/** A página inteira monta aqui dentro; o padrão de 1s do findBy não basta. */
const ESPERA = { timeout: 5000 }

const PERGUNTAS_DO_TIME = [
  'Quando preciso de ajuda, encontro apoio no meu setor.',
  'Sinto-me à vontade para discordar e apontar problemas aqui.',
  'As informações que preciso para trabalhar circulam bem.',
  'A carga é distribuída de forma justa, todos assumem sua parte.',
  'Quando erramos, tratamos como aprendizado, não como caça ao culpado.',
  'Confio na entrega dos meus colegas.',
]

const CICLO = { id: 'c-1', titulo: '2º semestre de 2026', aberto: true, created_at: '2026-07-01' }

const CONSOLIDADO_BASE = {
  ciclo: '2º semestre de 2026',
  respondentes: 4,
  pendentes: 1,
  auto: [4, 4, 4, 4, 4, 4],
  empresa: [4, 4, 4, 4, 4, 4],
  enps: 9,
  minhaLideranca: { respostas: 0, medias: null, liberado: false },
  meusPares: { respostas: 0, medias: null, liberado: false },
}

let consolidado: Record<string, unknown> = CONSOLIDADO_BASE
/** O que o POST devolve. O servidor novo confirma que gravou o tópico 5. */
let respostaDoEnvio: Record<string, unknown> = { ok: true, equipe: true }

beforeEach(() => {
  auth.role = 'colaborador'
  auth.realRole = 'colaborador'
  consolidado = CONSOLIDADO_BASE
  respostaDoEnvio = { ok: true, equipe: true }
  apiFetch.mockReset()
  apiFetch.mockImplementation((url: string) => {
    if (url === '/api/feedback-pdi/a360/respostas') return Promise.resolve(respostaDoEnvio)
    if (url.startsWith('/api/feedback-pdi/a360/ciclo')) return Promise.resolve({ ciclo: CICLO })
    if (url.startsWith('/api/feedback-pdi/a360/consolidado')) return Promise.resolve({ consolidado })
    if (url === '/api/feedback-pdi/a360/auto') return Promise.resolve({ autoavaliacoes: [] })
    if (url === '/api/feedback-pdi/a360/lideres') return Promise.resolve({ lideres: [] })
    if (url.startsWith('/api/feedback-pdi/a360/respondentes')) {
      return Promise.resolve({ respondentes: [] })
    }
    return Promise.resolve({})
  })
})

/** Abre a aba e espera o formulário do ciclo — a prova de que o 360 carregou. */
async function abrirA360(): Promise<HTMLElement> {
  const { container } = render(<FeedbackPdiPage />)
  fireEvent.click(screen.getByRole('button', { name: 'Avaliação 360' }))
  await screen.findByText('1. Autoavaliação', undefined, ESPERA)
  return container
}

/** Os radios de um bloco, agrupados por pergunta, na ordem da tela. */
function radiosDoBloco(container: HTMLElement, prefixo: string): HTMLInputElement[][] {
  const todos = [
    ...container.querySelectorAll<HTMLInputElement>(`input[type="radio"][name^="${prefixo}"]`),
  ]
  const porNome = new Map<string, HTMLInputElement[]>()
  for (const r of todos) porNome.set(r.name, [...(porNome.get(r.name) ?? []), r])
  return [...porNome.values()]
}

/** Marca, em cada pergunta do bloco, a nota da mesma posição em `notas`. */
function responder(container: HTMLElement, prefixo: string, notas: number[]) {
  radiosDoBloco(container, prefixo).forEach((opcoes, i) => {
    const alvo = opcoes.find((r) => r.value === String(notas[i]))
    if (alvo) fireEvent.click(alvo)
  })
}

/** Tudo o que é obrigatório FORA do tópico 5. */
async function responderOsOutrosBlocos(container: HTMLElement) {
  responder(container, 'a3-auto-', [4, 4, 4, 4, 4, 4])
  responder(container, 'a3-lider-', [4, 4, 4, 4, 4, 4])
  responder(container, 'a3-emp-', [4, 4, 4, 4, 4, 4])
  const lider = await screen.findByRole('combobox', { name: /Qual líder você está avaliando/ }, ESPERA)
  // A Marina também está no select de pares; a busca fica dentro do de líder.
  await within(lider).findByRole('option', { name: 'Marina Souza · Comercial' }, ESPERA)
  fireEvent.change(lider, { target: { value: 'u-lider' } })
}

function envios() {
  return apiFetch.mock.calls.filter(([url]) => url === '/api/feedback-pdi/a360/respostas')
}

describe('Avaliação 360 — tópico 5, avaliação do seu time', () => {
  it('mostra o tópico 5 com as seis perguntas de trabalho em equipe', async () => {
    await abrirA360()

    expect(screen.getByText('5. Avaliação do seu time')).toBeInTheDocument()
    expect(screen.getByText('Trabalho em equipe')).toBeInTheDocument()
    for (const pergunta of PERGUNTAS_DO_TIME) {
      expect(screen.getByText(pergunta)).toBeInTheDocument()
    }
  })

  it('usa a mesma escala de 1 a 5 das perguntas anteriores', async () => {
    const container = await abrirA360()

    const perguntas = radiosDoBloco(container, 'a3-equipe-')
    expect(perguntas).toHaveLength(6)
    for (const opcoes of perguntas) {
      expect(opcoes.map((r) => r.value)).toEqual(['1', '2', '3', '4', '5'])
    }
  })

  it('não envia a avaliação com pergunta do time sem resposta', async () => {
    const container = await abrirA360()
    await responderOsOutrosBlocos(container)
    responder(container, 'a3-equipe-', [5, 4, 3, 2, 1])

    fireEvent.click(screen.getByRole('button', { name: /Enviar avaliação/ }))

    expect(
      await screen.findByText('Responda todas as perguntas sobre o seu time.', undefined, ESPERA),
    ).toBeInTheDocument()
    expect(envios()).toHaveLength(0)
  })

  it('envia as notas do time na ordem das perguntas', async () => {
    const container = await abrirA360()
    await responderOsOutrosBlocos(container)
    responder(container, 'a3-equipe-', [5, 4, 3, 2, 1, 5])

    fireEvent.click(screen.getByRole('button', { name: /Enviar avaliação/ }))

    await waitFor(() => expect(envios()).toHaveLength(1), ESPERA)
    const corpo = JSON.parse((envios()[0][1] as { body: string }).body)
    expect(corpo.equipe).toEqual([5, 4, 3, 2, 1, 5])
  })

  it('confirma o envio quando o servidor grava o tópico 5', async () => {
    const container = await abrirA360()
    await responderOsOutrosBlocos(container)
    responder(container, 'a3-equipe-', [4, 4, 4, 4, 4, 4])

    fireEvent.click(screen.getByRole('button', { name: /Enviar avaliação/ }))

    expect(
      await screen.findByText('Avaliação enviada. Obrigado!', undefined, ESPERA),
    ).toBeInTheDocument()
  })

  it('avisa que o time não foi gravado quando o servidor ainda é o anterior ao tópico 5', async () => {
    // Janela de deploy: a Netlify publica esta tela antes de o Actions subir a
    // edge function. A função antiga ignora `equipe`, grava o resto e devolve
    // 201 — dizer "enviada" aqui seria perder as seis notas em silêncio.
    respostaDoEnvio = { ok: true }
    const container = await abrirA360()
    await responderOsOutrosBlocos(container)
    responder(container, 'a3-equipe-', [4, 4, 4, 4, 4, 4])

    fireEvent.click(screen.getByRole('button', { name: /Enviar avaliação/ }))

    expect(
      await screen.findByText(/as respostas sobre o seu time não foram gravadas/, undefined, ESPERA),
    ).toBeInTheDocument()
    expect(screen.queryByText('Avaliação enviada. Obrigado!')).not.toBeInTheDocument()
  })

  it('mostra ao RH a média do time por pergunta no consolidado do ciclo', async () => {
    auth.role = 'rh'
    auth.realRole = 'rh'
    consolidado = { ...CONSOLIDADO_BASE, equipe: [4.5, 3.2, 2.8, 4.1, 3.9, 4.7] }
    await abrirA360()

    await screen.findByText('Percepção sobre o trabalho em equipe', undefined, ESPERA)
    // Cada média ao lado da SUA pergunta: só achar os números na página
    // passaria com as barras na ordem errada. O seletor separa a barra do
    // consolidado da mesma pergunta no formulário, que o RH também vê.
    const esperado = ['4,5', '3,2', '2,8', '4,1', '3,9', '4,7']
    PERGUNTAS_DO_TIME.forEach((pergunta, i) => {
      const linha = screen
        .getByText(pergunta, { selector: '.a3-barra-lbl' })
        .closest('.a3-barra-linha') as HTMLElement
      expect(within(linha).getByText(esperado[i])).toBeInTheDocument()
    })
  })

  it('mantém o consolidado de pé quando o servidor ainda não manda a média do time', async () => {
    // Janela de deploy: a Netlify publica o frontend fora do workflow que sobe
    // a edge function. A tela nova recebe o formato antigo — sem `equipe` — e
    // o resto do consolidado tem que continuar aparecendo.
    auth.role = 'rh'
    auth.realRole = 'rh'
    await abrirA360()

    expect(await screen.findByText('Consolidado do ciclo', undefined, ESPERA)).toBeInTheDocument()
    expect(screen.getByText('Percepção sobre a empresa')).toBeInTheDocument()
    expect(screen.queryByText('Percepção sobre o trabalho em equipe')).not.toBeInTheDocument()
  })
})
