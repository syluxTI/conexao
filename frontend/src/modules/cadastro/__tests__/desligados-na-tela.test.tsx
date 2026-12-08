import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'

/**
 * A ABA DESLIGADOS: o relatório em PDF e a lista que rola dentro do card.
 *
 * A aba é histórico e só cresce — é a única do Cadastro em que a tabela, solta,
 * empurra o rodapé da página para longe depois de alguns anos de empresa. Daí as
 * duas coisas fixadas aqui: a lista rola dentro do card a partir de
 * `LINHAS_ANTES_DE_ROLAR`, e o botão de PDF leva o RECORTE EM VIGOR, não a
 * lista inteira — o relatório é foto da tela.
 *
 * O HTML em si é testado em `relatorioDesligados.test.ts`, que é função pura.
 * Aqui se cobra só a costura: quem é passado, e o aviso de pop-up bloqueado.
 */

const { apiFetch } = vi.hoisted(() => ({ apiFetch: vi.fn() }))

/** Sete pessoas: uma acima de `LINHAS_ANTES_DE_ROLAR`, que é 6. */
const PERFIS = [
  { id: 'u-rh', nome: 'Ravell Nava', papel: 'rh', funcao_especifica: null,
    setor: 'Diretoria', cargo: 'Diretor', gestor_id: null, data_contrato: '2023-01-02' },
  ...Array.from({ length: 7 }, (_, i) => ({
    id: `d${i}`,
    nome: i === 0 ? 'Bruno Alencar' : `Saiu ${i}`,
    papel: 'colaborador',
    funcao_especifica: null,
    setor: 'Comercial',
    cargo: 'Consultor',
    gestor_id: null,
    data_contrato: '2024-02-01',
  })),
]

/** Datas crescentes com o índice: `d6` é a saída mais recente, Bruno (`d0`) a mais antiga. */
const DESLIGAMENTOS = Array.from({ length: 7 }, (_, i) => ({
  user_id: `d${i}`,
  motivo: i === 1 ? 'pendente' : 'a_pedido_prestador',
  data: `2026-03-${String(10 + i).padStart(2, '0')}`,
  obs: i === 0 ? 'Importado da planilha de desligados (15/07/2026)' : null,
  decidido_por: 'u-rh',
  created_at: '2026-03-10T12:00:00.000Z',
}))

function resultado(dados: unknown[]) {
  const passo: Record<string, unknown> = {
    select: () => passo,
    eq: () => passo,
    is: () => passo,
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
      resultado(
        tabela === 'profiles' ? PERFIS : tabela === 'desligamentos' ? DESLIGAMENTOS : [],
      ),
    rpc: () => resultado([]),
  },
}))
vi.mock('../../../shared/services/api', () => ({ apiFetch }))
vi.mock('../../auth/useAuth', () => ({
  useAuth: () => ({
    role: 'rh', realRole: 'rh', funcao: null,
    session: { user: { id: 'u-rh', email: 'ana@brleducacao.com.br' } },
  }),
}))

const { default: CadastroPage } = await import('../pages/CadastroPage')

/** Abre a aba e devolve o card dela. */
async function abrirAba() {
  render(<CadastroPage />)
  fireEvent.click(await screen.findByRole('button', { name: 'Desligados' }))
  await screen.findByText('Bruno Alencar')
  return screen.getByText('Prestadores desligados').closest('section') as HTMLElement
}

/** `window.open` falso que guarda o HTML escrito. */
function janelaFalsa() {
  const escrito: string[] = []
  const janela = {
    document: { write: (h: string) => escrito.push(h), close: vi.fn() },
    focus: vi.fn(),
    print: vi.fn(),
  }
  vi.stubGlobal('open', vi.fn().mockReturnValue(janela))
  return { janela, html: () => escrito.join('') }
}

describe('aba Desligados', () => {
  beforeEach(() => {
    apiFetch.mockReset()
    window.history.replaceState({}, '', '/cadastro')
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('rola dentro do card quando a lista passa das seis linhas', async () => {
    const card = await abrirAba()
    const tabela = card.querySelector('.tbl-wrap')
    expect(tabela).toHaveClass('rolagem-v')
  })

  it('lista do desligamento mais recente para o mais antigo', async () => {
    const card = await abrirAba()
    const nomes = [...card.querySelectorAll('tbody tr')].map(
      (linha) => linha.querySelector('td')?.textContent,
    )
    expect(nomes[0]).toBe('Saiu 6')
    expect(nomes.at(-1)).toBe('Bruno Alencar')
  })

  it('imprime o relatório com as saídas que estão na tela', async () => {
    const { janela, html } = janelaFalsa()
    const card = await abrirAba()
    fireEvent.click(screen.getByRole('button', { name: /Baixar em PDF/i }))

    await waitFor(() => expect(janela.print).toHaveBeenCalled())
    expect(html()).toContain('Bruno Alencar')
    expect(html()).toContain('Prestadores desligados')
    // A `obs` do desligamento fica de fora: é carimbo de importação.
    expect(html()).not.toContain('Importado da planilha')
    expect(card).toBeInTheDocument()
  })

  it('o relatório sai filtrado pela busca, e diz de quantos saiu', async () => {
    const { html } = janelaFalsa()
    const card = await abrirAba()
    fireEvent.change(card.querySelector('#busca-desligados') as HTMLInputElement, {
      target: { value: 'Bruno' },
    })
    fireEvent.click(screen.getByRole('button', { name: /Baixar em PDF/i }))

    await waitFor(() => expect(html()).toContain('Bruno Alencar'))
    expect(html()).toContain('1 de 7')
    expect(html()).not.toContain('Saiu 3')
  })

  it('avisa em vez de falhar calado quando o pop-up é bloqueado', async () => {
    vi.stubGlobal('open', vi.fn().mockReturnValue(null))
    await abrirAba()
    fireEvent.click(screen.getByRole('button', { name: /Baixar em PDF/i }))
    expect(await screen.findByText(/pop-up/i)).toBeInTheDocument()
  })

  it('sem ninguém no recorte não há relatório para gerar', async () => {
    const card = await abrirAba()
    fireEvent.change(card.querySelector('#busca-desligados') as HTMLInputElement, {
      target: { value: 'zzzzz' },
    })
    expect(screen.getByRole('button', { name: /Baixar em PDF/i })).toBeDisabled()
  })
})
