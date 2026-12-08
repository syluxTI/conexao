import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'

/**
 * A CONTA DE ADMINISTRAÇÃO NÃO APARECE NO CADASTRO.
 *
 * Não existe "excluir prestador" neste portal, mas existem três ações do RH que
 * trancam alguém para fora, e duas são irreversíveis para a própria vítima:
 * desligar (bane no Auth e tira o papel no mesmo instante — e reverter exige o
 * papel que acabou de sumir), rebaixar o papel de 'rh' para 'colaborador', e
 * redefinir a senha.
 *
 * ⚠️ A barreira de VERDADE é o `recusarSeProtegida` do backend, nas duas
 * cópias: a tela só deixa de oferecer o caminho. Estes testes prendem a
 * omissão, não a proteção.
 */

const { visao, apiFetch, dados } = vi.hoisted(() => ({
  visao: { atual: 'rh' as string },
  apiFetch: vi.fn(),
  /** `semColuna`: o banco ainda não recebeu a 0074. */
  dados: { semColuna: false },
}))

const PERFIS = [
  {
    id: 'p1', nome: 'Ana Souza', papel: 'colaborador', funcao_especifica: null,
    setor: 'Comercial', cargo: 'Analista', gestor_id: null, data_contrato: '2025-02-10',
    protegido: false,
  },
  {
    id: 'p2', nome: 'Bruno Alves', papel: 'colaborador', funcao_especifica: null,
    setor: 'Comercial', cargo: 'Consultor', gestor_id: null, data_contrato: '2024-06-01',
    protegido: false,
  },
  {
    id: 'adm', nome: 'Khaled Ahmed', papel: 'rh', funcao_especifica: null,
    setor: 'Tecnologia', cargo: 'TI', gestor_id: null, data_contrato: '2024-01-05',
    protegido: true,
  },
]

/*
 * A conta protegida fica ATIVA de propósito. Na primeira versão eu a pus como
 * desligada, e os testes passaram sem o filtro existir: ela já sumia da lista
 * de ativos por ter linha em `desligamentos`. O desligado aqui é OUTRA pessoa,
 * só para as abas Desligados e Distrato não ficarem vazias por acidente.
 */
const DESLIGAMENTOS = [
  { user_id: 'p2', motivo: 'a_pedido_prestador', data: '2026-08-15', obs: null,
    decidido_por: null, created_at: '2026-08-15T12:00:00Z' },
]

/**
 * O stub RESPEITA a lista de colunas do `.select()`.
 *
 * Sem isso ele devolvia o objeto inteiro sempre, e o teste ficava cego para o
 * erro mais provável: alguém tirar `protegido` do `select` e o filtro virar
 * inerte — `undefined !== true` deixa todo mundo passar. Provei a cegueira
 * quebrando a regra de propósito, e os sete testes continuaram verdes.
 */
function consulta(alvo: string) {
  let colunas: string[] | null = null
  let filtrouProtegido = false
  const passo: Record<string, unknown> = {
    select: (cols?: string) => {
      colunas = typeof cols === 'string' && cols !== '*'
        ? cols.split(',').map((x) => x.trim())
        : null
      return passo
    },
    eq: (coluna?: string) => {
      if (coluna === 'protegido') filtrouProtegido = true
      return passo
    },
    order: () => passo,
    maybeSingle: () => Promise.resolve({ data: null, error: null }),
    then: (ok: (r: { data: unknown[] | null; error: unknown }) => unknown) => {
      /*
       * O BANCO SEM A COLUNA. A Netlify publica a tela e o workflow do Supabase
       * publica a migration — são deploys independentes, e o segundo pode
       * falhar ou atrasar. Nessa janela o PostgREST recusa qualquer consulta
       * que cite `protegido`, com erro e `data` nulo.
       */
      if (dados.semColuna && (filtrouProtegido || (colunas ?? []).includes('protegido'))) {
        return Promise.resolve({
          data: null,
          error: { message: 'column profiles.protegido does not exist', code: '42703' },
        }).then(ok)
      }
      const bruto =
        alvo === 'profiles'
          ? // O `.eq('protegido', true)` é a consulta À PARTE das contas
            // protegidas: ela devolve só elas, e não a lista inteira.
            filtrouProtegido
            ? PERFIS.filter((p) => p.protegido === true)
            : PERFIS
          : alvo === 'desligamentos' ? DESLIGAMENTOS
            : []
      const data =
        colunas == null
          ? bruto
          : bruto.map((linha) =>
              Object.fromEntries(
                Object.entries(linha).filter(([k]) => (colunas as string[]).includes(k)),
              ),
            )
      return Promise.resolve({ data, error: null }).then(ok)
    },
  }
  return passo
}

