import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'

/**
 * A TELA DE RESULTADOS COM A APURAÇÃO IMPORTADA.
 *
 * O que estes testes protegem não é o desenho, é a HONESTIDADE do desenho.
 *
 * Os números das três pesquisas vieram do portal anterior como totais — não há
 * resposta individual por trás deles. A tela mostra os mesmos gráficos que o
 * portal antigo mostrava, e precisa dizer de onde vieram: sem isso, o número
 * importado e o que este portal apurou viram a mesma coisa aos olhos de quem lê,
 * e um deles não pode ser auditado.
 */

const { dados } = vi.hoisted(() => ({
  dados: {
    pesquisas: [
      {
        id: 'p-enps',
        nome: 'eNPS — Employee Net Promoter Score',
        descricao: 'Mede a lealdade dos colaboradores.',
        alvo: 'empresa',
        setor: null,
        data_expiracao: '2026-08-31',
        status: 'ativa',
        criado_por: null,
        created_at: '2026-01-01T00:00:00Z',
      },
    ],
    resultados: {
      pesquisa: {
        id: 'p-enps',
        nome: 'eNPS — Employee Net Promoter Score',
        descricao: null,
        alvo: 'empresa',
        setor: null,
        data_expiracao: '2026-08-31',
        status: 'ativa',
        criado_por: null,
        created_at: '2026-01-01T00:00:00Z',
      },
      participacao: { total: 0 },
      perguntas: [],
      apuracaoImportada: {
        respostas: 32,
        fonte: 'Portal Conexão RH anterior (public/index.html)',
        indicador: null,
        indicador_rotulo: null,
        promotores: 18,
        neutros: 9,
        detratores: 5,
        enps: 41,
        itens: [],
      },
    } as unknown,
  },
}))

function consulta(tabela: string) {
  const passo: Record<string, unknown> = {
    select: () => passo,
    order: () => passo,
    then: (ok: (r: { data: unknown[]; error: null }) => unknown) =>
      Promise.resolve({
        data: tabela === 'pesquisas' ? dados.pesquisas : [],
        error: null,
      }).then(ok),
  }
  return passo
}

vi.mock('../../../shared/services/supabaseClient', () => ({
  supabase: { from: (t: string) => consulta(t) },
}))

vi.mock('../../../shared/services/api', () => ({
  apiFetch: vi.fn(() => Promise.resolve(dados.resultados)),
}))

vi.mock('../../auth/useAuth', () => ({
  useAuth: () => ({ role: 'rh', realRole: 'rh', funcao: null, session: { user: { id: 'u1' } } }),
}))

const { default: PesquisasPage } = await import('../pages/PesquisasPage')

async function abrirResultados() {
  render(<PesquisasPage />)
  fireEvent.click(await screen.findByRole('button', { name: 'Resultados' }))
  /**
   * Espera pela APURAÇÃO, não pelo rótulo do indicador.
   *
   * "Total de respostas" é texto fixo do quadro do topo: ele aparece no
   * primeiro render, antes de a chamada de resultados voltar. Esperar por ele
   * deixava o teste ler o KPI ainda zerado — passava quase sempre, e falhava
   * quando a promise demorava um tique a mais. A nota de procedência só existe
   * depois que os dados chegaram.
   */
  await screen.findByText(/Apuração importada/)
}

describe('resultados com apuração importada', () => {
  beforeEach(() => {
    dados.pesquisas[0].status = 'ativa'
  })

  it('conta as respostas importadas no quadro do topo', async () => {
    await abrirResultados()
    const kpi = screen.getByText('Total de respostas').closest('.tr-kpi')
    expect(kpi).toHaveTextContent('32')
  })

  it('mostra o eNPS com o sinal, como o portal anterior mostrava', async () => {
    await abrirResultados()
    expect(screen.getAllByText('+41').length).toBeGreaterThan(0)
  })

  /** O teste central: sem esta frase, o número importado passa por apurado. */
  it('declara de onde veio o número em vez de exibi-lo como se fosse daqui', async () => {
    await abrirResultados()
    expect(screen.getByText(/Apuração importada/)).toBeInTheDocument()
    expect(
      screen.getByText(/Portal Conexão RH anterior \(public\/index\.html\)/),
    ).toBeInTheDocument()
  })

  it('avisa que a apuração importada não abre em detalhe por pessoa', async () => {
    await abrirResultados()
    fireEvent.click(screen.getByRole('button', { name: 'Detalhe por pergunta' }))
    await waitFor(() =>
      expect(screen.getByText(/não tem resposta individual por trás/)).toBeInTheDocument(),
    )
  })

  it('desenha a rosca com os três recortes do eNPS', async () => {
    const { container } = render(<PesquisasPage />)
    fireEvent.click(await screen.findByRole('button', { name: 'Resultados' }))
    await waitFor(() => expect(container.querySelector('.pq-donut')).toBeTruthy())
    // Três arcos (promotores, neutros, detratores) + o miolo que fecha a rosca.
    expect(container.querySelectorAll('.pq-donut circle')).toHaveLength(4)
    expect(screen.getByText('Promotores (9-10)')).toBeInTheDocument()
    expect(screen.getByText('Detratores (0-6)')).toBeInTheDocument()
  })
})
