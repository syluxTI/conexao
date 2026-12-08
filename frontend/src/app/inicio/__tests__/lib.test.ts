import { describe, expect, it } from 'vitest'
import { montarDashboard } from '../lib'
import type { DashContexto, DashFontes, PerfilDash } from '../lib'
import type { Ausencia } from '../../../modules/folgas/lib'
import type { Aceite, Politica } from '../../../modules/compliance/lib'

/*
 * A regra das filas de folga é a MESMA de `podeDecidir`
 * (backend/src/modules/folgas/folgas.service.ts:151), que já existe em duas cópias
 * (Express + Edge Function). Estes testes são o que segura a terceira, no frontend,
 * de divergir das outras duas.
 */

const EU = 'u-eu'
const LIDER = 'u-lider'
const COLAB = 'u-colab'

function ctx(over: Partial<DashContexto> = {}): DashContexto {
  return {
    papel: 'colaborador',
    funcao: null,
    meuId: EU,
    hoje: '2026-07-15', // quarta-feira
    previaAtiva: false,
    ...over,
  }
}

function ausencia(over: Partial<Ausencia> = {}): Ausencia {
  return {
    id: `a-${Math.abs(Number(over.data_inicio?.replaceAll('-', '') ?? 1))}-${over.user_id ?? 'x'}`,
    user_id: COLAB,
    tipo: 'folga',
    data_inicio: '2026-07-20',
    data_fim: '2026-07-20',
    periodo: 'dia_todo',
    status: 'pendente',
    ...over,
  } as Ausencia
}

function perfil(
  id: string,
  papel: PerfilDash['papel'],
  gestor_id: string | null = null,
): PerfilDash {
  return { id, nome: `Nome ${id}`, papel, gestor_id }
}

function politica(over: Partial<Politica> = {}): Politica {
  return {
    id: 'p1',
    chave: 'conduta',
    titulo: 'Código de conduta',
    categoria: null,
    obrigatoria: true,
    ativo: true,
    versao_atual_id: 'v2',
    created_at: '',
    updated_at: '',
    ...over,
  } as Politica
}

function aceite(politica_id: string, politica_versao_id: string): Aceite {
  return { id: `ac-${politica_versao_id}`, user_id: EU, politica_id, politica_versao_id } as Aceite
}

const cardPor = (m: ReturnType<typeof montarDashboard>, chave: string) =>
  m.cards.find((c) => c.chave === chave)

