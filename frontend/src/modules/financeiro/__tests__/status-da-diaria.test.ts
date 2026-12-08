import { describe, expect, it } from 'vitest'

import {
  impedimentoDaEdicao,
  impedimentoDaExclusao,
  impedimentoDeCargo,
  impedimentoDeEstado,
  impedimentoDoStatus,
  ofereceEdicao,
  opcoesDeStatus,
  operaDiaria,
  podeEditarSolicitacao,
  podeExcluirSolicitacao,
  podeMexerNoStatus,
} from '../statusDaSolicitacao'
import type { PermissaoDeStatus } from '../statusDaSolicitacao'
import type { Premiacao } from '../../../shared/lib/premiacoes'

/**
 * QUEM PODE MUDAR O STATUS, PARA QUAL, E EM QUE TIPO DE SOLICITAÇÃO.
 *
 * A régua é a MESMA do backend (`solicitacoes.service.ts`), e esta cópia existe
 * para a tela não OFERECER o que o servidor vai recusar. Cada regra daqui tem
 * um par lá, e é por isso que os impedimentos falam a mesma língua dos erros
 * da API.
 *
 * O DESENHO MUDOU EM QUATRO PONTOS, e os quatro estão testados abaixo:
 *
 * 1. O menu depende do TIPO. Diária tem quatro opções (as três decisões mais a
 *    volta para a fila); nota fiscal tem duas — ela saiu da mesa do CFO, e o
 *    que resta dela é "aguardando" ou "pago".
 * 2. VOLTAR PARA A FILA passou a existir. Era proibido de propósito ("desfazer
 *    não é decisão"), e agora é o estorno pedido: o backend limpa decisão,
 *    entrega e competência de folha junto.
 * 3. O C-LEVEL decide junto com o CFO. Antes só a função `aprovador_financeiro`
 *    assinava.
 * 4. NA DIÁRIA, A ORDEM DOS ESTADOS DEIXOU DE VALER para cinco acessos —
 *    C-Level, RH, CFO, CRO e Financeiro. Eles corrigem uma linha já decidida
 *    direto, sem o par devolver-para-a-fila + decidir de novo. O conflito de
 *    interesse continua barrado, e é a parte desta mudança que mais importa
 *    segurar: ver o `describe` de `mandaNoStatus`.
 */

const BASE: Premiacao = {
  id: 'd1',
  tipo: 'diaria',
  solicitante_id: 'ulider',
  beneficiario_id: 'u1',
  equipe: null,
  setor: 'Comercial',
  valor: 125,
  motivo: 'evento',
  motivo_outro: null,
  observacao: null,
  status: 'aguardando_aprovacao',
  prazo_em: '2026-08-14T10:00:00.000Z',
  decidido_por: null,
  decidido_em: null,
  justificativa_decisao: null,
  recebida_por: null,
  recebida_em: null,
  created_at: '2026-08-12T10:00:00.000Z',
  data_ocorrencia: '2026-08-10',
  categoria: 'operacao',
  contexto: 'interno_dia_util',
  vencimento_dias: null,
  vencimento_em: null,
  comprovante_path: null,
  comprovante_nome: null,
  competencia_folha: null,
  excluida_em: null,
  excluida_por: null,
}

const NENHUM = {
  ehAprovador: false,
  ehFinanceiro: false,
  ehCLevel: false,
  ehRh: false,
  ehCro: false,
} as const

const CFO: PermissaoDeStatus = { ...NENHUM, ehAprovador: true, meuId: 'ucfo' }
const CLEVEL: PermissaoDeStatus = { ...NENHUM, ehCLevel: true, meuId: 'uclevel' }
const FINANCEIRO: PermissaoDeStatus = { ...NENHUM, ehFinanceiro: true, meuId: 'ufin' }
const RH: PermissaoDeStatus = { ...NENHUM, ehRh: true, meuId: 'urh' }
const CRO: PermissaoDeStatus = { ...NENHUM, ehCro: true, meuId: 'ucro' }
const LIDER: PermissaoDeStatus = { ...NENHUM, meuId: 'ulider' }

