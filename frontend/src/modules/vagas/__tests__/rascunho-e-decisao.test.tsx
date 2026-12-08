import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'

/**
 * O RASCUNHO E A DECISÃO NA FILA.
 *
 * Dois defeitos que estes testes existem para não deixar voltar:
 *
 * 1. RASCUNHO ERA BECO SEM SAÍDA. "Salvar rascunho" gravava e a requisição
 *    aparecia na fila sem ação nenhuma — sem continuar, sem enviar, sem
 *    descartar. Quem salvasse tinha de refazer tudo.
 * 2. O MOTIVO DA REPROVAÇÃO VINHA DE `window.prompt`. Caixa do navegador no
 *    meio de um portal que tem modal próprio, e que alguns navegadores deixam
 *    o usuário suprimir — aí a reprovação falhava calada.
 */

const { visao, apiFetch, dados } = vi.hoisted(() => ({
  visao: { papel: 'lider' as string, funcao: null as string | null, id: 'u-lider' },
  apiFetch: vi.fn(),
  dados: { requisicoes: [] as unknown[] },
}))

const PERFIS = [
  { id: 'u-lider', nome: 'Dulce Ribeiro' },
  { id: 'u-outro', nome: 'Outro Gestor' },
]

function consulta(tabela: string) {
  const passo: Record<string, unknown> = {
    select: () => passo,
    eq: () => passo,
    order: () => passo,
    then: (ok: (r: { data: unknown[]; error: null }) => unknown) =>
      Promise.resolve({
        data: tabela === 'requisicoes_vaga' ? dados.requisicoes : tabela === 'profiles' ? PERFIS : [],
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
    role: visao.papel,
    realRole: visao.papel,
    funcao: visao.funcao,
    session: { user: { id: visao.id } },
  }),
}))

const { default: RequisicaoPage } = await import('../pages/RequisicaoPage')

function requisicao(over: Record<string, unknown> = {}) {
  return {
    id: 'r1',
    numero: 'RP-2026-0007',
    cargo: 'Coordenador de Marketing',
    area: 'Marketing',
    solicitante_id: 'u-lider',
    tipo_movimentacao: 'reposicao',
    status: 'rascunho',
    etapa_atual: null,
    enviada_em: null,
    decidida_em: null,
    justificativa_decisao: null,
    excecao: false,
    vaga_id: null,
    created_at: '2026-08-18T12:00:00.000Z',
    ...over,
  }
}

async function abrirFila() {
  render(<RequisicaoPage />)
  fireEvent.click(await screen.findByRole('button', { name: /Fila de aprovação/ }))
}

describe('o rascunho deixou de ser beco sem saída', () => {
  beforeEach(() => {
    visao.papel = 'lider'
    visao.funcao = null
    visao.id = 'u-lider'
    dados.requisicoes = [requisicao()]
    apiFetch.mockReset()
    apiFetch.mockResolvedValue({ requisicao: requisicao() })
  })

  it('oferece continuar, enviar e descartar ao dono do rascunho', async () => {
    await abrirFila()
    const linha = (await screen.findByText('RP-2026-0007')).closest('tr') as HTMLElement
    expect(within(linha).getByRole('button', { name: 'Continuar' })).toBeInTheDocument()
    expect(within(linha).getByRole('button', { name: 'Enviar' })).toBeInTheDocument()
    expect(within(linha).getByRole('button', { name: 'Descartar' })).toBeInTheDocument()
  })

  it('não oferece nada do rascunho alheio — rascunho é de quem escreveu', async () => {
    dados.requisicoes = [requisicao({ solicitante_id: 'u-outro' })]
    visao.papel = 'rh'
    await abrirFila()
    const linha = (await screen.findByText('RP-2026-0007')).closest('tr') as HTMLElement
    expect(within(linha).queryByRole('button', { name: 'Continuar' })).not.toBeInTheDocument()
    expect(within(linha).queryByRole('button', { name: 'Descartar' })).not.toBeInTheDocument()
  })

  it('envia o rascunho pela rota de enviar', async () => {
    await abrirFila()
    fireEvent.click(await screen.findByRole('button', { name: 'Enviar' }))
    await waitFor(() => expect(apiFetch).toHaveBeenCalled())
    expect(apiFetch.mock.calls[0][0]).toBe('/api/requisicoes/r1/enviar')
  })

  it('descarta pela rota de descartar, e NÃO por DELETE', async () => {
    // Apagar a requisição é impossível: a trilha é imutável e o cascade bate
    // no trigger. Descartar é mudança de estado (0065).
    await abrirFila()
    fireEvent.click(await screen.findByRole('button', { name: 'Descartar' }))
    await waitFor(() => expect(apiFetch).toHaveBeenCalled())
    const [rota, opcoes] = apiFetch.mock.calls[0] as [string, { method: string }]
    expect(rota).toBe('/api/requisicoes/r1/descartar')
    expect(opcoes.method).toBe('POST')
  })

  it('"Continuar" traz o rascunho de volta para o formulário', async () => {
    await abrirFila()
    fireEvent.click(await screen.findByRole('button', { name: 'Continuar' }))
    // Voltou para a aba do formulário, agora editando aquele número.
    expect(await screen.findByText(/RP-2026-0007/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Salvar rascunho/ })).toBeInTheDocument()
  })

  it('salvar o rascunho continuado usa PUT, e não cria outro', async () => {
    await abrirFila()
    fireEvent.click(await screen.findByRole('button', { name: 'Continuar' }))
    fireEvent.click(await screen.findByRole('button', { name: /Salvar rascunho/ }))
    await waitFor(() => expect(apiFetch).toHaveBeenCalled())
    const [rota, opcoes] = apiFetch.mock.calls[0] as [string, { method: string }]
    expect(rota).toBe('/api/requisicoes/r1')
    expect(opcoes.method).toBe('PUT')
  })

  it('não mostra requisição descartada na fila', async () => {
    dados.requisicoes = [requisicao({ status: 'descartada' })]
    await abrirFila()
    expect(screen.queryByText('RP-2026-0007')).not.toBeInTheDocument()
  })
})

