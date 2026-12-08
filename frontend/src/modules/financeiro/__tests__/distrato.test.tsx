import { beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'

/**
 * O DISTRATO NA MESA DO CFO E NA ABA DO FINANCEIRO.
 *
 * O quinto tipo de `solicitacoes_financeiras` (0080), e o único que acrescenta
 * um VENCIMENTO aos outros quatro. Três coisas se prendem aqui:
 *
 *   1. O VENCIMENTO ANDA COLADO NO VALOR na fila do CFO. Quem assina decide
 *      quanto e até quando de uma vez; a data numa coluna distante seria uma
 *      informação que ninguém cruza.
 *   2. O MENU DE STATUS OFERECE 'paga' E NÃO 'recebida'. Aqui não há entrega
 *      para conferir, há dinheiro que sai — é a mesma distinção que a 0077 fez
 *      questão de não borrar na nota fiscal.
 *   3. A ABA DISTRATOS NÃO TEM COLUNA "FOLHA". A rescisão já é o acerto do mês
 *      da saída; o distrato na folha pagaria duas vezes.
 *
 * A conta do vencimento é assunto de `shared/lib/__tests__/datas.test.ts`, e a
 * barreira de quem pode o quê é do `requireRole`/`requireAcesso` do backend.
 */

const { visao, apiFetch, dados } = vi.hoisted(() => ({
  visao: { atual: 'aprovador_financeiro' as string },
  apiFetch: vi.fn(),
  dados: { status: 'aguardando_aprovacao' as string },
}))

const PERFIS = [
  { id: 'p1', nome: 'Bruno Alves', setor: 'Comercial', gestor_id: null },
  { id: 'ueu', nome: 'Rita RH', setor: 'Gente', gestor_id: null },
]

function distrato() {
  return {
    id: 'd1',
    tipo: 'distrato',
    solicitante_id: 'ueu',
    beneficiario_id: 'p1',
    equipe: null,
    setor: 'Comercial',
    valor: 1200,
    motivo: 'a_pedido_prestador',
    motivo_outro: null,
    observacao: 'Dias trabalhados em agosto e reembolso de 12/08.',
    status: dados.status,
    prazo_em: '2030-08-17T10:00:00.000Z',
    decidido_por: null,
    decidido_em: null,
    justificativa_decisao: null,
    recebida_por: null,
    recebida_em: null,
    created_at: '2026-08-16T10:00:00.000Z',
    data_ocorrencia: '2026-08-15',
    categoria: null,
    contexto: null,
    // Derivada no banco: 15/08 + 30 dias corridos.
    vencimento_dias: 30,
    vencimento_em: '2026-09-14',
    comprovante_path: null,
    comprovante_nome: null,
    competencia_folha: null,
    excluida_em: null,
    excluida_por: null,
  }
}

function consulta(alvo: string) {
  const passo: Record<string, unknown> = {
    select: () => passo,
    eq: () => passo,
    in: () => passo,
    is: () => passo,
    order: () => passo,
    then: (ok: (r: { data: unknown[]; error: null }) => unknown) => {
      const data =
        alvo === 'profiles' || alvo === 'prestadores_do_financeiro' ? PERFIS
          : alvo === 'solicitacoes_financeiras' ? [distrato()]
            : []
      return Promise.resolve({ data, error: null }).then(ok)
    },
  }
  return passo
}

vi.mock('../../../shared/services/supabaseClient', () => ({
  supabase: { from: (t: string) => consulta(t), rpc: (f: string) => consulta(f) },
}))

vi.mock('../../../shared/services/api', () => ({
  apiFetch: (caminho: string, opcoes?: RequestInit) => {
    apiFetch(caminho, opcoes)
    if (caminho.startsWith('/api/financeiro/rescisoes')) {
      return Promise.resolve({ rescisoes: [] })
    }
    return Promise.resolve({})
  },
}))

const COM_FUNCAO = ['financeiro', 'aprovador_financeiro']

vi.mock('../../auth/useAuth', () => ({
  useAuth: () => ({
    role: visao.atual,
    realRole: COM_FUNCAO.includes(visao.atual) ? 'colaborador' : visao.atual,
    funcao: COM_FUNCAO.includes(visao.atual) ? visao.atual : null,
    session: { user: { id: 'ueu' } },
  }),
}))

const { default: FinanceiroPage } = await import('../pages/FinanceiroPage')

/** Monta a página e entra na aba, devolvendo a linha do Bruno. */
async function abrir(aba: 'Histórico') {
  render(<FinanceiroPage />)
  fireEvent.click(await screen.findByRole('button', { name: aba }))
  return (await screen.findByText('Bruno Alves')).closest('tr') as HTMLElement
}

beforeEach(() => {
  visao.atual = 'aprovador_financeiro'
  dados.status = 'aguardando_aprovacao'
  apiFetch.mockReset()
})

describe('o distrato no Histórico da mesa', () => {
  it('mostra a rescisão e o valor — o que foi pedido e quanto', async () => {
    // O "vence em" era da coluna Prazo da fila, que saiu com ela (28/10/2026).
    const linha = await abrir('Histórico')
    expect(within(linha).getByText('R$ 1.200,00')).toBeInTheDocument()
    expect(within(linha).getByText('Rescisão')).toBeInTheDocument()
  })

  /*
   * A COLUNA "PRÊMIO" DIZ "RESCISÃO", e o motivo da saída desceu para a linha
   * de apoio.
   *
   * Ela mostrava só "A pedido do prestador" — que responde POR QUE a pessoa
   * saiu, não QUE PAGAMENTO é aquele. Quem acabou de aprovar a conta na aba
   * Rescisão procurava a linha dela no histórico e lia, na coluna que nomeia
   * o tipo, uma frase sobre o desligamento: nada ali dizia que aquela era a
   * rescisão que ele mandou. Os dois dados continuam na célula; o que mudou é
   * qual deles é o título.
   */
  it('a coluna do prêmio diz "Rescisão", com o motivo da saída embaixo', async () => {
    const linha = await abrir('Histórico')
    expect(within(linha).getByText('Rescisão')).toBeInTheDocument()
    expect(within(linha).getByText('A pedido do prestador')).toBeInTheDocument()
    expect(within(linha).queryByText('a_pedido_prestador')).not.toBeInTheDocument()
  })

  it('e a reprovada diz a mesma coisa', async () => {
    // O destino da rescisão REPROVADA (ver `reprovarRescisao` no backend): ela
    // nasce decidida. Se a coluna dissesse o motivo da saída só num dos
    // status, a mesma linha mudaria de nome ao ser decidida.
    dados.status = 'reprovada'
    const linha = await abrir('Histórico')
    expect(within(linha).getByText('Rescisão')).toBeInTheDocument()
    expect(within(linha).getByText('A pedido do prestador')).toBeInTheDocument()
  })

  /*
   * A FILA SAIU COM AS AÇÕES DELA (28/10/2026). O distrato que espera decisão
   * aparece no histórico com o status dizendo isso, e ninguém — nem o CFO, nem
   * o Financeiro — tem dropdown de decisão na linha. As rotas `/aprovar` e
   * `/reprovar` continuam no servidor; o que não existe mais é a porta aqui.
   */
  for (const quem of ['aprovador_financeiro', 'financeiro']) {
    it(`${quem} vê o distrato esperando, sem decisão nenhuma na linha`, async () => {
      visao.atual = quem
      const linha = await abrir('Histórico')
      expect(within(linha).getByText('Aguardando aprovação')).toBeInTheDocument()
      expect(within(linha).queryByRole('button', { name: 'Decidir' })).toBeNull()
      expect(screen.queryByRole('menu')).toBeNull()
      // A aba LÊ as rescisões pela API (29/10/2026); o que não pode haver é
      // escrita — nenhum POST de aprovar ou reprovar sai daqui.
      const escritas = apiFetch.mock.calls.filter(
        ([, opcoes]) => (opcoes as RequestInit | undefined)?.method === 'POST',
      )
      expect(escritas).toHaveLength(0)
    })
  }
})

/*
 * A ABA DISTRATOS SAIU DO FINANCEIRO.
 *
 * O TIPO continua vivo — o RH abre um pela aba Saída do Cadastro, aprovar a
 * rescisão abre outro —, e os dois seguem chegando à mesa do CFO. O que deixou
 * de existir é a aba própria dele no Financeiro.
 *
 * O teste é pela AUSÊNCIA para os quatro papéis que a alcançavam: se ela
 * voltasse por descuido (um `segmento` reintroduzido, um merge), quatro
 * asserções acusariam de uma vez.
 */
describe('a aba Distratos saiu do Financeiro', () => {
  for (const papel of ['rh', 'cfo', 'financeiro', 'aprovador_financeiro']) {
    it(`${papel} não tem mais a aba`, async () => {
      visao.atual = papel
      render(<FinanceiroPage />)
      // Espera a barra montar antes de afirmar a ausência: sem isto o teste
      // passaria com a página ainda vazia, medindo nada. A âncora era a aba
      // "Rescisões", que saiu da barra (virou página do Adiantamento); agora é
      // "Aprovações", que estes quatro acessos têm do mesmo jeito.
      await screen.findByRole('button', { name: 'Histórico' })
      expect(screen.queryByRole('button', { name: 'Distratos' })).not.toBeInTheDocument()
      cleanup()
    })
  }

  it('o distrato continua na mesa do CFO, que é por onde ele passa agora', async () => {
    const linha = await abrir('Histórico')
    expect(within(linha).getByText('Rescisão')).toBeInTheDocument()
    expect(within(linha).getByText('R$ 1.200,00')).toBeInTheDocument()
  })
})
