import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { DURACAO_TRANSICAO } from '../components/PerguntaUmaPorVez'
import { DURACAO_DO_FECHAMENTO } from '../components/EncerramentoDoTeste'
import { TESTS, chaveDeRespondido } from '../lib'

vi.mock('../../../shared/services/supabaseClient', () => ({ supabase: {} }))

vi.stubEnv('VITE_API_URL', 'http://api.teste')

const { default: TestePublicoPage } = await import('../pages/TestePublicoPage')

const fetchMock = vi.fn()

function montar(caminho: string) {
  return render(
    <MemoryRouter initialEntries={[caminho]}>
      <Routes>
        <Route path="/teste/:teste" element={<TestePublicoPage />} />
      </Routes>
    </MemoryRouter>,
  )
}

function identificar(nome = 'Ana Souza', email = 'ana@exemplo.com') {
  fireEvent.change(screen.getByLabelText('Nome'), { target: { value: nome } })
  fireEvent.change(screen.getByLabelText('E-mail'), { target: { value: email } })
  fireEvent.click(screen.getByRole('button', { name: 'Começar' }))
}

function avancarTransicao() {
  act(() => {
    vi.advanceTimersByTime(DURACAO_TRANSICAO * 2 + 20)
  })
}

async function esvaziarPromessas() {
  await act(async () => {
    await Promise.resolve()
    await Promise.resolve()
    await Promise.resolve()
  })
}

function respostaHttp(status: number, corpo: unknown) {
  return Promise.resolve({
    ok: status >= 200 && status < 300,
    status,
    json: () => Promise.resolve(corpo),
  })
}

function responderTudo(total: number, opcao: number) {
  for (let i = 0; i < total; i++) {
    fireEvent.click(screen.getAllByRole('radio')[opcao])
    avancarTransicao()
  }
}

