import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'

/**
 * O VALOR DO ADIANTAMENTO É DINHEIRO, e se digita como dinheiro.
 *
 * O campo era um `<input type="number">` cru: aceitava '500.5' com ponto, não
 * separava milhar e deixava o RH olhar '350050' sem saber se são três mil e
 * quinhentos ou trezentos e cinquenta mil. Agora é o MESMO `InputMoeda` da
 * ficha, do convite, da compra e da NF — 'R$' à esquerda, centavos digitáveis
 * da direita para a esquerda.
 *
 * O que estes testes guardam é a fronteira do componente: o que a tela MOSTRA é
 * formatado em pt-BR, e o que vai no corpo da requisição é o NÚMERO canônico.
 * Mandar o texto formatado ('3.500,50') faria o `Number()` do servidor devolver
 * NaN — e o pedido morreria sem valor, no silêncio.
 */

const { visao, apiFetch } = vi.hoisted(() => ({
  visao: { atual: 'colaborador' as string, id: 'u1' },
  apiFetch: vi.fn(),
}))

const PERFIS = [{ id: 'u1', nome: 'Ana Liderada', setor: 'Comercial' }]

function consulta(tabela: string) {
  const passo: Record<string, unknown> = {
    select: () => passo,
    eq: () => passo,
    in: () => passo,
    order: () => passo,
    then: (ok: (r: { data: unknown[]; error: null }) => unknown) =>
      Promise.resolve({ data: tabela === 'profiles' ? PERFIS : [], error: null }).then(ok),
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
    funcao: null,
    session: { user: { id: visao.id } },
  }),
}))

const { default: FinanceiroPage } = await import('../pages/FinanceiroPage')

/** O card "Solicitar adiantamento" — a aba Adiantamento abre por padrão. */
let bloco: HTMLElement

/**
 * A aba Adiantamento é a que abre por padrão; o bloco de pedir está nela — e
 * nasce FECHADO (sanfona, 05/11/2026): o clique no cabeçalho desce o formulário.
 */
async function abrirSolicitacao() {
  render(<FinanceiroPage />)
  const cabecalho = await screen.findByRole('button', { name: /Solicitar adiantamento/ })
  fireEvent.click(cabecalho)
  bloco = cabecalho.closest('.block') as HTMLElement
  return within(bloco).getByLabelText(/Valor solicitado/) as HTMLInputElement
}

/** O corpo (JSON já desserializado) da chamada que criou o adiantamento. */
async function corpoDoEnvio(): Promise<Record<string, unknown>> {
  return await waitFor(() => {
    const chamada = apiFetch.mock.calls.find(([rota]) => rota === '/api/financeiro/adiantamentos')
    expect(chamada).toBeDefined()
    return JSON.parse((chamada as [string, { body: string }])[1].body)
  })
}

/**
 * Preenche motivo e data, que são obrigatórios tanto quanto o valor.
 *
 * Pela POSIÇÃO, e não pelo rótulo: os dois `Select` do bloco não têm `id`, e o
 * `<label>` do `Field` não aponta para controle nenhum. São os dois únicos
 * `combobox` do card, na ordem em que o formulário os desenha.
 */
function preencherORestante() {
  const [motivo, quartas] = within(bloco).getAllByRole('combobox') as HTMLSelectElement[]
  fireEvent.change(motivo, { target: { value: 'saude' } })
  fireEvent.change(quartas, { target: { value: quartas.options[1].value } })
}

beforeEach(() => {
  visao.atual = 'colaborador'
  visao.id = 'u1'
  apiFetch.mockReset()
  apiFetch.mockResolvedValue({ adiantamento: { percentual: 10 } })
})

describe('o valor do adiantamento tem máscara de dinheiro', () => {
  it('mostra o R$ fora do campo e não repete o símbolo no rótulo', async () => {
    await abrirSolicitacao()
    expect(within(bloco).getByText('R$')).toBeInTheDocument()
    expect(within(bloco).queryByText(/Valor solicitado \(R\$\)/)).toBeNull()
  })

  it('digita da direita para a esquerda: os primeiros dígitos são centavos', async () => {
    const campo = await abrirSolicitacao()
    fireEvent.change(campo, { target: { value: '5' } })
    expect(campo.value).toBe('0,05')
    fireEvent.change(campo, { target: { value: '50' } })
    expect(campo.value).toBe('0,50')
    fireEvent.change(campo, { target: { value: '50000' } })
    expect(campo.value).toBe('500,00')
  })

  it('separa o milhar enquanto se digita', async () => {
    const campo = await abrirSolicitacao()
    fireEvent.change(campo, { target: { value: '350050' } })
    expect(campo.value).toBe('3.500,50')
  })

  it('recusa letra: o campo de dinheiro não aceita texto livre', async () => {
    const campo = await abrirSolicitacao()
    fireEvent.change(campo, { target: { value: '50000' } })
    fireEvent.change(campo, { target: { value: '50000a' } })
    expect(campo.value).toBe('500,00')
  })

  it('envia o NÚMERO canônico, e não o texto formatado', async () => {
    const campo = await abrirSolicitacao()
    fireEvent.change(campo, { target: { value: '350050' } })
    preencherORestante()
    fireEvent.click(within(bloco).getByRole('button', { name: 'Solicitar' }))

    const corpo = await corpoDoEnvio()
    expect(corpo.valor).toBe(3500.5)
  })

  it('não envia com o campo vazio — e vazio é vazio, não zero', async () => {
    const campo = await abrirSolicitacao()
    expect(campo.value).toBe('')
    preencherORestante()
    fireEvent.click(within(bloco).getByRole('button', { name: 'Solicitar' }))
    expect(await screen.findByText('Informe o valor do adiantamento.')).toBeInTheDocument()
    expect(apiFetch).not.toHaveBeenCalledWith(
      '/api/financeiro/adiantamentos',
      expect.anything(),
    )
  })

  it('limpa o campo depois de enviar', async () => {
    const campo = await abrirSolicitacao()
    fireEvent.change(campo, { target: { value: '50000' } })
    preencherORestante()
    fireEvent.click(within(bloco).getByRole('button', { name: 'Solicitar' }))
    await corpoDoEnvio()
    await waitFor(() => expect(campo.value).toBe(''))
  })
})
