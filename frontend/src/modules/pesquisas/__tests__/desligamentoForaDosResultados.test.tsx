import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { ID_ENTREVISTA_DESLIGAMENTO } from '../lib'

/**
 * A ENTREVISTA DE DESLIGAMENTO NÃO TEM PAINEL NA ABA RESULTADOS.
 *
 * Ela é uma pesquisa como as outras na tabela `pesquisas` — e por isso ganhava
 * painel ali de graça, junto com o Clima e o eNPS. Só que ela não é como as
 * outras: o Clima e o eNPS são anônimos e se leem no agregado, enquanto a
 * entrevista de saída é IDENTIFICADA e se lê pessoa a pessoa, no painel do
 * "Link de saída" (aba Pesquisas) e no People Analytics.
 *
 * Os KPIs do topo entram junto no teste de propósito: tirar o painel e deixar
 * as respostas dela somando em "Total de respostas" seria pior do que não ter
 * tirado — o número continuaria lá, sem nada na tela explicando de onde vem.
 */

const PESQUISA = (id: string, nome: string) => ({
  id,
  nome,
  descricao: null,
  alvo: 'empresa',
  setor: null,
  data_expiracao: null,
  status: 'ativa',
  criado_por: null,
  created_at: '2026-01-01T00:00:00Z',
})

const { dados, apiFetch } = vi.hoisted(() => ({
  apiFetch: vi.fn(),
  dados: { pesquisas: [] as Record<string, unknown>[] },
}))

function consulta(tabela: string) {
  const passo: Record<string, unknown> = {
    select: () => passo,
    order: () => passo,
    then: (ok: (r: { data: unknown[]; error: null }) => unknown) =>
      Promise.resolve({ data: tabela === 'pesquisas' ? dados.pesquisas : [], error: null }).then(ok),
  }
  return passo
}

vi.mock('../../../shared/services/supabaseClient', () => ({
  supabase: { from: (t: string) => consulta(t) },
}))

vi.mock('../../../shared/services/api', () => ({ apiFetch }))

vi.mock('../../auth/useAuth', () => ({
  useAuth: () => ({ role: 'rh', realRole: 'rh', funcao: null, session: { user: { id: 'u1' } } }),
}))

const { default: PesquisasPage } = await import('../pages/PesquisasPage')

/** Resultados com `n` respostas apuradas, para a pesquisa pedida. */
function resultados(id: string, nome: string, n: number) {
  return {
    pesquisa: PESQUISA(id, nome),
    participacao: { total: n },
    perguntas: [],
    apuracaoImportada: null,
  }
}

/** O valor de um indicador do topo, pelo rótulo que está acima dele. */
function kpi(rotulo: string): string {
  const caixa = screen.getByText(rotulo).closest('.tr-kpi')
  return (caixa?.querySelector('b')?.textContent ?? '').replace(/\s+/g, ' ').trim()
}

async function abrirResultados() {
  render(<PesquisasPage />)
  fireEvent.click(await screen.findByRole('button', { name: 'Resultados' }))
  // O quadro só está pronto quando o painel do Clima apareceu: ele depende da
  // chamada de resultados, e os KPIs são lidos no mesmo render.
  await screen.findByRole('heading', { name: /Clima/ })
}

describe('a entrevista de desligamento na aba Resultados', () => {
  beforeEach(() => {
    apiFetch.mockReset()
    dados.pesquisas = [
      PESQUISA(ID_ENTREVISTA_DESLIGAMENTO, 'Entrevista de Desligamento'),
      PESQUISA('p-clima', 'Pesquisa de Clima Organizacional'),
    ]
    apiFetch.mockImplementation((rota: string) =>
      Promise.resolve(
        rota.includes(ID_ENTREVISTA_DESLIGAMENTO)
          ? resultados(ID_ENTREVISTA_DESLIGAMENTO, 'Entrevista de Desligamento', 7)
          : resultados('p-clima', 'Pesquisa de Clima Organizacional', 4),
      ),
    )
  })

  it('não desenha o painel dela, e desenha o das outras', async () => {
    await abrirResultados()
    expect(screen.queryByText('Entrevista de Desligamento')).toBeNull()
    expect(screen.getByRole('heading', { name: /Clima/ })).toBeInTheDocument()
  })

  it('não pede os resultados dela ao servidor', async () => {
    // Painel que não existe não precisa de chamada — e a rota devolve resposta
    // de gente identificada, que não tem por que trafegar para esta tela.
    await abrirResultados()
    const rotas = apiFetch.mock.calls.map((c) => String(c[0]))
    expect(rotas.some((r) => r.includes(ID_ENTREVISTA_DESLIGAMENTO))).toBe(false)
  })

  it('não conta as respostas dela nos indicadores do topo', async () => {
    await abrirResultados()
    // Só as 4 do Clima: as 7 da entrevista saíram da conta junto com o painel.
    expect(kpi('Total de respostas')).toBe('4')
    // E ela também não entra no denominador de "respondidas".
    expect(kpi('Pesquisas respondidas')).toBe('1 / 1')
  })

  it('continua na aba Pesquisas, que é onde o RH a administra', async () => {
    // O pedido foi tirar o PAINEL DE RESULTADO, não a pesquisa: é de lá que
    // sai o link de saída de cada desligado.
    render(<PesquisasPage />)
    expect(await screen.findByText('Entrevista de Desligamento')).toBeInTheDocument()
  })
})
