import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import type { ResumoMetasSetor, Squad } from '../lib'

/**
 * A ROSCA DE METAS dentro do modal "Ver squad", ACIMA DA MISSÃO.
 *
 * Os números chegam de uma RPC (`metas_resumo_por_setor`) e não de uma consulta
 * da tela, e a razão sobreviveu a todas as mudanças: `metas_select` entrega ao
 * colaborador as metas DELE e as do setor dele (0105) — nada do vizinho —, e
 * este modal é de todo mundo. A função devolve contagens por setor e mais nada.
 *
 * ⚠️ DUAS CONDIÇÕES SAÍRAM NA 0114, e é o que estes testes agora prendem:
 *
 *   · a régua era o fim do mês da ÚLTIMA FOLHA FECHADA (`folha_status`, 0106).
 *     Sem folha fechada, a função não devolvia linha e o gráfico não existia em
 *     lugar nenhum. Hoje a régua é o dia de hoje;
 *   · havia um PISO DE 5 METAS por setor. Ele saiu, e setor com uma meta passou
 *     a desenhar — ver o teste que prende isso, e o cabeçalho da 0114, que
 *     registra o que a remoção custa em privacidade num setor pequeno.
 *
 * Sem linha para o setor — hoje isso quer dizer "este setor não tem meta" — o
 * modal segue exatamente como era: nenhum espaço reservado, nenhum "gráfico
 * vazio".
 *
 * A MESMA ROSCA está no CARD da squad, na grade (0114), em modo compacto. O que
 * é dela lá mora em `roscaNoCardDaSquad.test.tsx`.
 */

const { apiFetch, dados } = vi.hoisted(() => ({
  apiFetch: vi.fn(),
  dados: {
    avaliacoes: [] as unknown[],
    resumo: [] as unknown[],
  },
}))

function consulta(linhas: unknown[]) {
  const passo: Record<string, unknown> = {
    select: () => passo,
    eq: () => passo,
    order: () => passo,
    then: (ok: (r: { data: unknown[]; error: null }) => unknown) =>
      Promise.resolve({ data: linhas, error: null }).then(ok),
  }
  return passo
}

vi.mock('../../../shared/services/supabaseClient', () => ({
  supabase: {
    from: () => consulta(dados.avaliacoes),
    rpc: (fn: string) => consulta(fn === 'metas_resumo_por_setor' ? dados.resumo : []),
  },
}))

vi.mock('../../../shared/services/api', () => ({ apiFetch }))

import { ModalVerSquad } from '../components/ModalVerSquad'

function squad(over: Partial<Squad> = {}): Squad {
  return {
    id: 'sq-1',
    setor: 'Comercial',
    nome: 'Squad Leões',
    slogan: null,
    cor: '#314898',
    missao: 'Vender com método e cuidar do cliente até o fim.',
    valores: null,
    postura: null,
    dna: null,
    grito: null,
    lider: 'Ana Alves',
    vice: null,
    bandeira_path: null,
    ordem: 1,
    criado_por: null,
    created_at: '2026-01-01T00:00:00Z',
    ...over,
  }
}

