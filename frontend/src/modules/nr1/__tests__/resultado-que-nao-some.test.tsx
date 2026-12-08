import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { DIM_BY, PERGUNTAS } from '../lib'

/**
 * O RESULTADO NÃO SOME MAIS.
 *
 * Antes da migration 0096 o bloco "Seu resultado" vivia só no estado do React:
 * trocar de aba, recarregar ou entrar de outro aparelho e ele tinha ido embora
 * para sempre — não havia como recuperá-lo, porque `nr1_respostas` não tem
 * identidade e `nr1_participacao` não guarda resposta.
 *
 * Agora as 18 respostas ficam em `nr1_meu_resultado`, legíveis SÓ pelo dono. O
 * que estes testes seguram:
 *
 *   • o resultado aparece sem ninguém ter respondido nesta sessão;
 *   • ele sobrevive a um ciclo encerrado e à ausência de ciclo aberto;
 *   • dá para reler ciclos anteriores;
 *   • a tela NÃO chama o backend para isso (a leitura é direta, com a RLS
 *     fazendo o filtro) — uma rota de API seria uma rota capaz de devolver o
 *     resultado de outra pessoa se alguém errasse o filtro.
 */

const CICLO_ABERTO = {
  id: 'c-2',
  titulo: 'Ciclo 2026.2',
  status: 'aberto',
  data_abertura: '2026-09-01',
  data_fechamento: null,
  created_at: '2026-09-01T12:00:00Z',
}

const CICLO_ENCERRADO = {
  id: 'c-1',
  titulo: 'Ciclo 2026.1',
  status: 'encerrado',
  data_abertura: '2026-03-01',
  data_fechamento: '2026-04-30',
  created_at: '2026-03-01T12:00:00Z',
}

/** 18 respostas com o valor pedido para cada dimensão (resto = 1 = "Nunca"). */
function itens(valores: Partial<Record<string, number>>): number[] {
  return PERGUNTAS.map((q) => valores[q.d] ?? 1)
}

const { apiFetch, dados } = vi.hoisted(() => ({
  apiFetch: vi.fn(),
  dados: {
    ciclos: [] as unknown[],
    participacao: null as unknown,
    guardados: [] as unknown[],
  },
}))

function consulta(linhas: () => unknown[], unico: () => unknown) {
  const passo: Record<string, unknown> = {
    select: () => passo,
    eq: () => passo,
    in: () => passo,
    order: () => passo,
    gte: () => passo,
    lte: () => passo,
    maybeSingle: () => ({
      then: (ok: (r: { data: unknown; error: null }) => unknown) =>
        Promise.resolve({ data: unico(), error: null }).then(ok),
    }),
    then: (ok: (r: { data: unknown[]; error: null }) => unknown) =>
      Promise.resolve({ data: linhas(), error: null }).then(ok),
  }
  return passo
}

vi.mock('../../../shared/services/supabaseClient', () => ({
  supabase: {
    from: (tabela: string) =>
      consulta(
        () =>
          tabela === 'nr1_ciclos'
            ? dados.ciclos
            : tabela === 'nr1_meu_resultado'
              ? dados.guardados
              : [],
        () => (tabela === 'nr1_participacao' ? dados.participacao : null),
      ),
    rpc: () => consulta(() => [], () => null),
  },
}))
vi.mock('../../../shared/services/api', () => ({ apiFetch }))
vi.mock('../../auth/useAuth', () => ({
  useAuth: () => ({
    role: 'colaborador',
    realRole: 'colaborador',
    funcao: null,
    session: { user: { id: 'u-1' } },
  }),
}))

const { default: Nr1Page } = await import('../pages/Nr1Page')

/** Entra na aba sem responder nada — é o ponto todo destes testes. */
async function abrirAutoavaliacao() {
  render(<Nr1Page />)
  fireEvent.click(await screen.findByRole('button', { name: 'Autoavaliação' }))
}

