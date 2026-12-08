import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render as renderRaw, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

/**
 * PREENCHER UMA VAGA TEM UM NOME, UM DIA E UM DESFAZER.
 *
 * "Preencher" era um botão de uma etapa só: um clique fechava a vaga, carimbava
 * a data de hoje e tirava a posição da lista de abertas — sem perguntar quem
 * entrou e sem volta pela interface. Duas vagas foram fechadas por engano assim.
 *
 * Estes testes fixam as três correções:
 *   1. o fechamento passa por um modal que pede QUEM preencheu, com a data já
 *      preenchida em hoje;
 *   2. a aba Fechadas mostra esse nome numa coluna própria;
 *   3. "Reabrir" existe, e devolve a vaga às abertas limpando nome e data.
 */

const { visao, apiFetch, dados } = vi.hoisted(() => ({
  visao: { atual: 'rh' as string },
  apiFetch: vi.fn(),
  dados: {
    vagas: [] as unknown[],
    candidaturas: [] as unknown[],
    jds: [] as unknown[],
    talentos: [] as unknown[],
    entregues: [] as unknown[],
  },
}))

function vaga(over: Record<string, unknown> = {}) {
  return {
    id: 'v1',
    cargo: 'Analista financeiro',
    setor: 'Financeiro',
    descricao: null,
    requisitos: null,
    responsabilidades: null,
    tipo_contrato: null,
    modelo_trabalho: null,
    faixa_salarial: null,
    lider_responsavel: 'Marcia',
    sla_dias: 30,
    etapa: 'proposta',
    status: 'aberta',
    visibilidade: 'visivel',
    abertura: '2026-09-01',
    preenchimento: null,
    preenchido_por: null,
    criado_por: null,
    created_at: '2026-09-01T00:00:00.000Z',
    tipo: 'interna',
    cliente: null,
    valor_abertura: null,
    valor_fechamento: null,
    prioridade: false,
    ...over,
  }
}

function consulta(tabela: string) {
  let semVaga = false
  const passo: Record<string, unknown> = {
    select: () => passo,
    eq: () => passo,
    is: () => {
      semVaga = true
      return passo
    },
    in: () => passo,
    order: () => passo,
    then: (ok: (r: { data: unknown[]; error: null }) => unknown) =>
      Promise.resolve({
        data:
          tabela === 'vagas'
            ? dados.vagas
            : tabela === 'candidaturas'
              ? semVaga
                ? dados.talentos
                : dados.candidaturas
              : tabela === 'job_descriptions'
                ? dados.jds
                : tabela === 'candidatos_entregues'
                  ? dados.entregues
                  : [],
        error: null,
      }).then(ok),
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
    session: { user: { id: 'u-rh' } },
  }),
}))

const { default: VagasPage } = await import('../pages/VagasPage')

const render = (ui: React.ReactElement) => renderRaw(<MemoryRouter>{ui}</MemoryRouter>)

/** O corpo JSON do enésimo PUT feito pela tela. */
function corpoDoPut(chamada = 0): Record<string, unknown> {
  const [, init] = apiFetch.mock.calls[chamada]
  return JSON.parse((init as { body: string }).body)
}

/** Abre o modal de preenchimento da primeira vaga aberta. */
async function abrirPreenchimento() {
  render(<VagasPage />)
  fireEvent.click(await screen.findByRole('button', { name: 'Preencher' }))
  return await screen.findByRole('dialog', { name: 'Preencher vaga' })
}

beforeEach(() => {
  visao.atual = 'rh'
  apiFetch.mockReset()
  apiFetch.mockResolvedValue({})
  dados.vagas = [vaga()]
  dados.candidaturas = []
  dados.talentos = []
  dados.entregues = []
  // A data do preenchimento nasce em hoje: o teste fixa o relógio para que
  // "hoje" seja uma data conhecida, e não a do dia em que o CI rodar.
  vi.useFakeTimers({ shouldAdvanceTime: true })
  vi.setSystemTime(new Date('2026-09-21T12:00:00Z'))
})

afterEach(() => {
  vi.useRealTimers()
})

