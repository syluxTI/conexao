import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import {
  TIPOS_DO_RH,
  TIPOS_NO_CALENDARIO,
  TIPOS_SOLICITAVEIS,
  TIPO_LABEL,
  type Ausencia,
} from '../lib'
import { MonthCalendar } from '../components/MonthCalendar'

/**
 * A FALTA É DIFERENTE DAS OUTRAS TRÊS AUSÊNCIAS.
 *
 * Recesso, folga e liberação são combinadas: alguém pede, alguém defere, e nada
 * acontece com o pagamento. Falta é registrada pelo RH depois do fato e
 * DESCONTA EM FOLHA — base ÷ 30 por dia.
 *
 * Daí as regras que estes testes fixam, e que são fáceis de perder de vista
 * quando alguém acrescentar o quinto tipo: não se solicita, o RH lança — e ela
 * ENTRA no mapa do time, como qualquer outra ausência. Quem não tem direito de
 * vê-la não a vê lá, mas isso é a RLS de `ausencias` (próprio, gestor, RH e
 * financeiro), não um filtro da tela: o mapa mostra a cada um exatamente o que
 * a tabela do módulo já lhe mostra.
 */
describe('onde a falta aparece', () => {
  it('o colaborador não pode pedir falta para si', () => {
    expect(TIPOS_SOLICITAVEIS).not.toContain('falta')
  })

  it('o RH pode lançar falta por outra pessoa', () => {
    expect(TIPOS_DO_RH).toContain('falta')
  })

  it('a falta registrada entra no calendário do time', () => {
    expect(TIPOS_NO_CALENDARIO).toContain('falta')
  })

  it('as três ausências combinadas continuam nos três lugares', () => {
    for (const tipo of ['recesso', 'folga', 'liberacao'] as const) {
      expect(TIPOS_SOLICITAVEIS).toContain(tipo)
      expect(TIPOS_DO_RH).toContain(tipo)
      expect(TIPOS_NO_CALENDARIO).toContain(tipo)
    }
  })

  /** O rótulo carrega o aviso: quem escolhe no select sabe o que vai acontecer. */
  it('o nome na tela avisa que desconta em folha', () => {
    expect(TIPO_LABEL.falta).toMatch(/desconta em folha/i)
  })
})

/* ─────────────────────── O chip da falta no calendário ─────────────────── */

describe('a falta no mapa do time', () => {
  const hoje = new Date()
  const ano = hoje.getFullYear()
  const mes = hoje.getMonth()
  const mm = String(mes + 1).padStart(2, '0')
  const dia10 = `${ano}-${mm}-10`

  const falta: Ausencia = {
    id: 'a-falta',
    user_id: 'u-bia',
    tipo: 'falta',
    status: 'aprovada',
    data_inicio: dia10,
    data_fim: dia10,
    periodo: null,
    dias: 1,
    motivo: null,
    decidido_por: 'u-rh',
    justificativa: null,
    decidido_em: `${dia10}T12:00:00Z`,
    origem: 'rh_retroativo',
    created_at: `${dia10}T12:00:00Z`,
  }

  function montar() {
    return render(
      <MonthCalendar
        year={ano}
        month={mes}
        ausencias={[falta]}
        nomes={{ 'u-bia': 'Bia Souza' }}
        aniversarios={[]}
        eventos={[]}
        onPrev={() => {}}
        onNext={() => {}}
        onAbrirDia={() => {}}
      />,
    )
  }

  it('pinta o chip da pessoa no dia da falta, com a classe do tipo', () => {
    montar()
    const chip = screen.getByTitle(/Bia Souza · Falta/)
    expect(chip).toHaveTextContent('Bia')
    expect(chip.className).toContain('falta')
  })

  /** Sem a legenda, o chip vermelho é só mais uma cor para decorar. */
  it('a legenda explica a cor da falta', () => {
    montar()
    expect(screen.getByText(TIPO_LABEL.falta)).toBeInTheDocument()
  })
})

/* ─────────────────────────── A tela, de verdade ─────────────────────────── */

const { visao, apiFetch } = vi.hoisted(() => ({
  visao: { atual: 'rh' as string },
  apiFetch: vi.fn(),
}))

function consulta() {
  const passo: Record<string, unknown> = {
    select: () => passo,
    eq: () => passo,
    in: () => passo,
    order: () => passo,
    gte: () => passo,
    lte: () => passo,
    then: (ok: (r: { data: unknown[]; error: null }) => unknown) =>
      Promise.resolve({ data: [], error: null }).then(ok),
  }
  return passo
}

vi.mock('../../../shared/services/supabaseClient', () => ({
  supabase: { from: () => consulta(), rpc: () => consulta() },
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

describe('os dois formulários da aba Solicitações', () => {
  beforeEach(() => {
    visao.atual = 'rh'
    apiFetch.mockReset()
    apiFetch.mockImplementation((rota: string) =>
      Promise.resolve(
        rota.includes('/recessos') ? { recessos: [] } : { saldo: 0, usados: 0, total: 0 },
      ),
    )
  })

  it('o RH encontra a falta no select de registro', async () => {
    render(<FolgasPage />)
    fireEvent.click(await screen.findByRole('button', { name: /Solicitar ausência/ }))
    fireEvent.click(await screen.findByRole('switch', { name: 'Registrar ausências' }))
    expect(screen.getByRole('option', { name: TIPO_LABEL.falta })).toBeInTheDocument()
  })

  /**
   * A outra metade da regra, e a que importa: os dois formulários vivem na MESMA
   * aba desde que o registro se mudou para cá. Se a falta vazasse para o de
   * cima, o colaborador se lançaria um desconto — e o teste acima, sozinho,
   * passaria do mesmo jeito.
   */
  it('e não a encontra no formulário de pedir para si', async () => {
    render(<FolgasPage />)
    fireEvent.click(await screen.findByRole('button', { name: /Solicitar ausência/ }))
    await screen.findByRole('switch', { name: 'Registrar ausências' })
    // O pedido do colaborador usa rádios; o registro do RH usa <select>.
    // Comparação por texto, e não por RegExp montada com o rótulo: o nome do
    // tipo tem parênteses, e `new RegExp('Falta (desconta em folha)')` os lê
    // como grupo de captura — o teste passava sem medir nada.
    const rotulosDosRadios = screen
      .queryAllByRole('radio')
      .map((r) => r.closest('label')?.textContent ?? '')
    expect(rotulosDosRadios.some((t) => t.includes('Falta'))).toBe(false)
    expect(rotulosDosRadios.length).toBeGreaterThan(0)
  })

  it('o colaborador comum não vê a falta em lugar nenhum', async () => {
    visao.atual = 'colaborador'
    render(<FolgasPage />)
    fireEvent.click(await screen.findByRole('button', { name: /Solicitar ausência/ }))
    await waitFor(() => expect(screen.getByRole('button', { name: /Enviar solicitação/ })).toBeInTheDocument())
    expect(screen.queryByText(TIPO_LABEL.falta)).toBeNull()
    expect(screen.queryByRole('switch')).toBeNull()
  })
})
