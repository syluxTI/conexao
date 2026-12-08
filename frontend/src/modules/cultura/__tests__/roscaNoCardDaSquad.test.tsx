import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'

/**
 * A ROSCA DE METAS NO CARD DA SQUAD, na grade de Cultura organizacional (0114).
 *
 * O gráfico já existia, e existia escondido: só dentro do modal "Ver squad",
 * atrás de um clique — e atrás de duas condições que o faziam não existir na
 * prática.
 *
 *   1. A RÉGUA ERA A FOLHA FECHADA. A composição vinha do "retrato no fim do mês
 *      da última folha fechada" (`folha_status`, 0106). Sem nenhuma folha
 *      fechada, a função não devolvia linha e não havia gráfico em lugar nenhum.
 *      Desde a 0114 a régua é HOJE.
 *
 *   2. HAVIA UM PISO DE 5 METAS POR SETOR. Setor com menos que isso não
 *      devolvia linha. O piso saiu na 0114 — e o que isso custa está escrito no
 *      cabeçalho dela e no teste `setor com UMA meta desenha` do modal.
 *
 * O QUE ESTE ARQUIVO PRENDE:
 *
 *   · a rosca aparece no CARD, sem abrir o modal;
 *   · cada card mostra o próprio setor, e nunca o de outro;
 *   · a RPC é lida UMA vez para a grade inteira, não uma por card;
 *   · setor sem meta não desenha moldura nem anel vazio;
 *   · no card a legenda em texto CONTINUA — ela é o que supre o par
 *     laranja/verde que a cor não separa (ΔE 3,8 em deuteranopia, medido) e o
 *     contraste do verde e do laranja, que ficam abaixo de 3:1 contra o cartão.
 */

type Resposta = { data: unknown; error: unknown }

const { apiFetch, tabelas, rpcs, chamadasRpc } = vi.hoisted(() => ({
  apiFetch: vi.fn(),
  tabelas: { atual: {} as Record<string, Resposta> },
  rpcs: { atual: {} as Record<string, Resposta> },
  chamadasRpc: { nomes: [] as string[] },
}))

function consulta(resposta: Resposta) {
  const passo: Record<string, unknown> = {
    select: () => passo,
    eq: () => passo,
    in: () => passo,
    order: () => passo,
    limit: () => passo,
    maybeSingle: () => passo,
    single: () => passo,
    then: (ok: (r: Resposta) => unknown, falha?: (e: unknown) => unknown) =>
      Promise.resolve(resposta).then(ok, falha),
  }
  return passo
}

vi.mock('../../../shared/services/supabaseClient', () => ({
  supabase: {
    from: (tabela: string) => consulta(tabelas.atual[tabela] ?? { data: [], error: null }),
    rpc: (fn: string) => {
      chamadasRpc.nomes.push(fn)
      return consulta(rpcs.atual[fn] ?? { data: [], error: null })
    },
  },
}))

vi.mock('../../../shared/services/api', () => ({ apiFetch }))

vi.mock('../../auth/useAuth', () => ({
  useAuth: () => ({ role: 'rh', realRole: 'rh', session: { user: { id: 'u-rh' } } }),
}))

import CulturaPage from '../pages/CulturaPage'

const PESSOAS = [
  { id: 'ana', nome: 'Ana Souza', cargo: 'Vendedora', setor: 'Comercial' },
  { id: 'caio', nome: 'Caio Dias', cargo: 'Designer', setor: 'Marketing' },
]

function squad(over: Record<string, unknown> = {}) {
  return {
    id: 'sq1',
    setor: 'Comercial',
    nome: 'Águias',
    slogan: null,
    cor: '#314898',
    missao: null,
    valores: null,
    postura: null,
    dna: null,
    grito: null,
    lider: null,
    vice: null,
    bandeira_path: null,
    ordem: 0,
    criado_por: null,
    created_at: '2026-01-01T00:00:00Z',
    ...over,
  }
}

/** Uma linha de `metas_resumo_por_setor`. */
function resumo(over: Record<string, unknown> = {}) {
  return {
    competencia: '2026-10-01',
    setor: 'Comercial',
    alcancadas: 5,
    em_andamento: 2,
    atrasadas: 2,
    inconclusas: 1,
    nao_alcancadas: 0,
    total: 10,
    ...over,
  }
}

async function abrirSquads() {
  render(<CulturaPage />)
  fireEvent.click(screen.getByRole('button', { name: 'Squads' }))
  // O card existe quando o nome da squad aparece na grade.
  await screen.findByText('Águias')
}

/** O card da squad daquele setor, pelo texto do cabeçalho do cartão. */
function cardDe(nome: string): HTMLElement {
  const alvo = screen.getByText(nome).closest('.squad-card')
  if (alvo == null) throw new Error(`não achei o card de ${nome}`)
  return alvo as HTMLElement
}

beforeEach(() => {
  tabelas.atual = {
    profiles: { data: PESSOAS, error: null },
    squads: { data: [squad()], error: null },
    squad_integrantes: { data: [], error: null },
  }
  rpcs.atual = { metas_resumo_por_setor: { data: [resumo()], error: null } }
  chamadasRpc.nomes = []
  apiFetch.mockReset()
  /*
   * `{ pessoas }`, e NÃO `{ areas }`: a grade só sai do "Carregando squads…"
   * quando `pessoas` deixa de ser nulo — a condição é
   * `squads == null || (pessoas == null && !erroOrg)`. Com a forma errada, a
   * página fica carregando para sempre e o teste falha sem dizer por quê.
   */
  apiFetch.mockImplementation((rota: string) =>
    String(rota).includes('/organograma')
      ? Promise.resolve({ pessoas: PESSOAS })
      : Promise.resolve({ url: 'https://exemplo/bandeira.png' }),
  )
})

