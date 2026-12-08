import { beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'

/**
 * A ABA HISTÓRICO — quem a alcança e o que a relação mostra.
 *
 * Até 28/10/2026 era "Aprovações": a fila em que o CFO assinava, mais o
 * histórico. A fila saiu com todas as ações dela (pedido do dono do sistema),
 * e sobrou a relação — que agora lista também o que ainda espera decisão.
 *
 * A barreira de verdade está no servidor: `POST /:id/aprovar` e `/reprovar`
 * continuam exigindo `requireAcesso({ funcoes: ['aprovador_financeiro'] })`.
 * Estes testes cuidam do outro lado — a tela não oferece ação nenhuma aqui, e
 * não esconde a relação de quem tem direito a ela pela §10.
 */

const { visao, apiFetch, dados } = vi.hoisted(() => ({
  visao: { atual: 'aprovador_financeiro' as string },
  apiFetch: vi.fn(),
  dados: { solicitacoes: [] as unknown[] },
}))

const PERFIS = [
  { id: 'u1', nome: 'Ana Liderada', setor: 'Comercial' },
  { id: 'u2', nome: 'Carla Líder', setor: 'Comercial' },
]

/** Uma premiação de R$ 250 esperando decisão, com prazo bem longe. */
const NA_FILA = {
  id: 's1',
  tipo: 'premiacao',
  solicitante_id: 'u2',
  beneficiario_id: 'u1',
  equipe: null,
  setor: 'Comercial',
  valor: 250,
  motivo: 'pix_250',
  motivo_outro: null,
  observacao: 'Fechou o trimestre.',
  status: 'aguardando_aprovacao',
  prazo_em: new Date(Date.now() + 40 * 3600000).toISOString(),
  decidido_por: null,
  decidido_em: null,
  justificativa_decisao: null,
  recebida_por: null,
  recebida_em: null,
  created_at: new Date().toISOString(),
}

function consulta(tabela: string) {
  const passo: Record<string, unknown> = {
    select: () => passo,
    eq: () => passo,
    order: () => passo,
    then: (ok: (r: { data: unknown[]; error: null }) => unknown) => {
      const data =
        tabela === 'profiles'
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
    role: visao.atual,
    realRole: visao.atual === 'aprovador_financeiro' ? 'cfo' : visao.atual,
    funcao: visao.atual === 'aprovador_financeiro' ? 'aprovador_financeiro' : null,
    session: { user: { id: 'ucfo' } },
  }),
}))

const { default: FinanceiroPage } = await import('../pages/FinanceiroPage')

/** Abre a página na aba Histórico e devolve a tabela — a única da aba. */
async function abrirRelacao() {
  render(<FinanceiroPage />)
  fireEvent.click(await screen.findByRole('button', { name: 'Histórico' }))
  return within(await screen.findByRole('table'))
}

describe('quem alcança a aba Histórico', () => {
  beforeEach(() => {
    visao.atual = 'aprovador_financeiro'
    dados.solicitacoes = [NA_FILA]
    apiFetch.mockReset()
    apiFetch.mockResolvedValue({ solicitacao: { id: 's1' } })
  })

  it('o CFO abre a aba', async () => {
    render(<FinanceiroPage />)
    expect(await screen.findByRole('button', { name: 'Histórico' })).toBeInTheDocument()
  })

  it('o RH e o financeiro também abrem — a relação de pagamentos é deles', async () => {
    for (const papel of ['rh', 'financeiro', 'cfo']) {
      visao.atual = papel
      const { unmount } = render(<FinanceiroPage />)
      expect(await screen.findByRole('button', { name: 'Histórico' })).toBeInTheDocument()
      unmount()
    }
  })

  it('o colaborador comum não abre', async () => {
    visao.atual = 'colaborador'
    render(<FinanceiroPage />)
    // A âncora é a aba que TODO MUNDO tem, para a ausência abaixo medir algo.
    await waitFor(() => expect(screen.getByText('Adiantamento')).toBeInTheDocument())
    expect(screen.queryByRole('button', { name: 'Histórico' })).not.toBeInTheDocument()
  })
})

/**
 * A FILA SAIU (28/10/2026). "Aguardando pagamento" — a tabela em que o CFO
 * assinava — foi excluída com todas as ações dela, e a aba virou "Histórico":
 * uma tabela só, com tudo o que passou pela mesa, inclusive o que ainda
 * espera decisão. As rotas de aprovar e reprovar continuam no servidor; o que
 * não existe mais é a porta nesta tela.
 */
