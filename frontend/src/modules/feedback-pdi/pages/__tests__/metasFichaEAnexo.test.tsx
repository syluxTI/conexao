import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { Meta } from '../../lib'

/**
 * A FICHA DA META, O ANEXO E QUEM DÁ BAIXA.
 *
 * Três coisas que o cartão não dizia:
 *
 *   ABERTURA E AUTORIA já estavam no banco desde a 0005 (`created_at`,
 *   `autor_id`) e simplesmente não eram exibidas. Quem deu baixa não estava em
 *   lugar nenhum: `concluida_em` guarda a data da entrega, e só para
 *   cumprida/atrasada — fechar como inconclusa não deixava vestígio.
 *
 *   OS NOMES não saem de `profiles`. A policy devolve ao colaborador uma linha,
 *   a dele: o líder que abriu a meta e o RH que a fechou não estão lá, e os
 *   dois sairiam como "—" justamente para o dono da meta. Quem os entrega é a
 *   RPC `metas_pessoas_citadas` (0086), e é por isso que o perfil do autor está
 *   FORA de `linhas.profiles` nestes testes: é o caso real.
 *
 *   QUEM DÁ BAIXA passou a ser o papel — líder, RH ou C-Level, em qualquer meta
 *   e independente de quem criou. A régua antiga era o gestor direto do dono, e
 *   dependia de `profiles.gestor_id`, que está em branco em boa parte do
 *   quadro: o líder não via botão de desfecho nem nas metas do próprio time.
 */

const { apiFetch, linhas, visao } = vi.hoisted(() => ({
  apiFetch: vi.fn(),
  linhas: {
    metas: [] as unknown[],
    profiles: [] as unknown[],
    citadas: [] as unknown[],
  },
  visao: { papel: 'rh' as string, id: 'u-rh' },
}))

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
    rpc: (fn: string) => consulta(fn === 'metas_pessoas_citadas' ? linhas.citadas : []),
  },
}))

vi.mock('../../../../shared/services/api', () => ({ apiFetch }))

vi.mock('../../../auth/useAuth', () => ({
  useAuth: () => ({
    role: visao.papel,
    realRole: visao.papel,
    session: { user: { id: visao.id } },
  }),
}))

import FeedbackPdiPage from '../FeedbackPdiPage'

const DEPOIS = '2099-12-31'

function meta(over: Partial<Meta> = {}): Meta {
  return {
    id: 'm1',
    user_id: 'u1',
    setor: null,
    autor_id: 'u-lider',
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
    created_at: '2026-01-01T09:00:00Z',
    ...over,
  }
}

/**
 * Abre a aba Metas e, na tabela, a linha da meta — a ficha mora no detalhe que
 * a linha expande.
 *
 * Os cinco blocos de desfecho viraram uma tabela só: a meta cumprida e a em
 * andamento estão na mesma lista, e nenhum teste precisa mais abrir o bloco do
 * desfecho antes de achar a meta.
 */
async function abrirCartao() {
  render(<FeedbackPdiPage />)
  fireEvent.click(screen.getByRole('button', { name: 'Metas' }))
  fireEvent.click(await screen.findByRole('button', { name: /Bater a meta do trimestre/ }))
}

beforeEach(() => {
  visao.papel = 'rh'
  visao.id = 'u-rh'
  apiFetch.mockReset()
  apiFetch.mockResolvedValue({ ciclo: null, consolidado: null, lideres: [], respondentes: [] })
  linhas.metas = [meta()]
  // O DONO está em profiles; o autor e quem deu baixa, não. É o que a policy faz.
  linhas.profiles = [
    { id: 'u1', nome: 'Ana Souza', setor: 'Vendas', papel: 'colaborador', gestor_id: 'u-lider' },
  ]
  linhas.citadas = [
    { id: 'u-lider', nome: 'Bruno Lima' },
    { id: 'u-rh', nome: 'Carla Dias' },
  ]
})