describe('o modal de preencher a vaga', () => {
  it('não fecha a vaga no clique: abre o modal antes de escrever no banco', async () => {
    // Era aqui que os dois preenchimentos acidentais aconteciam — o clique
    // fechava a vaga direto, sem passo de confirmação nenhum.
    await abrirPreenchimento()
    expect(apiFetch).not.toHaveBeenCalled()
  })

  it('já traz a data de hoje no campo de preenchimento', async () => {
    const modal = await abrirPreenchimento()
    expect(within(modal).getByLabelText(/Data do preenchimento/)).toHaveValue('2026-09-21')
  })

  it('manda nome, data e fechamento no mesmo PUT', async () => {
    const modal = await abrirPreenchimento()
    fireEvent.change(within(modal).getByLabelText(/Quem preencheu a vaga/), {
      target: { value: '  Renata Alves  ' },
    })
    fireEvent.click(within(modal).getByRole('button', { name: 'Confirmar preenchimento' }))

    await waitFor(() => expect(apiFetch).toHaveBeenCalled())
    expect(apiFetch.mock.calls[0][0]).toBe('/api/vagas/v1')
    // O nome vai aparado: o espaço colado do copiar-colar viraria parte do
    // nome na lista de fechadas.
    expect(corpoDoPut()).toEqual({
      status: 'fechada',
      preenchido_por: 'Renata Alves',
      preenchimento: '2026-09-21',
    })
  })

  it('respeita a data que o RH corrigiu — o preenchimento pode ser de ontem', async () => {
    const modal = await abrirPreenchimento()
    fireEvent.change(within(modal).getByLabelText(/Quem preencheu a vaga/), {
      target: { value: 'Renata Alves' },
    })
    fireEvent.change(within(modal).getByLabelText(/Data do preenchimento/), {
      target: { value: '2026-09-15' },
    })
    fireEvent.click(within(modal).getByRole('button', { name: 'Confirmar preenchimento' }))

    await waitFor(() => expect(apiFetch).toHaveBeenCalled())
    expect(corpoDoPut().preenchimento).toBe('2026-09-15')
  })

  it('recusa o fechamento sem nome, e não chega a chamar a API', async () => {
    const modal = await abrirPreenchimento()
    fireEvent.click(within(modal).getByRole('button', { name: 'Confirmar preenchimento' }))
    expect(await within(modal).findByText('Informe quem preencheu a vaga.')).toBeInTheDocument()
    expect(apiFetch).not.toHaveBeenCalled()
  })

  it('sugere os candidatos daquela vaga e os entregues aprovados', async () => {
    // Sugestão, não regra: quem veio por indicação não está em lista nenhuma,
    // e o campo continua aceitando texto digitado.
    dados.candidaturas = [
      { vaga_id: 'v1', nome: 'Renata Alves' },
      { vaga_id: 'v2', nome: 'De outra vaga' },
    ]
    dados.entregues = [
      { id: 'e1', nome: 'Paulo Nunes', status: 'aprovado' },
      { id: 'e2', nome: 'Reprovado Silva', status: 'reprovado' },
    ]
    const modal = await abrirPreenchimento()
    const campo = within(modal).getByLabelText(/Quem preencheu a vaga/)
    const lista = document.getElementById(campo.getAttribute('list') ?? '')
    const opcoes = [...(lista?.querySelectorAll('option') ?? [])].map((o) => o.getAttribute('value'))

    expect(opcoes).toContain('Renata Alves')
    expect(opcoes).toContain('Paulo Nunes')
    expect(opcoes).not.toContain('De outra vaga')
    expect(opcoes).not.toContain('Reprovado Silva')
  })

  it('fecha o modal ao cancelar, sem tocar na vaga', async () => {
    const modal = await abrirPreenchimento()
    fireEvent.click(within(modal).getByRole('button', { name: 'Cancelar' }))
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Preencher vaga' })).not.toBeInTheDocument(),
    )
    expect(apiFetch).not.toHaveBeenCalled()
  })
})

describe('a coluna Nome da aba Fechadas', () => {
  beforeEach(() => {
    dados.vagas = [
      vaga({
        id: 'v9',
        cargo: 'Consultor jurídico',
        status: 'fechada',
        preenchimento: '2026-08-10',
        preenchido_por: 'Renata Alves',
      }),
    ]
  })

  it('mostra quem assumiu a posição ao lado da data', async () => {
    render(<VagasPage />)
    fireEvent.click(await screen.findByRole('button', { name: /^Fechadas/ }))
    const cabecalhos = screen.getAllByRole('columnheader').map((c) => c.textContent)
    expect(cabecalhos).toContain('Nome')
    expect(screen.getByText('Renata Alves')).toBeInTheDocument()
  })

  it('não mostra a coluna Nome nas abertas — lá ninguém preencheu ainda', async () => {
    dados.vagas = [...(dados.vagas as unknown[]), vaga()]
    render(<VagasPage />)
    await screen.findByRole('button', { name: /^Abertas/ })
    expect(screen.getAllByRole('columnheader').map((c) => c.textContent)).not.toContain('Nome')
  })

  it('escreve "—" na vaga fechada antes de o campo existir', async () => {
    // As vagas fechadas antes da 0082 não têm nome guardado em lugar nenhum;
    // a coluna não pode inventar um.
    dados.vagas = [vaga({ id: 'v8', status: 'fechada', preenchimento: '2026-05-02' })]
    render(<VagasPage />)
    fireEvent.click(await screen.findByRole('button', { name: /^Fechadas/ }))
    const linha = screen.getByText('Analista financeiro').closest('tr') as HTMLElement
    expect(within(linha).getAllByText('—').length).toBeGreaterThan(0)
  })
})