/** Os cinco acessos que mandam no status da diária — ver `mandaNoStatus`. */
const MANDAM: readonly [string, PermissaoDeStatus][] = [
  ['CFO', CFO],
  ['C-Level', CLEVEL],
  ['Financeiro', FINANCEIRO],
  ['RH', RH],
  ['CRO', CRO],
]

function diaria(campos: Partial<Premiacao> = {}): Premiacao {
  return { ...BASE, ...campos }
}

function nota(campos: Partial<Premiacao> = {}): Premiacao {
  return { ...BASE, id: 'nf1', tipo: 'nota_fiscal', motivo: 'servico_mensal', ...campos }
}

describe('as opções que cada tipo oferece', () => {
  it('a diária oferece as três decisões e a volta para a fila', () => {
    expect([...opcoesDeStatus('diaria')]).toEqual([
      'aprovada',
      'reprovada',
      'recebida',
      'aguardando_aprovacao',
    ])
  })

  it('a nota fiscal oferece só aguardando e pago', () => {
    // Ela deixou de passar pela mesa do CFO — aprovar e reprovar não são
    // etapas dela, e oferecê-las prometeria uma fila que não existe mais.
    expect([...opcoesDeStatus('nota_fiscal')]).toEqual(['aguardando_aprovacao', 'paga'])
  })
})

describe('a régua de cargo na diária', () => {
  it('o CFO e o C-Level aprovam e reprovam', () => {
    for (const quem of [CFO, CLEVEL]) {
      expect(impedimentoDeCargo(diaria(), 'aprovada', quem)).toBeNull()
      expect(impedimentoDeCargo(diaria(), 'reprovada', quem)).toBeNull()
    }
  })

  it('o Financeiro aprova e reprova, com o mesmo acesso do CFO', () => {
    expect(impedimentoDeCargo(diaria(), 'aprovada', FINANCEIRO)).toBeNull()
    expect(impedimentoDeCargo(diaria(), 'reprovada', FINANCEIRO)).toBeNull()
  })

  it('o Financeiro também não decide a diária que ele mesmo abriu', () => {
    expect(impedimentoDeCargo(diaria({ solicitante_id: 'ufin' }), 'aprovada', FINANCEIRO)).toMatch(
      /você mesmo abriu/i,
    )
  })

  it('a entrega, NESTA régua, continua sendo do Financeiro', () => {
    // `impedimentoDeCargo` é a régua ANTIGA, e continua valendo como ela era:
    // quem a consulta direto (os outros tipos) não mudou. Na diária quem decide
    // é `impedimentoDoStatus`, que passa por cima dela para os cinco acessos —
    // ver o `describe` de `mandaNoStatus`.
    expect(impedimentoDeCargo(diaria({ status: 'aprovada' }), 'recebida', FINANCEIRO)).toBeNull()
    expect(impedimentoDeCargo(diaria({ status: 'aprovada' }), 'recebida', CFO)).toMatch(/Financeiro/)
    expect(impedimentoDeCargo(diaria({ status: 'aprovada' }), 'recebida', CLEVEL)).toMatch(
      /Financeiro/,
    )
  })

  it('os três devolvem uma diária decidida para a fila', () => {
    const decidida = diaria({ status: 'aprovada' })
    for (const quem of [FINANCEIRO, CFO, CLEVEL]) {
      expect(impedimentoDeCargo(decidida, 'aguardando_aprovacao', quem)).toBeNull()
    }
  })

  it('quem não tem acesso nenhum não mexe em nada', () => {
    expect(impedimentoDeCargo(diaria(), 'aprovada', LIDER)).not.toBeNull()
    expect(impedimentoDeCargo(diaria({ status: 'aprovada' }), 'recebida', LIDER)).not.toBeNull()
    expect(
      impedimentoDeCargo(diaria({ status: 'aprovada' }), 'aguardando_aprovacao', LIDER),
    ).not.toBeNull()
  })

  it('ninguém decide a própria solicitação, nem como CFO nem como C-Level', () => {
    // É o par de `recusarAutoDecisao` no backend, e vale para os dois: sem ele,
    // quem assina pediria um prêmio para si e o aprovaria em seguida.
    const minha = diaria({ solicitante_id: 'ucfo' })
    expect(impedimentoDeCargo(minha, 'aprovada', CFO)).toMatch(/você mesmo abriu/i)
    const paraMim = diaria({ beneficiario_id: 'uclevel' })
    expect(impedimentoDeCargo(paraMim, 'aprovada', CLEVEL)).toMatch(/seu próprio nome/i)
  })

  it('devolver para a fila NÃO é decidir — a diária própria volta', () => {
    // `recusarAutoDecisao` guarda a assinatura, e estorno não assina nada.
    const minha = diaria({ status: 'aprovada', solicitante_id: 'ucfo' })
    expect(impedimentoDeCargo(minha, 'aguardando_aprovacao', CFO)).toBeNull()
  })
})