function resumo(over: Partial<ResumoMetasSetor> = {}): ResumoMetasSetor {
  return {
    competencia: '2026-09-01',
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

function abrir(s: Squad = squad()) {
  return render(<ModalVerSquad squad={s} membros={[]} onFechar={() => {}} />)
}

beforeEach(() => {
  apiFetch.mockReset()
  apiFetch.mockResolvedValue({ url: 'https://exemplo/bandeira.png' })
  dados.avaliacoes = []
  dados.resumo = [resumo()]
})

describe('a rosca de metas no modal "Ver squad"', () => {
  it('aparece, e diz que é a situação de HOJE — não um retrato de mês fechado', async () => {
    /*
     * A RÉGUA MUDOU NA 0114. Era "retrato no fechamento da folha de Setembro de
     * 2026", e o efeito colateral era que, sem nenhuma folha fechada, a função
     * não devolvia linha e o gráfico não existia — o caso de quem abriu a tela e
     * não viu nada.
     *
     * O mês saiu da legenda de propósito: "hoje" não precisa de data, e manter
     * uma prometeria um recorte temporal que o número não tem mais.
     */
    abrir()
    expect(await screen.findByText(/Metas do setor/)).toBeInTheDocument()
    expect(screen.getByText(/Situação das metas hoje/i)).toBeInTheDocument()
    expect(screen.queryByText(/Setembro de 2026/)).toBeNull()
    expect(screen.queryByText(/fechamento da folha/i)).toBeNull()
  })

  it('fica ACIMA da missão da squad', async () => {
    // É o lugar pedido, e também o que faz sentido: o retrato do mês vem antes
    // do texto que não muda.
    const { container } = abrir()
    await screen.findByText(/Metas do setor/)
    const filhos = [...(container.querySelector('.sqv')?.children ?? [])]
    const iRosca = filhos.findIndex((n) => n.classList.contains('sqv-metas'))
    const iMissao = filhos.findIndex((n) => n.classList.contains('sqv-missao'))
    expect(iRosca).toBeGreaterThanOrEqual(0)
    expect(iMissao).toBeGreaterThan(iRosca)
  })

  it('cada desfecho traz a porcentagem E a contagem', async () => {
    // A porcentagem sozinha não basta: 1 meta em 500 arredonda para 0%, e "0%"
    // ao lado de uma fatia desenhada parece defeito.
    abrir()
    const legenda = await screen.findByRole('list', { name: /Composição das metas/ })
    const itens = [...legenda.querySelectorAll('li')].map((li) => li.textContent)
    expect(itens.join(' | ')).toMatch(/Alcançadas.*50%.*5/)
    expect(itens.join(' | ')).toMatch(/Em andamento.*20%.*2/)
    expect(itens.join(' | ')).toMatch(/Atrasadas.*20%.*2/)
    expect(itens.join(' | ')).toMatch(/Inconclusas.*10%.*1/)
  })

  it('o desfecho zerado não entra na legenda nem no desenho', async () => {
    abrir()
    await screen.findByText(/Metas do setor/)
    expect(screen.queryByText(/Não alcançadas/)).toBeNull()
  })

  it('as fatias somam 100% — a legenda é a tabela do gráfico', async () => {
    abrir()
    const legenda = await screen.findByRole('list', { name: /Composição das metas/ })
    const pcts = [...legenda.querySelectorAll('li')].map((li) => {
      const m = /(\d+)%/.exec(li.textContent ?? '')
      return m ? Number(m[1]) : 0
    })
    expect(pcts.reduce((s, p) => s + p, 0)).toBe(100)
  })

  it('a fatia de atrasadas leva hachura, porque a cor dela não separa do verde', async () => {
    // ΔE 3,8 em deuteranopia entre o laranja e o verde (medido). A textura é o
    // que impede os dois desfechos opostos de virarem a mesma fatia.
    const { container } = abrir()
    await screen.findByText(/Metas do setor/)
    expect(container.querySelector('pattern#sqv-hachura')).not.toBeNull()
    const comHachura = container.querySelectorAll('.sqv-rosca-hachura')
    expect(comHachura).toHaveLength(1)
  })

  it('o total de metas do retrato fica no miolo da rosca', async () => {
    const { container } = abrir()
    await screen.findByText(/Metas do setor/)
    expect(container.querySelector('.sqv-rosca-total')?.textContent).toBe('10')
  })
})

describe('quando não há retrato para mostrar', () => {
  it('setor sem meta nenhuma não tem gráfico — e a missão continua no lugar', async () => {
    /*
     * Era "sem mês fechado": a função não devolvia linha enquanto o RH não
     * fechasse uma folha. Desde a 0114 ela não olha mais a folha, e a lista
     * vazia passou a significar só uma coisa — este setor não tem meta.
     *
     * O piso de 5 metas por setor também saiu, então setor com UMA meta agora
     * desenha. O único caso sem gráfico é o de zero.
     */
    dados.resumo = []
    const { container } = abrir()
    expect(await screen.findByText(/Vender com método/)).toBeInTheDocument()
    expect(container.querySelector('.sqv-metas')).toBeNull()
    expect(screen.queryByText(/Metas do setor/)).toBeNull()
  })

  it('o setor desta squad sem linha não mostra o gráfico de outro setor', async () => {
    // A função devolve uma linha por setor; o modal é de UMA squad. Pegar a
    // primeira linha que viesse mostraria o retrato do Marketing no card do
    // Comercial.
    dados.resumo = [resumo({ setor: 'Marketing', alcancadas: 9, total: 9 })]
    const { container } = abrir()
    await screen.findByText(/Vender com método/)
    expect(container.querySelector('.sqv-metas')).toBeNull()
  })

  it('setor com UMA meta desenha — o piso de 5 saiu na 0114', async () => {
    /*
     * ⚠️ ESTE TESTE PRENDE UMA PERDA DE PRIVACIDADE, e está escrito assim de
     * propósito. O piso de 5 metas por setor (irmão do `nr1_agregado_pergunta`)
     * existia porque, numa área de duas pessoas, "1 inconclusa" tem dono óbvio
     * — e esta tela é aberta por qualquer autenticado, não só pelo RH.
     *
     * A remoção foi pedida e confirmada depois de o risco ser apontado. O que
     * resta de mitigação é que daqui saem só CONTAGENS: nem id, nem nome, nem
     * título de meta. Quem mexer nisto no futuro precisa ler a 0114 antes.
     */
    dados.resumo = [
      resumo({ alcancadas: 0, em_andamento: 0, atrasadas: 0, inconclusas: 1, nao_alcancadas: 0, total: 1 }),
    ]
    abrir()
    expect(await screen.findByText(/Metas do setor/)).toBeInTheDocument()
    expect(screen.getByText(/Inconclusas/)).toBeInTheDocument()
  })

  it('setor escrito com outra caixa ainda casa', async () => {
    dados.resumo = [resumo({ setor: 'comercial ' })]
    abrir()
    expect(await screen.findByText(/Metas do setor/)).toBeInTheDocument()
  })

  it('squad sem missão ainda mostra o gráfico', async () => {
    const { container } = abrir(squad({ missao: null }))
    await screen.findByText(/Metas do setor/)
    expect(container.querySelector('.sqv-metas')).not.toBeNull()
    expect(container.querySelector('.sqv-missao')).toBeNull()
  })
})