describe('a reprovação pede o motivo na tela, não no navegador', () => {
  beforeEach(() => {
    visao.papel = 'rh'
    visao.funcao = null
    visao.id = 'u-rh'
    dados.requisicoes = [
      requisicao({ status: 'em_aprovacao', etapa_atual: 'rh', enviada_em: '2026-08-18T12:00:00.000Z' }),
    ]
    apiFetch.mockReset()
    apiFetch.mockResolvedValue({ requisicao: requisicao() })
  })

  it('não usa window.prompt', async () => {
    const prompt = vi.spyOn(window, 'prompt')
    await abrirFila()
    fireEvent.click(await screen.findByRole('button', { name: 'Reprovar' }))
    expect(prompt).not.toHaveBeenCalled()
    prompt.mockRestore()
  })

  it('abre um campo na própria tela para escrever o motivo', async () => {
    await abrirFila()
    fireEvent.click(await screen.findByRole('button', { name: 'Reprovar' }))
    expect(await screen.findByLabelText(/Por que esta requisição foi reprovada/)).toBeInTheDocument()
  })

  it('não reprova com o motivo em branco', async () => {
    await abrirFila()
    fireEvent.click(await screen.findByRole('button', { name: 'Reprovar' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Confirmar reprovação' }))
    expect(await screen.findByText(/Escreva o motivo/)).toBeInTheDocument()
    expect(apiFetch).not.toHaveBeenCalled()
  })

  it('manda o motivo escrito para o backend', async () => {
    await abrirFila()
    fireEvent.click(await screen.findByRole('button', { name: 'Reprovar' }))
    fireEvent.change(await screen.findByLabelText(/Por que esta requisição foi reprovada/), {
      target: { value: 'Orçamento do trimestre já comprometido' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar reprovação' }))
    await waitFor(() => expect(apiFetch).toHaveBeenCalled())
    const [rota, opcoes] = apiFetch.mock.calls[0] as [string, { body: string }]
    expect(rota).toBe('/api/requisicoes/r1/reprovar')
    expect(JSON.parse(opcoes.body)).toMatchObject({
      justificativa: 'Orçamento do trimestre já comprometido',
    })
  })

  it('aprovar não pede motivo — não há o que justificar', async () => {
    await abrirFila()
    fireEvent.click(await screen.findByRole('button', { name: 'Aprovar' }))
    await waitFor(() => expect(apiFetch).toHaveBeenCalled())
    expect(apiFetch.mock.calls[0][0]).toBe('/api/requisicoes/r1/aprovar')
  })
})

/*
 * A ETAPA DO CFO na requisição é da FUNÇÃO, não do papel — e a função
 * `financeiro` tem os mesmos acessos do CFO (0101). Os dois entram aqui como
 * líder, que é o papel que alcança o módulo Vagas.
 */
describe('a etapa do CFO na requisição', () => {
  beforeEach(() => {
    visao.papel = 'lider'
    visao.id = 'u-cfo'
    dados.requisicoes = [
      requisicao({
        status: 'em_aprovacao',
        etapa_atual: 'cfo',
        tipo_movimentacao: 'aumento',
        enviada_em: '2026-08-18T12:00:00.000Z',
      }),
    ]
    apiFetch.mockReset()
    apiFetch.mockResolvedValue({ requisicao: requisicao() })
  })

  for (const funcao of ['aprovador_financeiro', 'financeiro']) {
    it(`a função ${funcao} decide a etapa do CFO`, async () => {
      visao.funcao = funcao
      await abrirFila()
      fireEvent.click(await screen.findByRole('button', { name: 'Aprovar' }))
      await waitFor(() => expect(apiFetch).toHaveBeenCalled())
      expect(apiFetch.mock.calls[0][0]).toBe('/api/requisicoes/r1/aprovar')
    })
  }

  it('o líder sem função não decide a etapa do CFO', async () => {
    visao.funcao = null
    await abrirFila()
    await screen.findByText('RP-2026-0007')
    expect(screen.queryByRole('button', { name: 'Aprovar' })).toBeNull()
  })
})
