import { beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'

/**
 * A ABA "COMPROVANTES DE PAGAMENTO" — quem alcança, o que lista, o que envia.
 *
 * A barreira de verdade está no servidor: as duas rotas de
 * `/:id/comprovante-pagamento` exigem
 * `requireAcesso({ papeis: ['rh'], funcoes: ['financeiro'] })`, e o
 * `exigirAcessoAoPagamento` do service repete a régua para o caso de alguém
 * acrescentar uma terceira porta ao arquivo. Estes testes cuidam do outro lado:
 * a tela não pode oferecer uma aba que o backend recusaria, nem esconder dela
 * quem tem direito.
 *
 * O RECORTE DAQUI INVERTE A ASSIMETRIA DE SEMPRE neste módulo: o RH entra e o
 * CFO também — ele entrou depois, por pedido próprio, junto com o C-Level. Em
 * quase todo o Financeiro o RH é que fica fora de pagamento; aqui ele entrou
 * primeiro, e hoje a aba é de todo acesso que decide ou opera pagamento. O
 * pedido original era mais estreito: a aba era
 * do RH e do Financeiro. Se um dia alguém "consertar" isso somando `ehAprovador`
 * ou trocando a flag por `vePagamentos`, este arquivo fica vermelho.
 */

const { visao, apiFetch, dados } = vi.hoisted(() => ({
  visao: { role: 'rh' as string, realRole: 'rh' as string, funcao: null as string | null },
  apiFetch: vi.fn(),
  dados: { solicitacoes: [] as unknown[] },
}))

const PERFIS = [
  { id: 'u1', nome: 'Ana Liderada', setor: 'Comercial' },
  { id: 'u2', nome: 'Carla Líder', setor: 'Comercial' },
]

/** Molde de solicitação; cada caso muda só o que importa. */
function solicitacao(campos: Record<string, unknown>) {
  return {
    id: 's1',
    tipo: 'premiacao',
    solicitante_id: 'u2',
    beneficiario_id: 'u1',
    equipe: null,
    setor: 'Comercial',
    valor: 250,
    motivo: 'pix_250',
    motivo_outro: null,
    observacao: null,
    status: 'aprovada',
    prazo_em: new Date(Date.now() + 40 * 3600000).toISOString(),
    decidido_por: 'ucfo',
    decidido_em: '2026-10-01T12:00:00.000Z',
    justificativa_decisao: null,
    recebida_por: null,
    recebida_em: null,
    created_at: new Date().toISOString(),
    comprovantes: [],
    comprovantes_pagamento: [],
    ...campos,
  }
}

const APROVADA = solicitacao({ id: 'aprovada' })
const NA_FILA = solicitacao({
  id: 'na-fila',
  status: 'aguardando_aprovacao',
  decidido_por: null,
  decidido_em: null,
})

function consulta(tabela: string) {
  const passo: Record<string, unknown> = {
    select: () => passo,
    eq: () => passo,
    order: () => passo,
    then: (ok: (r: { data: unknown[]; error: null }) => unknown) => {
      const data =
        // `prestadores_do_financeiro` é a porta dos nomes para quem tem a
        // FUNÇÃO financeiro — ver `fonteDosNomes` na página.
        tabela === 'profiles' || tabela === 'prestadores_do_financeiro'
          ? PERFIS
          : tabela === 'solicitacoes_financeiras'
            ? dados.solicitacoes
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

vi.mock('../../auth/useAuth', () => ({
  useAuth: () => ({
    role: visao.role,
    realRole: visao.realRole,
    funcao: visao.funcao,
    viewAsRole: null,
    session: { user: { id: 'urh' } },
  }),
}))

const { default: FinanceiroPage } = await import('../pages/FinanceiroPage')

const ABA = 'Comprovantes de pagamento'

/** Quem é o RH. */
function comoRh() {
  visao.role = 'rh'
  visao.realRole = 'rh'
  visao.funcao = null
}

/** Quem tem a FUNÇÃO financeiro — e segue colaborador no resto do portal. */
function comoFinanceiro() {
  visao.role = 'colaborador'
  visao.realRole = 'colaborador'
  visao.funcao = 'financeiro'
}

/** Abre a página na aba nova e devolve a tabela dela. */
async function abrirAba() {
  render(<FinanceiroPage />)
  fireEvent.click(await screen.findByRole('button', { name: ABA }))
  return within(await screen.findByRole('table'))
}

describe('quem alcança a aba Comprovantes de pagamento', () => {
  beforeEach(() => {
    comoRh()
    dados.solicitacoes = [APROVADA]
    apiFetch.mockReset()
    apiFetch.mockResolvedValue({ solicitacao: { id: 'aprovada' } })
  })

  it('o RH tem a aba', async () => {
    render(<FinanceiroPage />)
    expect(await screen.findByRole('button', { name: ABA })).toBeInTheDocument()
  })

  it('a função Financeiro tem a aba', async () => {
    comoFinanceiro()
    render(<FinanceiroPage />)
    expect(await screen.findByRole('button', { name: ABA })).toBeInTheDocument()
  })

  /*
   * O CFO E O C-LEVEL ENTRARAM — pedido explícito, e é a volta atrás da régua
   * que este arquivo documentava.
   *
   * O argumento de antes era "quem assina o pagamento não guarda o recibo
   * dele". Ele continua descrevendo uma separação real, mas deixou de ser o
   * recorte pedido: os dois acessos que DECIDEM pagamento passam a ver e a
   * anexar o recibo de que ele saiu. "CFO" aqui são os dois nomes que o módulo
   * usa — a função `aprovador_financeiro` e o papel `cfo`.
   */
  it('o CFO e o C-Level passaram a ter a aba', async () => {
    for (const quem of [
      { role: 'aprovador_financeiro', realRole: 'colaborador', funcao: 'aprovador_financeiro' },
      { role: 'cfo', realRole: 'cfo', funcao: null },
    ]) {
      visao.role = quem.role
      visao.realRole = quem.realRole
      visao.funcao = quem.funcao
      render(<FinanceiroPage />)
      expect(await screen.findByRole('button', { name: ABA })).toBeInTheDocument()
      cleanup()
    }
  })

  /*
   * QUEM CONTINUA FORA: o CRO, o colaborador e o líder — nenhum deles decide
   * nem opera pagamento. É o que sobrou do recorte, e é o que impede a mudança
   * de virar "a aba é de todo mundo".
   */
  it('o CRO, o colaborador e o líder seguem sem a aba', async () => {
    for (const quem of [
      { role: 'colaborador', realRole: 'colaborador', funcao: 'aprovador_cro' },
      { role: 'colaborador', realRole: 'colaborador', funcao: null },
      { role: 'lider', realRole: 'lider', funcao: null },
    ]) {
      visao.role = quem.role
      visao.realRole = quem.realRole
      visao.funcao = quem.funcao
      render(<FinanceiroPage />)
      // Espera a página montar antes de afirmar a ausência: `queryBy` num
      // render que ainda não terminou passaria por qualquer motivo.
      expect(await screen.findByRole('button', { name: 'Adiantamento' })).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: ABA })).toBeNull()
      cleanup()
    }
  })
})

describe('a tabela da aba Comprovantes de pagamento', () => {
  beforeEach(() => {
    comoRh()
    dados.solicitacoes = [APROVADA, NA_FILA]
    apiFetch.mockReset()
    apiFetch.mockResolvedValue({ solicitacao: { id: 'aprovada' } })
  })

  it('lista o pagamento aprovado e não o que ainda espera decisão', async () => {
    const tabela = await abrirAba()
    expect(tabela.getByText('PIX R$ 250')).toBeInTheDocument()
    // Uma linha só: a que a mesa aprovou. A da fila tem o mesmo prêmio e o
    // mesmo beneficiário, então o que a distingue é só o status.
    expect(tabela.getAllByText('Aprovada')).toHaveLength(1)
    expect(tabela.queryByText('Aguardando aprovação')).toBeNull()
  })

  it('diz quantos pagamentos estão sem comprovante', async () => {
    await abrirAba()
    expect(screen.getByText('1 sem comprovante')).toBeInTheDocument()
  })

  it('sem anexo não há botão de baixar — a célula diz o que falta', async () => {
    const tabela = await abrirAba()
    expect(tabela.getByText('Aguardando comprovante')).toBeInTheDocument()
    expect(tabela.queryByRole('button', { name: /Baixar/ })).toBeNull()
  })

  it('com anexo o botão de baixar aparece e diz quantos arquivos são', async () => {
    dados.solicitacoes = [
      solicitacao({
        id: 'comprovada',
        comprovantes_pagamento: [
          { path: 'pagamentos/comprovada/a-pix.pdf', nome: 'pix.pdf' },
          { path: 'pagamentos/comprovada/b-extrato.pdf', nome: 'extrato.pdf' },
        ],
      }),
    ]
    const tabela = await abrirAba()
    expect(tabela.getByRole('button', { name: 'Baixar 2 arquivos' })).toBeInTheDocument()
    expect(screen.getByText('Todos com comprovante')).toBeInTheDocument()
  })
})

describe('anexar o comprovante de pagamento', () => {
  beforeEach(() => {
    comoRh()
    dados.solicitacoes = [APROVADA]
    apiFetch.mockReset()
    apiFetch.mockResolvedValue({ solicitacao: { id: 'aprovada' } })
  })

  /** Abre o modal de anexo da primeira linha e devolve o diálogo. */
  async function abrirModal() {
    const tabela = await abrirAba()
    fireEvent.click(tabela.getByRole('button', { name: 'Anexar' }))
    return within(screen.getByRole('dialog', { name: 'Anexar comprovante de pagamento' }))
  }

  it('sem arquivo escolhido, avisa e não chama o servidor', async () => {
    const modal = await abrirModal()
    fireEvent.click(modal.getByRole('button', { name: 'Anexar' }))
    expect(await modal.findByText('Escolha o comprovante do pagamento.')).toBeInTheDocument()
    expect(apiFetch).not.toHaveBeenCalled()
  })

  /*
   * O QUE ESTE TESTE TRAVA É A ROTA E O CAMPO.
   *
   * Mandar para `/comprovante` (a da DESPESA) gravaria o recibo do banco na
   * lista que o líder anexou ao pedir — e o botão "Baixar N arquivos" da aba de
   * Reembolsos passaria a entregar os dois juntos. O nome do campo tem de ser
   * `comprovante`, que é o que o `.array('comprovante')` do multer e o
   * `lerCorpoComArquivos` da Edge leem.
   */
  it('envia o arquivo para a rota do comprovante de PAGAMENTO', async () => {
    const modal = await abrirModal()
    const campo = document.getElementById('comprov-pagamento') as HTMLInputElement
    const arquivo = new File(['%PDF-1.4'], 'pix.pdf', { type: 'application/pdf' })
    fireEvent.change(campo, { target: { files: [arquivo] } })
    expect(await modal.findByText('pix.pdf')).toBeInTheDocument()

    fireEvent.click(modal.getByRole('button', { name: 'Anexar' }))

    await waitFor(() => expect(apiFetch).toHaveBeenCalled())
    const [rota, opcoes] = apiFetch.mock.calls[0] as [string, { method: string; body: FormData }]
    expect(rota).toBe('/api/solicitacoes/aprovada/comprovante-pagamento')
    expect(opcoes.method).toBe('POST')
    expect(opcoes.body).toBeInstanceOf(FormData)
    expect(opcoes.body.getAll('comprovante')).toHaveLength(1)
  })
})