describe('montarDashboard — filas de folga por papel', () => {
  const perfis = [perfil(EU, 'lider'), perfil(COLAB, 'colaborador', EU), perfil(LIDER, 'lider')]

  it('o líder conta a fila inteira, e não só a dos liderados dele', () => {
    // Contava 1 — só o liderado. O roteamento por gestor deixou de barrar
    // (ver o cabeçalho de `decisao.ts`), e a fila do painel acompanha a da
    // tela: as duas saem da MESMA `podeDecidirAusencia`.
    const m = montarDashboard(
      {
        perfis,
        ausencias: [
          ausencia({ user_id: COLAB, status: 'pendente' }),
          ausencia({ user_id: LIDER, status: 'pendente', data_inicio: '2026-07-21' }),
          // Fora de `perfis` de propósito: dono sem papel conhecido fica fora
          // da conta, e essa parte da regra não mudou.
          ausencia({ user_id: 'u-fora', status: 'pendente', data_inicio: '2026-07-22' }),
        ],
      },
      ctx({ papel: 'lider' }),
    )
    expect(cardPor(m, 'folgas-fila')?.valor).toBe('2')
  })

  it('o RH entra na fila do colaborador que TEM gestor apontado', () => {
    // O gestor precisa ser OUTRA pessoa: no fixture, EU é gestor de COLAB.
    const deOutroGestor = 'u-de-outro'
    const m = montarDashboard(
      {
        perfis: [...perfis, perfil(deOutroGestor, 'colaborador', LIDER)],
        ausencias: [ausencia({ user_id: deOutroGestor, status: 'pendente' })],
      },
      ctx({ papel: 'rh' }),
    )
    expect(cardPor(m, 'folgas-fila')?.valor).toBe('1')
  })

  it('o RH entra na fila do colaborador SEM gestor apontado', () => {
    const orfao = 'u-orfao'
    const m = montarDashboard(
      {
        perfis: [...perfis, perfil(orfao, 'colaborador', null)],
        ausencias: [ausencia({ user_id: orfao, status: 'pendente' })],
      },
      ctx({ papel: 'rh' }),
    )
    expect(cardPor(m, 'folgas-fila')?.valor).toBe('1')
  })

  it('pedido de líder é do RH', () => {
    const fontes: DashFontes = {
      perfis,
      ausencias: [ausencia({ user_id: LIDER, status: 'pendente' })],
    }
    expect(cardPor(montarDashboard(fontes, ctx({ papel: 'rh' })), 'folgas-fila')?.valor).toBe('1')
  })

  it('o C-Level passou a ter card de fila de folgas — ele decide qualquer pedido', () => {
    const m = montarDashboard(
      { perfis, ausencias: [ausencia({ user_id: LIDER, status: 'pendente' })] },
      ctx({ papel: 'cfo' }),
    )
    expect(cardPor(m, 'folgas-fila')?.valor).toBe('1')
  })

  it('a função do financeiro conta a fila mesmo com papel de colaborador', () => {
    const m = montarDashboard(
      { perfis, ausencias: [ausencia({ user_id: LIDER, status: 'pendente' })] },
      ctx({ papel: 'colaborador', funcao: 'financeiro' }),
    )
    expect(cardPor(m, 'folgas-fila')?.valor).toBe('1')
  })

  it('colaborador sem função nenhuma continua sem o card', () => {
    const m = montarDashboard(
      { perfis, ausencias: [ausencia({ user_id: LIDER, status: 'pendente' })] },
      ctx({ papel: 'colaborador' }),
    )
    // Ausente, e não zerado: card com 0 fixo vira convite a procurar um botão
    // que não existe.
    expect(cardPor(m, 'folgas-fila')).toBeUndefined()
  })

  it('o próprio pedido não entra na fila de quem é da mesa', () => {
    const m = montarDashboard(
      { perfis, ausencias: [ausencia({ user_id: EU, status: 'pendente' })] },
      ctx({ papel: 'cfo' }),
    )
    expect(cardPor(m, 'folgas-fila')?.valor).toBe('0')
  })

  it('nunca conta a própria solicitação na fila', () => {
    const m = montarDashboard(
      { perfis, ausencias: [ausencia({ user_id: EU, status: 'pendente' })] },
      ctx({ papel: 'rh' }),
    )
    expect(cardPor(m, 'folgas-fila')?.valor).toBe('0')
  })

  it('dono com papel desconhecido fica fora da fila em vez de entrar por engano', () => {
    const m = montarDashboard(
      {
        perfis: [perfil(EU, 'rh')], // o dono não está no mapa
        ausencias: [ausencia({ user_id: 'u-fantasma', status: 'pendente' })],
      },
      ctx({ papel: 'rh' }),
    )
    expect(cardPor(m, 'folgas-fila')?.valor).toBe('0')
  })
})

describe('montarDashboard — métrica própria', () => {
  it('filtra pelo meu id mesmo quando o RLS devolve a empresa toda', () => {
    // Um RH logado recebe `ausencias` de todo mundo. O card "em análise" é PRÓPRIO:
    // sem o filtro por meuId ele contaria a empresa inteira — errado até sem prévia.
    const m = montarDashboard(
      {
        ausencias: [
          ausencia({ user_id: EU, status: 'pendente' }),
          ausencia({ user_id: COLAB, status: 'pendente', data_inicio: '2026-07-21' }),
          ausencia({ user_id: LIDER, status: 'aguardando_rh', data_inicio: '2026-07-22' }),
        ],
      },
      ctx({ papel: 'colaborador' }),
    )
    expect(cardPor(m, 'minhas-solicitacoes')?.valor).toBe('1')
  })

  it('sem data de contratação o card de saldo de recesso sai da tela', () => {
    const comAviso = montarDashboard(
      { saldoRecesso: { saldo: 0, aviso: 'Sem data de contrato' } },
      ctx(),
    )
    expect(cardPor(comAviso, 'saldo-recesso')).toBeUndefined()

    const ok = montarDashboard({ saldoRecesso: { saldo: 10 } }, ctx())
    expect(cardPor(ok, 'saldo-recesso')?.valor).toBe('10')
  })
})

