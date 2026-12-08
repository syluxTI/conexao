import { describe, expect, it } from 'vitest'
import {
  casarPessoa,
  chaveNome,
  COMPETENCIAS,
  derivarCompetencias,
  derivarPerfil,
  escoreDoNivel,
  interpretarProfiler,
  ProfilerInvalido,
  TALENTOS,
} from '../solidesProfiler'
import {
  comEspacosExplicitos,
  embaralhar,
  fragmentarEmPalavras,
  separarCapitular,
  NIVEIS_COMPETENCIA_PADRAO,
  NIVEIS_TALENTO_PADRAO,
  relatorioRegular,
} from './fixtures/profilerRegular'

/* ─────────────────────────────── Geometria ─────────────────────────────── */

describe('leitura geométrica do relatório', () => {
  it('pareia cada competência com o nível pela proximidade vertical, e não pela ordem dos itens', () => {
    const emOrdem = interpretarProfiler(relatorioRegular())
    const embaralhado = interpretarProfiler(embaralhar(relatorioRegular()))
    expect(embaralhado).toEqual(emOrdem)
  })

  it('lê o relatório mesmo quando o extrator fragmenta o texto palavra por palavra', () => {
    // Marcadores de duas palavras ("Neste momento", "INDICADORES DE
    // COMPETÊNCIAS") não existem dentro de nenhum item quando a fragmentação é
    // por palavra: procurar na linha reconstruída é o que salva.
    const inteiro = interpretarProfiler(relatorioRegular())
    const emPalavras = interpretarProfiler(fragmentarEmPalavras(relatorioRegular()))
    expect(emPalavras).toEqual(inteiro)
  })

  it('lê o relatório fragmentado E embaralhado, que é o pior caso do extrator', () => {
    const inteiro = interpretarProfiler(relatorioRegular())
    const pior = interpretarProfiler(embaralhar(fragmentarEmPalavras(relatorioRegular())))
    expect(pior).toEqual(inteiro)
  })

  it('agrupa a linha pela base, e não pelo centro, para não perder os espaços de altura zero', () => {
    // O pdf.js entrega o espaço entre palavras como um item de altura ZERO.
    // Agrupado pelo centro visual, ele cai numa linha à parte e "Modelo de
    // Relatório" + ":" + " " + "REGULAR" vira "Modelo de Relatório : REGULAR".
    const inteiro = interpretarProfiler(relatorioRegular())
    const comEspacos = interpretarProfiler(
      embaralhar(comEspacosExplicitos(fragmentarEmPalavras(relatorioRegular()))),
    )
    expect(comEspacos).toEqual(inteiro)
  })

  it('devolve as vinte competências na ordem do catálogo, com o nível como está escrito', () => {
    const r = interpretarProfiler(relatorioRegular())
    expect(r.competencias.map((c) => c.nome)).toEqual([...COMPETENCIAS])
    expect(r.competencias.map((c) => c.nivel)).toEqual(NIVEIS_COMPETENCIA_PADRAO)
  })

  it('não confunde os rótulos numerados do gráfico com os da seção de indicadores', () => {
    // A página do gráfico repete 11 rótulos no mesmo formato `N Nome`: varrer o
    // documento inteiro acharia 31, não 20.
    const com = interpretarProfiler(relatorioRegular({ comGraficoDeCompetencias: true }))
    const sem = interpretarProfiler(relatorioRegular({ comGraficoDeCompetencias: false }))
    expect(com.competencias).toEqual(sem.competencias)
    expect(com.competencias).toHaveLength(20)
  })

  it('casa cada fator com o perfil da mesma coluna, mesmo com os itens fora de ordem', () => {
    const r = interpretarProfiler(embaralhar(relatorioRegular()))
    expect(r.fatoresExatos).toEqual({
      Executor: 32.8,
      Comunicador: 24.35,
      Planejador: 21.33,
      Analista: 21.53,
    })
  })

  it('reconhece o rótulo do fator mesmo com a capitular num item separado', () => {
    // O pdf.js parte "Executor" em "E" + "xecutor" nestes relatórios. Os quatro
    // rótulos partilham a mesma linha de base, então não basta reconstruir a
    // linha: é preciso separar as COLUNAS pelo vão entre elas.
    const r = interpretarProfiler(embaralhar(separarCapitular(relatorioRegular())))
    expect(r.fatoresExatos).toEqual({
      Executor: 32.8,
      Comunicador: 24.35,
      Planejador: 21.33,
      Analista: 21.53,
    })
    expect(r.perfil).toBe('Executor')
  })

  it('sobrevive a todas as deformações do extrator ao mesmo tempo', () => {
    const inteiro = interpretarProfiler(relatorioRegular())
    const pior = interpretarProfiler(
      embaralhar(comEspacosExplicitos(separarCapitular(fragmentarEmPalavras(relatorioRegular())))),
    )
    expect(pior).toEqual(inteiro)
  })

  it('ignora a inicial do avatar solta acima do nome na primeira página', () => {
    const r = interpretarProfiler(relatorioRegular({ nome: 'Fulana de Tal' }))
    expect(r.nome).toBe('Fulana de Tal')
  })

  it('lê nome, e-mail e a data em que o profiler foi respondido', () => {
    const r = interpretarProfiler(
      relatorioRegular({ nome: 'Beltrano Souza', email: 'beltrano@exemplo.test', data: '14/05/2026' }),
    )
    expect(r.nome).toBe('Beltrano Souza')
    expect(r.email).toBe('beltrano@exemplo.test')
    expect(r.realizadoEm).toBe('2026-05-14')
  })

  it('lê as treze áreas de talento na ordem do catálogo', () => {
    const r = interpretarProfiler(relatorioRegular())
    expect(r.talentos.map((t) => t.nome)).toEqual([...TALENTOS])
    expect(r.talentos.map((t) => t.nivel)).toEqual(NIVEIS_TALENTO_PADRAO)
  })
})

