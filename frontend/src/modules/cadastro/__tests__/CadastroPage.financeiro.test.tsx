import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'

/**
 * A TELA DE CADASTRO NA VISÃO DO FINANCEIRO (0132).
 *
 * O Financeiro passou a enxergar o Cadastro INTEIRO, como o C-Level: todas as
 * abas menos "Novo cadastro", a ficha completa, a foto e os anexos. O que
 * continua só do RH é ESCREVER — editar, desligar, gerar senha.
 *
 * Três coisas sendo fixadas aqui.
 *
 * 1. POR ONDE o dado entra. A visão deixa de ter caminho próprio: lê as mesmas
 *    tabelas que o C-Level lê, pelas policies que a 0132 abriu. As duas RPCs
 *    recortadas da 0053 continuam existindo para o módulo Financeiro, mas o
 *    Cadastro não as chama mais — se alguém reintroduzir o atalho, a ficha
 *    volta a vir pela metade e isto fica vermelho.
 *
 * 2. O QUE a ficha mostra: os blocos todos, inclusive saúde e endereço, e os
 *    campos de organização interna (papel, função, gestor).
 *
 * 3. O que continua FORA: as ações de escrita e o relatório comportamental,
 *    que é resultado de teste e não dado cadastral.
 */

const { visao, consultado, apiFetch } = vi.hoisted(() => ({
  visao: { atual: 'financeiro' as string },
  consultado: [] as string[],
  apiFetch: vi.fn(),
}))

const PERFIS = [
  {
    id: 'p1', nome: 'Bruno Silva', papel: 'colaborador', funcao_especifica: null,
    setor: 'Comercial', cargo: 'Analista', gestor_id: 'p2', data_contrato: '2024-01-10',
  },
  {
    id: 'p2', nome: 'Carla Dias', papel: 'lider', funcao_especifica: null,
    setor: 'Comercial', cargo: 'Coordenadora', gestor_id: null, data_contrato: '2023-06-01',
  },
]

const FICHAS_COMPLETAS = [
  {
    user_id: 'p1',
    email_pessoal: 'bruno@exemplo.com',
    nascimento: '1990-05-02',
    genero: 'Masculino',
    rg: '12.345.678-9',
    cpf: '12345678900',
    cnpj: null,
    valor_mensal: 5000,
    tipo_contrato: 'pj',
    banco: 'Itau',
    agencia: '0001',
    conta: '12345-6',
    pix: 'bruno@exemplo.com',
    pix_tipo: 'email',
    celular: '11987654321',
    endereco: 'Rua das Flores, 10',
    cidade: 'São Paulo',
    medicacao: 'Losartana',
  },
]

function resultado(dados: unknown[]) {
  const passo: Record<string, unknown> = {
    select: () => passo,
    eq: () => passo,
    order: () => passo,
    maybeSingle: () => Promise.resolve({ data: null, error: null }),
    then: (ok: (r: { data: unknown[]; error: null }) => unknown) =>
      Promise.resolve({ data: dados, error: null }).then(ok),
  }
  return passo
}

vi.mock('../../../shared/services/supabaseClient', () => ({
  supabase: {
    from: (tabela: string) => {
      consultado.push(tabela)
      if (tabela === 'profiles') return resultado(PERFIS)
      if (tabela === 'fichas') return resultado(FICHAS_COMPLETAS)
      return resultado([])
    },
    rpc: (nome: string) => {
      consultado.push(`rpc:${nome}`)
      return resultado([])
    },
  },
}))

vi.mock('../../../shared/services/api', () => ({ apiFetch }))

vi.mock('../../auth/useAuth', () => ({
  useAuth: () => ({
    role: visao.atual,
    realRole: visao.atual === 'financeiro' ? 'colaborador' : visao.atual,
    funcao: visao.atual === 'financeiro' ? 'financeiro' : null,
    session: { user: { id: 'u1', email: 'ana@brleducacao.com.br' } },
  }),
}))

const { default: CadastroPage } = await import('../pages/CadastroPage')

async function abrirFicha() {
  render(<CadastroPage />)
  const linha = await screen.findByText('Bruno Silva')
  fireEvent.click(linha)
  await waitFor(() => expect(screen.getByText('Dados bancários')).toBeInTheDocument())
}

