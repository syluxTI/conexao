import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * A LISTA DE DESLIGADOS CHEGA A QUEM VÊ O TIME, não só ao RH.
 *
 * Até aqui `buscarFontes` lia a tabela `desligamentos` direto, e só para
 * RH/C-Level — a policy (0004) devolve zero linhas ao líder. Sem a lista, o
 * líder via o pedido de folga e a ausência de um liderado que já saiu. A
 * leitura passa a ser pela `desligados_ids()` (0049), que entrega só os ids a
 * qualquer autenticado, como o calendário de Folgas e o PDI já fazem.
 */

const { chamadas } = vi.hoisted(() => ({
  chamadas: { from: [] as string[], rpc: [] as string[], selects: {} as Record<string, string> },
}))

function consulta(tabela: string) {
  const passo: Record<string, unknown> = {
    select: (colunas: string) => {
      chamadas.selects[tabela] = colunas
      return passo
    },
    eq: () => passo,
    in: () => passo,
    neq: () => passo,
    then: (ok: (r: { data: unknown[]; error: null; count: number }) => unknown) =>
      Promise.resolve({ data: [], error: null, count: 0 }).then(ok),
  }
  return passo
}

vi.mock('../../../shared/services/supabaseClient', () => ({
  supabase: {
    from: (tabela: string) => {
      chamadas.from.push(tabela)
      return consulta(tabela)
    },
    rpc: (fn: string) => {
      chamadas.rpc.push(fn)
      return consulta(fn)
    },
  },
}))

vi.mock('../../../shared/services/api', () => ({
  apiFetch: () => Promise.resolve({ saldo: 0 }),
}))

const { buscarFontes } = await import('../fontes')

beforeEach(() => {
  chamadas.from = []
  chamadas.rpc = []
  chamadas.selects = {}
})

describe('buscarFontes — a lista de desligados', () => {
  it('o líder recebe a lista de desligados', async () => {
    const { fontes } = await buscarFontes('lider', 'lider', 'u-lider')
    expect(chamadas.rpc).toContain('desligados_ids')
    expect(fontes.desligados).toEqual([])
  })

  it('o RH lê os ids pela função, não pela tabela de desligamentos', async () => {
    await buscarFontes('rh', 'rh', 'u-rh')
    expect(chamadas.rpc).toContain('desligados_ids')
    expect(chamadas.from).not.toContain('desligamentos')
  })

  it('quem tem a função do financeiro também recebe a lista', async () => {
    await buscarFontes('colaborador', 'colaborador', 'u-fin', 'financeiro')
    expect(chamadas.rpc).toContain('desligados_ids')
  })

  it('o colaborador comum não pede a lista — não vê ninguém além de si', async () => {
    await buscarFontes('colaborador', 'colaborador', 'u-colab')
    expect(chamadas.rpc).not.toContain('desligados_ids')
  })

  it('metas e fichas trazem o dono, para o painel saber de quem é cada linha', async () => {
    await buscarFontes('cfo', 'cfo', 'u-cfo')
    expect(chamadas.selects['metas']).toMatch(/\buser_id\b/)
    expect(chamadas.selects['fichas']).toMatch(/\buser_id\b/)
  })
})