/* ─────────────── Caractere que o extrator não conseguiu decodificar ─────── */

describe('ligadura tipográfica que o pdf.js não decodifica', () => {
  // Os relatórios usam ligaduras ("fi" em "Perfil"), e o pdf.js NÃO consegue
  // mapear esse glifo em nenhuma configuração — devolve U+0000, que o
  // adaptador converte no caractere de substituição U+FFFD. Medido: acontece
  // 1060 vezes nos 40 relatórios. O MuPDF acerta, mas é AGPL e está fora.
  const PERDIDO = '�'

  it('reconhece a competência mesmo com um caractere perdido no meio do nome', () => {
    // "Perfil Técnico" chega como "Per<perdido>l Técnico" em TODOS os 40.
    const paginas = relatorioRegular()
    const pagina = paginas.find((p) => p.numero === 6)!
    pagina.itens = pagina.itens.map((i) =>
      i.texto === '7 Perfil Técnico' ? { ...i, texto: `7 Per${PERDIDO}l Técnico` } : i,
    )
    const r = interpretarProfiler(paginas)
    expect(r.competencias[6].nome).toBe('Perfil Técnico')
  })

  it('recusa quando o caractere perdido torna o nome ambíguo no catálogo', () => {
    // Só vale reconstruir quando UMA entrada do catálogo fechado casa. Se duas
    // casassem, escolher seria adivinhar.
    const paginas = relatorioRegular()
    const pagina = paginas.find((p) => p.numero === 6)!
    pagina.itens = pagina.itens.map((i) =>
      i.texto === '7 Perfil Técnico' ? { ...i, texto: `7 ${PERDIDO}` } : i,
    )
    expect(() => interpretarProfiler(paginas)).toThrow(ProfilerInvalido)
  })

  it('aceita o e-mail com caractere perdido e avisa que o texto veio incompleto', () => {
    // 1 dos 40: "paulofilmaking@gmail.com". Recusar o relatório inteiro por
    // causa do e-mail seria jogar fora um laudo perfeitamente legível — e o
    // e-mail é só uma pista de casamento, que o RH confirma na tela.
    const r = interpretarProfiler(
      relatorioRegular({ email: `paulo${PERDIDO}lmaking@gmail.com` }),
    )
    expect(r.email).toBe(`paulo${PERDIDO}lmaking@gmail.com`)
    expect(r.textoIncompleto).toBe(true)
  })

  it('marca o relatório como completo quando nada se perdeu', () => {
    expect(interpretarProfiler(relatorioRegular()).textoIncompleto).toBe(false)
  })

  it('não casa por e-mail quando o e-mail veio incompleto', () => {
    // Um e-mail com buraco não pode casar por acidente com ninguém.
    const c = casarPessoa(
      { nome: 'Paulo Roberto de Souza Mendes', email: `paulo${PERDIDO}lmaking@gmail.com` },
      [{ id: 'u-paulo', nome: 'Paulo Roberto de Souza Mendes', email: 'paulofilmaking@gmail.com' }],
    )
    expect(c).toEqual({ user_id: 'u-paulo', confianca: 'nome' })
  })
})

