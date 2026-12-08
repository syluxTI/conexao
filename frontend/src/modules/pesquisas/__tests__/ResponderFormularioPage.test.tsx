import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

/**
 * A TELA QUE O LINK DO FORMULÁRIO ABRE — `/formulario/:id`.
 *
 * É a outra ponta do convite que o RH dispara por e-mail. O link é o MESMO para
 * todos os destinatários (ele aponta para a pesquisa, não para a pessoa), e
 * quem identifica a resposta é a sessão de quem abriu — por isso a rota mora
 * dentro do `ProtectedRoute`.
 *
 * ⚠️ AS QUATRO RECUSAS SÃO O CORAÇÃO DESTE ARQUIVO, e nenhuma é a segurança:
 * quem recusa de verdade é `responderPesquisa`, no servidor, com as mesmas
 * regras. O que estas telas evitam é alguém responder catorze perguntas e levar
 * um 400 na última — sem poder refazer, e sem entender o que aconteceu.
 *
 * "JÁ RESPONDEU" NÃO É UMA DELAS, de propósito: quem volta ao link depois de
 * ter respondido não errou nada. Cai no agradecimento, que diz isso em
 * palavras, e não numa caixa vermelha de erro.
 *
 * E A OBRIGATORIEDADE É A DO EDITOR, não a da entrevista de saída. Lá nenhuma
 * pergunta se pula — a entrevista é respondida uma vez e o acesso cai depois.
 * Aqui o RH marca pergunta a pergunta (0113), e cobrar o que ele deixou
 * opcional faria a marca do editor não significar nada.
 */

const PESQUISA = {
  id: 'p-clima',
  nome: 'Clima 2026',
  descricao: null,
  alvo: 'empresa',
  setor: null,
  data_expiracao: null,
  status: 'ativa',
  mensagem_inicial: null,
  mensagem_final: null,
  criado_por: null,
  created_at: '2026-01-01T00:00:00Z',
}

const PERGUNTAS = [
  {
    id: 'q1',
    pesquisa_id: 'p-clima',
    ordem: 1,
    texto: 'O que você mudaria na empresa?',
    tipo: 'resposta_longa',
    escala_min: null,
    escala_max: null,
    opcoes: null,
    obrigatoria: false,
  },
  {
    id: 'q2',
    pesquisa_id: 'p-clima',
    ordem: 2,
    texto: 'Em uma palavra, como foi o seu ano?',
    tipo: 'resposta_curta',
    escala_min: null,
    escala_max: null,
    opcoes: null,
    obrigatoria: true,
  },
]

const { estado, apiFetch } = vi.hoisted(() => ({
  apiFetch: vi.fn(),
  estado: {
    pesquisa: null as Record<string, unknown> | null,
    minhasRespostas: [] as { id: string }[],
    setor: null as string | null,
  },
}))

function consulta(tabela: string) {
  const passo: Record<string, unknown> = {
    select: () => passo,
    eq: () => passo,
    order: () => passo,
    maybeSingle: () => Promise.resolve({ data: estado.pesquisa, error: null }),
    then: (ok: (r: { data: unknown[]; error: null }) => unknown) =>
      Promise.resolve({
        data:
          tabela === 'pesquisa_perguntas'
            ? PERGUNTAS
            : tabela === 'pesquisa_respostas'
              ? estado.minhasRespostas
              : [],
        error: null,
      }).then(ok),
  }
  return passo
}

vi.mock('../../../shared/services/supabaseClient', () => ({
  supabase: { from: (t: string) => consulta(t) },
}))
vi.mock('../../../shared/services/api', () => ({ apiFetch }))
vi.mock('../../auth/useAuth', () => ({
  useAuth: () => ({
    profile: { id: 'u1', nome: 'Maria da Silva', setor: estado.setor },
    session: { user: { id: 'u1' } },
  }),
}))

const { default: ResponderFormularioPage } = await import('../pages/ResponderFormularioPage')

