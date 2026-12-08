import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'

const { apiFetch } = vi.hoisted(() => ({ apiFetch: vi.fn() }))

const PRESTADORES = [
  { id: 'p1', nome: 'Bruno Silva', setor: 'Comercial', cargo: 'Analista', papel: 'colaborador', data_contrato: '2024-01-10' },
]

const FICHAS = [
  {
    user_id: 'p1',
    tipo_contrato: 'pj',
    cnpj: '12345678000195',
    email_pessoal: 'bruno@exemplo.com',
    nascimento: '1990-05-20',
    valor_mensal: 3500,
    banco: 'Nubank',
    agencia: '0001',
    conta: '12345-6',
    pix_tipo: 'email',
    pix: 'bruno@exemplo.com',
    celular: '61999990000',
    endereco: 'Rua A, 1',
    cidade: 'Brasília',
    cep: '70000000',
    emergencia: 'Ana, 61 98888-0000',
    familia: 'Não',
    restricao_alimentar: 'Nenhuma',
    recomendacao_medica: 'Nenhuma',
    medicacao: 'Não',
    tam_calca: '40',
    num_calcado: '40',
    tam_blusa: 'M',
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
    from: (tabela: string) =>
      resultado(tabela === 'profiles' ? PRESTADORES : tabela === 'fichas' ? FICHAS : []),
    rpc: () => resultado([]),
  },
}))

vi.mock('../../../shared/services/api', () => ({ apiFetch }))

vi.mock('../../auth/useAuth', () => ({
  useAuth: () => ({
    role: 'rh',
    realRole: 'rh',
    funcao: null,
    session: { user: { id: 'u-rh', email: 'rh@brleducacao.com.br' } },
  }),
}))

const { default: CadastroPage } = await import('../pages/CadastroPage')

async function abrirEdicao() {
  render(<CadastroPage />)
  fireEvent.click(screen.getByRole('button', { name: 'Prestadores cadastrados' }))
  fireEvent.click(await screen.findByText('Bruno Silva'))
  await screen.findByRole('dialog', { name: 'Bruno Silva' })
  fireEvent.click(screen.getByRole('button', { name: 'Editar' }))
  return screen.findByLabelText(/^Nova senha/)
}

function chamadasDeSenha() {
  return apiFetch.mock.calls.filter(([rota]) => String(rota).endsWith('/senha'))
}

describe('a senha definida pelo RH na edição da ficha', () => {
  beforeEach(() => {
    apiFetch.mockReset()
    apiFetch.mockImplementation((rota: string) =>
      Promise.resolve(String(rota).endsWith('/senha') ? { senha_temporaria: 'x' } : { arquivos: [] }),
    )
  })

  it('o campo existe só na edição e sai em branco por padrão', async () => {
    const campo = await abrirEdicao()
    expect(campo).toHaveAttribute('type', 'password')
    expect(campo).toHaveValue('')
  })

  it('ficha salva sem senha não mexe na senha da pessoa', async () => {
    await abrirEdicao()
    fireEvent.click(screen.getByRole('button', { name: /Salvar alterações/ }))
    await waitFor(() =>
      expect(apiFetch).toHaveBeenCalledWith(
        '/api/cadastro/prestadores/p1',
        expect.objectContaining({ method: 'PUT' }),
      ),
    )
    expect(chamadasDeSenha()).toHaveLength(0)
  })

  it('senha preenchida vai para a rota de senha, separada da ficha', async () => {
    const campo = await abrirEdicao()
    fireEvent.change(campo, { target: { value: 'Portal@2026' } })
    fireEvent.click(screen.getByRole('button', { name: /Salvar alterações/ }))
    await waitFor(() => expect(chamadasDeSenha()).toHaveLength(1))
    const [rota, opcoes] = chamadasDeSenha()[0]
    expect(rota).toBe('/api/cadastro/prestadores/p1/senha')
    expect(opcoes).toMatchObject({ method: 'POST', body: JSON.stringify({ senha: 'Portal@2026' }) })
    const corpoDaFicha = JSON.parse(apiFetch.mock.calls.find(([r]) => r === '/api/cadastro/prestadores/p1')![1].body)
    expect(corpoDaFicha).not.toHaveProperty('senha')
    expect(corpoDaFicha).not.toHaveProperty('senha_nova')
  })

  it('recusa senha curta antes de chamar o servidor', async () => {
    const campo = await abrirEdicao()
    fireEvent.change(campo, { target: { value: 'curta' } })
    fireEvent.click(screen.getByRole('button', { name: /Salvar alterações/ }))
    expect(await screen.findByText('A nova senha precisa ter ao menos 8 caracteres.')).toBeInTheDocument()
    expect(apiFetch).not.toHaveBeenCalledWith(
      '/api/cadastro/prestadores/p1',
      expect.objectContaining({ method: 'PUT' }),
    )
    expect(chamadasDeSenha()).toHaveLength(0)
  })

  it('a falha da senha aparece mesmo com a ficha já salva', async () => {
    apiFetch.mockImplementation((rota: string) =>
      String(rota).endsWith('/senha')
        ? Promise.reject(new Error('Não foi possível redefinir a senha: fraca.'))
        : Promise.resolve({ arquivos: [] }),
    )
    const campo = await abrirEdicao()
    fireEvent.change(campo, { target: { value: 'Portal@2026' } })
    fireEvent.click(screen.getByRole('button', { name: /Salvar alterações/ }))
    expect(await screen.findByText(/Não foi possível redefinir a senha: fraca\./)).toBeInTheDocument()
  })
})