describe('a ficha da meta', () => {
  it('mostra a data de abertura, com hora', async () => {
    await abrirCartao()
    expect(screen.getByText(/Aberta em:/)).toHaveTextContent(/\d{2}\/\d{2}\/2026 às \d{2}:\d{2}/)
  })

  it('mostra quem abriu, pelo nome que só a RPC conhece', async () => {
    await abrirCartao()
    expect(screen.getByText(/Aberta por:/)).toHaveTextContent('Bruno Lima')
  })

  it('mostra há quantos dias a meta está aberta', async () => {
    /*
     * A meta nasce dez dias atrás, ao MEIO-DIA local, em vez de o teste
     * congelar o relógio: `vi.useFakeTimers()` também para o relógio do
     * `waitFor` da Testing Library, e todo `findBy*` desta suíte passa a
     * estourar por timeout — inclusive nos testes seguintes.
     */
    const dezDiasAtras = new Date()
    dezDiasAtras.setDate(dezDiasAtras.getDate() - 10)
    dezDiasAtras.setHours(12, 0, 0, 0)
    linhas.metas = [meta({ created_at: dezDiasAtras.toISOString() })]

    await abrirCartao()
    expect(screen.getByText('10 dias em aberto')).toBeInTheDocument()
  })

  it('mostra quem deu baixa e quando, na meta fechada', async () => {
    linhas.metas = [
      meta({ status: 'cumprida', concluida_em: '2026-01-05', baixa_por: 'u-rh', baixa_em: '2026-01-05T14:30:00Z' }),
    ]
    await abrirCartao()
    expect(screen.getByText(/Baixa por:/)).toHaveTextContent('Carla Dias')
  })

  it('a meta fechada antes da 0086 diz "—" em vez de inventar quem fechou', async () => {
    // `baixa_por` NULL é dado que nunca existiu. Cair no `autor_id` aqui
    // atribuiria a alguém uma decisão que ninguém registrou.
    linhas.metas = [meta({ status: 'cumprida', concluida_em: '2026-01-05', baixa_em: '2026-01-05T14:30:00Z' })]
    await abrirCartao()
    expect(screen.getByText(/Baixa por:/)).toHaveTextContent('—')
  })

  it('a meta em andamento não mostra linha de baixa', async () => {
    await abrirCartao()
    expect(screen.queryByText(/Baixa por:/)).toBeNull()
  })
})

describe('quem pode dar baixa', () => {
  it('o líder fecha a meta de quem ele NÃO lidera — a régua é o papel', async () => {
    // O caso que não funcionava: `gestor_id` da Ana aponta para `u-lider`, e
    // este líder é outro. Antes, nenhum botão de desfecho aparecia para ele.
    visao.papel = 'lider'
    visao.id = 'u-outro-lider'
    await abrirCartao()
    expect(screen.getByRole('button', { name: /Registrar desfecho/ })).toBeInTheDocument()
  })

  it('o colaborador vê a meta dele e não pode dar baixa nela', async () => {
    visao.papel = 'colaborador'
    visao.id = 'u1'
    await abrirCartao()
    expect(screen.queryByRole('button', { name: /Registrar desfecho/ })).toBeNull()
  })
})

describe('o anexo da meta', () => {
  it('oferece o arquivo pelo nome com que foi enviado', async () => {
    linhas.metas = [meta({ anexo_path: 'u1/abc-evidencia.pdf', anexo_nome: 'evidência.pdf' })]
    await abrirCartao()
    expect(screen.getByRole('button', { name: /evidência\.pdf/ })).toBeInTheDocument()
  })

  it('o download passa pelo backend, e não por link direto do Storage', async () => {
    // O bucket é privado e sem policy: o que existe é uma signed URL de 5
    // minutos emitida depois de conferir quem está pedindo.
    linhas.metas = [meta({ anexo_path: 'u1/abc-evidencia.pdf', anexo_nome: 'evidência.pdf' })]
    const abrir = vi.spyOn(window, 'open').mockReturnValue(null)
    apiFetch.mockResolvedValue({ url: 'https://signed.example/arquivo' })
    try {
      await abrirCartao()
      fireEvent.click(screen.getByRole('button', { name: /evidência\.pdf/ }))
      await waitFor(() =>
        expect(apiFetch).toHaveBeenCalledWith('/api/feedback-pdi/metas/m1/anexo'),
      )
      expect(abrir).toHaveBeenCalledWith('https://signed.example/arquivo', '_blank', expect.any(String))
    } finally {
      abrir.mockRestore()
    }
  })

  it('quem cuida do conteúdo da meta pode anexar depois', async () => {
    await abrirCartao()
    expect(screen.getByText('Anexar arquivo')).toBeInTheDocument()
  })

  it('quem não cuida do conteúdo não vê controle de anexo numa meta sem arquivo', async () => {
    // O colaborador dono lê a meta, mas não mexe no combinado — e sem arquivo
    // não há nem o que baixar: o bloco inteiro some, em vez de virar um botão
    // que responde 403.
    visao.papel = 'colaborador'
    visao.id = 'u1'
    await abrirCartao()
    expect(screen.queryByText(/Anexar arquivo|Sem arquivo anexado/)).toBeNull()
  })
})