async function abrir(pesquisa: Record<string, unknown> | null = PESQUISA) {
  estado.pesquisa = pesquisa
  render(
    <MemoryRouter initialEntries={['/formulario/p-clima']}>
      <Routes>
        <Route path="/formulario/:id" element={<ResponderFormularioPage />} />
      </Routes>
    </MemoryRouter>,
  )
  // O esqueleto some quando alguma das quatro telas finais entra: o título do
  // formulário (questionário) ou o `h2` das demais (recusa, abertura, fim).
  // `findAll`, e não `findBy`: no questionário há DOIS cabeçalhos — o `h1` com
  // o nome do formulário e o `h2` do enunciado da pergunta —, e o singular
  // falharia por excesso justamente na tela que mais interessa.
  await screen.findAllByRole('heading')
}

beforeEach(() => {
  apiFetch.mockReset()
  apiFetch.mockResolvedValue({})
  estado.minhasRespostas = []
  estado.setor = 'Comercial'
})

describe('o formulário aberto pelo link da pesquisa', () => {
  it('mostra a primeira pergunta quando a pesquisa está de pé e a pessoa está no alvo', async () => {
    await abrir()

    expect(screen.getByText('O que você mudaria na empresa?')).toBeInTheDocument()
    expect(screen.getByText('1 de 2')).toBeInTheDocument()
  })

  it('recusa a pesquisa encerrada antes da primeira pergunta', async () => {
    await abrir({ ...PESQUISA, status: 'encerrada' })

    expect(screen.getByText('Formulário indisponível')).toBeInTheDocument()
    expect(screen.getByText(/foi encerrada/)).toBeInTheDocument()
  })

  it('recusa a pesquisa cujo prazo já passou', async () => {
    await abrir({ ...PESQUISA, data_expiracao: '2020-01-01' })

    expect(screen.getByText(/prazo desta pesquisa terminou/)).toBeInTheDocument()
  })

  it('recusa quem é de outro setor numa pesquisa de setor', async () => {
    estado.setor = 'RH'
    await abrir({ ...PESQUISA, alvo: 'setor', setor: 'Comercial' })

    expect(screen.getByText(/de outro setor/)).toBeInTheDocument()
  })

  it('avisa que o link não existe mais em vez de abrir uma tela vazia', async () => {
    await abrir(null)

    expect(screen.getByText(/não existe mais/)).toBeInTheDocument()
  })

  it('agradece quem volta ao link depois de já ter respondido, sem tratar como erro', async () => {
    estado.minhasRespostas = [{ id: 'r1' }]
    await abrir()

    expect(screen.getByText('Obrigado, Maria')).toBeInTheDocument()
    expect(screen.queryByText('Formulário indisponível')).toBeNull()
  })

  it('deixa seguir sem responder a pergunta que o RH marcou como opcional', async () => {
    await abrir()

    // A primeira é opcional: o botão nasce habilitado, sem nada digitado.
    expect(screen.getByRole('button', { name: 'Continuar' })).toBeEnabled()
    expect(screen.getByText(/esta pergunta é opcional/)).toBeInTheDocument()
  })

  it('não deixa passar da pergunta obrigatória em branco', async () => {
    await abrir()

    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }))
    expect(await screen.findByText('Em uma palavra, como foi o seu ano?')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Finalizar' })).toBeDisabled()
  })

  it('grava pela rota que já existia para quem responde a si mesmo', async () => {
    await abrir()

    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }))
    await screen.findByText('Em uma palavra, como foi o seu ano?')
    fireEvent.change(screen.getByRole('textbox', { name: /Em uma palavra/ }), {
      target: { value: 'puxado' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Finalizar' }))

    expect(await screen.findByText('Obrigado, Maria')).toBeInTheDocument()
    const [rota, opcoes] = apiFetch.mock.calls[0] as [string, { body: string }]
    expect(rota).toBe('/api/pesquisas/p-clima/responder')
    // A opcional ficou em branco e por isso NÃO vai no corpo: item sem valor no
    // formato do tipo é recusado pelo backend, e mandar um vazio reprovaria o
    // formulário inteiro por causa de uma pergunta que ninguém precisava
    // responder.
    expect(JSON.parse(opcoes.body)).toEqual({
      itens: [{ pergunta_id: 'q2', valor_texto: 'puxado' }],
    })
  })
})