describe('a fila saiu e a aba é só o histórico', () => {
  beforeEach(() => {
    visao.atual = 'aprovador_financeiro'
    dados.solicitacoes = [NA_FILA]
    apiFetch.mockReset()
  })

  it('a aba se chama "Histórico", e "Aguardando pagamento" não existe mais', async () => {
    render(<FinanceiroPage />)
    // Na BARRA DE ABAS: "Aprovações" ainda existe como nome em outros cantos
    // da página, e o que este teste mede é a aba.
    const abas = within(document.querySelector('.ftabs') as HTMLElement)
    expect(await abas.findByRole('button', { name: 'Histórico' })).toBeInTheDocument()
    expect(abas.queryByRole('button', { name: 'Aprovações' })).toBeNull()
    fireEvent.click(abas.getByRole('button', { name: 'Histórico' }))
    await screen.findByText('Ana Liderada')
    expect(screen.queryByText('Aguardando pagamento')).toBeNull()
  })

  it('há uma tabela só', async () => {
    const relacao = await abrirRelacao()
    await relacao.findByText('Ana Liderada')
    expect(screen.getAllByRole('table')).toHaveLength(1)
  })

  it('o que ainda espera decisão aparece no histórico, com o status dizendo isso', async () => {
    // Sem a fila, o pendente não pode sumir da aba: ele entra na mesma tabela.
    const relacao = await abrirRelacao()
    const linha = (await relacao.findByText('Ana Liderada')).closest('tr') as HTMLElement
    expect(within(linha).getByText('Aguardando aprovação')).toBeInTheDocument()
  })

  it('nem o CFO tem ação nenhuma nela — nem dropdown, nem Aprovar, nem Reprovar', async () => {
    const relacao = await abrirRelacao()
    await relacao.findByText('Ana Liderada')
    expect(relacao.queryByRole('button', { name: 'Decidir' })).toBeNull()
    expect(relacao.queryByRole('columnheader', { name: 'Ação' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Aprovar' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Reprovar' })).toBeNull()
    // A aba LÊ as rescisões pela API (29/10/2026); o que não pode haver é
    // escrita — nenhum POST de aprovar, reprovar ou pagar sai daqui.
    const escritas = apiFetch.mock.calls.filter(
      ([, opcoes]) => (opcoes as RequestInit | undefined)?.method === 'POST',
    )
    expect(escritas).toHaveLength(0)
  })
})

