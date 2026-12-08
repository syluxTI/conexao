import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'

/**
 * OS TESTES ANEXADOS PELO RH SÃO A BASE DA ANÁLISE COMPORTAMENTAL DO PDI.
 *
 * Desde 07/10/2026 o RH não digita mais os percentuais do teste feito fora do
 * portal: ele só anexa o relatório — muitas vezes as imagens da plataforma. É
 * no PDI que elas servem, ao lado do Diagnóstico Sólides e antes das metas
 * comportamentais, para quem conduz a conversa.
 *
 * Os arquivos ficam no bucket privado: a lista sai de
 * `GET /api/testes/anexos/:userId`, que confere quem pode ver (dono, líder
 * direto, RH/C-Level) e assina cada link por 5 minutos.
 */

/**
 * 5s DE ESPERA NOS `findBy*` DESTE ARQUIVO, e não o 1s de fábrica.
 *
 * É a mesma razão do `testTimeout: 15000` do `vitest.config.ts`, que não
 * alcança estas chamadas: o relógio da Testing Library é separado do relógio do
 * teste. Aqui ele aperta mais do que na média da suíte porque cada caso monta a
 * `FeedbackPdiPage` INTEIRA e ainda espera a resposta de `/api/testes/anexos`;
 * com oito workers montando páginas desse tamanho em paralelo, um segundo não
 * chega. O vermelho saía como "Unable to find role=button", apontando para um
 * botão que apareceria no quadro seguinte, e mudava de caso a cada execução.
 *
 * Fica LOCAL, e não no `setup.ts`: subir a espera para a suíte toda faz cada
 * `waitFor` lento gastar os 5s antes de desistir, e aí são os 15s do teste que
 * estouram — a troca sai pior do que o problema.
 */
const ESPERA = { timeout: 5000 }

const { dados, apiFetch, anexos } = vi.hoisted(() => ({
  apiFetch: vi.fn(),
  anexos: { atual: [] as Record<string, unknown>[] },
  dados: {
    papel: 'lider' as string,
    profiles: [] as Record<string, unknown>[],
    solides_perfil: [] as Record<string, unknown>[],
    solides_competencias: [] as Record<string, unknown>[],
    pdi_planos: [] as Record<string, unknown>[],
    pdi_metas: [] as Record<string, unknown>[],
    pdi_checkins: [] as Record<string, unknown>[],
  },
}))

/** Encadeamento do supabase-js que honra `.eq` e `.maybeSingle`. */
function consulta(tabela: string) {
  const filtros: [string, unknown][] = []
  let unico = false
  const passo: Record<string, unknown> = {
    select: () => passo,
    eq: (coluna: string, valor: unknown) => {
      filtros.push([coluna, valor])
      return passo
    },
    in: () => passo,
    order: () => passo,
    limit: () => passo,
    maybeSingle: () => {
      unico = true
      return passo
    },
    single: () => {
      unico = true
      return passo
    },
    then: (ok: (r: { data: unknown; error: null }) => unknown) => {
      const linhas = (dados as unknown as Record<string, Record<string, unknown>[]>)[tabela] ?? []
      const filtradas = linhas.filter((l) => filtros.every(([c, v]) => l[c] === v))
      const data = unico ? (filtradas[0] ?? null) : filtradas
      return Promise.resolve({ data, error: null }).then(ok)
    },
  }
  return passo
}

vi.mock('../../../../shared/services/supabaseClient', () => ({
  supabase: { from: (t: string) => consulta(t), rpc: (n: string) => consulta(n) },
}))

vi.mock('../../../../shared/services/api', () => ({ apiFetch }))

vi.mock('../../../auth/useAuth', () => ({
  useAuth: () => ({
    role: dados.papel,
    realRole: dados.papel,
    session: { user: { id: 'bia' } },
  }),
}))

const { default: FeedbackPdiPage } = await import('../FeedbackPdiPage')

function anexo(parcial: Record<string, unknown> = {}) {
  return {
    id: 'a-1',
    user_id: 'ana',
    teste: 'disc',
    arquivo_nome: 'disc-ana.png',
    mimetype: 'image/png',
    created_at: '2026-10-01T10:00:00Z',
    url: 'https://assinada/disc-ana.png',
    ...parcial,
  }
}