describe('criar meta com anexo', () => {
  /**
   * Escolhe o dono no seletor da 0105.
   *
   * Não é mais um `<select>` — é um `listbox` próprio, porque a lista troca de
   * conteúdo com os botões "Meta individual"/"Meta setor". O gatilho é achado
   * pelo rótulo do campo: `<button>` é elemento rotulável, então o `<label for>`
   * do `Field` é o nome acessível dele.
   */
  async function escolherDono(nome: RegExp) {
    fireEvent.click(await screen.findByRole('button', { name: /Funcionário vinculado/ }))
    fireEvent.click(screen.getByRole('option', { name: nome }))
  }

  it('cria a meta e sobe o arquivo em seguida, na rota do anexo', async () => {
    apiFetch.mockImplementation((rota: string) => {
      if (rota === '/api/feedback-pdi/metas') return Promise.resolve({ meta: meta({ id: 'm9' }) })
      return Promise.resolve({ ciclo: null, consolidado: null, lideres: [], respondentes: [] })
    })
    render(<FeedbackPdiPage />)
    fireEvent.click(screen.getByRole('button', { name: 'Metas' }))

    await escolherDono(/Ana Souza/)
    fireEvent.change(screen.getByLabelText(/Descrição da meta/), {
      target: { value: 'Fechar trinta contratos' },
    })
    const arquivo = new File(['conteudo'], 'evidencia.pdf', { type: 'application/pdf' })
    fireEvent.change(screen.getByLabelText(/PDF, DOCX/), { target: { files: [arquivo] } })
    fireEvent.click(screen.getByRole('button', { name: /Criar meta/ }))

    await waitFor(() =>
      expect(apiFetch).toHaveBeenCalledWith(
        '/api/feedback-pdi/metas/m9/anexo',
        expect.objectContaining({ method: 'POST' }),
      ),
    )
    const [, opcoes] = apiFetch.mock.calls.find(
      ([rota]) => rota === '/api/feedback-pdi/metas/m9/anexo',
    ) as [string, { body: FormData }]
    // FormData, e não JSON: o `apiFetch` só deixa o navegador montar o
    // boundary do multipart quando o corpo é FormData.
    expect(opcoes.body).toBeInstanceOf(FormData)
    expect((opcoes.body.get('anexo') as File).name).toBe('evidencia.pdf')
  })

  it('meta sem anexo não chama a rota do anexo', async () => {
    apiFetch.mockImplementation((rota: string) => {
      if (rota === '/api/feedback-pdi/metas') return Promise.resolve({ meta: meta({ id: 'm9' }) })
      return Promise.resolve({ ciclo: null, consolidado: null, lideres: [], respondentes: [] })
    })
    render(<FeedbackPdiPage />)
    fireEvent.click(screen.getByRole('button', { name: 'Metas' }))
    await escolherDono(/Ana Souza/)
    fireEvent.change(screen.getByLabelText(/Descrição da meta/), {
      target: { value: 'Fechar trinta contratos' },
    })
    fireEvent.click(screen.getByRole('button', { name: /Criar meta/ }))

    await waitFor(() =>
      expect(apiFetch).toHaveBeenCalledWith('/api/feedback-pdi/metas', expect.anything()),
    )
    expect(
      apiFetch.mock.calls.some(([rota]) => String(rota).endsWith('/anexo')),
    ).toBe(false)
  })
})
