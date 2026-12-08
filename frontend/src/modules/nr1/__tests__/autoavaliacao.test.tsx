import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { PERGUNTAS, SCALE, VINCULOS_AUTOAVALIACAO, VINCULO_LABEL } from '../lib'

/**
 * O QUESTIONÁRIO DA AUTOAVALIAÇÃO E O QUE SAI DELE PARA O BANCO.
 *
 * A regra que estes testes existem para segurar é a do corpo do envio: vai o
 * RÓTULO da escala, e não o número. A coluna é o enum `nr1_frequencia` (0091)
 * com esses mesmos cinco textos, então um envio numérico é recusado pelo
 * Postgres — e a diferença entre 4 e 'Frequentemente' é invisível na tela.
 *
 * A outra é o que NÃO vai: nada que identifique quem respondeu, e nenhuma média
 * pronta. As médias saem do servidor a partir das 18 respostas; mandá-las do
 * navegador deixaria o índice de risco de um ciclo inteiro no cliente.
 */

const CICLO = {
  id: 'c-1',
  titulo: 'Ciclo 2026.1',
  status: 'aberto',
  data_abertura: '2026-09-01',
  data_fechamento: null,
  created_at: '2026-09-01T12:00:00Z',
}

const { visao, apiFetch, dados } = vi.hoisted(() => ({
  visao: { atual: 'colaborador' as string },
  apiFetch: vi.fn(),
  dados: { ciclos: [] as unknown[], participacao: null as unknown },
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
        () => (tabela === 'nr1_ciclos' ? dados.ciclos : []),
        () => (tabela === 'nr1_participacao' ? dados.participacao : null),
      ),
    rpc: () => consulta(() => [], () => null),
  },
}))
vi.mock('../../../shared/services/api', () => ({ apiFetch }))
vi.mock('../../auth/useAuth', () => ({
  useAuth: () => ({
    role: visao.atual,
    realRole: visao.atual,
    funcao: null,
    session: { user: { id: 'u-1' } },
  }),
}))

const { default: Nr1Page } = await import('../pages/Nr1Page')

async function abrirQuestionario() {
  render(<Nr1Page />)
  fireEvent.click(await screen.findByRole('button', { name: 'Autoavaliação' }))
  await screen.findByText(`Autoavaliação — ${CICLO.titulo}`)
}

/** Preenche setor, vínculo e as 18 afirmações com o rótulo informado. */
async function preencherTudo(rotulo: (typeof SCALE)[number] = 'Às vezes') {
  fireEvent.change(screen.getByLabelText(/Sua área \/ setor/), {
    target: { value: 'Tecnologia' },
  })
  fireEvent.change(screen.getByLabelText(/Seu vínculo/), { target: { value: 'pj' } })
  for (const grupo of screen.getAllByRole('radiogroup')) {
    const opcoes = Array.from(grupo.querySelectorAll('button'))
    const escolhida = opcoes.find((b) => b.textContent === rotulo)
    fireEvent.click(escolhida!)
  }
}

