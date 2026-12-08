import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { Ausencia, PerfilResumo } from '../lib'

/**
 * O HISTÓRICO DE AUSÊNCIAS COMO SE USA: cabeçalho que ordena, cabeçalho que
 * cicla o filtro, páginas de 20 e o motivo que abre num modal.
 *
 * Os quatro andam juntos e é por isso que o teste é um só: filtrar com a
 * tabela na página 3 e ordenar com um filtro em vigor são exatamente os
 * cruzamentos que quebram, e nenhum deles aparece testando as peças isoladas.
 */

const { estado, apiFetch } = vi.hoisted(() => ({
  estado: {
    role: 'rh' as string,
    ausencias: [] as unknown[],
    perfis: [] as unknown[],
  },
  apiFetch: vi.fn(),
}))

function consulta(tabela: string) {
  const passo: Record<string, unknown> = {
    select: () => passo,
    eq: () => passo,
    in: () => passo,
    order: () => passo,
    gte: () => passo,
    lte: () => passo,
    then: (ok: (r: { data: unknown[]; error: null }) => unknown) =>
      Promise.resolve({
        data: tabela === 'ausencias' ? estado.ausencias : tabela === 'profiles' ? estado.perfis : [],
        error: null,
      }).then(ok),
  }
  return passo
}

vi.mock('../../../shared/services/supabaseClient', () => ({
  supabase: { from: (tabela: string) => consulta(tabela), rpc: () => consulta('rpc') },
}))
vi.mock('../../../shared/services/api', () => ({ apiFetch }))
vi.mock('../../auth/useAuth', () => ({
  useAuth: () => ({
    role: estado.role,
    realRole: estado.role,
    funcao: null,
    session: { user: { id: 'u-rh' } },
  }),
}))

const { default: FolgasPage } = await import('../pages/FolgasPage')

function ausencia(over: Partial<Ausencia> = {}): Ausencia {
  return {
    id: 'a-1',
    user_id: 'u-1',
    tipo: 'folga',
    data_inicio: '2026-07-20',
    data_fim: '2026-07-20',
    periodo: 'dia_todo',
    dias: 1,
    motivo: null,
    status: 'aprovada',
    decidido_por: 'u-rh',
    justificativa: null,
    decidido_em: '2026-07-19T13:00:00.000Z',
    origem: 'colaborador',
    created_at: '2026-07-10T13:00:00.000Z',
    ...over,
  }
}

function perfil(id: string, nome: string): PerfilResumo {
  return { id, nome, setor: 'Comercial', papel: 'colaborador', gestor_id: null }
}

/** Abre a aba Aprovações, que é onde o histórico vive. */
async function abrirHistorico() {
  render(<FolgasPage />)
  fireEvent.click(await screen.findByRole('button', { name: 'Aprovações' }))
  await screen.findByText('Histórico de ausências')
}

/** A tabela do histórico — a aba tem outras, e `getByRole('table')` pegaria a errada. */
function tabela(): HTMLElement {
  const cabecalho = screen.getByRole('button', { name: /^Colaborador$/ })
  const t = cabecalho.closest('table')
  if (t == null) throw new Error('tabela do histórico não encontrada')
  return t
}

/**
 * O modal do motivo — ABERTO OU NÃO.
 *
 * O `Modal` do portal deixa o card no DOM o tempo todo e alterna a classe
 * `open`, então `queryByRole('dialog')` acha o fechado do mesmo jeito. É a
 * classe que diz se ele está na tela.
 */
function modalDoMotivo(): HTMLElement {
  return screen.getByRole('dialog', { name: 'Motivo da ausência' })
}

async function aguardarModalAberto(): Promise<HTMLElement> {
  await waitFor(() => expect(modalDoMotivo()).toHaveClass('open'))
  return modalDoMotivo()
}

/** Os nomes de colaborador que a página atual mostra, de cima para baixo. */
function nomesNaTela(): string[] {
  return within(tabela())
    .getAllByRole('row')
    .slice(1)
    .map((linha) => linha.children[1]?.textContent ?? '')
}

