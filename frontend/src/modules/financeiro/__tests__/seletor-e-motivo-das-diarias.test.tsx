import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { escolherPeriodo } from '../../../test/calendario'

const { visao, apiFetch, dados } = vi.hoisted(() => ({
  visao: { atual: 'rh' as string, funcao: null as string | null },
  apiFetch: vi.fn(),
  dados: { solicitacoes: [] as unknown[] },
}))

const PERFIS = [
  { id: 'ueu', nome: 'Eu Mesmo', setor: 'RH', cargo: 'Analista de RH' },
  { id: 'u1', nome: 'Ana Liderada', setor: 'Comercial', cargo: 'Consultora de Vendas' },
  { id: 'u2', nome: 'Beto Produção', setor: 'Produção', cargo: 'Operador de Câmera' },
  { id: 'u3', nome: 'Inês Gonçalves', setor: 'Comercial', cargo: null },
]

function consulta(fonte: string) {
  const passo: Record<string, unknown> = {
    select: () => passo,
    eq: () => passo,
    in: () => passo,
    order: () => passo,
    then: (ok: (r: { data: unknown[]; error: null }) => unknown) => {
      const data =
        fonte === 'solicitacoes_financeiras'
          ? dados.solicitacoes
          : fonte === 'profiles' || fonte === 'prestadores_do_financeiro'
            ? PERFIS
            : []
      return Promise.resolve({ data, error: null }).then(ok)
    },
  }
  return passo
}

vi.mock('../../../shared/services/supabaseClient', () => ({
  supabase: { from: (t: string) => consulta(t), rpc: (f: string) => consulta(f) },
}))

vi.mock('../../../shared/services/api', () => ({ apiFetch }))

vi.mock('../../auth/useAuth', () => ({
  useAuth: () => ({
    role: visao.atual,
    realRole: visao.atual,
    funcao: visao.funcao,
    session: { user: { id: 'ueu' } },
  }),
}))

const { default: FinanceiroPage } = await import('../pages/FinanceiroPage')

async function abrirDiarias() {
  const tela = render(<FinanceiroPage />)
  fireEvent.click(await screen.findByRole('button', { name: 'Diárias' }))
  await screen.findByLabelText(/Colaborador/)
  return tela
}

async function abrirAListaDeColaboradores() {
  const tela = await abrirDiarias()
  const campo = tela.container.querySelector('#diaria-pessoa')?.parentElement
  fireEvent.click(campo?.querySelector('.dd-gatilho') as HTMLElement)
  return screen.getByPlaceholderText('Pesquisar colaborador…')
}

function naLista(): string[] {
  return [...document.querySelectorAll('.dd-opcao')].map((b) => b.textContent ?? '')
}

function pilulaDe(nome: string): string | null {
  const opcao = [...document.querySelectorAll('.dd-opcao')].find((b) =>
    (b.textContent ?? '').startsWith(nome),
  )
  return opcao?.querySelector('.dd-pilula')?.textContent ?? null
}

function corpoDoPedido(): Record<string, unknown> {
  const chamada = apiFetch.mock.calls.find(([rota]) => rota === '/api/solicitacoes/diarias')
  if (chamada == null) throw new Error('a diária não foi enviada')
  return JSON.parse(String((chamada[1] as RequestInit).body))
}

beforeEach(() => {
  visao.atual = 'rh'
  visao.funcao = null
  dados.solicitacoes = []
  apiFetch.mockReset()
  apiFetch.mockResolvedValue({ solicitacao: { id: 'd1' } })
})