describe('a régua de cargo na nota fiscal', () => {
  it('Financeiro, CFO e C-Level registram o pagamento e o desfazem', () => {
    for (const quem of [FINANCEIRO, CFO, CLEVEL]) {
      expect(impedimentoDeCargo(nota(), 'paga', quem)).toBeNull()
      expect(impedimentoDeCargo(nota({ status: 'paga' }), 'aguardando_aprovacao', quem)).toBeNull()
    }
  })

  it('o prestador não muda o status da própria nota', () => {
    expect(impedimentoDeCargo(nota(), 'paga', LIDER)).not.toBeNull()
  })

  it('quem paga pode pagar a própria nota', () => {
    // Nota fiscal é do prestador POR DEFINIÇÃO — o service grava
    // `beneficiario_id` a partir do token. Aplicar `recusarAutoDecisao` aqui
    // travaria justamente o caso normal.
    expect(impedimentoDeCargo(nota({ beneficiario_id: 'ufin' }), 'paga', FINANCEIRO)).toBeNull()
  })
})

describe('a ordem dos estados', () => {
  it('recusa o status que a linha já tem', () => {
    expect(impedimentoDeEstado(diaria({ status: 'aprovada' }), 'aprovada')).toMatch(/Já está/)
  })

  it('aprovar e reprovar só saem da fila', () => {
    expect(impedimentoDeEstado(diaria({ status: 'recebida' }), 'aprovada')).toMatch(
      /já foi decidida/,
    )
    expect(impedimentoDeEstado(diaria(), 'aprovada')).toBeNull()
  })

  it('a entrega sai da aprovada e também da fila', () => {
    // A segunda é a novidade pedida: o Financeiro alterna entre "recebido" e
    // "aguardando aprovação" sem depender de uma assinatura no meio.
    expect(impedimentoDeEstado(diaria({ status: 'aprovada' }), 'recebida')).toBeNull()
    expect(impedimentoDeEstado(diaria(), 'recebida')).toBeNull()
  })

  it('a entrega não sai de uma diária reprovada', () => {
    expect(impedimentoDeEstado(diaria({ status: 'reprovada' }), 'recebida')).toMatch(/reprovada/)
  })

  it('qualquer status decidido volta para a fila', () => {
    for (const status of ['aprovada', 'reprovada', 'recebida'] as const) {
      expect(impedimentoDeEstado(diaria({ status }), 'aguardando_aprovacao')).toBeNull()
    }
  })

  it('na nota fiscal os dois estados se alternam', () => {
    expect(impedimentoDeEstado(nota(), 'paga')).toBeNull()
    expect(impedimentoDeEstado(nota({ status: 'paga' }), 'aguardando_aprovacao')).toBeNull()
  })
})

