import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { Meta } from '../../lib'

/**
 * A aba Metas listava tudo aberto e tudo de uma vez.
 *
 * Com trinta metas no ar, o RH rolava a página inteira para achar uma, e cada
 * cartão já vinha com descrição, observação e botão — a lista virava um muro.
 * Aqui a listagem é sanfona (um cartão aberto por vez, pelo clique) e paginada,
 * e o desfecho deixa de ser só "cumprida": o líder escolhe entre concluída,
 * inconclusa e atrasada no dropdown ao lado do botão.
 */

const { apiFetch, linhas } = vi.hoisted(() => ({
  apiFetch: vi.fn(),
  linhas: { metas: [] as unknown[], profiles: [] as unknown[] },
}))

/** Encadeamento mínimo do supabase-js, devolvendo as linhas da tabela pedida. */
function consulta(dados: unknown[]) {
  const passo: Record<string, unknown> = {
    select: () => passo,
    eq: () => passo,
    in: () => passo,
    order: () => passo,
    limit: () => passo,
    maybeSingle: () => passo,
    single: () => passo,
    then: (ok: (r: { data: unknown[]; error: null }) => unknown) =>
      Promise.resolve({ data: dados, error: null }).then(ok),
  }
  return passo
}

vi.mock('../../../../shared/services/supabaseClient', () => ({
  supabase: {
    from: (tabela: string) =>
      consulta(tabela === 'metas' ? linhas.metas : tabela === 'profiles' ? linhas.profiles : []),
    rpc: () => consulta([]),
  },
}))

vi.mock('../../../../shared/services/api', () => ({ apiFetch }))

vi.mock('../../../auth/useAuth', () => ({
  useAuth: () => ({ role: 'rh', realRole: 'rh', session: { user: { id: 'u-rh' } } }),
}))

import FeedbackPdiPage from '../FeedbackPdiPage'

const DEPOIS = '2099-12-31'

function meta(over: Partial<Meta> = {}): Meta {
  return {
    id: 'm1',
    user_id: 'u1',
    setor: null,
    autor_id: 'u-rh',
    titulo: 'Bater a meta do trimestre',
    descricao: 'Fechar trinta contratos até o fim do trimestre',
    data_venc: DEPOIS,
    status: 'andamento',
    observacao: null,
    concluida_em: null,
    baixa_por: null,
    baixa_em: null,
    anexo_path: null,
    anexo_nome: null,
    created_at: '2026-01-01T00:00:00Z',
    ...over,
  }
}

/** Entra na aba Metas e espera a primeira meta aparecer no cabeçalho. */
async function abrirAbaMetas() {
  render(<FeedbackPdiPage />)
  fireEvent.click(screen.getByRole('button', { name: 'Metas' }))
  await screen.findByRole('button', { name: /Bater a meta do trimestre/ })
}

beforeEach(() => {
  apiFetch.mockReset()
  apiFetch.mockResolvedValue({ ciclo: null, consolidado: null, lideres: [], respondentes: [] })
  linhas.metas = [meta()]
  linhas.profiles = [{ id: 'u1', nome: 'Ana Souza', setor: 'Vendas', papel: 'colaborador', gestor_id: 'u-rh' }]
})

describe('Metas — a linha da meta abre os detalhes dela', () => {
  it('a meta nasce fechada: o cabeçalho aparece, a descrição não', async () => {
    await abrirAbaMetas()
    expect(screen.queryByText('Fechar trinta contratos até o fim do trimestre')).toBeNull()
  })

  it('clicar no cabeçalho expande e clicar de novo contrai', async () => {
    await abrirAbaMetas()
    const cabecalho = screen.getByRole('button', { name: /Bater a meta do trimestre/ })

    fireEvent.click(cabecalho)
    expect(screen.getByText('Fechar trinta contratos até o fim do trimestre')).toBeInTheDocument()
    expect(cabecalho).toHaveAttribute('aria-expanded', 'true')

    fireEvent.click(cabecalho)
    expect(screen.queryByText('Fechar trinta contratos até o fim do trimestre')).toBeNull()
    expect(cabecalho).toHaveAttribute('aria-expanded', 'false')
  })
})

describe('Metas — paginação', () => {
  beforeEach(() => {
    linhas.metas = Array.from({ length: 12 }, (_, i) =>
      meta({ id: `m${i}`, titulo: i === 0 ? 'Bater a meta do trimestre' : `Meta ${i}` }),
    )
  })

  it('mostra só a primeira página e diz em que página está', async () => {
    await abrirAbaMetas()
    expect(screen.getByText('Página 1 de 2')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Meta 11/ })).toBeNull()
  })

  it('avança para a página seguinte pelo botão Próxima', async () => {
    await abrirAbaMetas()
    fireEvent.click(screen.getByRole('button', { name: 'Próxima página' }))
    expect(screen.getByText('Página 2 de 2')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Meta 11/ })).toBeInTheDocument()
  })
})