/** Abre a aba PDI e escolhe o colaborador no seletor da liderança. */
async function abrirPdiDe(nome: RegExp, valor: string) {
  render(<FeedbackPdiPage />)
  fireEvent.click(screen.getByRole('button', { name: 'PDI' }))
  const opcao = await screen.findByRole('option', { name: nome }, ESPERA)
  fireEvent.change(opcao.closest('select') as HTMLSelectElement, { target: { value: valor } })
}

beforeEach(() => {
  anexos.atual = []
  apiFetch.mockReset()
  apiFetch.mockImplementation((rota: string) =>
    Promise.resolve(
      rota === '/api/testes/anexos/ana'
        ? { anexos: anexos.atual }
        : { ciclo: null, consolidado: null, lideres: [], respondentes: [] },
    ),
  )
  dados.papel = 'lider'
  dados.profiles = [
    { id: 'bia', nome: 'Bia Lima', setor: 'Marketing', papel: 'lider', gestor_id: null },
    { id: 'ana', nome: 'Ana Souza', setor: 'Marketing', papel: 'colaborador', gestor_id: 'bia' },
  ]
  dados.solides_perfil = []
  dados.solides_competencias = []
  dados.pdi_planos = [
    {
      id: 'p1',
      user_id: 'ana',
      autor_id: 'bia',
      ciclo: '2026.2',
      data_inicio: '2026-09-01',
      etapa: 'execucao',
      cargo: 'Analista',
      perfil: 'Executor',
      status: 'ativo',
      comentario_colaborador: null,
      aval_entregas: null,
      aval_desenvolvimento: null,
      aval_recomendacao: null,
      created_at: '2026-09-01T12:00:00Z',
      updated_at: '2026-09-18T12:00:00Z',
    },
  ]
  dados.pdi_metas = []
  dados.pdi_checkins = []
})

describe('os testes anexados no PDI', () => {
  it('o líder vê as imagens dos testes da liderada, na própria tela do PDI', async () => {
    anexos.atual = [anexo()]
    await abrirPdiDe(/Ana Souza/, 'ana')
    expect(await screen.findByAltText('disc-ana.png', {}, ESPERA)).toHaveAttribute(
      'src',
      'https://assinada/disc-ana.png',
    )
    expect(screen.getByText('DISC')).toBeInTheDocument()
  })

  it('pede os anexos da pessoa do PDI, e não os de quem está logado', async () => {
    await abrirPdiDe(/Ana Souza/, 'ana')
    await waitFor(() => expect(apiFetch).toHaveBeenCalledWith('/api/testes/anexos/ana'))
    expect(apiFetch).not.toHaveBeenCalledWith('/api/testes/anexos/bia')
  })

  it('PDF não vira imagem: é um botão que abre pelo link assinado, pedido na hora', async () => {
    anexos.atual = [
      anexo({
        id: 'a-2',
        teste: 'perfil',
        arquivo_nome: 'ibc-ana.pdf',
        mimetype: 'application/pdf',
        url: 'https://assinada/ibc-ana.pdf',
      }),
    ]
    const abrir = vi.spyOn(window, 'open').mockImplementation(() => null)
    await abrirPdiDe(/Ana Souza/, 'ana')
    fireEvent.click(await screen.findByRole('button', { name: /ibc-ana.pdf/ }, ESPERA))
    await waitFor(() =>
      expect(abrir).toHaveBeenCalledWith('https://assinada/ibc-ana.pdf', '_blank', 'noopener'),
    )
    expect(screen.queryByAltText('ibc-ana.pdf')).not.toBeInTheDocument()
    abrir.mockRestore()
  })

  it('sem anexo, diz que não há', async () => {
    await abrirPdiDe(/Ana Souza/, 'ana')
    expect(await screen.findByText(/Nenhum teste anexado/, {}, ESPERA)).toBeInTheDocument()
  })

  it('o líder não remove o anexo: isso é do RH, na aba Testes', async () => {
    anexos.atual = [anexo()]
    await abrirPdiDe(/Ana Souza/, 'ana')
    await screen.findByAltText('disc-ana.png', {}, ESPERA)
    expect(screen.queryByRole('button', { name: /Remover/ })).not.toBeInTheDocument()
  })
})
