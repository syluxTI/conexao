import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'

/**
 * O BOTÃO DE BAIXAR RELATÓRIO, E QUEM O VÊ.
 *
 * A aba "Prestadores cadastrados" é vista por três visões: RH, C-Level e a
 * função Financeiro. As três leem a mesma lista na tela. O que o botão faz é
 * outra coisa — TIRAR a lista do portal, para um arquivo que vira anexo de
 * e-mail e cópia em pen drive, fora de qualquer RLS. Essa decisão é do RH.
 *
 * ⚠️ O gate é de TELA, não de segurança. O C-Level lê `profiles` e `fichas`
 * inteiras pelo RLS hoje, e continua lendo. O que estes testes prendem é a
 * ausência do atalho, não a ausência do acesso — a barreira de verdade é a
 * policy do banco.
 */

const { visao, apiFetch } = vi.hoisted(() => ({
  visao: { atual: 'rh' as string },
  apiFetch: vi.fn(),
}))

const PERFIS = [
  {
    id: 'p1', nome: 'Bruno Silva', papel: 'colaborador', funcao_especifica: null,
    setor: 'Comercial', cargo: 'Analista', gestor_id: null, data_contrato: '2025-02-10',
  },
  {
    id: 'p2', nome: 'Carla Dias', papel: 'lider', funcao_especifica: null,
    setor: 'Pedagógico', cargo: 'Coordenadora', gestor_id: null, data_contrato: '2024-06-01',
  },
]

