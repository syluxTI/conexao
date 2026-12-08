import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import FormularioSaidaPage from '../pages/FormularioSaidaPage'

/**
 * AS MENSAGENS DO RH NA PÁGINA DO LINK DE SAÍDA.
 *
 * O questionário ganhou duas telas de texto em volta: uma ANTES da primeira
 * pergunta e outra NO FIM. As duas são escritas pelo RH no editor do formulário,
 * e esta página só as exibe.
 *
 * O que estes testes protegem é o lugar de cada uma no caminho, porque o último
 * ato dele é irreversível:
 *
 *   • a abertura aparece DEPOIS do login e ANTES da primeira pergunta — nenhum
 *     enunciado pode vazar na tela de boas-vindas;
 *   • formulário sem mensagem não ganha tela em branco: cai direto na pergunta 1;
 *   • a mensagem final não substitui o aviso de que o acesso vai cair, nem
 *     dispara o encerramento sozinha.
 */

const { apiFetch, auth } = vi.hoisted(() => ({
  apiFetch: vi.fn(),
  auth: {
    session: null as unknown,
    loading: false,
    signIn: vi.fn(async () => ({ error: null })),
    signOut: vi.fn(async () => {}),
  },
}))

vi.mock('../../../shared/services/api', () => ({ apiFetch }))
vi.mock('../../auth/useAuth', () => ({ useAuth: () => auth }))

const PERGUNTAS = [
  {
    id: 'q1',
    ordem: 0,
    texto: 'Qual o principal motivo da sua saída?',
    tipo: 'multipla_escolha',
    escala_min: null,
    escala_max: null,
    opcoes: ['Nova oportunidade', 'Remuneração'],
  },
]

const ABERTURA =
  'Esta pesquisa é confidencial e leva cinco minutos. Responda com sinceridade: é assim que ela serve para algo.'
const FINAL = 'Obrigado pela franqueza. O que você escreveu chega só ao RH.'

/** Responde cada rota como o backend responderia, com as mensagens do formulário. */
function backend(
  mensagens: { mensagem_inicial?: string | null; mensagem_final?: string | null } = {},
  respondido = false,
) {
  apiFetch.mockImplementation(async (rota: string) => {
    if (rota.startsWith('/api/public/saida/')) {
      return { primeiro_nome: 'Ana', formulario: 'Pesquisa de Desligamento' }
    }
    if (rota === '/api/saida-form/tok123') {
      return {
        formulario: {
          id: 'p1',
          nome: 'Pesquisa de Desligamento',
          descricao: null,
          mensagem_inicial: mensagens.mensagem_inicial ?? null,
          mensagem_final: mensagens.mensagem_final ?? null,
        },
        perguntas: PERGUNTAS,
        respondido,
      }
    }
    return { ok: true }
  })
}

function montar() {
  return render(
    <MemoryRouter initialEntries={['/saida/tok123/ana-souza']}>
      <Routes>
        <Route path="/saida/:token/:nome" element={<FormularioSaidaPage />} />
      </Routes>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  apiFetch.mockReset()
  auth.session = null
  auth.loading = false
  auth.signIn.mockClear()
  auth.signOut.mockClear()
})

describe('a mensagem de abertura', () => {
  beforeEach(() => {
    auth.session = { user: { id: 'u1' } }
  })

  it('aparece antes da primeira pergunta, com o que o RH escreveu', async () => {
    backend({ mensagem_inicial: ABERTURA })
    montar()
    expect(await screen.findByText(ABERTURA)).toBeInTheDocument()
    expect(screen.queryByText('Qual o principal motivo da sua saída?')).not.toBeInTheDocument()
  })

  it('o questionário começa no clique, não sozinho', async () => {
    backend({ mensagem_inicial: ABERTURA })
    montar()
    await screen.findByText(ABERTURA)
    fireEvent.click(screen.getByRole('button', { name: /Começar/ }))
    expect(await screen.findByText('Qual o principal motivo da sua saída?')).toBeInTheDocument()
    expect(screen.queryByText(ABERTURA)).not.toBeInTheDocument()
  })

  /** Sem mensagem não há tela de abertura — tela em branco não informa nada. */
  it('formulário sem mensagem cai direto na primeira pergunta', async () => {
    backend()
    montar()
    expect(await screen.findByText('Qual o principal motivo da sua saída?')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Começar/ })).not.toBeInTheDocument()
  })

  it('não aparece antes do login, nem com mensagem cadastrada', async () => {
    auth.session = null
    backend({ mensagem_inicial: ABERTURA })
    montar()
    expect(await screen.findByText(/Olá, Ana/)).toBeInTheDocument()
    expect(screen.queryByText(ABERTURA)).not.toBeInTheDocument()
  })

  it('quem já respondeu e voltou ao link não revê a abertura', async () => {
    backend({ mensagem_inicial: ABERTURA }, true)
    montar()
    expect(await screen.findByText(/Obrigado, Ana/)).toBeInTheDocument()
    expect(screen.queryByText(ABERTURA)).not.toBeInTheDocument()
  })
})

describe('a mensagem de encerramento', () => {
  beforeEach(() => {
    auth.session = { user: { id: 'u1' } }
  })

  it('fecha o questionário com o texto do RH', async () => {
    backend({ mensagem_final: FINAL })
    montar()
    await screen.findByText('Qual o principal motivo da sua saída?')
    fireEvent.click(screen.getByRole('button', { name: /Nova oportunidade/ }))
    expect(await screen.findByText(FINAL)).toBeInTheDocument()
  })

  /**
   * O aviso de que o acesso cai no próximo clique é da PÁGINA, não do RH: ele
   * não pode depender de alguém ter escrito a mensagem certa no editor.
   */
  it('não engole o aviso de que o acesso será encerrado', async () => {
    backend({ mensagem_final: FINAL })
    montar()
    await screen.findByText('Qual o principal motivo da sua saída?')
    fireEvent.click(screen.getByRole('button', { name: /Nova oportunidade/ }))
    await screen.findByText(FINAL)
    expect(screen.getByText(/o seu acesso ao portal é encerrado/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Ok, obrigado' })).toBeInTheDocument()
    // Ler a despedida não desliga ninguém.
    expect(auth.signOut).not.toHaveBeenCalled()
  })

  it('sem mensagem cadastrada, a despedida padrão continua no lugar', async () => {
    backend()
    montar()
    await screen.findByText('Qual o principal motivo da sua saída?')
    fireEvent.click(screen.getByRole('button', { name: /Nova oportunidade/ }))
    await screen.findByText(/Obrigado, Ana/)
    expect(screen.getByText(/Obrigado pelo tempo de serviço prestado/)).toBeInTheDocument()
  })
})
