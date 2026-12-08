import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'

/**
 * A FUNÇÃO ESPECÍFICA VALE SEM QUERY STRING NENHUMA.
 *
 * O RELATO: o CFO, o Financeiro e o CRO abriam o módulo Financeiro e não
 * achavam as abas deles — nem Pagamentos, nem Aprovações, nem Rescisões. Só o
 * que todo colaborador vê. Três pessoas, o mesmo sintoma.
 *
 * A CAUSA, e são duas regras certas que juntas abrem um buraco:
 *
 *   1. `resolverVisao` resolve a visão pelo PAPEL quando o módulo é visível ao
 *      papel — e o Financeiro é `roles: ALL`, visível a todos. Então a visão de
 *      um CFO cujo papel é `colaborador` sai como 'colaborador'. A regra existe
 *      para o acesso não FECHAR a porta do papel (o contracheque dele), e nisso
 *      ela está certa;
 *   2. a página derivava TODAS as permissões dessa visão (`role === 'financeiro'`,
 *      `role === 'aprovador_financeiro'`…), e a sidebar deixou de escrever
 *      `?acesso=` quando a seção "Acesso adicional" saiu.
 *
 * Sobrou um único caminho para a função entrar em vigor: os cartões de
 * pendência do Início, que escrevem `?acesso=` por conta própria. Quem não
 * tivesse pendência naquele dia não tinha porta nenhuma — e a tela dizia a
 * verdade do papel, não a da pessoa.
 *
 * O CONSERTO segue o princípio que o próprio `resolverVisao` declara: acesso só
 * ABRE porta. A visão continua sendo a do papel (o contracheque segue lá), e as
 * capacidades passam a somar a FUNÇÃO REAL. Nada aqui concede o que o servidor
 * não concederia: `requireAcesso` e o RLS continuam sendo a barreira, e eles
 * sempre leram `funcao_especifica`.
 */

const { quem, apiFetch } = vi.hoisted(() => ({
  /** Visão que desenha a tela + a identidade REAL, que é o que o banco lê. */
  quem: {
    visao: 'colaborador' as string,
    papel: 'colaborador' as string | null,
    funcao: null as string | null,
    previa: null as string | null,
  },
  apiFetch: vi.fn(),
}))

function consulta() {
  const passo: Record<string, unknown> = {
    select: () => passo,
    eq: () => passo,
    in: () => passo,
    order: () => passo,
    then: (ok: (r: { data: unknown[]; error: null }) => unknown) =>
      Promise.resolve({ data: [], error: null }).then(ok),
  }
  return passo
}

vi.mock('../../../shared/services/supabaseClient', () => ({
  supabase: { from: () => consulta(), rpc: () => consulta() },
}))

vi.mock('../../../shared/services/api', () => ({ apiFetch }))

vi.mock('../../auth/useAuth', () => ({
  useAuth: () => ({
    role: quem.visao,
    realRole: quem.papel,
    funcao: quem.funcao,
    viewAsRole: quem.previa,
    session: { user: { id: 'u1' } },
  }),
}))

const { default: FinanceiroPage } = await import('../pages/FinanceiroPage')

/**
 * As três funções do portal e as abas que cada uma destranca.
 *
 * `papel: 'colaborador'` em todas de propósito — é assim que o acesso é
 * cadastrado: função ESPECÍFICA é adicional ao papel, nunca substituta, e o
 * `check` do banco nem aceita 'financeiro' na coluna `papel`.
 *
 * "Rescisões" SAIU DESTAS LISTAS porque deixou de ser aba: virou a segunda
 * página da aba Adiantamento, e o que a destranca agora é o switch. Quem a
 * alcança está travado em `paginacao-do-adiantamento.test.tsx`; aqui só se
 * mede o que a BARRA DE ABAS oferece.
 */
const FUNCOES = [
  { nome: 'Financeiro', funcao: 'financeiro', abas: ['Folha de Pagamentos', 'Histórico'] },
  { nome: 'CFO', funcao: 'aprovador_financeiro', abas: ['Histórico'] },
  { nome: 'CRO', funcao: 'aprovador_cro', abas: ['Diárias'] },
] as const

beforeEach(() => {
  quem.visao = 'colaborador'
  quem.papel = 'colaborador'
  quem.funcao = null
  quem.previa = null
  apiFetch.mockReset()
  apiFetch.mockResolvedValue({ competencia: '2026-08-01', status: 'aberta', linhas: [] })
})

describe('quem tem função específica acha as abas dela ao abrir o Financeiro', () => {
  for (const { nome, funcao, abas } of FUNCOES) {
    it(`${nome} entra sem \`?acesso=\` e vê ${abas.join(', ')}`, async () => {
      // A visão é a do PAPEL — é o que `resolverVisao` devolve sem query, e é
      // de propósito: o contracheque do colaborador não pode fechar.
      quem.visao = 'colaborador'
      quem.funcao = funcao
      render(<FinanceiroPage />)
      for (const aba of abas) {
        expect(await screen.findByRole('button', { name: aba })).toBeInTheDocument()
      }
    })
  }

  it('e o contracheque dele continua lá — acesso só abre porta', async () => {
    quem.funcao = 'aprovador_financeiro'
    render(<FinanceiroPage />)
    expect(await screen.findByRole('button', { name: 'Adiantamento' })).toBeInTheDocument()
  })

  it('o colaborador SEM função nenhuma continua sem as abas', async () => {
    // O outro lado da regra. Se este ficar vermelho, a tela passou a oferecer
    // a folha da empresa a quem o servidor recusaria com 403.
    render(<FinanceiroPage />)
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Adiantamento' })).toBeInTheDocument(),
    )
    for (const aba of ['Folha de Pagamentos', 'Histórico']) {
      expect(screen.queryByRole('button', { name: aba })).not.toBeInTheDocument()
    }
    // E sem o switch, que é o que destrancaria as rescisões agora que elas são
    // a segunda página do Adiantamento — a aba que ele JÁ tem.
    expect(screen.queryByRole('button', { name: 'Rescisão' })).not.toBeInTheDocument()
  })

  it('a PRÉVIA do RH não vaza a função real de quem está conferindo', async () => {
    /*
     * A prévia existe para o RH ver o que a OUTRA pessoa vê. Se a função real
     * de quem confere entrasse na conta, um RH que também tivesse a função do
     * Financeiro veria a folha dentro da prévia "como colaborador" — e a
     * ferramenta de conferência passaria a mentir justamente sobre o que ela
     * existe para conferir.
     */
    quem.papel = 'rh'
    quem.funcao = 'financeiro'
    quem.previa = 'colaborador'
    quem.visao = 'colaborador'
    render(<FinanceiroPage />)
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Adiantamento' })).toBeInTheDocument(),
    )
    expect(screen.queryByRole('button', { name: 'Folha de Pagamentos' })).not.toBeInTheDocument()
  })

  it('o papel rh/cfo continua valendo por si, sem função nenhuma', async () => {
    quem.visao = 'cfo'
    quem.papel = 'cfo'
    render(<FinanceiroPage />)
    expect(await screen.findByRole('button', { name: 'Folha de Pagamentos' })).toBeInTheDocument()
  })
})