/** O diálogo da ficha — a página monta mais de um `role="dialog"`. */
function ficha() {
  const dialogo = screen
    .getAllByRole('dialog')
    .find((d) => within(d).queryByText('Dados bancários') != null)
  if (dialogo == null) throw new Error('a ficha não está aberta')
  return within(dialogo)
}

describe('Cadastro na visão do financeiro', () => {
  beforeEach(() => {
    visao.atual = 'financeiro'
    consultado.length = 0
    apiFetch.mockReset()
    apiFetch.mockImplementation((rota: string) => {
      if (rota.endsWith('/foto')) return Promise.resolve({ url: 'https://exemplo/foto.jpg' })
      if (rota.endsWith('/arquivos')) return Promise.resolve({ arquivos: [] })
      return Promise.resolve({})
    })
  })

  it('lê as mesmas tabelas que o C-Level, e não mais as RPCs recortadas', async () => {
    render(<CadastroPage />)
    await screen.findByText('Bruno Silva')
    for (const tabela of ['profiles', 'fichas', 'desligamentos', 'minimo_garantido', 'ausencias']) {
      expect(consultado).toContain(tabela)
    }
    expect(consultado).not.toContain('rpc:prestadores_do_financeiro')
    expect(consultado).not.toContain('rpc:fichas_do_financeiro')
  })

  it('vê todas as abas, menos a de cadastro novo', async () => {
    render(<CadastroPage />)
    await screen.findByText('Bruno Silva')
    for (const aba of ['Prestadores cadastrados', 'Desligados', 'Turnover', 'Mínimo garantido', 'Offboarding']) {
      expect(screen.getByRole('button', { name: aba })).toBeInTheDocument()
    }
    expect(screen.queryByRole('button', { name: 'Novo cadastro' })).not.toBeInTheDocument()
  })

  it('a ficha vem inteira: identificação, saúde, endereço e contato', async () => {
    await abrirFicha()
    for (const bloco of ['Identificação', 'Dados bancários', 'Contato', 'Endereço', 'Família', 'Saúde']) {
      expect(screen.getByText(bloco)).toBeInTheDocument()
    }
    // Um valor de cada lado da antiga fronteira, para provar que não é só o
    // cabeçalho que veio.
    expect(screen.getByText('Itau')).toBeInTheDocument()
    expect(screen.getByText('Losartana')).toBeInTheDocument()
    expect(screen.getByText('Rua das Flores, 10')).toBeInTheDocument()
  })

  it('mostra papel, função e gestor — a organização interna deixou de ser segredo', async () => {
    await abrirFicha()
    expect(screen.getByText('Papel no portal')).toBeInTheDocument()
    expect(screen.getByText('Função específica')).toBeInTheDocument()
    expect(screen.getByText('Gestor')).toBeInTheDocument()
    // A gestora aparece na lista, atrás do modal, E como valor do campo.
    expect(ficha().getByText('Carla Dias')).toBeInTheDocument()
  })

  it('pede a foto e os anexos pela API, como o C-Level', async () => {
    await abrirFicha()
    await waitFor(() => {
      const rotas = apiFetch.mock.calls.map((c) => String(c[0]))
      expect(rotas).toContain('/api/cadastro/prestadores/p1/foto')
      expect(rotas).toContain('/api/cadastro/prestadores/p1/arquivos')
    })
  })

  it('não oferece editar, desligar, gerar senha nem acordar mínimo', async () => {
    await abrirFicha()
    // Dentro do DIÁLOGO: a aba "Mínimo garantido" existe agora atrás dele, e é
    // de leitura; o que não pode aparecer é o BOTÃO de acordar, na ficha.
    for (const acao of [/^Editar$/, /Desligar/, /Gerar nova senha/, /Mínimo garantido/]) {
      expect(ficha().queryByRole('button', { name: acao })).not.toBeInTheDocument()
    }
  })

  it('o relatório comportamental fica de fora — é resultado de teste, não cadastro', async () => {
    await abrirFicha()
    expect(screen.queryByText('Relatório comportamental')).not.toBeInTheDocument()
  })
})