/* ───────────────────────────── Perfil composto ──────────────────────────── */

describe('perfil predominante', () => {
  it('aceita perfil composto e trata o primeiro token como dominante', () => {
    // 31 dos 40 relatórios reais trazem perfis equalizados ("Comunicador Executor").
    const r = interpretarProfiler(
      relatorioRegular({ perfil: 'Comunicador Executor', pcts: [28.49, 33.85, 17.49, 20.17] }),
    )
    expect(r.perfil).toBe('Comunicador Executor')
    expect(r.perfilDominante).toBe('Comunicador')
  })

  it('preserva o perfil simples quando o relatório traz um só', () => {
    const r = interpretarProfiler(relatorioRegular({ perfil: 'Executor' }))
    expect(r.perfil).toBe('Executor')
    expect(r.perfilDominante).toBe('Executor')
  })

  it('recusa perfil com token fora dos quatro do Sólides', () => {
    expect(() => interpretarProfiler(relatorioRegular({ perfil: 'Executor Diplomata' }))).toThrow(
      ProfilerInvalido,
    )
  })
})

/* ──────────────────────────────── Recusas ──────────────────────────────── */

describe('o parser recusa em vez de adivinhar', () => {
  it('recusa relatório que não seja do modelo REGULAR', () => {
    expect(() => interpretarProfiler(relatorioRegular({ modelo: 'COMPLETO' }))).toThrow(
      /REGULAR/i,
    )
  })

  it('recusa quando não encontra exatamente vinte competências', () => {
    const paginas = relatorioRegular()
    const pagina = paginas.find((p) => p.numero === 6)!
    pagina.itens = pagina.itens.filter((i) => !i.texto.startsWith('7 Perfil Técnico'))
    expect(() => interpretarProfiler(paginas)).toThrow(ProfilerInvalido)
  })

  it('recusa nível fora do vocabulário fechado do Sólides', () => {
    const niveis = [...NIVEIS_COMPETENCIA_PADRAO]
    niveis[0] = 'RAZOÁVEL'
    expect(() => interpretarProfiler(relatorioRegular({ competencias: niveis }))).toThrow(
      ProfilerInvalido,
    )
  })

  it('recusa quando os quatro fatores não somam cem', () => {
    expect(() =>
      interpretarProfiler(relatorioRegular({ pcts: [50.0, 24.35, 21.33, 21.53] })),
    ).toThrow(/soma/i)
  })

  it('recusa quando falta a seção de áreas de talento', () => {
    const paginas = relatorioRegular().filter((p) => p.numero !== 7)
    expect(() => interpretarProfiler(paginas)).toThrow(ProfilerInvalido)
  })

  it('recusa quando o e-mail do relatório é inválido', () => {
    expect(() => interpretarProfiler(relatorioRegular({ email: 'sem-arroba' }))).toThrow(
      ProfilerInvalido,
    )
  })
})

/* ─────────────────────────────── Escala ────────────────────────────────── */

describe('escala de níveis', () => {
  it('trata NORMAL ALTA e NORMAL ALTO como o mesmo nível', () => {
    // A flexão acompanha o substantivo ("Tolerância" alta, "Planejamento" alto):
    // é concordância, não intensidade diferente.
    expect(escoreDoNivel('NORMAL ALTA')).toBe(escoreDoNivel('NORMAL ALTO'))
  })

  it('ordena a escala do extremamente baixo ao extremamente alto', () => {
    const ordem = [
      'EXTREMAMENTE BAIXA',
      'MUITO BAIXA',
      'BAIXA',
      'NORMAL BAIXA',
      'NORMAL ALTA',
      'ALTA',
      'MUITO ALTA',
      'EXTREMAMENTE ALTA',
    ].map(escoreDoNivel)
    expect(ordem).toEqual([1, 2, 3, 4, 5, 6, 7, 8])
  })

  it('devolve zero para nível fora do vocabulário', () => {
    expect(escoreDoNivel('RAZOÁVEL')).toBe(0)
  })
})

/* ───────────────────────────── Derivações ──────────────────────────────── */

