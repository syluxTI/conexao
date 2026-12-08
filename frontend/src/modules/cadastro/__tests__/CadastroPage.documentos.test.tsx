import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'

/**
 * AS ABAS NDA E CONTRATO, GERANDO DE VERDADE.
 *
 * Até aqui os dois botões eram `<Button disabled>Gerar .docx · em breve</Button>`.
 *
 * O que estes testes prendem é a COSTURA — quem vê o botão, o que ele chama e
 * quando se recusa a chamar. O conteúdo do arquivo é assunto de
 * `documentos.test.ts`, e o pacote .docx é assunto de `shared/lib/docx.test.ts`;
 * nenhum dos dois precisa montar a página.
 */

const { visao, apiFetch, gerar } = vi.hoisted(() => ({
  visao: { atual: 'rh' as string },
  apiFetch: vi.fn(),
  gerar: vi.fn(),
}))

const PERFIS = [
  {
    id: 'p1', nome: 'Ana Souza', papel: 'colaborador', funcao_especifica: null,
    setor: 'Comercial', cargo: 'Coordenador de Audiovisual', gestor_id: null,
    data_contrato: '2018-11-28',
  },
  {
    id: 'p2', nome: 'Bruno Alves', papel: 'colaborador', funcao_especifica: null,
    setor: 'Comercial', cargo: 'Analista', gestor_id: null, data_contrato: '2024-01-10',
  },
  /* Cadastro pela metade: existe em `profiles` e não tem ficha. Acontece. */
  {
    id: 'p3', nome: 'Carla Dias', papel: 'colaborador', funcao_especifica: null,
    setor: 'Comercial', cargo: 'Consultora', gestor_id: null, data_contrato: '2025-06-01',
  },
]

/* A ficha da Ana está completa; a do Bruno não existe — cadastro pela metade. */
const FICHAS = [
  {
    user_id: 'p1', cpf: '01234567890', cnpj: null, celular: '11987654321',
    pix: 'ana@exemplo.com', endereco: 'Quadra 3 Lote 39', cidade: 'Brasília',
    estado: 'DF', cep: '72865015', nascimento: '1990-05-02', valor_mensal: 4500,
  },
  {
    user_id: 'p2', cpf: '98765432100', cnpj: null, celular: '11912345678',
    pix: 'bruno@exemplo.com', endereco: 'Rua 7, 100', cidade: 'Goiânia',
    estado: 'GO', cep: '74000000', nascimento: '1988-03-11', valor_mensal: 3000,
  },
]

const JDS = [{ cargo: 'Coordenador de Audiovisual', dia_a_dia: ['Gravar as aulas'] }]

/* O Bruno saiu: é dele que o distrato trata. */
const DESLIGAMENTOS = [
  { user_id: 'p2', motivo: 'a_pedido_prestador', data: '2026-08-15', obs: null,
    decidido_por: null, created_at: '2026-08-15T12:00:00Z' },
]

function consulta(alvo: string) {
  const passo: Record<string, unknown> = {
    select: () => passo,
    eq: () => passo,
    order: () => passo,
    maybeSingle: () => Promise.resolve({ data: null, error: null }),
    then: (ok: (r: { data: unknown[]; error: null }) => unknown) => {
      const data =
        alvo === 'profiles' ? PERFIS
          : alvo === 'fichas' ? FICHAS
            : alvo === 'job_descriptions' ? JDS
              : alvo === 'desligamentos' ? DESLIGAMENTOS
                : []
      return Promise.resolve({ data, error: null }).then(ok)
    },
  }
  return passo
}

vi.mock('../../../shared/services/supabaseClient', () => ({
  supabase: { from: (t: string) => consulta(t), rpc: (f: string) => consulta(f) },
}))
vi.mock('../../../shared/services/api', () => ({ apiFetch }))
vi.mock('../gerarDocumento', () => ({ gerarDocumento: gerar }))
vi.mock('../../auth/useAuth', () => ({
  useAuth: () => ({
    role: visao.atual,
    realRole: visao.atual === 'financeiro' ? 'colaborador' : visao.atual,
    funcao: visao.atual === 'financeiro' ? 'financeiro' : null,
    session: { user: { id: 'ueu', email: 'rh@brleducacao.com.br' } },
  }),
}))

const { default: CadastroPage } = await import('../pages/CadastroPage')

async function abrirAba(nome: 'NDA' | 'Contrato') {
  render(<CadastroPage />)
  fireEvent.click(await screen.findByRole('button', { name: nome }))
  return (await screen.findByText('Ana Souza')).closest('tr') as HTMLElement
}

const botaoDa = (linha: HTMLElement) => within(linha).queryByRole('button', { name: /Baixar/i })

function escolherFormato(linha: HTMLElement, formato: RegExp) {
  fireEvent.click(botaoDa(linha) as HTMLElement)
  fireEvent.click(screen.getByRole('menuitem', { name: formato }))
}