describe('montarDashboard — pendências do colaborador', () => {
  it('política aceita numa versão antiga volta a contar como pendente', () => {
    const m = montarDashboard(
      {
        politicas: [politica({ versao_atual_id: 'v2' })],
        aceites: [aceite('p1', 'v1')], // aceitou a versão anterior
      },
      ctx(),
    )
    expect(cardPor(m, 'politicas-pendentes')?.valor).toBe('1')
  })

  it('política sem versão publicada não conta como pendente', () => {
    const m = montarDashboard(
      { politicas: [politica({ versao_atual_id: null })], aceites: [] },
      ctx(),
    )
    expect(cardPor(m, 'politicas-pendentes')?.valor).toBe('0')
  })

  it('teste já respondido sai da contagem de pendentes', () => {
    const m = montarDashboard({ testesFeitos: ['perfil', 'disc'] }, ctx())
    expect(cardPor(m, 'testes-pendentes')?.valor).toBe('2') // de 4 no total
  })
})

describe('montarDashboard — agregados de RH/C-Level', () => {
  it('prestador com desligamento sai do headcount de ativos', () => {
    const m = montarDashboard(
      {
        perfis: [perfil(EU, 'rh'), perfil(COLAB, 'colaborador'), perfil(LIDER, 'lider')],
        desligados: [LIDER],
      },
      ctx({ papel: 'rh' }),
    )
    expect(cardPor(m, 'ativos')?.valor).toBe('2')
  })

  it('taxa de metas sem nenhuma meta devolve travessão, não zero por cento', () => {
    const semMetas = montarDashboard({ metas: [] }, ctx({ papel: 'rh' }))
    expect(cardPor(semMetas, 'metas-taxa')?.valor).toBe('—')

    const comMetas = montarDashboard(
      { metas: [{ status: 'cumprida', data_venc: null }, { status: 'andamento', data_venc: null }] },
      ctx({ papel: 'rh' }),
    )
    expect(cardPor(comMetas, 'metas-taxa')?.valor).toBe('50%')
  })

  it('a taxa conta a entrega atrasada como cumprimento', () => {
    // O relatório de metas conta do mesmo jeito: a meta foi entregue, e é isso
    // que a taxa mede. O atraso aparece no bloco próprio da aba de Metas.
    const m = montarDashboard(
      { metas: [{ status: 'atrasada', data_venc: '2026-01-01' }, { status: 'inconclusa', data_venc: '2026-01-01' }] },
      ctx({ papel: 'rh' }),
    )
    expect(cardPor(m, 'metas-taxa')?.valor).toBe('50%')
  })
})

describe('montarDashboard — prazo do destaque', () => {
  it('conta os dias até o último dia útil do mês', () => {
    // Agosto/2026 termina numa segunda (31) — o último dia útil é o próprio 31.
    const m = montarDashboard({ destaqueDoMesEnviado: false }, ctx({ papel: 'lider', hoje: '2026-08-20' }))
    expect(cardPor(m, 'destaque-prazo')?.valor).toBe('11')
  })

  it('some com o card quando a indicação do mês já foi enviada', () => {
    const m = montarDashboard({ destaqueDoMesEnviado: true }, ctx({ papel: 'lider', hoje: '2026-08-20' }))
    expect(cardPor(m, 'destaque-prazo')).toBeUndefined()
  })
})

describe('montarDashboard — a etapa do CRO (0099)', () => {
  const pendencia = (m: ReturnType<typeof montarDashboard>) =>
    m.pendencias.find((p) => p.chave === 'todo-diarias-cro')

  it('quem tem a função CRO vê as diárias de evento que esperam por ele', () => {
    const m = montarDashboard({ diariasAguardandoCro: 3 }, ctx({ papel: 'cfo' }))
    expect(pendencia(m)).toMatchObject({
      titulo: '3 diárias de evento aguardando o CRO',
      para: '/financeiro?acesso=aprovador_cro',
    })
  })

  it('uma só, no singular', () => {
    const m = montarDashboard({ diariasAguardandoCro: 1 }, ctx({ papel: 'colaborador' }))
    expect(pendencia(m)?.titulo).toBe('1 diária de evento aguardando o CRO')
  })

  it('sem diária esperando — ou sem a fonte, que só existe para o CRO —, sem pendência', () => {
    expect(pendencia(montarDashboard({ diariasAguardandoCro: 0 }, ctx({ papel: 'cfo' })))).toBeUndefined()
    expect(pendencia(montarDashboard({}, ctx({ papel: 'cfo' })))).toBeUndefined()
  })
})