beforeEach(() => {
  estado.role = 'rh'
  estado.ausencias = []
  estado.perfis = [perfil('u-1', 'Bruno'), perfil('u-2', 'Ândrea'), perfil('u-3', 'Carlos')]
  apiFetch.mockReset()
  apiFetch.mockImplementation((rota: string) =>
    Promise.resolve(rota.includes('/recessos') ? { recessos: [] } : { saldo: 0, usados: 0, total: 0 }),
  )
})

describe('o cabeçalho que ordena', () => {
  beforeEach(() => {
    estado.ausencias = [
      ausencia({ id: '1', user_id: 'u-1' }),
      ausencia({ id: '2', user_id: 'u-3' }),
      ausencia({ id: '3', user_id: 'u-2' }),
    ]
  })

  it('o primeiro clique em Colaborador põe em ordem alfabética', async () => {
    await abrirHistorico()
    fireEvent.click(screen.getByRole('button', { name: /^Colaborador$/ }))
    await waitFor(() => expect(nomesNaTela()).toEqual(['Ândrea', 'Bruno', 'Carlos']))
  })

  it('o segundo clique inverte, e não desliga a ordem', async () => {
    await abrirHistorico()
    // Reconsultado a cada clique de propósito: o `Tooltip` só embrulha o botão
    // quando há direção a anunciar, e esse embrulho remonta o nó. Guardar a
    // referência faria o segundo clique cair num elemento já descartado.
    fireEvent.click(screen.getByRole('button', { name: /^Colaborador$/ }))
    await waitFor(() => expect(nomesNaTela()).toEqual(['Ândrea', 'Bruno', 'Carlos']))
    fireEvent.click(screen.getByRole('button', { name: /^Colaborador$/ }))
    await waitFor(() => expect(nomesNaTela()).toEqual(['Carlos', 'Bruno', 'Ândrea']))
  })

  it('a coluna ordenada se anuncia no aria-sort, para quem não vê a seta', async () => {
    await abrirHistorico()
    const th = () => screen.getByRole('button', { name: /^Colaborador$/ }).closest('th')
    expect(th()).toHaveAttribute('aria-sort', 'none')
    fireEvent.click(screen.getByRole('button', { name: /^Colaborador$/ }))
    await waitFor(() => expect(th()).toHaveAttribute('aria-sort', 'ascending'))
  })

  it('ordenar por outra coluna recomeça em crescente, e não herda a inversão', async () => {
    await abrirHistorico()
    fireEvent.click(screen.getByRole('button', { name: /^Colaborador$/ }))
    await waitFor(() => expect(nomesNaTela()).toEqual(['Ândrea', 'Bruno', 'Carlos']))
    fireEvent.click(screen.getByRole('button', { name: /^Colaborador$/ }))
    await waitFor(() => expect(nomesNaTela()).toEqual(['Carlos', 'Bruno', 'Ândrea']))
    fireEvent.click(screen.getByRole('button', { name: /^Resolvido em$/ }))
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /^Resolvido em$/ }).closest('th')).toHaveAttribute(
        'aria-sort',
        'ascending',
      ),
    )
  })
})