describe('forças e pontos de atenção', () => {
  it('marca como força toda competência ALTA ou acima', () => {
    const r = interpretarProfiler(relatorioRegular())
    const forcas = derivarCompetencias(r).filter((c) => c.eh_forca).map((c) => c.nome)
    expect(forcas).toEqual([
      'Empatia',
      'Capacidade de ouvir',
      'Perfil Técnico',
      'Organização',
      'Detalhismo',
      'Orientado por resultado',
    ])
  })

  it('garante três forças quando nenhuma competência alcança ALTA', () => {
    // Dois dos 40 relatórios reais não têm nenhuma competência acima da faixa
    // normal. A seção se chama "Top forças naturais" — elas têm topo, ele só
    // não cruza um limiar absoluto.
    const niveis = COMPETENCIAS.map(() => 'NORMAL BAIXA')
    niveis[2] = 'NORMAL ALTA'
    niveis[5] = 'NORMAL ALTA'
    niveis[9] = 'NORMAL ALTA'
    const r = interpretarProfiler(relatorioRegular({ competencias: niveis }))
    const forcas = derivarCompetencias(r).filter((c) => c.eh_forca).map((c) => c.nome)
    expect(forcas).toEqual(['Empatia', 'Condescendência', 'Rigorosidade'])
  })

  it('marca ponto de atenção a partir de NORMAL BAIXA, no máximo cinco', () => {
    // O critério absoluto (≤ BAIXA) deixaria 37 dos 40 relatórios sem nenhum.
    const r = interpretarProfiler(relatorioRegular())
    const atencao = derivarCompetencias(r).filter((c) => c.eh_gap_critico).map((c) => c.nome)
    expect(atencao).toHaveLength(5)
    expect(atencao).toContain('Dominância')
    expect(atencao).toContain('Multitarefas')
  })

  it('não inventa ponto de atenção em quem não tem competência abaixo da faixa esperada', () => {
    const niveis = COMPETENCIAS.map(() => 'NORMAL ALTA')
    const r = interpretarProfiler(relatorioRegular({ competencias: niveis }))
    expect(derivarCompetencias(r).filter((c) => c.eh_gap_critico)).toEqual([])
  })

  it('preserva o nível escrito no relatório, sem normalizar o gênero', () => {
    const r = interpretarProfiler(relatorioRegular())
    const porNome = new Map(derivarCompetencias(r).map((c) => [c.nome, c.nivel]))
    expect(porNome.get('Tolerância')).toBe('NORMAL ALTA')
    expect(porNome.get('Planejamento')).toBe('NORMAL ALTO')
  })
})

describe('talento e áreas aderentes', () => {
  it('talento traz as áreas do nível mais alto da pessoa', () => {
    const d = derivarPerfil(interpretarProfiler(relatorioRegular()))
    expect(d.talento).toBe('Competidor')
  })

  it('talento reúne todas as áreas quando várias empatam no nível máximo', () => {
    // Sem corte em top-N: desempatar dentro de um empate exigiria um critério
    // que o relatório não fornece.
    const niveis = [...NIVEIS_TALENTO_PADRAO]
    niveis[0] = 'EXTREMAMENTE ALTO'
    const d = derivarPerfil(interpretarProfiler(relatorioRegular({ talentos: niveis })))
    expect(d.talento).toBe('Comandante · Competidor')
  })

  it('aderentes traz as demais áreas ALTO ou acima, sem repetir o talento', () => {
    const d = derivarPerfil(interpretarProfiler(relatorioRegular()))
    expect(d.aderentes).toBe('Administrador, Vendedor, Diplomata, Estrategista')
  })

  it('deixa aderentes nulo quando nenhuma outra área alcança ALTO', () => {
    const niveis = TALENTOS.map(() => 'BAIXO')
    niveis[1] = 'ALTO'
    const d = derivarPerfil(interpretarProfiler(relatorioRegular({ talentos: niveis })))
    expect(d.talento).toBe('Competidor')
    expect(d.aderentes).toBeNull()
  })
})

