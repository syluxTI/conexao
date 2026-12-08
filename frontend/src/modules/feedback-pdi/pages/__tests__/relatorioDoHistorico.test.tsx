import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'

/**
 * O RELATÓRIO DO CICLO, ABERTO PELO HISTÓRICO DE PDIs.
 *
 * O card prometia "registros salvos, com o relatório completo do ciclo" e só
 * oferecia "Abrir", que troca o plano carregado no FORMULÁRIO acima. Quem
 * quisesse LER um ciclo antigo tinha que trocar o formulário inteiro, rolar a
 * tela e depois desfazer.
 *
 * O que estes testes seguram:
 *
 * 1. O relatório é do CICLO ESCOLHIDO, não do que está aberto no formulário —
 *    é a razão de ele buscar as metas e os check-ins daquele plano no banco em
 *    vez de reaproveitar o estado da tela.
 * 2. Ele mostra o REGISTRO SALVO. O formulário pode ter edição não gravada; um
 *    relatório que mostrasse rascunho mentiria sobre o que está no banco.
 * 3. O colaborador lê o próprio — o PDI é dele.
 */

const { dados, apiFetch } = vi.hoisted(() => ({
  apiFetch: vi.fn(),
  dados: {
    pdi_planos: [] as Record<string, unknown>[],
    pdi_metas: [] as Record<string, unknown>[],
    pdi_checkins: [] as Record<string, unknown>[],
  },
}))

/**
 * Encadeamento do supabase-js que HONRA o `.eq`. O mock burro (que devolve a
 * tabela inteira) não serviria: o ponto do relatório é justamente vir do plano
 * certo, e sem filtro os dois ciclos passariam no teste com os mesmos dados.
 */
function consulta(tabela: string) {
  const filtros: [string, unknown][] = []
  const passo: Record<string, unknown> = {
    select: () => passo,
    eq: (coluna: string, valor: unknown) => {
      filtros.push([coluna, valor])
      return passo
    },
    in: () => passo,
    order: () => passo,
    limit: () => passo,
    maybeSingle: () => passo,
    single: () => passo,
    then: (ok: (r: { data: unknown; error: null }) => unknown) => {
      const linhas = (dados as Record<string, Record<string, unknown>[]>)[tabela] ?? []
      const filtradas = linhas.filter((l) => filtros.every(([c, v]) => l[c] === v))
      return Promise.resolve({ data: filtradas, error: null }).then(ok)
    },
  }
  return passo
}

vi.mock('../../../../shared/services/supabaseClient', () => ({
  supabase: { from: (t: string) => consulta(t), rpc: (n: string) => consulta(n) },
}))

vi.mock('../../../../shared/services/api', () => ({ apiFetch }))

vi.mock('../../../auth/useAuth', () => ({
  useAuth: () => ({
    role: 'colaborador',
    realRole: 'colaborador',
    session: { user: { id: 'ana' } },
  }),
}))

const { default: FeedbackPdiPage } = await import('../FeedbackPdiPage')

function plano(id: string, ciclo: string, extra: Record<string, unknown> = {}) {
  return {
    id,
    user_id: 'ana',
    autor_id: 'bia',
    ciclo,
    data_inicio: '2026-03-01',
    etapa: 'execucao',
    cargo: 'Analista de Marketing',
    perfil: 'Executor',
    status: 'ativo',
    comentario_colaborador: null,
    aval_entregas: null,
    aval_desenvolvimento: null,
    aval_recomendacao: null,
    created_at: '2026-03-01T12:00:00Z',
    updated_at: '2026-08-18T12:00:00Z',
    ...extra,
  }
}

function meta(id: string, pdiId: string, descricao: string, extra: Record<string, unknown> = {}) {
  return {
    id,
    pdi_id: pdiId,
    categoria: 'comportamental',
    ponto_atencao: null,
    descricao,
    trilha: null,
    origem: 'manual',
    status: 'a_iniciar',
    ordem: 1,
    ...extra,
  }
}

/**
 * Abre a aba e devolve o card do histórico já escopado. O `<section>` do Block
 * não tem nome acessível, então o caminho é o título — e escopar importa: a aba
 * do PDI tem quatro tabelas, e `getByRole('table')` pegaria a primeira.
 */
async function abrirHistorico() {
  render(<FeedbackPdiPage />)
  fireEvent.click(screen.getByRole('button', { name: 'PDI' }))
  const titulo = await screen.findByText('Histórico de PDIs')
  return within(titulo.closest('section') as HTMLElement)
}

