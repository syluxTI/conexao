import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'

/**
 * A MOTIVAÇÃO DO ADIANTAMENTO (0131) é texto livre e OPCIONAL.
 *
 * Ela não é a "Justificativa": aquela só aparece quando o motivo é "Outro", e
 * aí é obrigatória — existe para dar nome a uma categoria que a lista não tem.
 * A motivação é outra coisa: um espaço para quem pede contar o contexto, em
 * qualquer motivo, se quiser. Vazia, vai `null`; preenchida, vai aparada.
 *
 * O que estes testes guardam: o campo está sempre à vista, não trava o envio
 * quando fica em branco, e o que chega ao servidor é o texto da pessoa — nem
 * string vazia (que viraria '' no banco e '—' numa tela que confere `null`),
 * nem espaço sobrando.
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

let bloco: HTMLElement

/**
 * A aba Adiantamento abre por padrão; o card de pedir está nela — e nasce
 * FECHADO (sanfona, 05/11/2026): o clique no cabeçalho desce o formulário.
 */
async function abrirSolicitacao() {
  render(<FinanceiroPage />)
  const cabecalho = await screen.findByRole('button', { name: /Solicitar adiantamento/ })
  fireEvent.click(cabecalho)
  bloco = cabecalho.closest('.block') as HTMLElement
}

/** Valor, motivo e data — o obrigatório, para o envio não parar antes do corpo. */
function preencherOObrigatorio(motivo = 'saude') {
  fireEvent.change(within(bloco).getByLabelText(/Valor solicitado/), { target: { value: '50000' } })
  const [selectMotivo, quartas] = within(bloco).getAllByRole('combobox') as HTMLSelectElement[]
  fireEvent.change(selectMotivo, { target: { value: motivo } })
  fireEvent.change(quartas, { target: { value: quartas.options[1].value } })
}

async function corpoDoEnvio(): Promise<Record<string, unknown>> {
  return await waitFor(() => {
    const chamada = apiFetch.mock.calls.find(([rota]) => rota === '/api/financeiro/adiantamentos')
    expect(chamada).toBeDefined()
    return JSON.parse((chamada as [string, { body: string }])[1].body)
  })
}

beforeEach(() => {
  visao.atual = 'colaborador'
  visao.id = 'u1'
  apiFetch.mockReset()
  apiFetch.mockResolvedValue({ adiantamento: { percentual: 10 } })
})

describe('a motivação do adiantamento', () => {
  it('está sempre à vista, como texto livre, e marcada como opcional', async () => {
    await abrirSolicitacao()
    const campo = within(bloco).getByLabelText(/Motivação/)
    expect(campo.tagName).toBe('TEXTAREA')
    expect(campo).not.toBeRequired()
    expect(within(bloco).getByText(/opcional/)).toBeInTheDocument()
  })

  it('não é a justificativa: com motivo "Outro", os dois campos coexistem', async () => {
    await abrirSolicitacao()
    preencherOObrigatorio('outro')
    expect(within(bloco).getByLabelText(/Motivação/)).toBeInTheDocument()
    expect(within(bloco).getByText(/^Justificativa/)).toBeInTheDocument()
  })

  it('em branco não trava o envio e chega ao servidor como null', async () => {
    await abrirSolicitacao()
    preencherOObrigatorio()
    fireEvent.click(within(bloco).getByRole('button', { name: 'Solicitar' }))
    const corpo = await corpoDoEnvio()
    expect(corpo).toHaveProperty('motivacao', null)
  })

  it('preenchida, vai aparada no corpo do pedido', async () => {
    await abrirSolicitacao()
    preencherOObrigatorio()
    fireEvent.change(within(bloco).getByLabelText(/Motivação/), {
      target: { value: '  Preciso cobrir a matrícula da escola este mês.  ' },
    })
    fireEvent.click(within(bloco).getByRole('button', { name: 'Solicitar' }))
    const corpo = await corpoDoEnvio()
    expect(corpo.motivacao).toBe('Preciso cobrir a matrícula da escola este mês.')
  })

  it('só espaços conta como vazio', async () => {
    await abrirSolicitacao()
    preencherOObrigatorio()
    fireEvent.change(within(bloco).getByLabelText(/Motivação/), { target: { value: '   ' } })
    fireEvent.click(within(bloco).getByRole('button', { name: 'Solicitar' }))
    const corpo = await corpoDoEnvio()
    expect(corpo.motivacao).toBeNull()
  })

  it('limpa o campo depois de enviar', async () => {
    await abrirSolicitacao()
    preencherOObrigatorio()
    const campo = within(bloco).getByLabelText(/Motivação/) as HTMLTextAreaElement
    fireEvent.change(campo, { target: { value: 'Contexto do pedido' } })
    fireEvent.click(within(bloco).getByRole('button', { name: 'Solicitar' }))
    await corpoDoEnvio()
    await waitFor(() => expect(campo.value).toBe(''))
  })
})