describe('Metas — o dropdown de desfecho', () => {
  /** Abre a meta e o menu de desfecho dela. */
  async function abrirODropdown() {
    await abrirAbaMetas()
    fireEvent.click(screen.getByRole('button', { name: /Bater a meta do trimestre/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Registrar desfecho' }))
  }

  it('o menu nasce fechado e abre pelo gatilho', async () => {
    await abrirAbaMetas()
    fireEvent.click(screen.getByRole('button', { name: /Bater a meta do trimestre/ }))
    expect(screen.queryByRole('menu')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Registrar desfecho' }))
    expect(screen.getByRole('menu')).toBeInTheDocument()
  })

  it('oferece as três opções, concluída inclusive', async () => {
    // Concluir deixou de ser botão separado: é uma opção do menu como as
    // outras duas. Sumir com ela daqui tiraria da tela o desfecho mais comum.
    await abrirODropdown()
    const opcoes = screen.getAllByRole('menuitem').map((b) => b.textContent)
    expect(opcoes).toHaveLength(3)
    expect(opcoes.join(' ')).toMatch(/Concluída/)
    expect(opcoes.join(' ')).toMatch(/Inconclusa/)
    expect(opcoes.join(' ')).toMatch(/Atrasada/)
  })

  it('escolher no menu grava o desfecho, sem segundo clique num botão', async () => {
    await abrirODropdown()
    fireEvent.click(screen.getByRole('menuitem', { name: /Inconclusa/ }))

    await waitFor(() =>
      expect(apiFetch).toHaveBeenCalledWith(
        '/api/feedback-pdi/metas/m1',
        expect.objectContaining({ method: 'PATCH' }),
      ),
    )
    const chamada = apiFetch.mock.calls.find((c) => String(c[0]).includes('/metas/m1')) as [
      string,
      { body: string },
    ]
    expect((JSON.parse(chamada[1].body) as { status: string }).status).toBe('inconclusa')
  })

  it('concluir a meta é uma opção do menu, e grava cumprida', async () => {
    await abrirODropdown()
    fireEvent.click(screen.getByRole('menuitem', { name: /Concluída/ }))

    await waitFor(() => expect(apiFetch).toHaveBeenCalled())
    const chamada = apiFetch.mock.calls.find((c) => String(c[0]).includes('/metas/m1')) as [
      string,
      { body: string },
    ]
    expect((JSON.parse(chamada[1].body) as { status: string }).status).toBe('cumprida')
  })

  it('a observação escrita no cartão vai junto com o desfecho', async () => {
    // O campo fica acima do menu: escolher o desfecho sem levar o que a pessoa
    // acabou de escrever descartaria o texto sem aviso.
    await abrirAbaMetas()
    fireEvent.click(screen.getByRole('button', { name: /Bater a meta do trimestre/ }))
    fireEvent.change(screen.getByLabelText(/Observações/), {
      target: { value: 'Entregou na semana seguinte.' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Registrar desfecho' }))
    fireEvent.click(screen.getByRole('menuitem', { name: /Atrasada/ }))

    await waitFor(() => expect(apiFetch).toHaveBeenCalled())
    const chamada = apiFetch.mock.calls.find((c) => String(c[0]).includes('/metas/m1')) as [
      string,
      { body: string },
    ]
    const corpo = JSON.parse(chamada[1].body) as { status: string; observacao: string }
    expect(corpo).toMatchObject({
      status: 'atrasada',
      observacao: 'Entregou na semana seguinte.',
    })
  })

  it('Esc fecha o menu sem gravar nada', async () => {
    await abrirODropdown()
    fireEvent.keyDown(document, { key: 'Escape' })

    expect(screen.queryByRole('menu')).toBeNull()
    expect(apiFetch).not.toHaveBeenCalledWith(
      '/api/feedback-pdi/metas/m1',
      expect.anything(),
    )
  })

  it('não sobrou nenhum botão de marcar meta fora do menu', async () => {
    await abrirAbaMetas()
    fireEvent.click(screen.getByRole('button', { name: /Bater a meta do trimestre/ }))
    expect(screen.queryByRole('button', { name: /Marcar meta/ })).toBeNull()
  })
})

describe('Metas — uma tabela só, no lugar dos cinco blocos', () => {
  /*
   * Os cinco blocos de desfecho viraram UMA tabela com a coluna Status, e o
   * recorte por desfecho passou para o filtro de status da barra. A meta
   * cumprida e a em andamento convivem na mesma lista — antes a cumprida
   * ficava atrás de um bloco fechado.
   */
  beforeEach(() => {
    linhas.metas = [
      meta({ id: 'a', titulo: 'Bater a meta do trimestre' }),
      meta({ id: 'b', status: 'cumprida', titulo: 'Meta entregue' }),
    ]
  })

  it('lista todas as metas do lado, de qualquer desfecho, numa tabela', async () => {
    await abrirAbaMetas()
    const tabela = screen.getByRole('table')
    expect(within(tabela).getByRole('button', { name: /Bater a meta do trimestre/ })).toBeInTheDocument()
    expect(within(tabela).getByRole('button', { name: /Meta entregue/ })).toBeInTheDocument()
  })

  it('as colunas são os campos da meta: setor, responsável, nome, abertura, vencimento e status', async () => {
    await abrirAbaMetas()
    const colunas = screen.getAllByRole('columnheader').map((th) => th.textContent)
    expect(colunas).toEqual(['Setor', 'Responsável', 'Meta', 'Abertura', 'Vencimento', 'Status'])
  })

  it('o status de cada meta aparece na linha dela', async () => {
    await abrirAbaMetas()
    const linha = screen.getByRole('button', { name: /Meta entregue/ }).closest('tr') as HTMLElement
    expect(within(linha).getByText('Cumprida')).toBeInTheDocument()
  })

  it('os cinco blocos de desfecho não existem mais', async () => {
    await abrirAbaMetas()
    expect(screen.queryByRole('button', { name: /Metas alcançadas/ })).toBeNull()
    expect(screen.queryByText('Metas não alcançadas')).toBeNull()
  })

  it('só uma meta fica aberta por vez: abrir outra fecha a anterior', async () => {
    await abrirAbaMetas()
    const primeira = screen.getByRole('button', { name: /Bater a meta do trimestre/ })
    const segunda = screen.getByRole('button', { name: /Meta entregue/ })

    fireEvent.click(primeira)
    expect(primeira).toHaveAttribute('aria-expanded', 'true')
    fireEvent.click(segunda)
    expect(segunda).toHaveAttribute('aria-expanded', 'true')
    expect(primeira).toHaveAttribute('aria-expanded', 'false')
  })
})

describe('Metas — dupla paginação: individuais e de grupo', () => {
  /** Doze individuais (duas páginas) e três de grupo (uma página). */
  beforeEach(() => {
    linhas.metas = [
      ...Array.from({ length: 12 }, (_, i) =>
        meta({ id: `i${i}`, titulo: i === 0 ? 'Bater a meta do trimestre' : `Individual ${i}` }),
      ),
      ...Array.from({ length: 3 }, (_, i) =>
        meta({ id: `g${i}`, user_id: null, setor: 'Comercial', titulo: `De grupo ${i}` }),
      ),
    ]
  })

  it('dois botões, cada um com a contagem do seu lado', async () => {
    await abrirAbaMetas()
    expect(screen.getByRole('button', { name: /Metas individuais/ })).toHaveTextContent('12')
    expect(screen.getByRole('button', { name: /Metas de grupo/ })).toHaveTextContent('3')
  })

  it('abre nas individuais, e as de grupo não aparecem ali', async () => {
    await abrirAbaMetas()
    expect(screen.getByRole('button', { name: /Metas individuais/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(screen.getByRole('button', { name: /Individual 1$/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /De grupo 0/ })).toBeNull()
  })

  it('o outro lado mostra as de grupo, e nenhuma individual', async () => {
    await abrirAbaMetas()
    fireEvent.click(screen.getByRole('button', { name: /Metas de grupo/ }))
    expect(screen.getByRole('button', { name: /De grupo 0/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Individual 1$/ })).toBeNull()
  })

  it('nas de grupo a tabela não repete o setor: o responsável já é o setor', async () => {
    await abrirAbaMetas()
    fireEvent.click(screen.getByRole('button', { name: /Metas de grupo/ }))
    const colunas = screen.getAllByRole('columnheader').map((th) => th.textContent)
    expect(colunas).toEqual(['Responsável', 'Meta', 'Abertura', 'Vencimento', 'Status'])
  })

  it('cada lado paginado por conta própria: as de grupo caem numa página só', async () => {
    await abrirAbaMetas()
    expect(screen.getByText('Página 1 de 2')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Metas de grupo/ }))
    // Três metas não dão duas páginas — o rodapé de paginação some.
    expect(screen.queryByText(/Página \d+ de/)).toBeNull()
  })

  it('voltar para as individuais não perde a página em que se estava', async () => {
    // É o ponto da DUPLA paginação: são dois estados, não um compartilhado.
    // Com um só, ir para a página 2, trocar de lado e voltar devolveria a
    // pessoa à página 1, do começo da lista.
    await abrirAbaMetas()
    fireEvent.click(screen.getByRole('button', { name: 'Próxima página' }))
    expect(screen.getByText('Página 2 de 2')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Metas de grupo/ }))
    fireEvent.click(screen.getByRole('button', { name: /Metas individuais/ }))
    expect(screen.getByText('Página 2 de 2')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Individual 11/ })).toBeInTheDocument()
  })
})