describe('montarDashboard — janela da semana', () => {
  it('ausência que começa antes da segunda e termina depois entra na semana', () => {
    const m = montarDashboard(
      {
        perfis: [perfil(COLAB, 'colaborador')],
        ausencias: [
          ausencia({ user_id: COLAB, status: 'aprovada', data_inicio: '2026-07-10', data_fim: '2026-07-20' }),
          ausencia({ user_id: COLAB, status: 'aprovada', data_inicio: '2026-08-01', data_fim: '2026-08-02' }),
        ],
      },
      ctx({ papel: 'rh', hoje: '2026-07-15' }),
    )
    expect(m.semana).toHaveLength(1)
  })

  it('só ausência aprovada entra na semana', () => {
    const m = montarDashboard(
      {
        perfis: [perfil(COLAB, 'colaborador')],
        ausencias: [
          ausencia({ user_id: COLAB, status: 'pendente', data_inicio: '2026-07-15', data_fim: '2026-07-15' }),
        ],
      },
      ctx({ papel: 'rh', hoje: '2026-07-15' }),
    )
    expect(m.semana).toHaveLength(0)
  })
})

describe('montarDashboard — prévia e papel nulo', () => {
  it('na prévia os cards de escopo agregado saem da tela', () => {
    // Prévia de LÍDER: a fila de aprovação é agregada (o banco responde com o
    // alcance do papel real), o prazo do destaque é próprio.
    const fontes: DashFontes = {
      perfis: [perfil(EU, 'lider'), perfil(COLAB, 'colaborador', EU)],
      ausencias: [ausencia({ user_id: COLAB, status: 'pendente' })],
      vagasAbertas: 3,
      metas: [],
      destaqueDoMesEnviado: false,
    }
    const normal = montarDashboard(fontes, ctx({ papel: 'lider', hoje: '2026-08-20' }))
    const previa = montarDashboard(
      fontes,
      ctx({ papel: 'lider', hoje: '2026-08-20', previaAtiva: true }),
    )

    expect(normal.omitidoPorPrevia).toBe(false)
    expect(cardPor(normal, 'folgas-fila')).toBeDefined()

    expect(previa.omitidoPorPrevia).toBe(true)
    expect(previa.cards.every((c) => c.escopo === 'proprio')).toBe(true)
    expect(cardPor(previa, 'folgas-fila')).toBeUndefined()
    // O card próprio continua: próprio é próprio em qualquer papel.
    expect(cardPor(previa, 'destaque-prazo')?.valor).toBe('11')
  })

  it('a tira da prévia não depende de as fontes agregadas terem sido buscadas', () => {
    // Regressão: `omitidoPorPrevia` era derivado da diferença entre cards criados
    // e filtrados. Como durante a prévia as fontes agregadas nem são buscadas, não
    // havia card para filtrar e a tira desaparecia — deixando a tela de líder/C-Level
    // vazia e sem nenhuma explicação. Agora vem do layout do papel exibido.
    const semFontes = montarDashboard({}, ctx({ papel: 'lider', previaAtiva: true }))
    expect(semFontes.cards).toHaveLength(0)
    expect(semFontes.omitidoPorPrevia).toBe(true)

    const cfo = montarDashboard({}, ctx({ papel: 'cfo', previaAtiva: true }))
    expect(cfo.omitidoPorPrevia).toBe(true)
  })

  it('prévia de colaborador não omite nada, porque ele não tem card agregado', () => {
    const previa = montarDashboard(
      { testesFeitos: [], ausencias: [ausencia({ user_id: EU, status: 'pendente' })] },
      ctx({ papel: 'colaborador', previaAtiva: true }),
    )
    expect(previa.omitidoPorPrevia).toBe(false)
    expect(cardPor(previa, 'minhas-solicitacoes')?.valor).toBe('1')
  })

  it('papel nulo devolve a tela mínima sem quebrar', () => {
    const m = montarDashboard({}, ctx({ papel: null }))
    expect(m.cards).toHaveLength(0)
    expect(m.subtitulo).toMatch(/papel/i)
    expect(m.pendencias.length).toBeGreaterThan(0)
  })

  it('fonte que falhou remove os cards dela em vez de mostrar travessão', () => {
    // `politicas`/`aceites` ausentes = a leitura falhou.
    const m = montarDashboard({ testesFeitos: [] }, ctx({ papel: 'colaborador' }))
    expect(cardPor(m, 'politicas-pendentes')).toBeUndefined()
    expect(cardPor(m, 'testes-pendentes')).toBeDefined()
  })
})

