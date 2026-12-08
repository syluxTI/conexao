import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import FormularioSaidaPage from '../pages/FormularioSaidaPage'

/**
 * A PÁGINA DO LINK DE SAÍDA.
 *
 * O que estes testes protegem é a ORDEM dos atos, porque o último deles é
 * irreversível:
 *
 *   • nenhuma pergunta aparece antes do login;
 *   • as respostas são gravadas ANTES de qualquer revogação;
 *   • o acesso só cai no clique em "Ok, obrigado" — não ao responder a última
 *     pergunta, não ao abrir o link.
 *
 * Um erro em qualquer um desses pontos desliga alguém antes da hora, e não há
 * botão de desfazer do outro lado.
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
  {
    id: 'q2',
    ordem: 1,
    texto: 'De 0 a 10, o quanto você recomendaria a BRL?',
    tipo: 'escala',
    escala_min: 0,
    escala_max: 10,
    opcoes: null,
  },
]

/** Responde cada rota como o backend responderia. */
function backend(perguntas: unknown[] = PERGUNTAS) {
  apiFetch.mockImplementation(async (rota: string) => {
    if (rota.startsWith('/api/public/saida/')) {
      return { primeiro_nome: 'Ana', formulario: 'Pesquisa de Desligamento' }
    }
    if (rota === '/api/saida-form/tok123') {
      return {
        formulario: { id: 'p1', nome: 'Pesquisa de Desligamento', descricao: null },
        perguntas,
        respondido: false,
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

/** As rotas chamadas até agora, na ordem. */
function rotasChamadas(): string[] {
  return apiFetch.mock.calls.map((c) => c[0] as string)
}

beforeEach(() => {
  apiFetch.mockReset()
  auth.session = null
  auth.loading = false
  auth.signIn.mockClear()
  auth.signOut.mockClear()
  backend()
})

describe('antes do login', () => {
  it('pede o login e não mostra pergunta nenhuma', async () => {
    montar()
    expect(await screen.findByText(/Olá, Ana/)).toBeInTheDocument()
    expect(screen.getByLabelText(/CNPJ, CPF ou e-mail/)).toBeInTheDocument()
    expect(screen.queryByText(/principal motivo da sua saída/)).not.toBeInTheDocument()
    // Só o cabeçalho público foi buscado; o questionário exige sessão.
    expect(rotasChamadas()).toEqual(['/api/public/saida/tok123'])
  })

  it('entra com o que a pessoa digitou, sem inventar identificador', async () => {
    montar()
    await screen.findByText(/Olá, Ana/)
    fireEvent.change(screen.getByLabelText(/CNPJ, CPF ou e-mail/), {
      target: { value: ' 65.867.249/0001-44 ' },
    })
    fireEvent.change(screen.getByLabelText('Senha'), { target: { value: 'segredo' } })
    fireEvent.click(screen.getByRole('button', { name: /Entrar e responder/ }))
    await waitFor(() => expect(auth.signIn).toHaveBeenCalledWith('65.867.249/0001-44', 'segredo'))
  })

  it('link inválido diz que acabou, e não abre formulário', async () => {
    apiFetch.mockRejectedValue(new Error('Este link não é válido, já foi usado ou foi cancelado.'))
    montar()
    expect(await screen.findByText('Link indisponível')).toBeInTheDocument()
    expect(screen.queryByLabelText(/CNPJ, CPF ou e-mail/)).not.toBeInTheDocument()
  })
})

describe('o questionário', () => {
  beforeEach(() => {
    auth.session = { user: { id: 'u1' } }
  })

  it('mostra uma pergunta por vez, com o enunciado no topo e as opções em cartões', async () => {
    montar()
    expect(await screen.findByText('Qual o principal motivo da sua saída?')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Nova oportunidade/ })).toBeInTheDocument()
    expect(screen.queryByText(/o quanto você recomendaria/)).not.toBeInTheDocument()
    expect(screen.getByText('1 de 2')).toBeInTheDocument()
  })

  it('escolher uma opção leva à pergunta seguinte', async () => {
    montar()
    await screen.findByText('Qual o principal motivo da sua saída?')
    fireEvent.click(screen.getByRole('button', { name: /Remuneração/ }))
    expect(await screen.findByText('De 0 a 10, o quanto você recomendaria a BRL?')).toBeInTheDocument()
    expect(screen.getByText('2 de 2')).toBeInTheDocument()
  })

  it('a escala vira cartões de 0 a 10 — as duas pontas incluídas', async () => {
    montar()
    await screen.findByText('Qual o principal motivo da sua saída?')
    fireEvent.click(screen.getByRole('button', { name: /Remuneração/ }))
    await screen.findByText('De 0 a 10, o quanto você recomendaria a BRL?')
    expect(screen.getByRole('button', { name: '0' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '10' })).toBeInTheDocument()
  })

  it('cada pergunta tem o campo de comentário, e ele é opcional', async () => {
    montar()
    await screen.findByText('Qual o principal motivo da sua saída?')
    expect(screen.getByLabelText(/Quer comentar/)).toHaveValue('')
  })

  it('voltar desfaz a escolha — quem volta, volta para escolher de novo', async () => {
    montar()
    await screen.findByText('Qual o principal motivo da sua saída?')
    fireEvent.click(screen.getByRole('button', { name: /Remuneração/ }))
    await screen.findByText('De 0 a 10, o quanto você recomendaria a BRL?')

    fireEvent.click(screen.getByRole('button', { name: /Voltar/ }))
    await screen.findByText('Qual o principal motivo da sua saída?')
    expect(screen.getByRole('button', { name: /Remuneração/ })).toHaveAttribute(
      'aria-pressed',
      'false',
    )
  })

  it('na primeira pergunta não há para onde voltar', async () => {
    montar()
    await screen.findByText('Qual o principal motivo da sua saída?')
    expect(screen.getByRole('button', { name: /Voltar/ })).toBeDisabled()
  })
})

describe('o fim', () => {
  beforeEach(() => {
    auth.session = { user: { id: 'u1' } }
  })

  it('responder a última pergunta grava tudo e agradece — sem tirar acesso ainda', async () => {
    montar()
    await screen.findByText('Qual o principal motivo da sua saída?')
    fireEvent.click(screen.getByRole('button', { name: /Nova oportunidade/ }))
    await screen.findByText('De 0 a 10, o quanto você recomendaria a BRL?')
    fireEvent.click(screen.getByRole('button', { name: '9' }))

    expect(await screen.findByText(/Obrigado, Ana/)).toBeInTheDocument()
    const envio = apiFetch.mock.calls.find((c) => c[0] === '/api/saida-form/tok123/responder')
    expect(envio).toBeDefined()
    expect(JSON.parse(envio![1].body)).toEqual({
      itens: [
        { pergunta_id: 'q1', valor_opcao: 'Nova oportunidade' },
        { pergunta_id: 'q2', valor_num: 9 },
      ],
    })
    // O que ainda NÃO pode ter acontecido:
    expect(rotasChamadas()).not.toContain('/api/saida-form/tok123/encerrar')
    expect(auth.signOut).not.toHaveBeenCalled()
  })

  it('o comentário viaja junto da resposta', async () => {
    montar()
    await screen.findByText('Qual o principal motivo da sua saída?')
    fireEvent.change(screen.getByLabelText(/Quer comentar/), {
      target: { value: 'o trajeto ficou inviável' },
    })
    fireEvent.click(screen.getByRole('button', { name: /Nova oportunidade/ }))
    await screen.findByText('De 0 a 10, o quanto você recomendaria a BRL?')
    fireEvent.click(screen.getByRole('button', { name: '7' }))

    await screen.findByText(/Obrigado, Ana/)
    const envio = apiFetch.mock.calls.find((c) => c[0] === '/api/saida-form/tok123/responder')
    expect(JSON.parse(envio![1].body).itens[0]).toEqual({
      pergunta_id: 'q1',
      valor_opcao: 'Nova oportunidade',
      comentario: 'o trajeto ficou inviável',
    })
  })

  it('"Ok, obrigado" é o que encerra: chama a revogação e só então derruba a sessão', async () => {
    montar()
    await screen.findByText('Qual o principal motivo da sua saída?')
    fireEvent.click(screen.getByRole('button', { name: /Nova oportunidade/ }))
    await screen.findByText('De 0 a 10, o quanto você recomendaria a BRL?')
    fireEvent.click(screen.getByRole('button', { name: '10' }))
    await screen.findByText(/Obrigado, Ana/)

    fireEvent.click(screen.getByRole('button', { name: 'Ok, obrigado' }))
    await waitFor(() => expect(auth.signOut).toHaveBeenCalled())

    const rotas = rotasChamadas()
    expect(rotas).toContain('/api/saida-form/tok123/encerrar')
    // A revogação precisa ter partido ANTES do signOut — depois dele a chamada
    // sairia sem token e a conta ficaria de pé com o link já queimado.
    expect(rotas.indexOf('/api/saida-form/tok123/encerrar')).toBeGreaterThan(
      rotas.indexOf('/api/saida-form/tok123/responder'),
    )
    expect(await screen.findByText('Até uma próxima')).toBeInTheDocument()
  })

  it('quem já respondeu e voltou ao link cai direto no agradecimento', async () => {
    apiFetch.mockImplementation(async (rota: string) => {
      if (rota.startsWith('/api/public/saida/')) {
        return { primeiro_nome: 'Ana', formulario: 'Pesquisa de Desligamento' }
      }
      if (rota === '/api/saida-form/tok123') {
        return {
          formulario: { id: 'p1', nome: 'Pesquisa de Desligamento', descricao: null },
          perguntas: PERGUNTAS,
          respondido: true,
        }
      }
      return { ok: true }
    })
    montar()
    expect(await screen.findByText(/Obrigado, Ana/)).toBeInTheDocument()
    expect(screen.queryByText('Qual o principal motivo da sua saída?')).not.toBeInTheDocument()
  })

  it('falha ao encerrar mantém a pessoa na tela, com o botão de novo', async () => {
    montar()
    await screen.findByText('Qual o principal motivo da sua saída?')
    fireEvent.click(screen.getByRole('button', { name: /Nova oportunidade/ }))
    await screen.findByText('De 0 a 10, o quanto você recomendaria a BRL?')
    fireEvent.click(screen.getByRole('button', { name: '8' }))
    await screen.findByText(/Obrigado, Ana/)

    apiFetch.mockRejectedValueOnce(new Error('Servidor fora do ar.'))
    fireEvent.click(screen.getByRole('button', { name: 'Ok, obrigado' }))
    expect(await screen.findByText('Servidor fora do ar.')).toBeInTheDocument()
    expect(auth.signOut).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Ok, obrigado' })).toBeEnabled()
  })
})

/**
 * O ÚLTIMO ACESSO DE QUEM JÁ FOI DESLIGADO (0118).
 *
 * A conta dessa pessoa está banida e a senha dela foi trocada no desligamento.
 * O RH reabre o acesso ao gerar o link e manda, junto, uma senha nova — então a
 * tela de login tem de pedir ESSA senha. Sem isso, a pessoa tenta a antiga,
 * leva "documento ou senha incorretos" (a mensagem única da rota de login, que
 * não explica nada de propósito) e liga para o RH achando que o link quebrou.
 */
describe('a tela de login do último acesso', () => {
  function cabecalho(extra: Record<string, unknown>) {
    apiFetch.mockImplementation(async (rota: string) => {
      if (rota.startsWith('/api/public/saida/')) {
        return { primeiro_nome: 'Ana', formulario: 'Entrevista de Desligamento', ...extra }
      }
      return { ok: true }
    })
  }

  it('manda usar a senha que o RH enviou quando o acesso foi reaberto', async () => {
    cabecalho({ acesso_reaberto: true })
    montar()
    await screen.findByText(/Olá, Ana/)
    expect(screen.getByText(/senha que o RH enviou/i)).toBeInTheDocument()
  })

  it('não fala de senha nova para quem ainda está no quadro', async () => {
    cabecalho({ acesso_reaberto: false })
    montar()
    await screen.findByText(/Olá, Ana/)
    expect(screen.queryByText(/senha que o RH enviou/i)).not.toBeInTheDocument()
    expect(screen.getByText(/Entre com o seu login/i)).toBeInTheDocument()
  })
})
