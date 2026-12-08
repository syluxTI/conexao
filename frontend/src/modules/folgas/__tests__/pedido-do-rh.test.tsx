import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { escolherPeriodo } from '../../../test/calendario'

/**
 * O PEDIDO DO RH NASCE APROVADO — o que a aba Solicitar precisa dizer e deixar.
 *
 * A regra mora em `decisao.ts` e o backend a aplica na criação. Aqui se mede a
 * tela: o RH não pode ler "o seu pedido é decidido pelo RH" sobre um pedido que
 * ninguém vai decidir.
 *
 * A ABA MUDOU DE FORMA (11/11/2026): o card "Solicitar ausência" é sanfona e
 * nasce FECHADO; a data é escolhida no calendário, com início e fim, como nas
 * diárias. "Minhas solicitações" segue abaixo, sempre visível — é onde se
 * acompanha a resposta do líder e se cancela o próprio pedido.
 */

const { visao, apiFetch, linhas } = vi.hoisted(() => ({
  visao: { atual: 'rh' as string },
  apiFetch: vi.fn(),
  linhas: { ausencias: [] as unknown[] },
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
      Promise.resolve({ data: tabela === 'ausencias' ? linhas.ausencias : [], error: null }).then(ok),
  }
  return passo
}

vi.mock('../../../shared/services/supabaseClient', () => ({
  supabase: { from: (tabela: string) => consulta(tabela), rpc: () => consulta('') },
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

const { default: FolgasPage } = await import('../pages/FolgasPage')

function minha(parcial: Record<string, unknown>) {
  return {
    id: 'a1',
    user_id: 'u-rh',
    tipo: 'recesso',
    data_inicio: '2026-10-05',
    data_fim: '2026-10-09',
    periodo: null,
    dias: 5,
    motivo: null,
    status: 'aprovada',
    decidido_por: 'u-rh',
    justificativa: null,
    decidido_em: '2026-09-28T12:00:00Z',
    origem: 'colaborador',
    created_at: '2026-09-28T12:00:00Z',
    ...parcial,
  }
}

/** O corpo do POST em `/api/folgas`, já parseado. */
function corpoDoPedido(): Record<string, unknown> {
  const chamada = apiFetch.mock.calls.find(
    ([rota, opcoes]) => rota === '/api/folgas' && (opcoes as RequestInit | undefined)?.method === 'POST',
  )
  if (chamada == null) throw new Error('a solicitação não foi enviada')
  return JSON.parse(String((chamada[1] as RequestInit).body))
}

async function abrirSanfona() {
  render(<FolgasPage />)
  fireEvent.click(await screen.findByRole('button', { name: /Solicitar ausência/ }))
}

describe('a aba Solicitar para o RH', () => {
  beforeEach(() => {
    visao.atual = 'rh'
    linhas.ausencias = []
    apiFetch.mockReset()
    apiFetch.mockImplementation((rota: string, opcoes?: { method?: string }) =>
      Promise.resolve(
        rota === '/api/folgas' && opcoes?.method === 'POST'
          ? { ausencia: minha({}) }
          : { saldo: 0, vested: 0, usados: 0 },
      ),
    )
  })

  it('o card nasce fechado: o formulário só aparece depois do clique no cabeçalho', async () => {
    render(<FolgasPage />)
    const cabecalho = await screen.findByRole('button', { name: /Solicitar ausência/ })
    expect(cabecalho).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('button', { name: /Enviar solicitação/ })).toBeNull()
    fireEvent.click(cabecalho)
    expect(cabecalho).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('button', { name: /Enviar solicitação/ })).toBeInTheDocument()
  })

  it('"Minhas solicitações" fica abaixo do card, sempre visível, mesmo com a sanfona fechada', async () => {
    linhas.ausencias = [minha({})]
    render(<FolgasPage />)
    expect(await screen.findByText('Minhas solicitações')).toBeInTheDocument()
    expect(screen.getByText('Aprovada')).toBeInTheDocument()
  })

  it('o pedido que nasceu aprovado ainda tem o botão Cancelar', async () => {
    linhas.ausencias = [minha({})]
    render(<FolgasPage />)
    expect(await screen.findByRole('button', { name: 'Cancelar' })).toBeInTheDocument()
  })

  it('o aprovado por outra pessoa não tem Cancelar', async () => {
    linhas.ausencias = [minha({ decidido_por: 'u-lider' })]
    render(<FolgasPage />)
    await screen.findByText('Aprovada')
    expect(screen.queryByRole('button', { name: 'Cancelar' })).not.toBeInTheDocument()
  })

  it('diz que o pedido do RH já nasce aprovado', async () => {
    await abrirSanfona()
    expect(await screen.findByText(/o seu pedido já nasce aprovado/)).toBeInTheDocument()
    expect(screen.queryByText('O seu pedido é decidido pelo RH.')).not.toBeInTheDocument()
  })

  it('para o colaborador, o pedido continua indo ao líder', async () => {
    visao.atual = 'colaborador'
    await abrirSanfona()
    expect(await screen.findByText(/o líder do seu setor decide/)).toBeInTheDocument()
    expect(screen.queryByText(/já nasce aprovado/)).not.toBeInTheDocument()
  })

  it('ao enviar, avisa que o pedido já foi aprovado, e não que foi para alguém', async () => {
    const { container } = render(<FolgasPage />)
    fireEvent.click(await screen.findByRole('button', { name: /Solicitar ausência/ }))
    await screen.findByText(/o seu pedido já nasce aprovado/)

    fireEvent.click(container.querySelector('input[name="ftipo"][value="folga"]') as Element)
    await escolherPeriodo(/Data da ausência/, '2026-10-05')
    fireEvent.click(screen.getByRole('button', { name: /Enviar solicitação/ }))

    await waitFor(() =>
      expect(screen.getByText('Solicitação registrada e já aprovada.')).toBeInTheDocument(),
    )
    expect(screen.queryByText(/enviada para/)).not.toBeInTheDocument()
  })

  it('o recesso manda o primeiro e o último dia escolhidos no calendário', async () => {
    const { container } = render(<FolgasPage />)
    fireEvent.click(await screen.findByRole('button', { name: /Solicitar ausência/ }))
    await screen.findByText(/o seu pedido já nasce aprovado/)

    fireEvent.click(container.querySelector('input[name="ftipo"][value="recesso"]') as Element)
    await escolherPeriodo(/Data da ausência/, '2026-10-05', '2026-10-09')
    fireEvent.click(screen.getByRole('button', { name: /Enviar solicitação/ }))

    await waitFor(() => expect(corpoDoPedido().data_fim).toBe('2026-10-09'))
    expect(corpoDoPedido().data_inicio).toBe('2026-10-05')
    expect(corpoDoPedido().tipo).toBe('recesso')
  })

  it('folga de mais de um dia é barrada antes de chegar ao servidor', async () => {
    const { container } = render(<FolgasPage />)
    fireEvent.click(await screen.findByRole('button', { name: /Solicitar ausência/ }))
    await screen.findByText(/o seu pedido já nasce aprovado/)

    fireEvent.click(container.querySelector('input[name="ftipo"][value="folga"]') as Element)
    await escolherPeriodo(/Data da ausência/, '2026-10-05', '2026-10-06')
    fireEvent.click(screen.getByRole('button', { name: /Enviar solicitação/ }))

    expect(await screen.findByText(/Folga e liberação são de um dia só/)).toBeInTheDocument()
    expect(apiFetch.mock.calls.some(([rota]) => rota === '/api/folgas')).toBe(false)
  })
})