vi.mock('../../../shared/services/supabaseClient', () => ({
  supabase: { from: (t: string) => consulta(t), rpc: (f: string) => consulta(f) },
}))
vi.mock('../../../shared/services/api', () => ({ apiFetch }))
vi.mock('../../auth/useAuth', () => ({
  useAuth: () => ({
    role: visao.atual, realRole: visao.atual, funcao: null,
    session: { user: { id: 'adm', email: 'conta.ti@exemplo.test' } },
  }),
}))

const { default: CadastroPage } = await import('../pages/CadastroPage')

describe('a conta de administração some das listas do Cadastro', () => {
  beforeEach(() => {
    visao.atual = 'rh'
    dados.semColuna = false
    apiFetch.mockReset()
  })

  for (const aba of ['Prestadores cadastrados', 'Desligados', 'NDA', 'Contrato', 'Distrato']) {
    it(`não aparece na aba ${aba}`, async () => {
      render(<CadastroPage />)
      fireEvent.click(await screen.findByRole('button', { name: aba }))
      // Alguém NÃO protegido continua na lista — ela não ficou vazia por
      // acidente, que faria o teste passar sem o filtro existir.
      const esperado = aba === 'Desligados' || aba === 'Distrato' ? 'Bruno Alves' : 'Ana Souza'
      expect(await screen.findByText(esperado)).toBeInTheDocument()
      expect(screen.queryByText('Khaled Ahmed')).not.toBeInTheDocument()
    })
  }

  it('não entra na contagem de ativos do cabeçalho', async () => {
    render(<CadastroPage />)
    fireEvent.click(await screen.findByRole('button', { name: 'Prestadores cadastrados' }))
    // Três perfis vêm do banco: um desligado, um protegido, um ativo.
    expect(await screen.findByText('1 ativos')).toBeInTheDocument()
  })

  /*
   * O INCIDENTE. A tela pedia `protegido` no mesmo `select` da lista. Quando a
   * migration não subiu junto — a Netlify publica a tela sozinha, o workflow do
   * Supabase publica a migration —, o PostgREST recusou a consulta INTEIRA:
   * nenhum ativo, nenhum desligado, tela vazia sem explicação.
   *
   * O `financeiro/lib.ts` já dizia isto em prosa: "mostrar R$ 0,00 por alguns
   * minutos é degradação; tela branca é queda."
   */
  it('sem a coluna no banco, a lista continua aparecendo', async () => {
    dados.semColuna = true
    render(<CadastroPage />)
    fireEvent.click(await screen.findByRole('button', { name: 'Prestadores cadastrados' }))
    expect(await screen.findByText('Ana Souza')).toBeInTheDocument()
  })

  it('sem a coluna, ninguém é tratado como protegido — degrada, não some', async () => {
    // A proteção volta sozinha quando a migration entra. Some a proteção por
    // alguns minutos, e não a lista de prestadores da empresa.
    dados.semColuna = true
    render(<CadastroPage />)
    fireEvent.click(await screen.findByRole('button', { name: 'Prestadores cadastrados' }))
    expect(await screen.findByText('Khaled Ahmed')).toBeInTheDocument()
  })

  it('nem aparece como gestor possível na ficha', async () => {
    // O seletor de gestor oferece quem tem papel rh/lider/cfo — a conta
    // protegida é `rh` e entraria por aí.
    render(<CadastroPage />)
    fireEvent.click(await screen.findByRole('button', { name: 'Prestadores cadastrados' }))
    fireEvent.click(await screen.findByText('Ana Souza'))
    expect(await screen.findByText(/Identificação/)).toBeInTheDocument()
    expect(screen.queryByText('Khaled Ahmed')).not.toBeInTheDocument()
  })
})
