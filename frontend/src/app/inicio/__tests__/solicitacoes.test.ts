import { describe, expect, it } from 'vitest'
import { montarDashboard } from '../lib'
import type { DashContexto, SolicitacaoDash } from '../lib'

/*
 * O ALERTA DE SOLICITAÇÕES NO PAINEL INÍCIO (§16).
 *
 * Não há e-mail nem agendador neste projeto, então "avisar o CFO" acontece
 * aqui: um card e uma pendência montados a cada carga do painel. Como o prazo
 * de 48h é comparado com a data injetada em `ctx.hoje`, o teste não depende do
 * relógio da máquina — que é o ponto de o dashboard receber a data por fora.
 */

const HOJE = '2026-08-14'

function ctx(over: Partial<DashContexto> = {}): DashContexto {
  return { papel: 'cfo', funcao: null, meuId: 'u-eu', hoje: HOJE, previaAtiva: false, ...over }
}

function solicitacao(over: Partial<SolicitacaoDash> = {}): SolicitacaoDash {
  return { status: 'aguardando_aprovacao', prazo_em: '2026-08-20T10:00:00.000Z', ...over }
}

/** A pendência da fila, se ela foi montada. */
function fila(papel: DashContexto['papel'], solicitacoes: SolicitacaoDash[]) {
  return montarDashboard({ solicitacoes }, ctx({ papel })).pendencias.find(
    (p) => p.chave === 'todo-solicitacoes',
  )
}

describe('fila de aprovação no painel do C-Level', () => {
  it('mostra quantas solicitações esperam decisão', () => {
    const modelo = montarDashboard({ solicitacoes: [solicitacao(), solicitacao()] }, ctx())
    const card = modelo.cards.find((c) => c.chave === 'solicitacoes-fila')
    expect(card?.valor).toBe('2')
  })

  it('não conta como fila o que já foi aprovado', () => {
    const modelo = montarDashboard(
      { solicitacoes: [solicitacao(), solicitacao({ status: 'aprovada' })] },
      ctx(),
    )
    expect(modelo.cards.find((c) => c.chave === 'solicitacoes-fila')?.valor).toBe('1')
  })

  it('pinta o card de verde quando a fila está limpa', () => {
    // Fila vazia é boa notícia; laranja permanente ensinaria a ignorar a cor.
    const modelo = montarDashboard({ solicitacoes: [] }, ctx())
    expect(modelo.cards.find((c) => c.chave === 'solicitacoes-fila')?.cor).toBe('green')
  })

  it('some quando a fonte falhou, em vez de mostrar zero', () => {
    // `undefined` é fonte que não respondeu — dizer "0 na fila" seria inventar.
    const modelo = montarDashboard({}, ctx())
    expect(modelo.cards.find((c) => c.chave === 'solicitacoes-fila')).toBeUndefined()
  })

  it('o RH não recebe o card da fila — ele não assina', () => {
    const modelo = montarDashboard({ solicitacoes: [solicitacao()] }, ctx({ papel: 'rh' }))
    expect(modelo.cards.find((c) => c.chave === 'solicitacoes-fila')).toBeUndefined()
  })

  it('o líder e o colaborador não veem a fila da empresa', () => {
    for (const papel of ['lider', 'colaborador'] as const) {
      expect(fila(papel, [solicitacao()])).toBeUndefined()
    }
  })
})

describe('prazo de 48h na pendência', () => {
  it('avisa que a fila está dentro do prazo quando nada venceu', () => {
    const item = fila('cfo', [solicitacao({ prazo_em: '2026-08-20T10:00:00.000Z' })])
    expect(item?.subtitulo).toBe('1 na fila, dentro do prazo de 48h')
    expect(item?.cor).toBe('yellow')
  })

  it('destaca quantas estouraram o prazo', () => {
    const item = fila('cfo', [
      solicitacao({ prazo_em: '2026-08-11T10:00:00.000Z' }),
      solicitacao({ prazo_em: '2026-08-20T10:00:00.000Z' }),
    ])
    expect(item?.subtitulo).toBe('2 na fila · 1 com o prazo de 48h vencido')
    expect(item?.cor).toBe('orange')
  })

  it('não conta como vencida a que expira ainda hoje', () => {
    // O painel recebe a data, não a hora. Chamar de vencida a que expira às 23h
    // de hoje seria adiantar o relógio contra quem ainda tem o dia inteiro.
    const item = fila('cfo', [solicitacao({ prazo_em: `${HOJE}T23:00:00.000Z` })])
    expect(item?.subtitulo).toBe('1 na fila, dentro do prazo de 48h')
  })

  it('não cobra prazo de solicitação já decidida', () => {
    const item = fila('cfo', [solicitacao({ status: 'aprovada', prazo_em: '2026-08-01T10:00:00.000Z' })])
    expect(item).toBeUndefined()
  })

  it('não mostra a pendência com a fila vazia', () => {
    expect(fila('cfo', [])).toBeUndefined()
  })

  it('o RH também é avisado da fila, mesmo sem o card', () => {
    // Ele não assina, mas depende da decisão para tocar o processo adiante.
    expect(fila('rh', [solicitacao()])?.titulo).toBe('Solicitações aguardando o CFO')
  })
})

describe('entrega do prêmio', () => {
  const aprovada = solicitacao({ status: 'aprovada' })

  /*
   * NÃO HÁ MAIS PENDÊNCIA DE ENTREGA NO INÍCIO, para papel nenhum.
   *
   * Marcar como recebida virou alçada do FINANCEIRO, que é uma FUNÇÃO — e
   * função não tem painel de início, por decisão de projeto (ver `HomePage`).
   * Manter o lembrete no RH o mandaria a uma tela sem o botão.
   *
   * O teste varre TODOS os papéis em vez de conferir só o RH: assim, se alguém
   * reintroduzir a pendência para qualquer um deles, isto fica vermelho.
   */
  it('nenhum papel é cobrado de confirmar entrega — a alçada é de uma função', () => {
    for (const papel of ['colaborador', 'lider', 'rh', 'cfo'] as const) {
      const modelo = montarDashboard({ solicitacoes: [aprovada] }, ctx({ papel }))
      expect(
        modelo.pendencias.find((p) => p.chave === 'todo-solicitacoes-recebidas'),
      ).toBeUndefined()
    }
  })
})

describe('prévia "ver como" do RH', () => {
  it('descarta o card da fila, que é agregado', () => {
    // O banco responde pelo papel REAL; mostrar o número na prévia inventaria
    // o que o outro papel enxerga.
    const modelo = montarDashboard(
      { solicitacoes: [solicitacao()] },
      ctx({ papel: 'cfo', previaAtiva: true }),
    )
    expect(modelo.cards.find((c) => c.chave === 'solicitacoes-fila')).toBeUndefined()
  })
})