describe('a pesquisa dentro do seletor de colaborador', () => {
  it('o campo de pesquisa abre junto com a lista', async () => {
    const busca = await abrirAListaDeColaboradores()
    expect(busca).toBeInTheDocument()
  })

  it('filtra pelo nome, sem acento e sem caixa', async () => {
    const busca = await abrirAListaDeColaboradores()
    fireEvent.change(busca, { target: { value: 'ines goncalves' } })
    expect(naLista()).toHaveLength(1)
    expect(naLista()[0]).toContain('Inês Gonçalves')
  })

  it('também encontra pelo cargo, que é o que a pílula mostra', async () => {
    const busca = await abrirAListaDeColaboradores()
    fireEvent.change(busca, { target: { value: 'camera' } })
    expect(naLista()).toHaveLength(1)
    expect(naLista()[0]).toContain('Beto Produção')
  })

  it('nome que não está no cadastro avisa, em vez de devolver lista vazia', async () => {
    const busca = await abrirAListaDeColaboradores()
    fireEvent.change(busca, { target: { value: 'quem nao existe' } })
    expect(naLista()).toEqual([])
    expect(screen.getByText('Nenhum colaborador com esse nome.')).toBeInTheDocument()
  })

  it('escolher na lista filtrada troca o colaborador do formulário', async () => {
    const busca = await abrirAListaDeColaboradores()
    fireEvent.change(busca, { target: { value: 'ana' } })
    fireEvent.click(document.querySelector('.dd-opcao') as HTMLElement)
    expect(screen.getByLabelText(/Colaborador/)).toHaveValue('u1')
  })
})

describe('o cargo em pílula ao lado do nome', () => {
  it('cada colaborador leva o cargo do cadastro dele', async () => {
    await abrirAListaDeColaboradores()
    expect(pilulaDe('Ana Liderada')).toBe('Consultora de Vendas')
    expect(pilulaDe('Beto Produção')).toBe('Operador de Câmera')
  })

  it('quem não tem cargo no cadastro aparece sem pílula, e não com uma vazia', async () => {
    await abrirAListaDeColaboradores()
    expect(pilulaDe('Inês Gonçalves')).toBeNull()
  })

  it('o campo nativo, que é o do leitor de tela, também diz o cargo', async () => {
    await abrirDiarias()
    const nativo = screen.getByLabelText(/Colaborador/)
    expect(nativo.textContent).toContain('Ana Liderada · Consultora de Vendas')
    expect(nativo.textContent).toContain('Inês Gonçalves')
  })
})

describe('o Iron no seletor de motivo', () => {
  it('é oferecido como evento que acontece dentro e fora da BRL', async () => {
    await abrirDiarias()
    expect(screen.getByLabelText(/Motivo/).textContent).toContain(
      'Iron · evento dentro e fora da BRL',
    )
  })

  it('pergunta o local, ao contrário do Turbo', async () => {
    await abrirDiarias()
    fireEvent.change(screen.getByLabelText(/Motivo/), { target: { value: 'turbo' } })
    expect(screen.queryByRole('radio', { name: /Fora da BRL/ })).toBeNull()
    fireEvent.change(screen.getByLabelText(/Motivo/), { target: { value: 'iron' } })
    expect(screen.getByRole('radio', { name: /Fora da BRL/ })).toBeInTheDocument()
  })

  it('mesmo fora da BRL, ele passa pelo CRO', async () => {
    await abrirDiarias()
    fireEvent.change(screen.getByLabelText(/Colaborador/), { target: { value: 'u1' } })
    await escolherPeriodo(/Data da diária/, '2026-09-04')
    fireEvent.change(screen.getByLabelText(/Motivo/), { target: { value: 'iron' } })
    fireEvent.click(screen.getByRole('radio', { name: /Fora da BRL/ }))
    fireEvent.click(screen.getByRole('button', { name: /Enviar para o CRO/ }))
    await waitFor(() => expect(corpoDoPedido().motivo).toBe('iron'))
    expect(corpoDoPedido().evento).toBe(true)
    expect(corpoDoPedido().contexto).toBe('externo_ou_fds')
  })

  it('dentro da BRL, o Iron paga pela linha do espaço interno', async () => {
    await abrirDiarias()
    fireEvent.change(screen.getByLabelText(/Colaborador/), { target: { value: 'u1' } })
    await escolherPeriodo(/Data da diária/, '2026-09-04')
    fireEvent.change(screen.getByLabelText(/Motivo/), { target: { value: 'iron' } })
    fireEvent.click(screen.getByRole('radio', { name: /Dentro da BRL/ }))
    fireEvent.click(screen.getByRole('button', { name: /Enviar para o CRO/ }))
    await waitFor(() => expect(corpoDoPedido().contexto).toBe('interno_dia_util'))
    expect(corpoDoPedido().evento).toBe(true)
  })
})