describe('o resultado guardado da própria pessoa', () => {
  beforeEach(() => {
    dados.ciclos = [CICLO_ENCERRADO]
    dados.participacao = { id: 'p-1' }
    dados.guardados = [
      { ciclo_id: 'c-1', itens: itens({ apoio: 5 }), created_at: '2026-03-10T09:00:00Z' },
    ]
    apiFetch.mockReset()
    apiFetch.mockResolvedValue({ ok: true })
  })

  it('aparece sem a pessoa ter respondido nada nesta sessão', async () => {
    await abrirAutoavaliacao()
    expect(await screen.findByText('Seu resultado')).toBeInTheDocument()
    expect(
      screen.getByRole('heading', { name: DIM_BY.apoio.titulo }),
    ).toBeInTheDocument()
  })

  /** É o pedido literal: "sem sumir". Ciclo encerrado não leva o resultado junto. */
  it('sobrevive ao ciclo ter sido encerrado', async () => {
    await abrirAutoavaliacao()
    expect(await screen.findByText('Seu resultado')).toBeInTheDocument()
    expect(screen.getByText(/Ciclo "Ciclo 2026.1"/)).toBeInTheDocument()
  })

  /**
   * Sem ciclo aberto, o card de "nenhum ciclo aberto" some para quem tem
   * resultado — senão a tela abriria com um aviso de vazio em cima do
   * conteúdo que a pessoa veio ver.
   */
  it('ocupa a tela no lugar do aviso de "nenhum ciclo aberto"', async () => {
    await abrirAutoavaliacao()
    await screen.findByText('Seu resultado')
    expect(screen.queryByText(/Não há ciclo de autoavaliação aberto/)).toBeNull()
  })

  it('mostra quando a resposta foi enviada', async () => {
    await abrirAutoavaliacao()
    await screen.findByText('Seu resultado')
    expect(screen.getByText('10/03/2026')).toBeInTheDocument()
  })

  /** Recalculado pela mesma função do resultado recém-enviado, não por outra. */
  it('aplica a mesma análise do envio ao resultado relido', async () => {
    dados.guardados = [
      { ciclo_id: 'c-1', itens: itens({ equilibrio: 5 }), created_at: '2026-03-10T09:00:00Z' },
    ]
    await abrirAutoavaliacao()
    await screen.findByText('Seu resultado')
    expect(
      screen.getByRole('heading', { name: DIM_BY.equilibrio.titulo }),
    ).toBeInTheDocument()
    expect(screen.getByText('5,00')).toBeInTheDocument()
  })

  /** O alerta de assédio vale igual no resultado relido. */
  it('mantém o alerta de assédio ao reler', async () => {
    dados.guardados = [
      { ciclo_id: 'c-1', itens: itens({ demanda: 5, assedio: 4 }), created_at: '2026-03-10T09:00:00Z' },
    ]
    await abrirAutoavaliacao()
    await screen.findByText('Seu resultado')
    expect(screen.getByText(/marcou assédio ou violência como algo frequente/)).toBeInTheDocument()
  })

  /* ─────────────────────── Ciclo aberto + resultado antigo ────────────────── */

  /**
   * Com um ciclo NOVO aberto e o resultado do anterior guardado, a pessoa
   * precisa das duas coisas: responder o novo e poder reler o antigo.
   */
  it('oferece o questionário do ciclo novo sem esconder o resultado do anterior', async () => {
    dados.ciclos = [CICLO_ABERTO, CICLO_ENCERRADO]
    dados.participacao = null
    await abrirAutoavaliacao()
    expect(await screen.findByText(`Autoavaliação — ${CICLO_ABERTO.titulo}`)).toBeInTheDocument()
    expect(screen.getAllByRole('radiogroup')).toHaveLength(18)
    expect(screen.getByText('Seu resultado')).toBeInTheDocument()
  })

  /* ──────────────────────────── Ciclos anteriores ─────────────────────────── */

  it('deixa escolher de qual ciclo ver o resultado quando há mais de um', async () => {
    dados.ciclos = [CICLO_ABERTO, CICLO_ENCERRADO]
    dados.guardados = [
      { ciclo_id: 'c-2', itens: itens({ demanda: 5 }), created_at: '2026-09-10T09:00:00Z' },
      { ciclo_id: 'c-1', itens: itens({ apoio: 5 }), created_at: '2026-03-10T09:00:00Z' },
    ]
    await abrirAutoavaliacao()
    await screen.findByText('Seu resultado')

    // O mais recente primeiro, sem escolher nada.
    expect(screen.getByRole('heading', { name: DIM_BY.demanda.titulo })).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText(/Ver o resultado de/), { target: { value: 'c-1' } })
    expect(screen.getByRole('heading', { name: DIM_BY.apoio.titulo })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: DIM_BY.demanda.titulo })).toBeNull()
  })

  /** Com um resultado só, o seletor seria um campo que não escolhe nada. */
  it('não mostra seletor quando há um resultado só', async () => {
    await abrirAutoavaliacao()
    await screen.findByText('Seu resultado')
    expect(screen.queryByLabelText(/Ver o resultado de/)).toBeNull()
  })

  /* ─────────────────────────────── O caminho ─────────────────────────────── */

  /**
   * A leitura é DIRETA no banco, com a anon key: a policy da 0096 devolve só a
   * linha de quem pediu. Uma rota de API aqui seria uma rota capaz de devolver
   * o resultado de outra pessoa se alguém errasse o filtro — e o jeito mais
   * barato de não ter esse bug é não ter a rota.
   */
  it('não chama o backend para buscar o resultado', async () => {
    await abrirAutoavaliacao()
    await screen.findByText('Seu resultado')
    expect(apiFetch).not.toHaveBeenCalled()
  })

  /** Quem respondeu antes da 0096 não tem linha guardada — e isso é normal. */
  it('cai no agradecimento quando não há resultado guardado', async () => {
    dados.ciclos = [CICLO_ABERTO]
    dados.guardados = []
    await abrirAutoavaliacao()
    expect(await screen.findByText(/Você já respondeu este ciclo/)).toBeInTheDocument()
    expect(screen.queryByText('Seu resultado')).toBeNull()
  })
})
