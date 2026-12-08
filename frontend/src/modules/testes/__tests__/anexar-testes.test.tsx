import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'

/**
 * O RH SÓ ANEXA — SEM DIGITAR NÚMERO (07/10/2026).
 *
 * Antes, a aba "Anexar testes" pedia o percentual de cada dimensão (Executor,
 * Comunicador, Planejador, Analista no IBC; D/I/S/C no DISC; os pares do MBTI)
 * e o resultado entrava no compilado. Agora o RH escolhe o colaborador e o
 * teste e sobe o relatório — PDF ou as imagens da plataforma —, e é isso que o
 * PDI mostra como base da análise comportamental.
 *
 * O anexo deixou de ser um RESULTADO: vai para `/api/testes/anexos`, e não toca
 * o teste que a pessoa respondeu no portal.
 */

const { visao, apiFetch, tabelas, anexos } = vi.hoisted(() => ({
  visao: { atual: 'rh' as string },
  apiFetch: vi.fn(),
  tabelas: {} as Record<string, unknown[]>,
  anexos: { atual: [] as Record<string, unknown>[] },
}))

function consulta(tabela: string) {
  const passo: Record<string, unknown> = {
    select: () => passo,
    eq: () => passo,
    in: () => passo,
    order: () => passo,
    then: (ok: (r: { data: unknown[]; error: null }) => unknown) =>
      Promise.resolve({ data: tabelas[tabela] ?? [], error: null }).then(ok),
  }
  return passo
}

vi.mock('../../../shared/services/supabaseClient', () => ({
  supabase: { from: (tabela: string) => consulta(tabela) },
}))

vi.mock('../../../shared/services/api', () => ({ apiFetch }))

vi.mock('../../auth/useAuth', () => ({
  useAuth: () => ({
    role: visao.atual,
    realRole: visao.atual,
    funcao: null,
    session: { user: { id: 'u-eu' } },
  }),
}))

const { default: TestesPage } = await import('../pages/TestesPage')

function anexo(parcial: Record<string, unknown> = {}) {
  return {
    id: 'a-1',
    user_id: 'u-ana',
    teste: 'disc',
    arquivo_nome: 'disc-ana.png',
    mimetype: 'image/png',
    created_at: '2026-10-01T10:00:00Z',
    url: 'https://assinada/disc-ana.png',
    ...parcial,
  }
}

beforeEach(() => {
  visao.atual = 'rh'
  tabelas.teste_resultados = []
  tabelas.solides_perfil = []
  tabelas.profiles = [
    { id: 'u-eu', nome: 'Eu Mesmo', setor: 'RH', papel: 'rh', gestor_id: null },
    { id: 'u-ana', nome: 'Ana Prado', setor: 'Marketing', papel: 'colaborador', gestor_id: null },
  ]
  anexos.atual = []
  apiFetch.mockReset()
  apiFetch.mockImplementation((rota: string, opcoes?: { method?: string }) => {
    if (rota === '/api/testes/anexos/u-ana') return Promise.resolve({ anexos: anexos.atual })
    if (rota === '/api/testes/anexos' && opcoes?.method === 'POST') {
      return Promise.resolve({ anexo: anexo() })
    }
    return Promise.resolve({})
  })
})

/** Abre a aba e escolhe a Ana. */
async function anexarParaAna() {
  const tela = render(<TestesPage />)
  fireEvent.click(screen.getByRole('button', { name: 'Anexar testes' }))
  const pessoa = await screen.findByLabelText('Colaborador')
  await within(pessoa).findByRole('option', { name: /Ana Prado/ })
  fireEvent.change(pessoa, { target: { value: 'u-ana' } })
  return tela
}

function escolherArquivos(container: HTMLElement, arquivos: File[]) {
  fireEvent.change(container.querySelector('input[type="file"]') as Element, {
    target: { files: arquivos },
  })
}

const PNG = () => new File(['\x89PNG'], 'disc-ana.png', { type: 'image/png' })

/** O botão que grava. "Anexar" é o que escolhe o arquivo, não o que envia. */
const botaoSalvar = () => screen.getByRole('button', { name: 'Salvar' })