describe('montarDashboard — rótulos por papel', () => {
  it('o líder vê "visíveis" no card de vagas, porque o RLS esconde as sigilosas', () => {
    const doLider = montarDashboard({ vagasAbertas: 3 }, ctx({ papel: 'lider' }))
    const doRh = montarDashboard({ vagasAbertas: 3 }, ctx({ papel: 'rh' }))
    expect(cardPor(doLider, 'vagas-abertas')?.rotulo).toMatch(/visíve/i)
    expect(cardPor(doRh, 'vagas-abertas')?.rotulo).not.toMatch(/visíve/i)
  })

  it('cada papel tem seu próprio subtítulo', () => {
    const subs = (['colaborador', 'lider', 'rh', 'cfo'] as const).map(
      (papel) => montarDashboard({}, ctx({ papel })).subtitulo,
    )
    expect(new Set(subs).size).toBe(4)
  })
})

describe('painel do RH — itens da revisão', () => {
  const metas = [
    { status: 'cumprida', data_venc: '2026-05-01' },
    { status: 'andamento', data_venc: '2026-06-30' }, // vencida: passou de hoje
    { status: 'andamento', data_venc: '2026-07-20' }, // ainda em dia
    { status: 'andamento', data_venc: null }, // sem prazo: nunca vence
  ] as DashFontes['metas']

  it('o card de prestadores fala em "cadastrados", como o original', () => {
    // "ativos" era rótulo nosso; o original e a aba do Cadastro dizem
    // "Prestadores cadastrados".
    const m = montarDashboard(
      { perfis: [perfil(EU, 'rh'), perfil(COLAB, 'colaborador')], desligados: [] },
      ctx({ papel: 'rh' }),
    )
    expect(cardPor(m, 'ativos')?.rotulo).toBe('Prestadores cadastrados')
  })

  it('mostra as metas não alcançadas — vencidas sem conclusão', () => {
    const m = montarDashboard({ metas }, ctx({ papel: 'rh' }))
    expect(cardPor(m, 'metas-nao-alcancadas')?.valor).toBe('1')
  })

  it('meta cumprida depois do prazo não conta como não alcançada', () => {
    // Mesma regra da aba de Metas: entregar atrasado ainda é entregar.
    const m = montarDashboard(
      { metas: [{ status: 'cumprida', data_venc: '2026-01-01' }] as DashFontes['metas'] },
      ctx({ papel: 'rh' }),
    )
    expect(cardPor(m, 'metas-nao-alcancadas')?.valor).toBe('0')
  })

  it('meta fechada como atrasada também é entrega — não conta como não alcançada', () => {
    // `atrasada` é a entrega que veio fora do prazo. O card conta o que NÃO foi
    // entregue; somar o atraso aqui inflaria o número justamente com o trabalho
    // que o time acabou fazendo.
    const m = montarDashboard(
      { metas: [{ status: 'atrasada', data_venc: '2026-01-01' }] as DashFontes['metas'] },
      ctx({ papel: 'rh' }),
    )
    expect(cardPor(m, 'metas-nao-alcancadas')?.valor).toBe('0')
  })

  it('meta fechada como inconclusa conta como não alcançada', () => {
    const m = montarDashboard(
      { metas: [{ status: 'inconclusa', data_venc: '2026-01-01' }] as DashFontes['metas'] },
      ctx({ papel: 'rh' }),
    )
    expect(cardPor(m, 'metas-nao-alcancadas')?.valor).toBe('1')
  })

  it('o card de não alcançadas é só do RH', () => {
    // Como no original: o líder recebe "Metas vencendo (7 dias)", que é o que
    // ele ainda consegue evitar; o RH acompanha o acumulado do que já passou.
    for (const papel of ['colaborador', 'lider', 'cfo'] as const) {
      const m = montarDashboard({ metas }, ctx({ papel }))
      expect(cardPor(m, 'metas-nao-alcancadas'), papel).toBeUndefined()
    }
  })

  it('o subtítulo da semana nomeia o intervalo, não é texto fixo', () => {
    // hoje = quarta 15/07/2026 → semana de segunda 13 a domingo 19.
    const m = montarDashboard({}, ctx({ papel: 'rh' }))
    expect(m.semanaSubtitulo).toBe('Semana de 13 a 19 de julho')
  })

  it('o colaborador continua sem rótulo de semana — a janela dele é de 60 dias', () => {
    const m = montarDashboard({}, ctx({ papel: 'colaborador' }))
    expect(m.semanaSubtitulo).not.toMatch(/^Semana de/)
  })
})