describe('a coluna Data da aba Fechadas', () => {
  beforeEach(() => {
    dados.vagas = [
      vaga({
        id: 'v9',
        cargo: 'Consultor jurídico',
        status: 'fechada',
        abertura: '2026-06-03',
        preenchimento: '2026-08-10',
        preenchido_por: 'Renata Alves',
      }),
    ]
  })

  it('chama a coluna de "Data" nas fechadas, porque ali ela carrega duas', async () => {
    render(<VagasPage />)
    fireEvent.click(await screen.findByRole('button', { name: /^Fechadas/ }))
    const cabecalhos = screen.getAllByRole('columnheader').map((c) => c.textContent)
    expect(cabecalhos).toContain('Data')
    expect(cabecalhos).not.toContain('Preenchimento')
  })

  it('põe a abertura ao lado do preenchimento: a linha conta quanto o processo levou', async () => {
    render(<VagasPage />)
    fireEvent.click(await screen.findByRole('button', { name: /^Fechadas/ }))
    const linha = screen.getByText('Consultor jurídico').closest('tr') as HTMLElement
    expect(within(linha).getByText('03/06/2026')).toBeInTheDocument()
    expect(within(linha).getByText('10/08/2026')).toBeInTheDocument()
  })

  it('escreve "—" no lugar da data que a vaga legada não tem', async () => {
    dados.vagas = [vaga({ id: 'v8', status: 'fechada', abertura: '2026-06-03', preenchimento: null })]
    render(<VagasPage />)
    fireEvent.click(await screen.findByRole('button', { name: /^Fechadas/ }))
    const linha = screen.getByText('Analista financeiro').closest('tr') as HTMLElement
    expect(within(linha).getByText('03/06/2026')).toBeInTheDocument()
    expect(within(linha).getAllByText('—').length).toBeGreaterThan(0)
  })

  it('nas abertas a coluna continua sendo só a Abertura', async () => {
    dados.vagas = [vaga()]
    render(<VagasPage />)
    await screen.findByRole('button', { name: /^Abertas/ })
    const cabecalhos = screen.getAllByRole('columnheader').map((c) => c.textContent)
    expect(cabecalhos).toContain('Abertura')
    expect(cabecalhos).not.toContain('Data')
  })
})

describe('reabrir a vaga fechada por engano', () => {
  beforeEach(() => {
    dados.vagas = [
      vaga({
        id: 'v9',
        status: 'fechada',
        preenchimento: '2026-09-20',
        preenchido_por: 'Clique errado',
      }),
    ]
    // Reabrir apaga o registro do preenchimento, então passa pelo confirm —
    // o mesmo padrão das outras remoções do portal.
    vi.spyOn(window, 'confirm').mockReturnValue(true)
  })

  it('pergunta antes, e desiste quando a resposta é não', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(false)
    render(<VagasPage />)
    fireEvent.click(await screen.findByRole('button', { name: /^Fechadas/ }))
    fireEvent.click(await screen.findByRole('button', { name: 'Reabrir' }))
    expect(apiFetch).not.toHaveBeenCalled()
  })

  it('devolve a vaga às abertas com um PUT de status', async () => {
    // O desfazer que faltava. O nome e a data são limpos pelo service (0082):
    // a tela só declara o status, para não depender de a tela lembrar de zerar.
    render(<VagasPage />)
    fireEvent.click(await screen.findByRole('button', { name: /^Fechadas/ }))
    fireEvent.click(await screen.findByRole('button', { name: 'Reabrir' }))

    await waitFor(() => expect(apiFetch).toHaveBeenCalled())
    expect(apiFetch.mock.calls[0][0]).toBe('/api/vagas/v9')
    expect(corpoDoPut()).toEqual({ status: 'aberta' })
  })

  it('não oferece Reabrir ao líder — a gestão da vaga é do RH', async () => {
    visao.atual = 'lider'
    render(<VagasPage />)
    fireEvent.click(await screen.findByRole('button', { name: /^Fechadas/ }))
    expect(screen.queryByRole('button', { name: 'Reabrir' })).not.toBeInTheDocument()
  })
})