describe('gerar o documento', () => {
  beforeEach(() => {
    visao.atual = 'rh'
    apiFetch.mockReset()
    gerar.mockReset()
    gerar.mockResolvedValue(undefined)
  })

  it('o botão do NDA deixou de ser "em breve"', async () => {
    const linha = await abrirAba('NDA')
    const botao = botaoDa(linha)
    expect(botao).toBeInTheDocument()
    expect(botao).not.toBeDisabled()
    expect(screen.queryByText(/em breve/i)).not.toBeInTheDocument()
  })

  it('clicar em baixar abre o balão com os dois formatos, e ainda não gera nada', async () => {
    const linha = await abrirAba('Contrato')
    expect(screen.queryByRole('menu')).toBeNull()
    fireEvent.click(botaoDa(linha) as HTMLElement)
    expect(screen.getByRole('menuitem', { name: /Word \(\.docx\)/ })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: /PDF/ })).toBeInTheDocument()
    expect(gerar).not.toHaveBeenCalled()
  })

  it('gera o NDA da linha clicada', async () => {
    const linha = await abrirAba('NDA')
    escolherFormato(linha, /Word/)
    await waitFor(() => expect(gerar).toHaveBeenCalledTimes(1))
    expect(gerar.mock.calls[0][0]).toMatchObject({
      tipo: 'nda',
      formato: 'docx',
      prestador: expect.objectContaining({ nome: 'Ana Souza' }),
    })
  })

  it('gera o contrato, e leva as descrições de cargo junto', async () => {
    const linha = await abrirAba('Contrato')
    escolherFormato(linha, /Word/)
    await waitFor(() => expect(gerar).toHaveBeenCalledTimes(1))
    const arg = gerar.mock.calls[0][0]
    expect(arg.tipo).toBe('contrato')
    expect(arg.formato).toBe('docx')
    // Sem o job description, a cláusula de atribuições sairia genérica.
    expect(arg.jds).toEqual(JDS)
  })

  it('a opção PDF pede o contrato em PDF', async () => {
    const linha = await abrirAba('Contrato')
    escolherFormato(linha, /PDF/)
    await waitFor(() => expect(gerar).toHaveBeenCalledTimes(1))
    expect(gerar.mock.calls[0][0]).toMatchObject({ tipo: 'contrato', formato: 'pdf' })
    expect(await screen.findByText(/aberto para salvar em PDF/i)).toBeInTheDocument()
  })

  it('ficha incompleta não deixa gerar, e diz por quê', async () => {
    // A Carla não tem ficha. Gerar daria um contrato sem CPF e sem valor.
    render(<CadastroPage />)
    fireEvent.click(await screen.findByRole('button', { name: 'Contrato' }))
    const linha = (await screen.findByText('Carla Dias')).closest('tr') as HTMLElement
    const botao = botaoDa(linha)
    expect(botao).toBeDisabled()
    expect(botao?.getAttribute('title')).toMatch(/ficha/i)
  })

  it('o erro da geração aparece na tela, em vez de sumir no console', async () => {
    gerar.mockRejectedValue(new Error('Não dá para gerar: falta o valor mensal na ficha.'))
    const linha = await abrirAba('NDA')
    escolherFormato(linha, /Word/)
    expect(await screen.findByText(/falta o valor mensal/i)).toBeInTheDocument()
  })

  it('a aba Distrato lista quem SAIU, e não os ativos', async () => {
    // O distrato formaliza uma saída que já aconteceu. Listar ativos aqui
    // ofereceria distrato de quem ainda trabalha na empresa.
    render(<CadastroPage />)
    fireEvent.click(await screen.findByRole('button', { name: 'Distrato' }))
    expect(await screen.findByText('Bruno Alves')).toBeInTheDocument()
    expect(screen.queryByText('Ana Souza')).not.toBeInTheDocument()
  })

  it('gera o distrato levando a linha de desligamento junto', async () => {
    render(<CadastroPage />)
    fireEvent.click(await screen.findByRole('button', { name: 'Distrato' }))
    const linha = (await screen.findByText('Bruno Alves')).closest('tr') as HTMLElement
    escolherFormato(linha, /Word/)
    await waitFor(() => expect(gerar).toHaveBeenCalledTimes(1))
    const arg = gerar.mock.calls[0][0]
    expect(arg.tipo).toBe('distrato')
    // Sem ela não há data de saída nem mês de pagamento.
    expect(arg.desligamento).toMatchObject({ data: '2026-08-15' })
  })

  it('o C-Level lê a lista, mas não gera', async () => {
    // Gerar documento é ato do RH: o arquivo sai do portal com timbre da empresa.
    visao.atual = 'cfo'
    const linha = await abrirAba('NDA')
    expect(within(linha).getByText('Ana Souza')).toBeInTheDocument()
    expect(botaoDa(linha)).not.toBeInTheDocument()
  })
})