describe('a relação de aprovações', () => {
  beforeEach(() => {
    apiFetch.mockReset()
    apiFetch.mockResolvedValue({ solicitacao: { id: 's1' } })
    dados.solicitacoes = [
      {
        ...NA_FILA,
        status: 'aprovada',
        decidido_por: 'u2',
        decidido_em: '2026-08-12T10:00:00.000Z',
      },
    ]
  })

  /*
   * A COLUNA "AÇÃO" SAIU DO HISTÓRICO — e com ela o botão "Marcar recebida".
   *
   * O histórico é a relação do que JÁ FOI DECIDIDO: beneficiário, prêmio,
   * valor, data, responsável e status. Uma coluna de ação ali misturava duas
   * coisas — ler o que aconteceu e mexer no que aconteceu —, e era a única
   * coluna da tabela que mudava de largura conforme quem estava olhando.
   *
   * ⚠️ ESTE ERA O ÚNICO CAMINHO DO PORTAL para marcar uma premiação como
   * entregue. A rota `POST /:id/recebida` continua de pé e o `marcarRecebida`
   * do service também — o que não existe mais é tela que os chame. Se a
   * capacidade voltar, o lugar natural é o menu da célula de STATUS (é assim
   * que a diária faz: 'recebida' é uma das opções de `opcoesDeStatus`), e não
   * uma coluna de botão de volta aqui.
   *
   * Estes casos passaram a medir a AUSÊNCIA para todo mundo, inclusive para
   * quem mais podia — o Financeiro. Se a coluna voltar sem decisão, aqui fica
   * vermelho.
   */
  it('nem o Financeiro tem botão de ação no histórico', async () => {
    visao.atual = 'financeiro'
    const relacao = await abrirRelacao()
    await waitFor(() => expect(relacao.getByText('Aprovada')).toBeInTheDocument())
    expect(relacao.queryByRole('columnheader', { name: 'Ação' })).toBeNull()
    expect(relacao.queryByRole('button', { name: 'Marcar recebida' })).toBeNull()
  })

  it('e a tabela tem as mesmas sete colunas para todos os acessos', async () => {
    // A invariante é a que importa, e não o número: nenhuma coluna aparece ou
    // desaparece conforme quem olha. Era o defeito da "Ação" — o RH e o CFO
    // liam seis colunas, o Financeiro sete. "Comprovante" entrou para todos
    // (0107): a EXISTÊNCIA do recibo é informação de histórico, e só o ARQUIVO
    // é restrito ao RH e ao Financeiro, atrás da rota que o assina.
    const colunas = [
      'Beneficiário',
      'Prêmio',
      'Valor',
      'Decidido em',
      'Responsável',
      'Status',
      'Comprovante',
    ]
    for (const quem of ['financeiro', 'rh', 'aprovador_financeiro']) {
      visao.atual = quem
      const relacao = await abrirRelacao()
      await waitFor(() => expect(relacao.getByText('Aprovada')).toBeInTheDocument())
      expect(relacao.getAllByRole('columnheader').map((c) => c.textContent)).toEqual(colunas)
      cleanup()
    }
  })

  it('o histórico continua dizendo o que foi decidido, e por quem', async () => {
    // O que a coluna que saiu NÃO levava embora: a relação segue completa.
    visao.atual = 'financeiro'
    const relacao = await abrirRelacao()
    await waitFor(() => expect(relacao.getByText('Aprovada')).toBeInTheDocument())
    expect(relacao.getByText('12/08/2026')).toBeInTheDocument()
  })

  it('mostra o motivo da reprovação a quem consulta a relação', async () => {
    visao.atual = 'financeiro'
    dados.solicitacoes = [
      {
        ...NA_FILA,
        status: 'reprovada',
        decidido_por: 'u2',
        decidido_em: '2026-08-12T10:00:00.000Z',
        justificativa_decisao: 'Fora do orçamento.',
      },
    ]
    const relacao = await abrirRelacao()
    expect(await relacao.findByText('Fora do orçamento.')).toBeInTheDocument()
  })

  /*
   * A COLUNA "COMPROVANTE" (0107) — o histórico passa a dizer se o pagamento
   * aprovado já tem o recibo de que saiu.
   *
   * É a visão de AUDITORIA do que a aba "Comprovantes de pagamento" opera: lá
   * está a fila de trabalho (só 'aprovada', o que falta comprovar), e aqui está
   * tudo o que foi decidido, dizendo em qual já se anexou. Sem esta coluna, um
   * pagamento marcado como pago antes de alguém anexar o recibo sairia da fila e
   * não haveria tela nenhuma onde notar que o recibo ficou faltando.
   *
   * A CÉLULA NÃO ABRE O ARQUIVO, e é a distinção que mantém a coluna visível a
   * todos os quatro acessos da aba: "Anexado" é um fato do histórico; o recibo
   * bancário em si sai só pela rota do RH e do Financeiro.
   */
  it('o histórico diz "Sem comprovante" no pagamento aprovado sem recibo', async () => {
    visao.atual = 'aprovador_financeiro'
    const relacao = await abrirRelacao()
    expect(await relacao.findByText('Sem comprovante')).toBeInTheDocument()
    expect(relacao.queryByText('Anexado')).toBeNull()
  })

  it('e diz "Anexado" quando o recibo já está lá', async () => {
    visao.atual = 'aprovador_financeiro'
    dados.solicitacoes = [
      {
        ...NA_FILA,
        status: 'aprovada',
        decidido_por: 'u2',
        decidido_em: '2026-08-12T10:00:00.000Z',
        comprovantes_pagamento: [{ path: 'pagamentos/s1/a-pix.pdf', nome: 'pix.pdf' }],
      },
    ]
    const relacao = await abrirRelacao()
    expect(await relacao.findByText('Anexado')).toBeInTheDocument()
    expect(relacao.queryByText('Sem comprovante')).toBeNull()
  })

  /*
   * REPROVADA NÃO FICA "SEM COMPROVANTE" — fica com travessão.
   *
   * Não houve pagamento, então não há recibo por vir. "Sem comprovante" ali
   * leria como tarefa pendente numa linha em que ninguém tem nada a fazer, e é
   * justamente o que a coluna existe para não fazer: ela aponta o que falta.
   */
  it('reprovada não pede comprovante — a célula fica com travessão', async () => {
    visao.atual = 'aprovador_financeiro'
    dados.solicitacoes = [
      {
        ...NA_FILA,
        status: 'reprovada',
        decidido_por: 'u2',
        decidido_em: '2026-08-12T10:00:00.000Z',
      },
    ]
    const relacao = await abrirRelacao()
    await waitFor(() => expect(relacao.getByText('Reprovada')).toBeInTheDocument())
    expect(relacao.queryByText('Sem comprovante')).toBeNull()
    expect(relacao.queryByText('Anexado')).toBeNull()
  })

  it('deixa em branco o valor de prêmio que não é dinheiro, em vez de R$ 0,00', async () => {
    visao.atual = 'rh'
    dados.solicitacoes = [
      {
        ...NA_FILA,
        motivo: 'spa_day',
        valor: null,
        status: 'aprovada',
        decidido_por: 'u2',
        decidido_em: '2026-08-12T10:00:00.000Z',
      },
    ]
    const relacao = await abrirRelacao()
    expect(await relacao.findByText('Spa Day')).toBeInTheDocument()
    expect(relacao.queryByText(/R\$\s*0,00/)).not.toBeInTheDocument()
  })
})