/*
 * QUEM FOI DESLIGADO NÃO APARECE NO INÍCIO.
 *
 * O RLS de `ausencias`, `metas` e `fichas` não esconde a linha de um desligado
 * — e nem deveria: o RH precisa dela no histórico. O que não faz sentido é a
 * ex-colaboradora seguir ocupando o painel: o recesso dela em "Ausências desta
 * semana", o pedido dela na fila de folgas, a meta dela na taxa de cumprimento
 * e o contrato dela no custo mensal. A lista de ids vem de `desligados_ids()`
 * (0049), a mesma que o calendário de Folgas e o seletor do PDI já usam.
 */
describe('montarDashboard — quem foi desligado sai do painel', () => {
  const EX = 'u-ex'
  const perfis = [perfil(EU, 'rh'), perfil(COLAB, 'colaborador'), perfil(EX, 'colaborador')]

  it('a ausência aprovada de quem saiu não entra em "Ausências desta semana"', () => {
    // hoje = quarta 15/07/2026 → as duas caem na semana de 13 a 19.
    const m = montarDashboard(
      {
        perfis,
        desligados: [EX],
        ausencias: [
          ausencia({ user_id: COLAB, status: 'aprovada', data_inicio: '2026-07-16', data_fim: '2026-07-16' }),
          ausencia({ user_id: EX, status: 'aprovada', data_inicio: '2026-07-17', data_fim: '2026-07-17' }),
        ],
      },
      ctx({ papel: 'rh' }),
    )
    expect(m.semana.map((i) => i.nome)).toEqual([`Nome ${COLAB}`])
  })

  it('o pedido pendente de quem saiu não conta na fila de folgas', () => {
    const m = montarDashboard(
      {
        perfis,
        desligados: [EX],
        ausencias: [
          ausencia({ user_id: COLAB, status: 'pendente' }),
          ausencia({ user_id: EX, status: 'pendente', data_inicio: '2026-07-21' }),
        ],
      },
      ctx({ papel: 'rh' }),
    )
    expect(cardPor(m, 'folgas-fila')?.valor).toBe('1')
    expect(m.pendencias.find((p) => p.chave === 'todo-folgas')?.titulo).toBe('1 solicitação de folga')
  })

  it('a meta de quem saiu não entra na taxa de cumprimento nem nas não alcançadas', () => {
    const m = montarDashboard(
      {
        desligados: [EX],
        metas: [
          { user_id: COLAB, status: 'cumprida', data_venc: null },
          { user_id: EX, status: 'andamento', data_venc: '2026-01-01' }, // vencida, mas de quem saiu
        ],
      },
      ctx({ papel: 'rh' }),
    )
    expect(cardPor(m, 'metas-taxa')?.valor).toBe('100%')
    expect(cardPor(m, 'metas-nao-alcancadas')?.valor).toBe('0')
  })

  it('a meta do SETOR (sem dono) continua contando', () => {
    // `user_id` é NULL na meta de setor (0105); ela não é de ninguém que saiu.
    const m = montarDashboard(
      { desligados: [EX], metas: [{ user_id: null, status: 'andamento', data_venc: null }] },
      ctx({ papel: 'rh' }),
    )
    expect(cardPor(m, 'metas-taxa')?.valor).toBe('0%')
  })

  it('o contrato de quem saiu não entra no custo mensal do C-Level', () => {
    const m = montarDashboard(
      {
        desligados: [EX],
        valoresMensais: [
          { user_id: COLAB, valor_mensal: 4000 },
          { user_id: EX, valor_mensal: 9000 },
        ],
      },
      ctx({ papel: 'cfo' }),
    )
    expect(cardPor(m, 'custo-mensal')?.valor).toBe('R$ 4 mil')
  })

  it('sem a lista de desligados, ninguém é escondido', () => {
    // A fonte falhou: melhor mostrar todo mundo do que sumir com gente da casa
    // — a mesma escolha do calendário de Folgas.
    const m = montarDashboard(
      {
        perfis,
        ausencias: [
          ausencia({ user_id: EX, status: 'aprovada', data_inicio: '2026-07-17', data_fim: '2026-07-17' }),
        ],
      },
      ctx({ papel: 'rh' }),
    )
    expect(m.semana).toHaveLength(1)
  })
})