describe('perfil derivado para a tabela solides_perfil', () => {
  it('grava o perfil completo e arredonda os fatores para inteiro', () => {
    const d = derivarPerfil(
      interpretarProfiler(
        relatorioRegular({ perfil: 'Comunicador Executor', pcts: [28.49, 33.85, 17.49, 20.17] }),
      ),
    )
    expect(d.perfil).toBe('Comunicador Executor')
    expect(d.fator_executor).toBe(28)
    expect(d.fator_comunicador).toBe(34)
    expect(d.fator_planejador).toBe(17)
    expect(d.fator_analista).toBe(20)
  })

  it('usa a data do profiler como atualizado_em, não a data da importação', () => {
    const d = derivarPerfil(interpretarProfiler(relatorioRegular({ data: '31/07/2026' })))
    expect(d.atualizado_em).toBe('2026-07-31')
  })
})

/* ─────────────────────── Casamento com o colaborador ───────────────────── */

const PESSOAS = [
  { id: 'u-beatriz', nome: 'Beatriz Cavalcante de Castro', email: 'beatriz.brleducacao@gmail.com' },
  { id: 'u-dulce', nome: 'Dulce Ribeiro Leite Martins', email: 'rh@brleducacao.com.br' },
  { id: 'u-khaled-ti', nome: null, email: 'conta.ti@exemplo.test' },
  { id: 'u-khaled', nome: 'Khaled Ahmed Rodrigues Marques Valdivino', email: 'khaled.ahmed.1022@gmail.com' },
  { id: 'u-vic-1', nome: 'Victoria Rodrigues de Menezes', email: 'contatovicrdm@gmail.com' },
  { id: 'u-vic-2', nome: 'Victoria Rodrigues de Menezes', email: 'viicrdm@gmail.com' },
]

describe('casamento do relatório com a pessoa cadastrada', () => {
  it('casa pelo e-mail de login idêntico', () => {
    const c = casarPessoa(
      { nome: 'Beatriz', email: 'beatriz.brleducacao@gmail.com' },
      PESSOAS,
    )
    expect(c).toEqual({ user_id: 'u-beatriz', confianca: 'email' })
  })

  it('casa por nome quando o e-mail do relatório é pessoal e não está cadastrado', () => {
    // 15 dos 40 relatórios caem aqui.
    const c = casarPessoa(
      { nome: 'Dulce Ribeiro Leite Martins', email: 'dulce.ribeiro.l.m@gmail.com' },
      PESSOAS,
    )
    expect(c).toEqual({ user_id: 'u-dulce', confianca: 'nome' })
  })

  it('ignora acento e caixa ao comparar nomes', () => {
    const c = casarPessoa(
      { nome: 'KHALED AHMED RODRIGUES MARQUES VALDIVINO', email: 'outro@exemplo.test' },
      PESSOAS,
    )
    expect(c).toEqual({ user_id: 'u-khaled', confianca: 'nome' })
  })

  it('marca conflito quando o e-mail aponta uma pessoa e o nome aponta outra', () => {
    // O caso real: o relatório do Khaled traz conta.ti@exemplo.test, que é a
    // OUTRA conta dele. Gravar pelo e-mail escreveria na pessoa errada.
    const c = casarPessoa(
      { nome: 'Khaled Ahmed Rodrigues Marques Valdivino', email: 'conta.ti@exemplo.test' },
      PESSOAS,
    )
    expect(c).toEqual({ user_id: null, confianca: 'conflito' })
  })

  it('marca ambígua quando duas contas têm o mesmo nome normalizado', () => {
    const c = casarPessoa(
      { nome: 'Victoria Rodrigues de Menezes', email: 'nao-cadastrado@exemplo.test' },
      PESSOAS,
    )
    expect(c).toEqual({ user_id: null, confianca: 'ambigua' })
  })

  it('prefere o e-mail quando ele e o nome apontam para a mesma pessoa', () => {
    const c = casarPessoa(
      { nome: 'Victoria Rodrigues de Menezes', email: 'contatovicrdm@gmail.com' },
      PESSOAS,
    )
    expect(c).toEqual({ user_id: 'u-vic-1', confianca: 'email' })
  })

  it('não casa ninguém quando o relatório é de alguém ainda não cadastrado', () => {
    const c = casarPessoa({ nome: 'Ravell Nava', email: 'ravell@doisellis.com.br' }, PESSOAS)
    expect(c).toEqual({ user_id: null, confianca: 'nenhuma' })
  })
})

describe('chaveNome', () => {
  it('normaliza acento, caixa e espaço repetido', () => {
    expect(chaveNome('  Cícero   Alves  ')).toBe(chaveNome('CICERO ALVES'))
  })

  it('devolve string vazia para nome ausente', () => {
    expect(chaveNome(null)).toBe('')
  })
})