describe('o estado vem antes do cargo', () => {
  it('num tipo que não é diária, explica o estado e não o cargo', () => {
    // "Já foi decidida" responde mais do que "só o CFO assina": o cargo só
    // interessa quando a transição em si seria possível. O reembolso continua
    // nesta régua — o afrouxamento foi pedido para a tabela de DIÁRIAS.
    const reembolso = diaria({ tipo: 'reembolso', status: 'recebida' })
    expect(impedimentoDoStatus(reembolso, 'aprovada', FINANCEIRO)).toMatch(/já foi decidida/)
  })
})

describe('quem manda no status da diária muda de qualquer estado', () => {
  /*
   * O PEDIDO: C-Level, RH, CFO e CRO editam qualquer estado do status na tabela
   * de diárias. O Financeiro entra junto porque tem os mesmos acessos do CFO
   * (0101) — tirá-lo seria uma regressão que ninguém pediu.
   *
   * Cada regra daqui tem par no `alterarStatus` do backend. Se a tela liberar o
   * que o servidor recusa, o menu ensina a pessoa a ignorar o erro — é o motivo
   * de esta cópia existir.
   */
  const ESTADOS = ['aprovada', 'reprovada', 'recebida', 'aguardando_cro'] as const

  for (const [nome, quem] of MANDAM) {
    it(`${nome} muda de qualquer estado para qualquer outro`, () => {
      for (const de of ESTADOS) {
        for (const para of opcoesDeStatus('diaria')) {
          if (de === para) continue
          expect(impedimentoDoStatus(diaria({ status: de }), para, quem)).toBeNull()
        }
      }
    })
  }

  it('a entrega sai até de uma diária reprovada — era a contradição barrada', () => {
    // Afrouxamento consciente: a régua de estado recusava, e continua
    // recusando para quem não tem esses acessos.
    expect(impedimentoDoStatus(diaria({ status: 'reprovada' }), 'recebida', RH)).toBeNull()
    expect(impedimentoDeEstado(diaria({ status: 'reprovada' }), 'recebida')).toMatch(/reprovada/)
  })

  it('a diária na etapa do CRO deixou de ser intocável para eles', () => {
    expect(impedimentoDoStatus(diaria({ status: 'aguardando_cro' }), 'aprovada', CFO)).toBeNull()
    // E a régua de estado, consultada direto, continua dizendo o que dizia.
    expect(impedimentoDeEstado(diaria({ status: 'aguardando_cro' }), 'aprovada')).toMatch(
      /aguarda a aprovação do CRO/,
    )
  })

  it('o status que a linha já tem continua recusado, para todos', () => {
    for (const [, quem] of MANDAM) {
      expect(impedimentoDoStatus(diaria({ status: 'aprovada' }), 'aprovada', quem)).toMatch(
        /Já está/,
      )
    }
  })

  /* ── O que o afrouxamento NÃO afrouxa: conflito de interesse ──────────── */

  it('ninguém decide a diária que abriu, nem com o acesso mais alto — salvo o RH, que manda em qualquer status', () => {
    for (const [, quem] of MANDAM) {
      if (quem.ehRh) continue // 06/11/2026: o RH passa até pelo conflito de interesse.
      const minha = diaria({ status: 'aprovada', solicitante_id: quem.meuId })
      expect(impedimentoDoStatus(minha, 'reprovada', quem)).toMatch(/você mesmo abriu/i)
    }
  })

  it('ninguém decide a diária em seu próprio nome — salvo o RH', () => {
    for (const [, quem] of MANDAM) {
      if (quem.ehRh) continue
      const paraMim = diaria({ status: 'aprovada', beneficiario_id: quem.meuId })
      expect(impedimentoDoStatus(paraMim, 'reprovada', quem)).toMatch(/seu próprio nome/i)
    }
  })

  it('quem assinou como CRO não assina a etapa do CFO da mesma diária', () => {
    // Duas assinaturas são duas pessoas (0099). O C-Level que também é o CRO
    // passaria sozinho pelas duas, e a etapa a mais não protegeria nada.
    const minhaEtapa = diaria({ aprovada_cro_por: 'uclevel' })
    expect(impedimentoDoStatus(minhaEtapa, 'aprovada', CLEVEL)).toMatch(/como CRO/)
  })

  it('devolver para a fila e marcar entrega NÃO são decisões — a própria passa', () => {
    // O servidor faz a mesma separação: `recusarAutoDecisao` vive em `decidir`,
    // não em `devolverParaFila` nem em `marcarRecebida`. Barrar aqui deixaria
    // quem errou o próprio lançamento sem conserto.
    const minha = diaria({ status: 'aprovada', solicitante_id: 'urh' })
    expect(impedimentoDoStatus(minha, 'aguardando_aprovacao', RH)).toBeNull()
    expect(impedimentoDoStatus(minha, 'recebida', RH)).toBeNull()
  })

  it('quem não tem nenhum desses acessos continua sem mexer em nada', () => {
    for (const alvo of opcoesDeStatus('diaria')) {
      expect(impedimentoDoStatus(diaria({ status: 'aprovada' }), alvo, LIDER)).not.toBeNull()
    }
    expect(podeMexerNoStatus(diaria(), LIDER)).toBe(false)
  })

  it('a NOTA FISCAL passou a ser do RH também — foi o pedido', () => {
    expect(impedimentoDoStatus(nota(), 'paga', RH)).toBeNull()
    expect(impedimentoDoStatus(nota({ status: 'paga' }), 'aguardando_aprovacao', RH)).toBeNull()
  })

  it('o CRO também entrou na nota — foi o pedido', () => {
    expect(impedimentoDoStatus(nota(), 'paga', CRO)).toBeNull()
    expect(impedimentoDoStatus(nota({ status: 'paga' }), 'aguardando_aprovacao', CRO)).toBeNull()
  })

  it('CFO, C-Level e Financeiro seguem mandando na nota — eram os donos da régua', () => {
    for (const quem of [CFO, CLEVEL, FINANCEIRO]) {
      expect(impedimentoDoStatus(nota(), 'paga', quem)).toBeNull()
    }
  })

  it('o líder continua barrado na nota — é quem sobrou fora', () => {
    expect(impedimentoDoStatus(nota(), 'paga', LIDER)).toMatch(/RH/)
  })

  it('e o reembolso também: o RH leva a aprovado por aqui (06/11/2026) — o C-Level é quem passa pela régua', () => {
    expect(impedimentoDoStatus(diaria({ tipo: 'reembolso' }), 'aprovada', RH)).toBeNull()
    expect(impedimentoDeCargo(diaria({ tipo: 'reembolso' }), 'aprovada', RH)).toMatch(
      /CFO, o Financeiro e o C-Level/,
    )
  })
})

