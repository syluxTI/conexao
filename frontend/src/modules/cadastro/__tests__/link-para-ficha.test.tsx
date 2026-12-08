import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'

/**
 * `/cadastro?ficha=<id>` ABRE A FICHA DAQUELA PESSOA.
 *
 * Existe por causa da folha: quem está ativo e sem salário cadastrado aparece
 * em Pagamentos com um "Completar cadastro". Mandar esse botão para a lista
 * seria devolver ao RH a busca que ele acabou de fazer — e numa empresa com
 * dezenas de nomes é o suficiente para o aviso ser ignorado.
 *
 * A leitura é de `window.location.search`, uma vez, na montagem, e não do
 * `useSearchParams`: o link é uma navegação de página inteira (outro módulo), e
 * o componente monta do zero. Usar o hook obrigaria os quinze arquivos de teste
 * deste módulo a embrulhar a página num Router para testar outra coisa.
 */

const { apiFetch } = vi.hoisted(() => ({ apiFetch: vi.fn() }))

const PERFIS = [
  { id: 'u-ravell', nome: 'Ravell Nava', papel: 'rh', funcao_especifica: null,
    setor: 'Diretoria', cargo: 'Diretor', gestor_id: null, data_contrato: '2023-01-02' },
  { id: 'p2', nome: 'Bruno Silva', papel: 'colaborador', funcao_especifica: null,
    setor: 'Comercial', cargo: 'Analista', gestor_id: null, data_contrato: '2025-02-10' },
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
    from: (tabela: string) => resultado(tabela === 'profiles' ? PERFIS : []),
    rpc: () => resultado([]),
  },
}))
vi.mock('../../../shared/services/api', () => ({ apiFetch }))
vi.mock('../../auth/useAuth', () => ({
  useAuth: () => ({
    role: 'rh', realRole: 'rh', funcao: null,
    session: { user: { id: 'u1', email: 'ana@brleducacao.com.br' } },
  }),
}))

const { default: CadastroPage } = await import('../pages/CadastroPage')

function abrirEm(busca: string) {
  window.history.replaceState({}, '', `/cadastro${busca}`)
  render(<CadastroPage />)
}

describe('chegar no Cadastro por link direto', () => {
  beforeEach(() => {
    apiFetch.mockReset()
    window.history.replaceState({}, '', '/cadastro')
  })

  it('abre a ficha de quem o link nomeia', async () => {
    abrirEm('?ficha=u-ravell')
    expect(await screen.findByRole('dialog', { name: /Ravell Nava/i })).toBeInTheDocument()
  })

  it('e cai na aba dos cadastrados, não na de novo cadastro', async () => {
    // Fechar a ficha tem de deixar o RH na lista, e não num formulário em branco.
    abrirEm('?ficha=u-ravell')
    expect(await screen.findByRole('button', { name: 'Prestadores cadastrados' })).toHaveClass('active')
  })

  it('não abre a ficha de outra pessoa', async () => {
    abrirEm('?ficha=u-ravell')
    await screen.findByRole('dialog', { name: /Ravell Nava/i })
    expect(screen.queryByRole('dialog', { name: /Bruno Silva/i })).toBeNull()
  })

  it('id que não existe não quebra a tela — só não abre nada', async () => {
    // O link pode envelhecer: a pessoa é desligada e a aba do RH continua aberta.
    abrirEm('?ficha=nao-existe')
    expect(await screen.findByText('Ravell Nava')).toBeInTheDocument()
    // Pelo NOME: os modais da página ficam sempre no DOM (quem os esconde é o
    // CSS, que o jsdom não aplica), então "nenhum dialog" nunca seria verdade.
    expect(screen.queryByRole('dialog', { name: /Ravell Nava/i })).toBeNull()
  })

  it('sem o parâmetro, o RH continua caindo onde caía', async () => {
    abrirEm('')
    // O RH nasce em "Novo cadastro"; o link é o único que muda isso.
    expect(await screen.findByRole('button', { name: 'Novo cadastro' })).toHaveClass('active')
    expect(screen.queryByRole('dialog', { name: /Ravell Nava/i })).toBeNull()
  })
})