const FICHAS = [
  { user_id: 'p1', tipo_contrato: 'pj', cpf: '12345678900', valor_mensal: 5000 },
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
    from: (tabela: string) =>
      resultado(tabela === 'profiles' ? PERFIS : tabela === 'fichas' ? FICHAS : []),
    rpc: (nome: string) =>
      resultado(nome === 'prestadores_do_financeiro' ? PERFIS : nome === 'fichas_do_financeiro' ? FICHAS : []),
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

/** Monta a página já na aba dos ativos (o RH nasce em "Novo cadastro"). */
async function abrirAtivos() {
  render(<CadastroPage />)
  fireEvent.click(await screen.findByRole('button', { name: 'Prestadores cadastrados' }))
  await screen.findByText('Bruno Silva')
}

const botaoRelatorio = () => screen.queryByRole('button', { name: /Baixar relatório/i })

describe('quem vê o botão de baixar relatório', () => {
  beforeEach(() => {
    visao.atual = 'rh'
    apiFetch.mockReset()
  })

  it('o RH vê', async () => {
    await abrirAtivos()
    expect(botaoRelatorio()).toBeInTheDocument()
  })

  it('o C-Level vê a lista, mas não o botão', async () => {
    visao.atual = 'cfo'
    await abrirAtivos()
    expect(screen.getByText('Carla Dias')).toBeInTheDocument()
    expect(botaoRelatorio()).not.toBeInTheDocument()
  })

  it('o financeiro vê a lista, mas não o botão', async () => {
    visao.atual = 'financeiro'
    await abrirAtivos()
    expect(screen.getByText('Bruno Silva')).toBeInTheDocument()
    expect(botaoRelatorio()).not.toBeInTheDocument()
  })
})

describe('o pop-up do relatório', () => {
  beforeEach(() => {
    visao.atual = 'rh'
    apiFetch.mockReset()
  })

  async function abrirPopup() {
    await abrirAtivos()
    fireEvent.click(botaoRelatorio() as HTMLElement)
    await screen.findByRole('dialog', { name: /Baixar relatório de prestadores ativos/i })
  }

  it('nasce com o filtro que está na tela', async () => {
    await abrirAtivos()
    // O RH filtra o Comercial na lista e só então pede o relatório.
    fireEvent.change(screen.getByLabelText('Setor'), { target: { value: 'Comercial' } })
    fireEvent.click(botaoRelatorio() as HTMLElement)
    await screen.findByRole('dialog', { name: /Baixar relatório/i })
    // Nascer em branco faria quem filtrou levar a empresa inteira sem perceber.
    expect(screen.getByLabelText('Setor / Equipe')).toHaveValue('Comercial')
  })

  it('só a identificação vem marcada — o CPF e o salário não saem sem pedido', async () => {
    await abrirPopup()
    expect(screen.getByLabelText(/Identificação/)).toBeChecked()
    for (const bloco of [/Contato/, /^Contrato/, /Dados bancários/]) {
      expect(screen.getByLabelText(bloco)).not.toBeChecked()
    }
  })

  it('a identificação não pode ser desmarcada — planilha sem nome não é relatório', async () => {
    await abrirPopup()
    expect(screen.getByLabelText(/Identificação/)).toBeDisabled()
  })

  it('a contagem acompanha o recorte, antes de gerar o arquivo', async () => {
    await abrirPopup()
    expect(screen.getByText(/2 de 2 prestador/)).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Perfil de acesso'), { target: { value: 'lider' } })
    expect(await screen.findByText(/1 de 2 prestador/)).toBeInTheDocument()
  })

  it('com ninguém no recorte, não dá para baixar', async () => {
    await abrirPopup()
    // Comercial + Coordenadora não existe: a interseção é vazia.
    fireEvent.change(screen.getByLabelText('Setor / Equipe'), { target: { value: 'Comercial' } })
    fireEvent.change(screen.getByLabelText('Perfil de acesso'), { target: { value: 'lider' } })
    await waitFor(() => expect(screen.getByText(/0 de 2 prestador/)).toBeInTheDocument())
    expect(screen.getByRole('button', { name: /Baixar \.xlsx/i })).toBeDisabled()
  })

  it('dá para pedir o cadastro completo de uma vez, sem marcar bloco a bloco', async () => {
    /*
     * O PEDIDO: "puxar todas as informações do cadastro". Marcar nove caixas
     * uma a uma é o mesmo trabalho que o RH já tem hoje conferindo ficha por
     * ficha — e é justamente o que a planilha existe para evitar.
     */
    await abrirPopup()
    fireEvent.click(screen.getByLabelText(/Cadastro completo/))
    for (const bloco of [/Dados pessoais/, /^Endereço/, /Saúde/, /Uniforme/, /Cultura/]) {
      expect(screen.getByLabelText(bloco), String(bloco)).toBeChecked()
    }
  })

  it('desmarcar o cadastro completo devolve a planilha enxuta, e não deixa tudo marcado', async () => {
    await abrirPopup()
    fireEvent.click(screen.getByLabelText(/Cadastro completo/))
    fireEvent.click(screen.getByLabelText(/Cadastro completo/))
    for (const bloco of [/Dados pessoais/, /Saúde/, /Dados bancários/]) {
      expect(screen.getByLabelText(bloco), String(bloco)).not.toBeChecked()
    }
  })

  it('marcar um bloco à mão não liga o cadastro completo', async () => {
    // A caixa mestre reflete o estado; senão ela mente sobre o que vai no arquivo.
    await abrirPopup()
    fireEvent.click(screen.getByLabelText(/Saúde/))
    expect(screen.getByLabelText(/Cadastro completo/)).not.toBeChecked()
  })

  it('marcando todos os blocos à mão, o cadastro completo aparece marcado sozinho', async () => {
    await abrirPopup()
    for (const bloco of [/Dados pessoais/, /Contato/, /^Endereço/, /^Contrato/, /Dados bancários/, /Saúde/, /Uniforme/, /Cultura/]) {
      fireEvent.click(screen.getByLabelText(bloco))
    }
    expect(screen.getByLabelText(/Cadastro completo/)).toBeChecked()
  })

  it('a saúde continua fora até alguém pedir — é o dado mais sensível da ficha', async () => {
    await abrirPopup()
    expect(screen.getByLabelText(/Saúde/)).not.toBeChecked()
    expect(screen.getByLabelText(/Cadastro completo/)).not.toBeChecked()
  })

  it('marcar um bloco cresce o número de colunas anunciado', async () => {
    await abrirPopup()
    expect(screen.getByText(/8 coluna/)).toBeInTheDocument()
    fireEvent.click(screen.getByLabelText(/Dados bancários/))
    expect(await screen.findByText(/13 coluna/)).toBeInTheDocument()
  })
})