describe('o questionário da autoavaliação', () => {
  beforeEach(() => {
    visao.atual = 'colaborador'
    dados.ciclos = [CICLO]
    dados.participacao = null
    apiFetch.mockReset()
    apiFetch.mockResolvedValue({ ok: true })
  })

  it('mostra as 18 afirmações, cada uma com as 5 opções da escala', async () => {
    await abrirQuestionario()
    const grupos = screen.getAllByRole('radiogroup')
    expect(grupos).toHaveLength(18)
    for (const grupo of grupos) {
      expect(grupo.querySelectorAll('button')).toHaveLength(5)
    }
  })

  it('usa as afirmações e a escala da lib, sem reescrevê-las na tela', async () => {
    await abrirQuestionario()
    expect(PERGUNTAS).toHaveLength(18)
    expect(screen.getByText(`1. ${PERGUNTAS[0].t}`)).toBeInTheDocument()
    expect(screen.getByText(`18. ${PERGUNTAS[17].t}`)).toBeInTheDocument()
    const primeiro = screen.getAllByRole('radiogroup')[0]
    expect(Array.from(primeiro.querySelectorAll('button')).map((b) => b.textContent)).toEqual([
      ...SCALE,
    ])
  })

  /** Uma escolha por afirmação: marcar outra desmarca a anterior. */
  it('deixa só uma opção marcada por afirmação', async () => {
    await abrirQuestionario()
    const grupo = screen.getAllByRole('radiogroup')[0]
    const opcoes = Array.from(grupo.querySelectorAll('button'))
    fireEvent.click(opcoes[0])
    expect(opcoes.filter((b) => b.getAttribute('aria-checked') === 'true')).toHaveLength(1)
    fireEvent.click(opcoes[4])
    const marcadas = opcoes.filter((b) => b.getAttribute('aria-checked') === 'true')
    expect(marcadas).toHaveLength(1)
    expect(marcadas[0].textContent).toBe('Sempre')
  })

  it('oferece no vínculo só Prestador PJ e Prestador CLT', async () => {
    await abrirQuestionario()
    const select = screen.getByLabelText(/Seu vínculo/)
    const rotulos = Array.from(select.querySelectorAll('option'))
      .map((o) => o.textContent)
      .filter((t) => t !== 'Selecione…')
    expect(rotulos).toEqual(['Prestador PJ', 'Prestador CLT'])
    expect(VINCULOS_AUTOAVALIACAO.map((v) => VINCULO_LABEL[v])).toEqual(rotulos)
  })

  it('lista as áreas no seletor de setor', async () => {
    await abrirQuestionario()
    const select = screen.getByLabelText(/Sua área \/ setor/)
    const rotulos = Array.from(select.querySelectorAll('option')).map((o) => o.textContent)
    expect(rotulos).toContain('Tecnologia')
    expect(rotulos).toContain('Marketing')
    expect(rotulos).toContain('Prefiro não informar')
  })

  /* ──────────────────── O que sai daqui para o banco ───────────────────── */

  it('envia o rótulo da escala, e não o número', async () => {
    await abrirQuestionario()
    await preencherTudo('Frequentemente')
    fireEvent.click(screen.getByRole('button', { name: /Enviar autoavaliação/ }))

    await waitFor(() => expect(apiFetch).toHaveBeenCalled())
    const [rota, opcoes] = apiFetch.mock.calls[0]
    expect(rota).toBe('/api/nr1/responder')
    const corpo = JSON.parse((opcoes as { body: string }).body)
    expect(corpo.respostas).toHaveLength(18)
    expect(new Set(corpo.respostas)).toEqual(new Set(['Frequentemente']))
  })

  /**
   * Só rótulos da escala. É o mesmo conjunto do enum `nr1_frequencia` da 0091:
   * um texto que não esteja nele faz o insert falhar no banco.
   */
  it('só envia rótulos que existem na escala', async () => {
    await abrirQuestionario()
    await preencherTudo('Nunca')
    fireEvent.click(screen.getByRole('button', { name: /Enviar autoavaliação/ }))

    await waitFor(() => expect(apiFetch).toHaveBeenCalled())
    const corpo = JSON.parse(apiFetch.mock.calls[0][1].body)
    for (const resposta of corpo.respostas) {
      expect(SCALE).toContain(resposta)
    }
  })

  /** O anonimato é do módulo inteiro; aqui se prova no que sai da tela. */
  it('não manda nada que identifique quem respondeu', async () => {
    await abrirQuestionario()
    await preencherTudo()
    fireEvent.click(screen.getByRole('button', { name: /Enviar autoavaliação/ }))

    await waitFor(() => expect(apiFetch).toHaveBeenCalled())
    const corpo = JSON.parse(apiFetch.mock.calls[0][1].body)
    expect(Object.keys(corpo).sort()).toEqual(['respostas', 'setor', 'vinculo'])
    expect(JSON.stringify(corpo)).not.toContain('u-1')
  })

  /**
   * As médias ficam com o servidor. Se voltarem a sair daqui, o índice de risco
   * de um ciclo passa a valer o que o navegador disser que vale.
   */
  it('não manda as médias por dimensão prontas', async () => {
    await abrirQuestionario()
    await preencherTudo()
    fireEvent.click(screen.getByRole('button', { name: /Enviar autoavaliação/ }))

    await waitFor(() => expect(apiFetch).toHaveBeenCalled())
    const corpo = JSON.parse(apiFetch.mock.calls[0][1].body)
    expect(corpo.dims).toBeUndefined()
    expect(corpo.overall).toBeUndefined()
  })

  it('manda null no setor de quem prefere não informar', async () => {
    await abrirQuestionario()
    await preencherTudo()
    fireEvent.change(screen.getByLabelText(/Sua área \/ setor/), {
      target: { value: 'Prefiro não informar' },
    })
    fireEvent.click(screen.getByRole('button', { name: /Enviar autoavaliação/ }))

    await waitFor(() => expect(apiFetch).toHaveBeenCalled())
    expect(JSON.parse(apiFetch.mock.calls[0][1].body).setor).toBeNull()
  })

  /* ────────────────────────── O que barra o envio ───────────────────────── */

  it('recusa o envio com afirmação em branco', async () => {
    await abrirQuestionario()
    fireEvent.change(screen.getByLabelText(/Sua área \/ setor/), {
      target: { value: 'Tecnologia' },
    })
    fireEvent.change(screen.getByLabelText(/Seu vínculo/), { target: { value: 'pj' } })
    fireEvent.click(screen.getByRole('button', { name: /Enviar autoavaliação/ }))

    expect(await screen.findByText(/Responda todas as 18 afirmações/)).toBeInTheDocument()
    expect(apiFetch).not.toHaveBeenCalled()
  })

  it('recusa o envio sem vínculo', async () => {
    await abrirQuestionario()
    await preencherTudo()
    fireEvent.change(screen.getByLabelText(/Seu vínculo/), { target: { value: '' } })
    fireEvent.click(screen.getByRole('button', { name: /Enviar autoavaliação/ }))

    expect(await screen.findByText(/Selecione o seu vínculo/)).toBeInTheDocument()
    expect(apiFetch).not.toHaveBeenCalled()
  })

  /* ──────────────────────── Estados sem formulário ──────────────────────── */

  it('não mostra o questionário a quem já respondeu o ciclo', async () => {
    dados.participacao = { id: 'p-1' }
    render(<Nr1Page />)
    fireEvent.click(await screen.findByRole('button', { name: 'Autoavaliação' }))
    expect(await screen.findByText(/Você já respondeu este ciclo/)).toBeInTheDocument()
    expect(screen.queryAllByRole('radiogroup')).toHaveLength(0)
  })

  it('avisa quando não há ciclo aberto, em vez de oferecer o formulário', async () => {
    dados.ciclos = [{ ...CICLO, status: 'encerrado' }]
    render(<Nr1Page />)
    fireEvent.click(await screen.findByRole('button', { name: 'Autoavaliação' }))
    expect(await screen.findByText(/Não há ciclo de autoavaliação aberto/)).toBeInTheDocument()
    expect(screen.queryAllByRole('radiogroup')).toHaveLength(0)
  })

  /**
   * O que substitui o formulário é o RESULTADO, e não o agradecimento.
   *
   * O agradecimento continua existindo — é o que quem já respondeu em outra
   * sessão encontra (o teste acima), porque para essa pessoa não há como
   * recalcular nada: a resposta é anônima e não volta do banco. Quem acabou de
   * enviar tem as 18 respostas na memória da tela, então recebe a análise.
   * O detalhe do bloco está em `resultado-na-hora.test.tsx`.
   */
  it('troca o formulário pelo resultado da análise depois do envio', async () => {
    await abrirQuestionario()
    await preencherTudo()
    fireEvent.click(screen.getByRole('button', { name: /Enviar autoavaliação/ }))
    expect(await screen.findByText('Seu resultado')).toBeInTheDocument()
    expect(screen.queryAllByRole('radiogroup')).toHaveLength(0)
  })
})