describe('os cabeçalhos que ciclam o filtro', () => {
  beforeEach(() => {
    estado.ausencias = [
      ausencia({ id: 'r', tipo: 'recesso', user_id: 'u-1' }),
      ausencia({ id: 'l', tipo: 'liberacao', user_id: 'u-2' }),
      ausencia({ id: 'f', tipo: 'folga', user_id: 'u-3' }),
    ]
  })

  it('o primeiro clique em Tipo recorta no primeiro tipo do ciclo', async () => {
    await abrirHistorico()
    fireEvent.click(screen.getByRole('button', { name: /^Tipo: todos/ }))
    await waitFor(() => expect(nomesNaTela()).toEqual(['Bruno']))
  })

  it('cada clique anda um tipo: recesso, liberação, folga', async () => {
    await abrirHistorico()
    fireEvent.click(screen.getByRole('button', { name: /^Tipo: todos/ }))
    await waitFor(() => expect(nomesNaTela()).toEqual(['Bruno']))
    fireEvent.click(screen.getByRole('button', { name: /^Tipo: Recesso/ }))
    await waitFor(() => expect(nomesNaTela()).toEqual(['Ândrea']))
    fireEvent.click(screen.getByRole('button', { name: /^Tipo: Liberação/ }))
    await waitFor(() => expect(nomesNaTela()).toEqual(['Carlos']))
  })

  it('a volta inteira devolve todos — dá para desligar o filtro no mesmo lugar', async () => {
    await abrirHistorico()
    // Quatro tipos no ciclo (a falta inclusa), e o quinto clique zera.
    for (let i = 0; i < 5; i += 1) {
      fireEvent.click(screen.getByRole('button', { name: /^Tipo: /, hidden: false }))
    }
    await waitFor(() => expect(nomesNaTela()).toHaveLength(3))
    expect(screen.getByRole('button', { name: /^Tipo: todos/ })).toBeInTheDocument()
  })

  it('Status cicla aprovada, recusada e cancelada', async () => {
    estado.ausencias = [
      ausencia({ id: 'ap', status: 'aprovada', user_id: 'u-1' }),
      ausencia({ id: 're', status: 'recusada', user_id: 'u-2' }),
      ausencia({ id: 'ca', status: 'cancelada', user_id: 'u-3', decidido_por: null, decidido_em: null }),
    ]
    await abrirHistorico()
    fireEvent.click(screen.getByRole('button', { name: /^Status: todos/ }))
    await waitFor(() => expect(nomesNaTela()).toEqual(['Bruno']))
    fireEvent.click(screen.getByRole('button', { name: /^Status: Aprovada/ }))
    await waitFor(() => expect(nomesNaTela()).toEqual(['Ândrea']))
    fireEvent.click(screen.getByRole('button', { name: /^Status: Recusada/ }))
    await waitFor(() => expect(nomesNaTela()).toEqual(['Carlos']))
  })

  it('o filtro em vigor fica escrito no cabeçalho, sem virar rótulo das células', async () => {
    await abrirHistorico()
    fireEvent.click(screen.getByRole('button', { name: /^Tipo: todos/ }))
    const th = await screen.findByRole('button', { name: /^Tipo: Recesso/ })
    // O selo é `aria-hidden`: o <th> continua se chamando "Tipo" para o
    // `data-label` do cartão do celular.
    expect(th.closest('th')?.querySelector('.th-ciclo-val')).toHaveAttribute('aria-hidden', 'true')
  })

  it('os dois filtros se somam', async () => {
    estado.ausencias = [
      ausencia({ id: '1', tipo: 'recesso', status: 'aprovada', user_id: 'u-1' }),
      ausencia({ id: '2', tipo: 'recesso', status: 'recusada', user_id: 'u-2' }),
    ]
    await abrirHistorico()
    fireEvent.click(screen.getByRole('button', { name: /^Tipo: todos/ }))
    fireEvent.click(screen.getByRole('button', { name: /^Status: todos/ }))
    await waitFor(() => expect(nomesNaTela()).toEqual(['Bruno']))
  })
})