describe('a rosca de metas no card da squad', () => {
  it('aparece no card, sem precisar abrir o modal', async () => {
    await abrirSquads()
    const card = cardDe('Águias')
    expect(card.querySelector('.sqv-metas')).not.toBeNull()
    // E é a variante compacta: no card o título "Metas do setor" sai, porque o
    // cabeçalho do cartão já nomeia a squad e o setor uma linha acima.
    expect(card.querySelector('.sqv-metas-compacta')).not.toBeNull()
    expect(within(card).queryByText('Metas do setor')).toBeNull()
  })

  it('a legenda em texto CONTINUA no card — ela não é enfeite', async () => {
    /*
     * `#ef8219` (atrasadas) e `#8bbf4a` (alcançadas) ficam a ΔE 3,8 em
     * deuteranopia; o piso aceitável é 8. E as duas ficam abaixo de 3:1 de
     * contraste contra o cartão. Sem a legenda escrita, o card seria um anel de
     * cores indistinguíveis para parte dos leitores — por isso o modo compacto
     * encolhe o desenho e nunca a legenda.
     */
    await abrirSquads()
    const card = cardDe('Águias')
    for (const rotulo of ['Alcançadas', 'Em andamento', 'Atrasadas', 'Inconclusas']) {
      expect(within(card).getByText(rotulo)).toBeInTheDocument()
    }
  })

  it('a fatia de atrasadas leva hachura, como no modal', async () => {
    // A textura é a camada que separa o par que a cor não separa. Ela tem que
    // sobreviver ao modo compacto.
    await abrirSquads()
    const card = cardDe('Águias')
    expect(card.querySelector('.sqv-rosca-hachura')).not.toBeNull()
    expect(card.querySelector('.sqv-metas-cor[data-hachura]')).not.toBeNull()
  })

  it('o total do setor fica no miolo da rosca', async () => {
    // 5 + 2 + 2 + 1 + 0 = 10. É a soma das fatias, a mesma base das
    // porcentagens — e não a coluna `total`, para o centro não contradizer o
    // desenho em volta.
    await abrirSquads()
    expect(within(cardDe('Águias')).getByText('10')).toBeInTheDocument()
  })

  it('o desfecho zerado não entra na legenda do card', async () => {
    // Mês sem "não alcançadas" não tem linha de "não alcançadas": uma fatia de
    // 0% afirma um desfecho que não houve.
    await abrirSquads()
    expect(within(cardDe('Águias')).queryByText('Não alcançadas')).toBeNull()
  })

  it('o card de um setor NÃO mostra a composição de outro', async () => {
    /*
     * A função devolve uma linha por setor da empresa, e a grade desenha um card
     * por setor. Pegar a primeira linha que viesse poria o Marketing no card do
     * Comercial — e seria um erro crível, porque o gráfico ficaria bonito.
     */
    rpcs.atual.metas_resumo_por_setor = {
      data: [resumo({ setor: 'Marketing', alcancadas: 9, em_andamento: 0, atrasadas: 0, inconclusas: 0, total: 9 })],
      error: null,
    }
    await abrirSquads()
    expect(cardDe('Águias').querySelector('.sqv-metas')).toBeNull()
  })

  it('setor sem meta nenhuma não desenha moldura nem anel vazio', async () => {
    rpcs.atual.metas_resumo_por_setor = { data: [], error: null }
    await abrirSquads()
    const card = cardDe('Águias')
    expect(card.querySelector('.sqv-metas')).toBeNull()
    expect(card.querySelector('.sqv-rosca')).toBeNull()
    // E o resto do card segue inteiro.
    expect(within(card).getByText('Integrantes')).toBeInTheDocument()
  })

  it('a RPC é lida UMA vez para a grade inteira, não uma por card', async () => {
    /*
     * A função devolve TODOS os setores de uma vez. Chamá-la dentro do
     * `SquadCard` seria a mesma consulta repetida tantas vezes quantos cards a
     * tela desenha — e numa empresa de doze setores isso é doze idas ao banco
     * para pintar a mesma grade.
     */
    await abrirSquads()
    const quantas = chamadasRpc.nomes.filter((n) => n === 'metas_resumo_por_setor').length
    expect(quantas).toBe(1)
  })

  it('setor com UMA meta desenha: o piso de 5 saiu na 0114', async () => {
    /*
     * ⚠️ PERDA DE PRIVACIDADE DELIBERADA, prendida aqui para quem mexer no
     * futuro ler antes. O piso existia porque, num setor de duas pessoas, "1
     * inconclusa" tem dono óbvio — e a grade de squads é aberta por qualquer
     * autenticado. Foi removido a pedido, depois de o risco ser apontado.
     *
     * O que resta de mitigação: daqui saem só CONTAGENS por setor. Nem id, nem
     * nome, nem título de meta.
     */
    rpcs.atual.metas_resumo_por_setor = {
      data: [
        resumo({ alcancadas: 0, em_andamento: 0, atrasadas: 0, inconclusas: 1, nao_alcancadas: 0, total: 1 }),
      ],
      error: null,
    }
    await abrirSquads()
    const card = cardDe('Águias')
    expect(card.querySelector('.sqv-metas')).not.toBeNull()
    expect(within(card).getByText('Inconclusas')).toBeInTheDocument()
  })

  it('erro na RPC não derruba o card', async () => {
    // A rosca é um extra: um erro de leitura aqui não pode esconder a squad.
    rpcs.atual.metas_resumo_por_setor = { data: null, error: { message: 'boom' } }
    await abrirSquads()
    const card = cardDe('Águias')
    expect(card.querySelector('.sqv-metas')).toBeNull()
    expect(within(card).getByText('Integrantes')).toBeInTheDocument()
  })
})
