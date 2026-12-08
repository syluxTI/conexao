import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'

/**
 * O BOTÃO "ABRIR PDF DO SÓLIDES" NA TELA DO LÍDER.
 *
 * `pdfDoSolides.test.ts` já fixa a REGRA (`podeAbrirRelatorioSolides`), e o
 * servidor a revalida em `arquivoSolidesSignedUrl`. O que não tinha teste era a
 * FIAÇÃO — se a página entrega à regra o `gestor_id` certo. É onde a regra pode
 * estar impecável e o botão sumir mesmo assim, porque a tela pergunta errado:
 *
 *   const gestorDoDono = alvos.find((a) => a.id === donoId)?.gestor_id ?? null
 *
 * Esse `alvos` vem de uma consulta do navegador. Se ele não trouxer `gestor_id`,
 * ou se o dono escolhido não estiver nele, a regra recebe `null` e devolve falso
 * para um líder que TEM acesso — e ninguém percebe, porque a função continua
 * verde nos testes dela.
 *
 * O outro caso coberto é o do laudo SEM PDF guardado: diagnóstico importado
 * antes da 0046 tem os dados e não tem arquivo. Aí o botão some para todo mundo,
 * RH inclusive, e isso é correto — não há o que abrir.
 */

const { dados, apiFetch } = vi.hoisted(() => ({
  apiFetch: vi.fn(),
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

const LAUDO = {
  user_id: 'ana',
  perfil: 'Executor',
  fator_executor: 70,
  fator_comunicador: 20,
  fator_planejador: 40,
  fator_analista: 30,
  talento: 'Execução',
  aderentes: 'Comercial',
  atualizado_em: '2026-05-10',
  arquivo_path: 'ana/laudo.pdf',
}

/**
 * Abre a aba PDI e escolhe o colaborador no seletor da liderança.
 *
 * O caminho é a OPÇÃO, e não o rótulo: o `<Field label="Colaborador">` do
 * seletor não tem `htmlFor`, então `getByLabelText` não o alcança.
 */
async function abrirPdiDe(nome: RegExp, valor: string) {
  render(<FeedbackPdiPage />)
  fireEvent.click(screen.getByRole('button', { name: 'PDI' }))
  const opcao = await screen.findByRole('option', { name: nome })
  fireEvent.change(opcao.closest('select') as HTMLSelectElement, { target: { value: valor } })
}

beforeEach(() => {
  apiFetch.mockReset()
  apiFetch.mockResolvedValue({ ciclo: null, consolidado: null, lideres: [], respondentes: [] })
  dados.papel = 'lider'
  dados.profiles = [
    { id: 'bia', nome: 'Bia Lima', setor: 'Marketing', papel: 'lider', gestor_id: null },
    // Liderada DIRETA da Bia: é dela que a Bia abre o laudo.
    { id: 'ana', nome: 'Ana Souza', setor: 'Marketing', papel: 'colaborador', gestor_id: 'bia' },
  ]
  dados.solides_perfil = [LAUDO]
  dados.solides_competencias = []
  dados.pdi_planos = [
    {
      id: 'p1',
      user_id: 'ana',
      autor_id: 'bia',
      ciclo: '2026.1',
      data_inicio: '2026-03-01',
      etapa: 'execucao',
      cargo: 'Analista',
      perfil: 'Executor',
      status: 'ativo',
      comentario_colaborador: null,
      aval_entregas: null,
      aval_desenvolvimento: null,
      aval_recomendacao: null,
      created_at: '2026-03-01T12:00:00Z',
      updated_at: '2026-08-18T12:00:00Z',
    },
  ]
  dados.pdi_metas = []
  dados.pdi_checkins = []
})

describe('o líder e o PDF do laudo', () => {
  it('vê o botão no PDI de quem ele lidera direto', async () => {
    await abrirPdiDe(/Ana Souza/, 'ana')
    expect(
      await screen.findByRole('button', { name: 'Abrir PDF do Sólides' }),
    ).toBeInTheDocument()
  })

  it('pede a URL assinada ao servidor em vez de linkar o Storage direto', async () => {
    // O bucket é privado: link direto daria 400, e é o servidor que reconfere o
    // `gestor_id` contra `profiles` antes de assinar.
    vi.stubGlobal('open', vi.fn())
    await abrirPdiDe(/Ana Souza/, 'ana')
    fireEvent.click(await screen.findByRole('button', { name: 'Abrir PDF do Sólides' }))
    await waitFor(() =>
      expect(apiFetch).toHaveBeenCalledWith('/api/testes/solides/ana/arquivo'),
    )
    vi.unstubAllGlobals()
  })

  it('não vê o botão de SUBSTITUIR — subir laudo continua só do RH', async () => {
    await abrirPdiDe(/Ana Souza/, 'ana')
    await screen.findByRole('button', { name: 'Abrir PDF do Sólides' })
    expect(screen.queryByRole('button', { name: /Substituir relatório/ })).not.toBeInTheDocument()
  })

  it('não vê botão nenhum quando o diagnóstico não guardou o PDF', async () => {
    // Laudo importado antes da 0046: os dados existem, o arquivo não. Some para
    // todo mundo, e está certo — não há o que abrir.
    dados.solides_perfil = [{ ...LAUDO, arquivo_path: null }]
    await abrirPdiDe(/Ana Souza/, 'ana')
    await screen.findByText('Executor')
    expect(screen.queryByRole('button', { name: 'Abrir PDF do Sólides' })).not.toBeInTheDocument()
  })
})

describe('o limite do acesso', () => {
  it('o colaborador vê o botão no próprio PDI', async () => {
    dados.papel = 'colaborador'
    dados.profiles = [
      { id: 'bia', nome: 'Bia Lima', setor: 'Marketing', papel: 'colaborador', gestor_id: 'x' },
    ]
    dados.solides_perfil = [{ ...LAUDO, user_id: 'bia' }]
    dados.pdi_planos = [{ ...dados.pdi_planos[0], user_id: 'bia' }]

    render(<FeedbackPdiPage />)
    fireEvent.click(screen.getByRole('button', { name: 'PDI' }))
    expect(
      await screen.findByRole('button', { name: 'Abrir PDF do Sólides' }),
    ).toBeInTheDocument()
  })
})