describe('a célula vira menu?', () => {
  it('vira para quem tem alguma transição possível', () => {
    expect(podeMexerNoStatus(diaria(), CFO)).toBe(true)
    expect(podeMexerNoStatus(diaria(), CLEVEL)).toBe(true)
    expect(podeMexerNoStatus(diaria(), FINANCEIRO)).toBe(true)
    expect(podeMexerNoStatus(nota(), FINANCEIRO)).toBe(true)
  })

  it('continua chip para quem não tem nenhuma', () => {
    expect(podeMexerNoStatus(diaria(), LIDER)).toBe(false)
    expect(podeMexerNoStatus(nota(), LIDER)).toBe(false)
  })

  it('a célula do RH e do CRO vira menu na nota fiscal', () => {
    for (const quem of [RH, CRO]) {
      expect(podeMexerNoStatus(nota(), quem)).toBe(true)
      expect(podeMexerNoStatus(nota({ status: 'paga' }), quem)).toBe(true)
    }
  })

  it('a célula do RH e do CRO também vira menu na diária', () => {
    expect(podeMexerNoStatus(diaria(), RH)).toBe(true)
    expect(podeMexerNoStatus(diaria({ status: 'aguardando_cro' }), CRO)).toBe(true)
  })

  it('vira menu na diária própria do CFO: ele não assina, mas marca a entrega', () => {
    // Antes era chip — ele não assinava a própria e a linha já estava na fila,
    // então não sobrava transição alguma. Com o afrouxamento, 'recebida' passou
    // a existir (entrega não é assinatura), e um menu com uma opção viva cumpre
    // o que promete.
    expect(podeMexerNoStatus(diaria({ solicitante_id: 'ucfo' }), CFO)).toBe(true)
  })
})