describe('o RH anexa o teste de um colaborador', () => {
  it('só o RH tem a aba', async () => {
    visao.atual = 'colaborador'
    render(<TestesPage />)
    await screen.findByText(/visíveis para todos os colaboradores/)
    expect(screen.queryByRole('button', { name: 'Anexar testes' })).not.toBeInTheDocument()
  })

  it('não pede percentual do IBC: nem Executor, nem Comunicador, nem Planejador, nem Analista', async () => {
    await anexarParaAna()
    for (const dimensao of ['Executor', 'Comunicador', 'Planejador', 'Analista']) {
      expect(screen.queryByLabelText(dimensao)).not.toBeInTheDocument()
    }
    expect(screen.queryByPlaceholderText('0 a 100')).not.toBeInTheDocument()
  })

  it('nem do DISC ou do MBTI', async () => {
    await anexarParaAna()
    fireEvent.click(screen.getByLabelText('DISC'))
    expect(screen.queryByLabelText('Dominância')).not.toBeInTheDocument()
    fireEvent.click(screen.getByLabelText('16 Tipos (MBTI)'))
    expect(screen.queryByPlaceholderText('0 a 100')).not.toBeInTheDocument()
  })

  it('o relatório se escolhe por um botão visível, e não pelo controle cru do navegador', async () => {
    // O `<input type="file">` cru desenha "Escolher arquivos · Nenhum arquivo
    // escolhido" como texto solto: no tema escuro não se lê como clicável.
    const { container } = await anexarParaAna()
    expect(screen.getByRole('button', { name: /Anexar arquivos/ })).toBeInTheDocument()
    expect((container.querySelector('input[type="file"]') as HTMLInputElement).hidden).toBe(true)
  })

  it('o botão que grava diz Salvar — Anexar é escolher o arquivo', async () => {
    await anexarParaAna()
    expect(botaoSalvar()).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Anexar( \d+ arquivos)?$/ })).not.toBeInTheDocument()
  })

  it('envia colaborador, teste e o arquivo — e nenhum número', async () => {
    const { container } = await anexarParaAna()
    fireEvent.click(screen.getByLabelText('DISC'))
    escolherArquivos(container, [PNG()])
    fireEvent.click(botaoSalvar())

    await waitFor(() =>
      expect(apiFetch).toHaveBeenCalledWith(
        '/api/testes/anexos',
        expect.objectContaining({ method: 'POST' }),
      ),
    )
    const [, opcoes] = apiFetch.mock.calls.find(([rota]) => rota === '/api/testes/anexos') ?? []
    const corpo = (opcoes as { body: FormData }).body
    expect(corpo.get('user_id')).toBe('u-ana')
    expect(corpo.get('teste')).toBe('disc')
    expect((corpo.get('arquivo') as File).name).toBe('disc-ana.png')
    expect(corpo.has('valores')).toBe(false)
    // O endpoint antigo remontava um resultado a partir dos números.
    expect(apiFetch).not.toHaveBeenCalledWith('/api/testes/resultado/lancamento', expect.anything())
  })

  it('o QE também se anexa: a Inteligência Emocional feita fora do portal', async () => {
    const { container } = await anexarParaAna()
    fireEvent.click(screen.getByLabelText('Inteligência Emocional (QE)'))
    escolherArquivos(container, [PNG()])
    fireEvent.click(botaoSalvar())

    await waitFor(() =>
      expect(apiFetch).toHaveBeenCalledWith(
        '/api/testes/anexos',
        expect.objectContaining({ method: 'POST' }),
      ),
    )
    const [, opcoes] = apiFetch.mock.calls.find(([rota]) => rota === '/api/testes/anexos') ?? []
    expect((opcoes as { body: FormData }).body.get('teste')).toBe('ie')
  })

  it('o QE anexado aparece no seu próprio grupo', async () => {
    anexos.atual = [anexo({ teste: 'ie', arquivo_nome: 'qe-ana.png' })]
    await anexarParaAna()
    expect(
      await screen.findByRole('heading', { name: 'Inteligência Emocional (QE)' }),
    ).toBeInTheDocument()
    expect(screen.getByAltText('qe-ana.png')).toBeInTheDocument()
  })

  it('várias imagens de uma vez: um envio por arquivo', async () => {
    const { container } = await anexarParaAna()
    escolherArquivos(container, [
      new File(['\x89PNG'], 'pagina-1.png', { type: 'image/png' }),
      new File(['\xff\xd8\xff'], 'pagina-2.jpg', { type: 'image/jpeg' }),
    ])
    fireEvent.click(botaoSalvar())

    await waitFor(() => {
      const envios = apiFetch.mock.calls.filter(([rota]) => rota === '/api/testes/anexos')
      expect(envios).toHaveLength(2)
    })
    const nomes = apiFetch.mock.calls
      .filter(([rota]) => rota === '/api/testes/anexos')
      .map(([, op]) => ((op as { body: FormData }).body.get('arquivo') as File).name)
    expect(nomes).toEqual(['pagina-1.png', 'pagina-2.jpg'])
  })

  it('anexar de novo soma à lista em vez de trocar o que já estava escolhido', async () => {
    // O seletor nativo devolve só a última escolha: quem lembrou da página 2
    // depois de escolher a 1 perderia a primeira sem aviso.
    const { container } = await anexarParaAna()
    escolherArquivos(container, [new File(['\x89PNG'], 'pagina-1.png', { type: 'image/png' })])
    escolherArquivos(container, [new File(['\x89PNG'], 'pagina-2.png', { type: 'image/png' })])
    expect(screen.getByText('pagina-1.png')).toBeInTheDocument()
    expect(screen.getByText('pagina-2.png')).toBeInTheDocument()
    fireEvent.click(botaoSalvar())

    await waitFor(() => {
      const envios = apiFetch.mock.calls.filter(([rota]) => rota === '/api/testes/anexos')
      expect(envios).toHaveLength(2)
    })
  })

  it('não envia sem arquivo, e diz o que falta', async () => {
    await anexarParaAna()
    fireEvent.click(botaoSalvar())
    expect(await screen.findByText(/Escolha o relatório do teste/)).toBeInTheDocument()
    expect(apiFetch).not.toHaveBeenCalledWith('/api/testes/anexos', expect.anything())
  })

  it('mostra o que a pessoa já tem anexado, e o RH remove', async () => {
    anexos.atual = [anexo()]
    const confirmar = vi.spyOn(window, 'confirm').mockReturnValue(true)
    await anexarParaAna()
    expect(await screen.findByAltText('disc-ana.png')).toHaveAttribute(
      'src',
      'https://assinada/disc-ana.png',
    )
    fireEvent.click(screen.getByRole('button', { name: /Remover disc-ana.png/ }))
    await waitFor(() =>
      expect(apiFetch).toHaveBeenCalledWith(
        '/api/testes/anexos/a-1',
        expect.objectContaining({ method: 'DELETE' }),
      ),
    )
    await waitFor(() => expect(screen.queryByAltText('disc-ana.png')).not.toBeInTheDocument())
    confirmar.mockRestore()
  })
})
