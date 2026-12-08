import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { DIM_BY, PERGUNTAS, SCALE } from '../lib'

/**
 * O RESULTADO QUE APARECE ASSIM QUE A PESSOA ENVIA.
 *
 * O card "o que acontece depois" promete isso no 2º passo ("Resultado na hora")
 * desde que existe, e a tela não entregava: o envio trocava as 18 afirmações
 * por um agradecimento e o cálculo morria no caminho.
 *
 * O que estes testes seguram é a promessa e os seus limites — que a dor
 * apontada seja a que as respostas dizem, que NENHUMA seja apontada quando não
 * há dor, e que o assédio apareça mesmo sem ser a dor principal.
 */

const CICLO = {
  id: 'c-1',
  titulo: 'Ciclo 2026.1',
  status: 'aberto',
  data_abertura: '2026-09-01',
  data_fechamento: null,
  created_at: '2026-09-01T12:00:00Z',
}

const { apiFetch, dados } = vi.hoisted(() => ({
  apiFetch: vi.fn(),
  dados: { participacao: null as unknown, guardados: [] as unknown[] },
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
            ? [CICLO]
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

/**
 * Responde as 18 afirmações com o rótulo que a dimensão pedir, envia e espera
 * o resultado. `porDimensao` recebe o índice da afirmação e devolve a posição
 * na escala (1–5).
 */
async function responderEEnviar(porPergunta: (indice: number) => number) {
  render(<Nr1Page />)
  fireEvent.click(await screen.findByRole('button', { name: 'Autoavaliação' }))
  await screen.findByText(`Autoavaliação — ${CICLO.titulo}`)

  fireEvent.change(screen.getByLabelText(/Sua área \/ setor/), { target: { value: 'Tecnologia' } })
  fireEvent.change(screen.getByLabelText(/Seu vínculo/), { target: { value: 'pj' } })

  const grupos = screen.getAllByRole('radiogroup')
  grupos.forEach((grupo, i) => {
    const alvo = SCALE[porPergunta(i) - 1]
    const opcao = Array.from(grupo.querySelectorAll('button')).find((b) => b.textContent === alvo)
    fireEvent.click(opcao!)
  })

  fireEvent.click(screen.getByRole('button', { name: /Enviar autoavaliação/ }))
  await waitFor(() => expect(apiFetch).toHaveBeenCalled())
  await screen.findByText('Seu resultado')
}

/** A posição na escala para uma afirmação, conforme a dimensão dela. */
function porDimensao(valores: Partial<Record<string, number>>, padrao = 1) {
  return (i: number) => valores[PERGUNTAS[i].d] ?? padrao
}

describe('o resultado que a pessoa recebe ao concluir o envio', () => {
  beforeEach(() => {
    dados.participacao = null
    dados.guardados = []
    apiFetch.mockReset()
    apiFetch.mockResolvedValue({ ok: true })
  })

  it('substitui o formulário pela análise das respostas', async () => {
    await responderEEnviar(porDimensao({ apoio: 5 }))
    expect(screen.getByText('Seu resultado')).toBeInTheDocument()
    // As 18 afirmações saem da tela: o envio já aconteceu.
    expect(screen.queryAllByRole('radiogroup')).toHaveLength(0)
  })

  it('nomeia a dimensão de maior afinidade com a dor', async () => {
    await responderEEnviar(porDimensao({ apoio: 5, demanda: 2 }))
    expect(screen.getByText('Dimensão com maior afinidade de dor')).toBeInTheDocument()
    expect(
      screen.getByRole('heading', { name: DIM_BY.apoio.titulo }),
    ).toBeInTheDocument()
  })

  /** A dor apontada segue as respostas — não é um texto fixo na tela. */
  it('muda a dimensão apontada quando as respostas mudam', async () => {
    await responderEEnviar(porDimensao({ equilibrio: 5 }))
    expect(
      screen.getByRole('heading', { name: DIM_BY.equilibrio.titulo }),
    ).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: DIM_BY.apoio.titulo })).toBeNull()
  })

  it('mostra a média da dimensão apontada e a faixa de risco dela', async () => {
    await responderEEnviar(porDimensao({ apoio: 5 }))
    expect(screen.getByText('5,00')).toBeInTheDocument()
    expect(screen.getByText('Alto')).toBeInTheDocument()
  })

  it('mostra as seis dimensões, e não só a apontada', async () => {
    await responderEEnviar(porDimensao({ apoio: 5, demanda: 3 }))
    for (const dim of Object.values(DIM_BY)) {
      expect(screen.getAllByText(dim.titulo).length).toBeGreaterThan(0)
    }
  })

  /**
   * Quem respondeu "Nunca" em quase tudo tem uma dimensão no topo por
   * aritmética. Anunciá-la como "a sua dor" inventaria um problema.
   */
  it('não inventa uma dor quando nenhuma dimensão passa da faixa baixa', async () => {
    await responderEEnviar(() => 1)
    expect(screen.getByRole('heading', { name: 'Nenhuma dimensão em risco' })).toBeInTheDocument()
    expect(screen.getByText(/não aponta um problema/)).toBeInTheDocument()
  })

  /** Assédio não concorre por posição: tolerância zero é regra do módulo. */
  it('avisa sobre assédio mesmo quando ele não é a dor principal', async () => {
    await responderEEnviar((i) => {
      if (PERGUNTAS[i].d === 'demanda') return 5
      if (PERGUNTAS[i].d === 'assedio') return i === PERGUNTAS.findIndex((q) => q.d === 'assedio') ? 4 : 1
      return 1
    })
    expect(
      screen.getByRole('heading', { name: DIM_BY.demanda.titulo }),
    ).toBeInTheDocument()
    expect(screen.getByText(/marcou assédio ou violência como algo frequente/)).toBeInTheDocument()
  })

  it('não fala em assédio quando nenhuma afirmação da dimensão passa de "Às vezes"', async () => {
    await responderEEnviar(porDimensao({ demanda: 5, assedio: 3 }))
    expect(screen.queryByText(/marcou assédio ou violência como algo frequente/)).toBeNull()
  })

  /**
   * O contrário do que a tela dizia antes da 0096: o resultado agora PERSISTE,
   * e é isso que a pessoa precisa saber para voltar a procurá-lo.
   */
  it('avisa que o resultado fica guardado e é só dela', async () => {
    await responderEEnviar(porDimensao({ apoio: 4 }))
    expect(screen.getByText(/fica guardado e é só seu/)).toBeInTheDocument()
    expect(screen.getByText(/O RH não tem acesso a ele/)).toBeInTheDocument()
  })

  /**
   * A confirmação vive no BLOCO, e não só no toast: o toast some sozinho em
   * 3,2 s, e quem leu o resultado depois disso ficaria sem saber se enviou.
   * Daí a asserção pelo texto do bloco ("Resposta registrada…"), que é
   * diferente do texto do toast ("Autoavaliação registrada…") de propósito.
   */
  it('confirma no próprio bloco que a resposta foi registrada de forma anônima', async () => {
    await responderEEnviar(porDimensao({ apoio: 4 }))
    expect(screen.getByText(/Resposta registrada de forma anônima/)).toBeInTheDocument()
  })

  /** Envio que falhou não mostra resultado: a pessoa sairia achando que participou. */
  it('não mostra resultado quando o envio falha', async () => {
    apiFetch.mockRejectedValue(new Error('rede caiu'))
    render(<Nr1Page />)
    fireEvent.click(await screen.findByRole('button', { name: 'Autoavaliação' }))
    await screen.findByText(`Autoavaliação — ${CICLO.titulo}`)
    fireEvent.change(screen.getByLabelText(/Sua área \/ setor/), { target: { value: 'Tecnologia' } })
    fireEvent.change(screen.getByLabelText(/Seu vínculo/), { target: { value: 'pj' } })
    for (const grupo of screen.getAllByRole('radiogroup')) {
      fireEvent.click(grupo.querySelectorAll('button')[0])
    }
    fireEvent.click(screen.getByRole('button', { name: /Enviar autoavaliação/ }))

    expect(await screen.findByText('rede caiu')).toBeInTheDocument()
    expect(screen.queryByText('Seu resultado')).toBeNull()
    expect(screen.getAllByRole('radiogroup')).toHaveLength(18)
  })

  /**
   * Quem respondeu ANTES da 0096 existir não tem linha em `nr1_meu_resultado`:
   * as respostas dela só existem na tabela anônima, e de lá não voltam. Para
   * essa pessoa o agradecimento continua sendo a tela certa.
   */
  it('mostra o agradecimento a quem respondeu antes e não tem resultado guardado', async () => {
    dados.participacao = { id: 'p-1' }
    dados.guardados = []
    render(<Nr1Page />)
    fireEvent.click(await screen.findByRole('button', { name: 'Autoavaliação' }))
    expect(await screen.findByText(/Você já respondeu este ciclo/)).toBeInTheDocument()
    expect(screen.queryByText('Seu resultado')).toBeNull()
  })
})