/**
 * A EXCLUSÃO NO MENU DE STATUS — só na nota fiscal.
 *
 * Par de `excluirSolicitacao` no backend: RH, Financeiro, CFO e C-Level, e a
 * mensagem é a mesma do 403 dele. O RH é a entrada mais nova; no servidor ele
 * exclui qualquer tipo, e é a régua de TELA abaixo (`ofereceExclusao`) que
 * oferece "Excluir" só na nota — para todos os acessos, não só para ele. A régua de TIPO é da tela: a rota do servidor
 * exclui qualquer solicitação, e é o menu que escolhe onde isso é oferecido —
 * a nota é a única sem aprovação, e o que se faz com uma nota errada é tirá-la
 * da lista, não reprová-la.
 */
describe('excluir pelo menu de status', () => {
  it('a nota fiscal oferece, e quem opera pagamento pode', () => {
    for (const quem of [FINANCEIRO, CFO, CLEVEL]) {
      expect(impedimentoDaExclusao(nota(), quem)).toBeNull()
      expect(podeExcluirSolicitacao(nota(), quem)).toBe(true)
    }
  })

  it('o RH passou a excluir a nota — foi o pedido', () => {
    expect(impedimentoDaExclusao(nota(), RH)).toBeNull()
    expect(podeExcluirSolicitacao(nota(), RH)).toBe(true)
  })

  it('o CRO passou a excluir a nota — foi o pedido', () => {
    expect(impedimentoDaExclusao(nota(), CRO)).toBeNull()
    expect(podeExcluirSolicitacao(nota(), CRO)).toBe(true)
  })

  it('o líder não exclui — a frase é a do 403 do servidor', () => {
    expect(impedimentoDaExclusao(nota(), LIDER)).toMatch(
      /Excluir é do RH, do Financeiro, do CFO, do C-Level ou do CRO/,
    )
    expect(podeExcluirSolicitacao(nota(), LIDER)).toBe(false)
  })

  it('a nota PAGA também se exclui: o servidor não olha o status para isto', () => {
    expect(impedimentoDaExclusao(nota({ status: 'paga' }), FINANCEIRO)).toBeNull()
  })

  it('nenhum outro tipo oferece — nem para o Financeiro', () => {
    for (const tipo of ['diaria', 'reembolso', 'distrato', 'comissao'] as const) {
      expect(podeExcluirSolicitacao(diaria({ tipo }), FINANCEIRO)).toBe(false)
      expect(impedimentoDaExclusao(diaria({ tipo }), FINANCEIRO)).toMatch(
        /Só a nota fiscal/,
      )
    }
  })

  it('a exclusão não transforma em menu a célula que não muda de status', () => {
    // Hoje os dois conjuntos coincidem na nota (quem exclui também paga), e é
    // o que este teste segura: se um dia só a exclusão sobrar, a célula tem de
    // virar menu — um chip parado esconderia a única ação possível.
    expect(podeMexerNoStatus(nota(), LIDER)).toBe(false)
    expect(podeMexerNoStatus(nota(), FINANCEIRO)).toBe(true)
  })
})