describe('a página pública de um teste', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    localStorage.clear()
    fetchMock.mockReset()
    fetchMock.mockImplementation(() => respostaHttp(201, { ok: true, id: 'r1' }))
    vi.stubGlobal('fetch', fetchMock)
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('teste que não existe avisa, sem pedir nada', () => {
    montar('/teste/astrologia')
    expect(screen.getByText('Este teste não existe.')).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('antes de qualquer pergunta pede só nome e e-mail', () => {
    montar('/teste/disc')
    const modal = screen.getByRole('dialog', { name: TESTS.disc.name })
    expect(modal.querySelectorAll('input')).toHaveLength(2)
    expect(screen.getByLabelText('Nome')).toHaveAttribute('type', 'text')
    expect(screen.getByLabelText('E-mail')).toHaveAttribute('type', 'email')
    expect(screen.queryByText(/1 de \d+/)).not.toBeInTheDocument()
  })

  it('não começa sem nome e e-mail válidos', () => {
    montar('/teste/disc')
    fireEvent.click(screen.getByRole('button', { name: 'Começar' }))
    expect(screen.getByText('Informe seu nome.')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Nome'), { target: { value: 'Ana' } })
    fireEvent.change(screen.getByLabelText('E-mail'), { target: { value: 'ana@' } })
    fireEvent.click(screen.getByRole('button', { name: 'Começar' }))
    expect(screen.getByText('Informe um e-mail válido.')).toBeInTheDocument()
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('mostra uma pergunta por vez e avança ao responder', () => {
    montar('/teste/disc')
    identificar()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByText(`1 de ${TESTS.disc.q.length}`)).toBeInTheDocument()
    expect(screen.getAllByRole('radio')).toHaveLength(4)
    fireEvent.click(screen.getAllByRole('radio')[0])
    avancarTransicao()
    expect(screen.getByText(`2 de ${TESTS.disc.q.length}`)).toBeInTheDocument()
    expect(screen.getByText(TESTS.disc.q[1].enunciado)).toBeInTheDocument()
    expect(screen.getByText(TESTS.disc.q[1].opcoes[0][0])).toBeInTheDocument()
  })

  it('volta para a pergunta anterior mantendo a resposta dada', () => {
    montar('/teste/disc')
    identificar()
    fireEvent.click(screen.getAllByRole('radio')[2])
    avancarTransicao()
    fireEvent.click(screen.getByRole('button', { name: /Voltar/ }))
    avancarTransicao()
    expect(screen.getByText(`1 de ${TESTS.disc.q.length}`)).toBeInTheDocument()
    expect(screen.getAllByRole('radio')[2]).toBeChecked()
  })

  it('na primeira pergunta não há para onde voltar', () => {
    montar('/teste/disc')
    identificar()
    expect(screen.queryByRole('button', { name: /Voltar/ })).not.toBeInTheDocument()
  })

  it('a última resposta envia nome, e-mail, respostas e resultado para a rota pública', async () => {
    montar('/teste/mbti')
    identificar('Bruno Lima', 'Bruno@Exemplo.com')
    const total = TESTS.mbti.q.length
    expect(screen.getAllByRole('radio')).toHaveLength(2)
    responderTudo(total, 1)
    await esvaziarPromessas()
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, opcoes] = fetchMock.mock.calls[0]
    expect(url).toMatch(/^https?:\/\/.+\/api\/public\/testes\/mbti\/respostas$/)
    expect(opcoes.method).toBe('POST')
    expect(opcoes.headers).not.toHaveProperty('Authorization')
    const corpo = JSON.parse(opcoes.body)
    expect(corpo.nome).toBe('Bruno Lima')
    expect(corpo.email).toBe('Bruno@Exemplo.com')
    expect(Object.keys(corpo.respostas)).toHaveLength(total)
    expect(corpo.respostas['0']).toBe(1)
    expect(corpo.resultado.chart).toBe('bipolar')
  })

  it('ao enviar, o círculo se fecha e agradece; recarregar lembra que já respondeu', async () => {
    montar('/teste/perfil')
    identificar()
    responderTudo(TESTS.perfil.q.length, 1)
    await esvaziarPromessas()
    const encerramento = screen.getByRole('status')
    expect(encerramento).toHaveClass('tp-animado')
    expect(encerramento.querySelector('.tp-iris')).not.toBeNull()
    expect(screen.getByText('Obrigado por responder')).toBeInTheDocument()
    expect(localStorage.getItem(chaveDeRespondido('perfil'))).not.toBeNull()
    act(() => {
      vi.advanceTimersByTime(DURACAO_DO_FECHAMENTO + 50)
    })
  })

  it('quem já respondeu vê o fundo preto direto, sem círculo e sem formulário', () => {
    localStorage.setItem(chaveDeRespondido('ie'), '2026-11-11T10:00:00.000Z')
    montar('/teste/ie')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    const encerramento = screen.getByRole('status')
    expect(encerramento).toHaveClass('tp-imediato')
    expect(encerramento.querySelector('.tp-iris')).toBeNull()
    expect(encerramento.querySelector('.tp-fumaca')).not.toBeNull()
    expect(screen.getByText('Você já respondeu a este teste, obrigado por tudo.')).toBeInTheDocument()
  })

  it('o servidor dizendo que o e-mail já respondeu leva à mesma tela de já respondido', async () => {
    fetchMock.mockImplementation(() =>
      respostaHttp(409, { error: 'Você já respondeu a este teste, obrigado por tudo.' }),
    )
    montar('/teste/disc')
    identificar()
    responderTudo(TESTS.disc.q.length, 0)
    await esvaziarPromessas()
    expect(screen.getByText('Você já respondeu a este teste, obrigado por tudo.')).toBeInTheDocument()
    expect(localStorage.getItem(chaveDeRespondido('disc'))).not.toBeNull()
  })

  it('outra falha do servidor mantém a pessoa na última pergunta, com o erro e o botão de tentar de novo', async () => {
    fetchMock.mockImplementation(() => respostaHttp(500, { error: 'Deu ruim no servidor.' }))
    montar('/teste/disc')
    identificar()
    responderTudo(TESTS.disc.q.length, 0)
    await esvaziarPromessas()
    expect(screen.getByText('Deu ruim no servidor.')).toBeInTheDocument()
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    expect(localStorage.getItem(chaveDeRespondido('disc'))).toBeNull()
    fetchMock.mockImplementation(() => respostaHttp(201, { ok: true, id: 'r2' }))
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    await esvaziarPromessas()
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(screen.getByText('Obrigado por responder')).toBeInTheDocument()
  })
})