describe('a paginação', () => {
  /** 25 ausências: duas páginas de 20, e a segunda com cinco. */
  beforeEach(() => {
    estado.perfis = Array.from({ length: 25 }, (_, i) => perfil(`u-${i}`, `Pessoa ${i}`))
    estado.ausencias = Array.from({ length: 25 }, (_, i) =>
      ausencia({
        id: `a-${i}`,
        user_id: `u-${i}`,
        decidido_em: `2026-07-${String(i + 1).padStart(2, '0')}T13:00:00.000Z`,
      }),
    )
  })

  it('mostra 20 linhas por página, e não a lista inteira', async () => {
    await abrirHistorico()
    await waitFor(() => expect(nomesNaTela()).toHaveLength(20))
  })

  it('o rodapé diz em que página se está', async () => {
    await abrirHistorico()
    expect(await screen.findByText('Página 1 de 2')).toBeInTheDocument()
  })

  it('a próxima página traz o resto', async () => {
    await abrirHistorico()
    fireEvent.click(await screen.findByRole('button', { name: 'Próxima página' }))
    await waitFor(() => expect(nomesNaTela()).toHaveLength(5))
  })

  it('não há página anterior à primeira nem seguinte à última', async () => {
    await abrirHistorico()
    expect(screen.getByRole('button', { name: 'Página anterior' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Próxima página' }))
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Próxima página' })).toBeDisabled(),
    )
  })

  it('filtrar devolve à primeira página — senão a tela fica em branco', async () => {
    await abrirHistorico()
    fireEvent.click(await screen.findByRole('button', { name: 'Próxima página' }))
    await waitFor(() => expect(screen.getByText('Página 2 de 2')).toBeInTheDocument())
    // O recorte cabe numa página só; sem o reset, a leitura ficaria na 2ª.
    fireEvent.click(screen.getByRole('button', { name: /^Status: todos/ }))
    await waitFor(() => expect(screen.queryByText(/^Página 2/)).not.toBeInTheDocument())
    expect(nomesNaTela()).toHaveLength(20)
  })

  it('lista que cabe numa página não desenha rodapé nenhum', async () => {
    estado.ausencias = [ausencia({ id: '1' })]
    await abrirHistorico()
    await waitFor(() => expect(nomesNaTela()).toHaveLength(1))
    expect(screen.queryByRole('button', { name: 'Próxima página' })).not.toBeInTheDocument()
  })
})

describe('o motivo no modal', () => {
  const LONGO =
    'Precisei acompanhar minha mãe numa consulta no Hospital das Clínicas, que remarcaram três vezes, e o retorno só saiu para a tarde.'

  beforeEach(() => {
    estado.ausencias = [
      ausencia({ id: '1', user_id: 'u-1', motivo: LONGO, status: 'recusada', justificativa: 'Semana de fechamento.' }),
    ]
  })

  it('a célula mostra só o começo do motivo, para não esticar a tabela', async () => {
    await abrirHistorico()
    const botao = await screen.findByRole('button', { name: /Precisei acompanhar/ })
    expect(botao.textContent ?? '').toMatch(/…$/)
    expect((botao.textContent ?? '').length).toBeLessThan(LONGO.length)
  })

  it('o clique abre o motivo por extenso', async () => {
    await abrirHistorico()
    fireEvent.click(await screen.findByRole('button', { name: /Precisei acompanhar/ }))
    const modal = await aguardarModalAberto()
    expect(within(modal).getByText(LONGO)).toBeInTheDocument()
  })

  it('o modal traz a linha em volta, para o motivo não ser lido no vácuo', async () => {
    await abrirHistorico()
    fireEvent.click(await screen.findByRole('button', { name: /Precisei acompanhar/ }))
    const modal = await aguardarModalAberto()
    expect(within(modal).getByText('Bruno')).toBeInTheDocument()
    expect(within(modal).getByText('Recusada')).toBeInTheDocument()
  })

  it('a resposta de quem decidiu vem junto: é o outro lado da mesma conversa', async () => {
    await abrirHistorico()
    fireEvent.click(await screen.findByRole('button', { name: /Precisei acompanhar/ }))
    const modal = await aguardarModalAberto()
    expect(within(modal).getByText('Semana de fechamento.')).toBeInTheDocument()
  })

  it('ausência sem motivo não vira botão para abrir o vazio', async () => {
    estado.ausencias = [ausencia({ id: '1', user_id: 'u-1', motivo: null })]
    await abrirHistorico()
    await waitFor(() => expect(nomesNaTela()).toEqual(['Bruno']))
    // O card do portal mantém todo modal no DOM e abre pela classe `open`:
    // procurar o `role="dialog"` acharia o fechado também.
    expect(modalDoMotivo()).not.toHaveClass('open')
    const celulaDoMotivo = within(tabela()).getAllByRole('cell')[6]
    expect(celulaDoMotivo).toHaveTextContent('—')
    expect(within(celulaDoMotivo).queryByRole('button')).toBeNull()
  })
})

describe('o relatório em PDF', () => {
  /** A janela que `window.open` devolve, com o bastante para o relatório rodar. */
  function janelaFalsa() {
    return {
      document: { write: vi.fn(), close: vi.fn() },
      focus: vi.fn(),
      print: vi.fn(),
    }
  }

  /** O HTML que a página mandou escrever na janela nova. */
  function htmlGerado(janela: ReturnType<typeof janelaFalsa>): string {
    return String(janela.document.write.mock.calls[0]?.[0] ?? '')
  }

  beforeEach(() => {
    estado.ausencias = [
      ausencia({ id: '1', user_id: 'u-1', tipo: 'recesso', dias: 10 }),
      ausencia({ id: '2', user_id: 'u-2', tipo: 'folga', status: 'recusada', justificativa: 'Não dá.' }),
    ]
  })

  it('o botão abre uma janela e manda imprimir — o diálogo é onde se salva o PDF', async () => {
    const janela = janelaFalsa()
    const abrir = vi.spyOn(window, 'open').mockReturnValue(janela as unknown as Window)
    await abrirHistorico()
    fireEvent.click(await screen.findByRole('button', { name: /Baixar em PDF/ }))
    expect(abrir).toHaveBeenCalled()
    expect(janela.print).toHaveBeenCalled()
    abrir.mockRestore()
  })

  it('o relatório leva as linhas da tabela, com o motivo por extenso', async () => {
    const janela = janelaFalsa()
    const abrir = vi.spyOn(window, 'open').mockReturnValue(janela as unknown as Window)
    await abrirHistorico()
    fireEvent.click(await screen.findByRole('button', { name: /Baixar em PDF/ }))
    expect(htmlGerado(janela)).toContain('Bruno')
    expect(htmlGerado(janela)).toContain('Ândrea')
    expect(htmlGerado(janela)).toContain('Não dá.')
    abrir.mockRestore()
  })

  it('o relatório sai FILTRADO como a tela, e avisa que não é o histórico inteiro', async () => {
    const janela = janelaFalsa()
    const abrir = vi.spyOn(window, 'open').mockReturnValue(janela as unknown as Window)
    await abrirHistorico()
    fireEvent.click(screen.getByRole('button', { name: /^Tipo: todos/ }))
    await waitFor(() => expect(nomesNaTela()).toEqual(['Bruno']))
    fireEvent.click(screen.getByRole('button', { name: /Baixar em PDF/ }))
    const html = htmlGerado(janela)
    expect(html).toContain('Bruno')
    expect(html).not.toContain('Ândrea')
    expect(html).toContain('1 de 2 registros')
    abrir.mockRestore()
  })

  it('ignora a paginação: o PDF traz a lista toda, não só a página aberta', async () => {
    estado.perfis = Array.from({ length: 25 }, (_, i) => perfil(`u-${i}`, `Pessoa ${i}`))
    estado.ausencias = Array.from({ length: 25 }, (_, i) => ausencia({ id: `a-${i}`, user_id: `u-${i}` }))
    const janela = janelaFalsa()
    const abrir = vi.spyOn(window, 'open').mockReturnValue(janela as unknown as Window)
    await abrirHistorico()
    await waitFor(() => expect(nomesNaTela()).toHaveLength(20))
    fireEvent.click(screen.getByRole('button', { name: /Baixar em PDF/ }))
    const html = htmlGerado(janela)
    // "Pessoa 24" está na segunda página da tela, e tem que estar no PDF.
    expect(html).toContain('Pessoa 24')
    // O número vem em <b> dentro do chip do resumo.
    expect(html).toContain('<b>25</b> registros')
    abrir.mockRestore()
  })

  it('pop-up bloqueado avisa na tela, em vez de falhar calado', async () => {
    const abrir = vi.spyOn(window, 'open').mockReturnValue(null)
    await abrirHistorico()
    fireEvent.click(await screen.findByRole('button', { name: /Baixar em PDF/ }))
    expect(await screen.findByText(/Permita pop-ups/)).toBeInTheDocument()
    abrir.mockRestore()
  })

  it('histórico vazio não oferece relatório: PDF de zero linhas não é documento', async () => {
    estado.ausencias = []
    await abrirHistorico()
    await waitFor(() =>
      expect(screen.getByText('Nenhuma ausência resolvida ainda.')).toBeInTheDocument(),
    )
    expect(screen.getByRole('button', { name: /Baixar em PDF/ })).toBeDisabled()
  })
})