/** A linha do histórico de um ciclo, pelo rótulo que só ela exibe. */
async function linhaDoCiclo(ciclo: string) {
  const card = await abrirHistorico()
  const celula = await card.findByText(ciclo)
  return within(celula.closest('tr') as HTMLElement)
}

beforeEach(() => {
  // O histórico abre no MÊS CORRENTE (ver `mesDoHistorico.ts`), e os dois ciclos
  // deste arquivo são de março. Sem parar o relógio, o card estaria vazio hoje —
  // e um `created_at` calculado a partir da data real faria o teste mudar de
  // objeto todo mês.
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 2, 10))

  apiFetch.mockReset()
  apiFetch.mockResolvedValue({ ciclo: null, consolidado: null, lideres: [], respondentes: [] })
  // O mais recente primeiro, que é a ordem que a consulta pede.
  dados.pdi_planos = [plano('p2', '2026.2'), plano('p1', '2026.1')]
  dados.pdi_metas = [
    meta('m2', 'p2', 'Conduzir a daily'),
    meta('m1', 'p1', 'Apresentar o fechamento', { categoria: 'tecnica' }),
  ]
  dados.pdi_checkins = [
    { id: 'c1', pdi_id: 'p1', marco: '30 dias', data: '2026-04-15', texto: 'Evoluiu na condução.' },
  ]
})

afterEach(() => {
  vi.useRealTimers()
})

describe('relatório do ciclo pelo histórico', () => {
  it('oferece o relatório em toda linha, inclusive na que está em exibição', async () => {
    const card = await abrirHistorico()
    await waitFor(() =>
      expect(card.getAllByRole('button', { name: 'Ver relatório' })).toHaveLength(2),
    )
    // "em exibição" continua marcando qual ciclo o formulário acima carregou.
    expect(card.getByText('em exibição')).toBeInTheDocument()
  })

  it('mostra o ciclo escolhido, e não o que o formulário carregou', async () => {
    // O formulário abriu o 2026.2, o mais recente; aqui pede-se o 2026.1.
    const linha = await linhaDoCiclo('2026.1')
    fireEvent.click(linha.getByRole('button', { name: 'Ver relatório' }))

    const modal = await screen.findByRole('dialog', { name: /Relatório do PDI/i })
    expect(await within(modal).findByText('Apresentar o fechamento')).toBeInTheDocument()
    expect(within(modal).queryByText('Conduzir a daily')).not.toBeInTheDocument()
  })

  it('traz os seis marcos, dizendo quais ficaram sem registro', async () => {
    const linha = await linhaDoCiclo('2026.1')
    fireEvent.click(linha.getByRole('button', { name: 'Ver relatório' }))

    const modal = await screen.findByRole('dialog', { name: /Relatório do PDI/i })
    expect(await within(modal).findByText('Evoluiu na condução.')).toBeInTheDocument()
    expect(within(modal).getByText('Encerramento')).toBeInTheDocument()
    expect(within(modal).getAllByText('Sem registro').length).toBeGreaterThan(0)
  })

  it('imprime o ciclo que está aberto no modal', async () => {
    const escrito: string[] = []
    const janela = {
      document: { write: (h: string) => escrito.push(h), close: vi.fn() },
      focus: vi.fn(),
      print: vi.fn(),
    }
    vi.stubGlobal('open', vi.fn().mockReturnValue(janela))

    const linha = await linhaDoCiclo('2026.1')
    fireEvent.click(linha.getByRole('button', { name: 'Ver relatório' }))

    const modal = await screen.findByRole('dialog', { name: /Relatório do PDI/i })
    await within(modal).findByText('Apresentar o fechamento')
    fireEvent.click(within(modal).getByRole('button', { name: /Imprimir/ }))

    await waitFor(() => expect(janela.print).toHaveBeenCalled())
    expect(escrito.join('')).toContain('Apresentar o fechamento')
    expect(escrito.join('')).toContain('2026.1')
    vi.unstubAllGlobals()
  })

  it('avisa em vez de falhar calado quando o pop-up é bloqueado', async () => {
    // `window.open` devolve null com bloqueador ligado. Sem aviso, o botão
    // parece quebrado.
    vi.stubGlobal('open', vi.fn().mockReturnValue(null))
    const linha = await linhaDoCiclo('2026.1')
    fireEvent.click(linha.getByRole('button', { name: 'Ver relatório' }))

    const modal = await screen.findByRole('dialog', { name: /Relatório do PDI/i })
    await within(modal).findByText('Apresentar o fechamento')
    fireEvent.click(within(modal).getByRole('button', { name: /Imprimir/ }))

    expect(await screen.findByText(/pop-up/i)).toBeInTheDocument()
    vi.unstubAllGlobals()
  })
})
