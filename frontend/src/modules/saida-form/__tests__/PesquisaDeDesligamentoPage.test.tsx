import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import PesquisaDeDesligamentoPage from '../pages/PesquisaDeDesligamentoPage'

/**
 * A PESQUISA DE QUEM JÁ ESTÁ DESLIGADO — a tela que abre no login, sem link.
 *
 * Diferente do link de saída, aqui a pessoa já está logada e já está
 * desligada no Cadastro: a pesquisa é a única coisa que o portal mostra. O que
 * os testes protegem é a mesma ordem do link, porque o fim é o mesmo:
 *
 *   • o questionário vem da rota da PRÓPRIA pessoa — nenhum token, nenhuma
 *     rota pública;
 *   • as respostas são gravadas ANTES de qualquer revogação;
 *   • o acesso só cai no "Ok, obrigado" — e aí a sessão é encerrada.
 */

const { apiFetch, auth } = vi.hoisted(() => ({
  apiFetch: vi.fn(),
  auth: {
    session: { user: { id: 'u1' } } as unknown,
    loading: false,
    signOut: vi.fn(async () => {}),
  },
}))

vi.mock('../../../shared/services/api', () => ({ apiFetch }))
vi.mock('../../auth/useAuth', () => ({ useAuth: () => auth }))

const PERGUNTAS = [
  {
    id: 'q1',
    ordem: 0,
    texto: 'Qual foi o principal motivo da sua saída?',
    tipo: 'multipla_escolha',
    escala_min: null,
    escala_max: null,
    opcoes: ['Nova oportunidade', 'Remuneração'],
  },
]

function backend(opcoes: { respondido?: boolean; mensagem_inicial?: string | null } = {}) {
  apiFetch.mockImplementation(async (rota: string) => {
    if (rota === '/api/saida-form/minha') {
      return {
        primeiro_nome: 'Ana',
        formulario: {
          id: 'p1',
          nome: 'Entrevista de Desligamento',
          descricao: null,
          mensagem_inicial: opcoes.mensagem_inicial ?? null,
          mensagem_final: null,
        },
        perguntas: PERGUNTAS,
        respondido: opcoes.respondido ?? false,
      }
    }
    return { ok: true }
  })
}

function montar() {
  return render(
    <MemoryRouter initialEntries={['/pesquisa-de-desligamento']}>
      <PesquisaDeDesligamentoPage />
    </MemoryRouter>,
  )
}

function rotasChamadas(): string[] {
  return apiFetch.mock.calls.map((c) => c[0] as string)
}

beforeEach(() => {
  apiFetch.mockReset()
  auth.signOut.mockClear()
  backend()
})

describe('ao abrir', () => {
  it('busca a pesquisa pela rota da própria pessoa, sem token e sem rota pública', async () => {
    montar()
    expect(await screen.findByText('Qual foi o principal motivo da sua saída?')).toBeInTheDocument()
    expect(rotasChamadas()).toEqual(['/api/saida-form/minha'])
  })

  it('mostra o recado de abertura do RH antes da primeira pergunta, quando ele existe', async () => {
    backend({ mensagem_inicial: 'Obrigado por responder com sinceridade.' })
    montar()
    expect(await screen.findByText('Obrigado por responder com sinceridade.')).toBeInTheDocument()
    expect(screen.queryByText('Qual foi o principal motivo da sua saída?')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Começar/ }))
    expect(await screen.findByText('Qual foi o principal motivo da sua saída?')).toBeInTheDocument()
  })

  it('quem já respondeu cai direto no agradecimento — falta só encerrar', async () => {
    backend({ respondido: true })
    montar()
    expect(await screen.findByText(/Obrigado, Ana/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Ok, obrigado/ })).toBeInTheDocument()
  })

  it('sem pesquisa pendente, explica e deixa sair da conta', async () => {
    apiFetch.mockRejectedValue(new Error('Você não tem pesquisa de desligamento pendente.'))
    montar()
    expect(
      await screen.findByText('Você não tem pesquisa de desligamento pendente.'),
    ).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Sair desta conta/ }))
    await waitFor(() => expect(auth.signOut).toHaveBeenCalled())
  })
})

describe('o fim', () => {
  it('responder grava na rota da própria pessoa e agradece — sem tirar acesso ainda', async () => {
    montar()
    await screen.findByText('Qual foi o principal motivo da sua saída?')
    fireEvent.click(screen.getByRole('button', { name: /Nova oportunidade/ }))

    expect(await screen.findByText(/Obrigado, Ana/)).toBeInTheDocument()
    const envio = apiFetch.mock.calls.find((c) => c[0] === '/api/saida-form/minha/responder')
    expect(envio).toBeDefined()
    expect(JSON.parse(envio![1].body)).toEqual({
      itens: [{ pergunta_id: 'q1', valor_opcao: 'Nova oportunidade' }],
    })
    expect(rotasChamadas()).not.toContain('/api/saida-form/minha/encerrar')
    expect(auth.signOut).not.toHaveBeenCalled()
  })

  it('"Ok, obrigado" encerra pela rota da própria pessoa e só então sai da conta', async () => {
    backend({ respondido: true })
    montar()
    await screen.findByText(/Obrigado, Ana/)
    fireEvent.click(screen.getByRole('button', { name: /Ok, obrigado/ }))

    expect(await screen.findByText('Até uma próxima')).toBeInTheDocument()
    expect(rotasChamadas()).toContain('/api/saida-form/minha/encerrar')
    expect(auth.signOut).toHaveBeenCalledTimes(1)
    // A sessão só cai DEPOIS de o encerramento ter respondido.
    const ordemEncerrar = apiFetch.mock.invocationCallOrder[
      apiFetch.mock.calls.findIndex((c) => c[0] === '/api/saida-form/minha/encerrar')
    ]
    expect(auth.signOut.mock.invocationCallOrder[0]).toBeGreaterThan(ordemEncerrar)
  })

  it('se o encerramento falhar, a sessão fica de pé e o erro aparece', async () => {
    backend({ respondido: true })
    apiFetch.mockImplementation(async (rota: string) => {
      if (rota === '/api/saida-form/minha/encerrar') throw new Error('Servidor indisponível.')
      return {
        primeiro_nome: 'Ana',
        formulario: { id: 'p1', nome: 'x', descricao: null, mensagem_inicial: null, mensagem_final: null },
        perguntas: PERGUNTAS,
        respondido: true,
      }
    })
    montar()
    await screen.findByText(/Obrigado, Ana/)
    fireEvent.click(screen.getByRole('button', { name: /Ok, obrigado/ }))
    expect(await screen.findByText('Servidor indisponível.')).toBeInTheDocument()
    expect(auth.signOut).not.toHaveBeenCalled()
  })
})