/**
 * EDITAR A DIÁRIA, pela coluna "Ação" (13/10/2026).
 *
 * O PEDIDO foi nominal: "quem pode alterar é o financeiro, CFO, CRO e RH" — e
 * é exatamente o conjunto que já muda o status desta mesma tabela pelo chip ao
 * lado (`mandaNoStatus`), com o C-Level junto, que é quem assina com o CFO.
 * Uma segunda régua, uma mão de diferença, seria a régua que diverge na
 * primeira mudança.
 *
 * O QUE SE SEGURA AQUI É QUEM FICA DE FORA. Que as cinco mãos editam é o caso
 * fácil; o difícil é o LÍDER QUE LANÇOU — ele abre a diária, e a tentação de
 * deixá-lo consertar o próprio lançamento é grande. Fora, por pedido: o valor
 * da diária vira folha, e quem responde por ela é quem opera a tabela.
 */
describe('editar a diária pela coluna Ação', () => {
  it('as cinco mãos da tabela editam — em qualquer situação', () => {
    for (const [quem, permissao] of MANDAM) {
      for (const status of ['aguardando_cro', 'aguardando_aprovacao', 'aprovada', 'recebida'] as const) {
        expect(impedimentoDaEdicao(diaria({ status }), permissao), `${quem} · ${status}`).toBeNull()
        expect(podeEditarSolicitacao(diaria({ status }), permissao), `${quem} · ${status}`).toBe(true)
      }
    }
  })

  it('o líder que lançou NÃO edita — a frase é a do 403 do servidor', () => {
    // Ele é `solicitante_id` da BASE: se um dia alguém der a edição a quem
    // lança, é esta linha que avisa.
    expect(impedimentoDaEdicao(diaria(), LIDER)).toMatch(
      /Editar a diária é do RH, do Financeiro, do CFO, do C-Level ou do CRO/,
    )
    expect(podeEditarSolicitacao(diaria(), LIDER)).toBe(false)
  })

  it('nem quem recebe a diária edita a própria', () => {
    const beneficiario: PermissaoDeStatus = { ...NENHUM, meuId: 'u1' }
    expect(podeEditarSolicitacao(diaria(), beneficiario)).toBe(false)
  })

  it('a tabela oferece editar na diária e na nota — e em mais nenhum tipo', () => {
    expect(ofereceEdicao('diaria')).toBe(true)
    expect(ofereceEdicao('nota_fiscal')).toBe(true)
    for (const tipo of ['reembolso', 'distrato', 'comissao', 'premiacao', 'compra'] as const) {
      expect(ofereceEdicao(tipo), tipo).toBe(false)
      expect(podeEditarSolicitacao(diaria({ tipo }), FINANCEIRO), tipo).toBe(false)
    }
  })

  it('a régua da NOTA não mudou junto — quem envia continua editando a própria', () => {
    // O prestador não entra em `operaDiaria`, e a edição dele é da nota, não da
    // diária: emendar os dois tipos numa régua só lhe daria a tabela inteira.
    const prestador: PermissaoDeStatus = { ...NENHUM, meuId: 'u1' }
    expect(podeEditarSolicitacao(nota({ beneficiario_id: 'u1' }), prestador)).toBe(true)
    expect(podeEditarSolicitacao(nota({ beneficiario_id: 'u1', status: 'paga' }), prestador)).toBe(
      false,
    )
  })

  it('hoje `operaDiaria` coincide com quem manda no status — e é bom saber quando deixar de coincidir', () => {
    /*
     * As duas funções têm corpo próprio de propósito (ver `operaDiaria`): são
     * perguntas diferentes que hoje têm a mesma resposta. Este caso não exige
     * que continuem iguais — ele AVISA no dia em que deixarem de ser, que é
     * quando a coluna "Ação" vai aparecer para quem o chip ao lado não deixa
     * mexer, ou o contrário.
     */
    for (const [quem, permissao] of MANDAM) {
      expect(operaDiaria(permissao), quem).toBe(true)
      expect(podeMexerNoStatus(diaria(), permissao), quem).toBe(true)
    }
    expect(operaDiaria(LIDER)).toBe(false)
  })
})
