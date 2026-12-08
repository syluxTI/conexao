import { describe, expect, it } from 'vitest'

import { ROTULO_DA_COLUNA, filtrarHistorico, ordenarHistorico, proximaOrdem } from '../ordenacaoDoHistorico'
import type { Ordem } from '../ordenacaoDoHistorico'
import { MOTIVOS_DIARIA } from '../../../shared/lib/diarias'
import type { Premiacao } from '../../../shared/lib/premiacoes'
import type { PerfilResumo } from '../lib'

/**
 * A ORDENAÇÃO DO HISTÓRICO DE DIÁRIAS.
 *
 * Puro e testado fora da tela porque a pergunta "o que é maior" muda com a
 * coluna: nome e setor comparam TEXTO em pt-BR (com acento, e "Ângela" antes de
 * "Bruno"), valor compara NÚMERO, data compara a data do FATO. Uma comparação
 * genérica sobre `String(valor)` colocaria R$ 1.000 antes de R$ 90 — e ninguém
 * veria, porque a tela mostra os dois formatados.
 */

const BASE: Premiacao = {
  id: 'x',
  tipo: 'diaria',
  solicitante_id: 'ueu',
  beneficiario_id: null,
  equipe: null,
  setor: null,
  valor: null,
  motivo: 'evento',
  motivo_outro: null,
  observacao: null,
  status: 'aprovada',
  prazo_em: '2026-08-14T10:00:00.000Z',
  decidido_por: null,
  decidido_em: null,
  justificativa_decisao: null,
  recebida_por: null,
  recebida_em: null,
  created_at: '2026-08-12T10:00:00.000Z',
  data_ocorrencia: null,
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

function diaria(id: string, campos: Partial<Premiacao>): Premiacao {
  return { ...BASE, id, ...campos }
}

const PERFIS: Record<string, PerfilResumo> = {
  ua: { id: 'ua', nome: 'Ângela Souza', setor: 'Comercial' },
  ub: { id: 'ub', nome: 'Bruno Lima', setor: 'Almoxarifado' },
  uc: { id: 'uc', nome: 'Carla Dias', setor: 'Produção' },
}

const CONTEXTO = { perfis: PERFIS, motivos: MOTIVOS_DIARIA }

function ids(lista: readonly Premiacao[]): string[] {
  return lista.map((s) => s.id)
}

describe('o clique no cabeçalho', () => {
  it('começa crescente na coluna que ainda não estava ordenada', () => {
    expect(proximaOrdem(null, 'valor')).toEqual({ coluna: 'valor', direcao: 'asc' })
  })

  it('inverte para decrescente no segundo clique da mesma coluna', () => {
    const primeira: Ordem = { coluna: 'valor', direcao: 'asc' }
    expect(proximaOrdem(primeira, 'valor')).toEqual({ coluna: 'valor', direcao: 'desc' })
  })

  it('volta a crescente no terceiro clique — o ciclo é de dois estados', () => {
    const segunda: Ordem = { coluna: 'valor', direcao: 'desc' }
    expect(proximaOrdem(segunda, 'valor')).toEqual({ coluna: 'valor', direcao: 'asc' })
  })

  it('recomeça em crescente ao trocar de coluna, sem herdar a direção da anterior', () => {
    // "Clicou em outra coluna, mudou o filtro total da tabela": a ordem antiga
    // não sobrevive em nenhum pedaço.
    const antiga: Ordem = { coluna: 'valor', direcao: 'desc' }
    expect(proximaOrdem(antiga, 'data')).toEqual({ coluna: 'data', direcao: 'asc' })
  })
})

describe('ordenar o histórico', () => {
  it('devolve a lista como veio quando nenhuma coluna está escolhida', () => {
    const lista = [diaria('a', { valor: 300 }), diaria('b', { valor: 100 })]
    expect(ids(ordenarHistorico(lista, null, CONTEXTO))).toEqual(['a', 'b'])
  })

  it('não mexe no array recebido — a lista da tela continua a que chegou', () => {
    const lista = [diaria('a', { valor: 300 }), diaria('b', { valor: 100 })]
    ordenarHistorico(lista, { coluna: 'valor', direcao: 'asc' }, CONTEXTO)
    expect(ids(lista)).toEqual(['a', 'b'])
  })

  it('ordena o colaborador em ordem alfabética, com o acento no lugar do "A"', () => {
    const lista = [
      diaria('c', { beneficiario_id: 'uc' }),
      diaria('a', { beneficiario_id: 'ua' }),
      diaria('b', { beneficiario_id: 'ub' }),
    ]
    const ordenada = ordenarHistorico(lista, { coluna: 'colaborador', direcao: 'asc' }, CONTEXTO)
    expect(ids(ordenada)).toEqual(['a', 'b', 'c'])
  })

  it('inverte o colaborador no decrescente', () => {
    const lista = [diaria('a', { beneficiario_id: 'ua' }), diaria('c', { beneficiario_id: 'uc' })]
    const ordenada = ordenarHistorico(lista, { coluna: 'colaborador', direcao: 'desc' }, CONTEXTO)
    expect(ids(ordenada)).toEqual(['c', 'a'])
  })

  it('ordena o setor em ordem alfabética', () => {
    const lista = [
      diaria('p', { setor: 'Produção' }),
      diaria('a', { setor: 'Almoxarifado' }),
      diaria('c', { setor: 'Comercial' }),
    ]
    expect(ids(ordenarHistorico(lista, { coluna: 'setor', direcao: 'asc' }, CONTEXTO))).toEqual([
      'a',
      'c',
      'p',
    ])
  })

  it('ordena o motivo pelo rótulo que a tela mostra, não pela chave gravada', () => {
    // A chave `turbo` aparece como "Turbo" e `evento` como "Evento": ordenar
    // pela chave daria o mesmo resultado por acaso aqui, mas não em geral.
    const lista = [diaria('t', { motivo: 'turbo' }), diaria('e', { motivo: 'evento' })]
    const ordenada = ordenarHistorico(lista, { coluna: 'motivo', direcao: 'asc' }, CONTEXTO)
    expect(ids(ordenada)).toEqual(['e', 't'])
  })

  it('compara valor como número — R$ 90 vem antes de R$ 1.000', () => {
    // Comparado como texto, "1000" viria antes de "90".
    const lista = [diaria('mil', { valor: 1000 }), diaria('noventa', { valor: 90 })]
    const ordenada = ordenarHistorico(lista, { coluna: 'valor', direcao: 'asc' }, CONTEXTO)
    expect(ids(ordenada)).toEqual(['noventa', 'mil'])
  })

  it('põe o maior valor no topo do decrescente', () => {
    const lista = [diaria('cem', { valor: 100 }), diaria('mil', { valor: 1000 })]
    const ordenada = ordenarHistorico(lista, { coluna: 'valor', direcao: 'desc' }, CONTEXTO)
    expect(ids(ordenada)).toEqual(['mil', 'cem'])
  })

  it('ordena a data pelo dia em que a diária OCORREU, não pelo do pedido', () => {
    // As duas foram pedidas no mesmo dia; o que as separa é a ocorrência.
    const lista = [
      diaria('depois', { data_ocorrencia: '2026-08-20' }),
      diaria('antes', { data_ocorrencia: '2026-08-05' }),
    ]
    const ordenada = ordenarHistorico(lista, { coluna: 'data', direcao: 'asc' }, CONTEXTO)
    expect(ids(ordenada)).toEqual(['antes', 'depois'])
  })

  it('cai no dia do pedido quando a ocorrência não foi informada', () => {
    const lista = [
      diaria('pedida-depois', { data_ocorrencia: null, created_at: '2026-09-01T10:00:00.000Z' }),
      diaria('ocorrida-antes', { data_ocorrencia: '2026-08-05' }),
    ]
    const ordenada = ordenarHistorico(lista, { coluna: 'data', direcao: 'asc' }, CONTEXTO)
    expect(ids(ordenada)).toEqual(['ocorrida-antes', 'pedida-depois'])
  })

  it('traz a mais recente primeiro no decrescente', () => {
    const lista = [
      diaria('antes', { data_ocorrencia: '2026-08-05' }),
      diaria('depois', { data_ocorrencia: '2026-08-20' }),
    ]
    const ordenada = ordenarHistorico(lista, { coluna: 'data', direcao: 'desc' }, CONTEXTO)
    expect(ids(ordenada)).toEqual(['depois', 'antes'])
  })

  it('ordena o status pelo rótulo em português', () => {
    // "Aguardando aprovação" < "Aprovada" < "Reprovada" no alfabeto.
    const lista = [
      diaria('r', { status: 'reprovada' }),
      diaria('ag', { status: 'aguardando_aprovacao' }),
      diaria('ap', { status: 'aprovada' }),
    ]
    const ordenada = ordenarHistorico(lista, { coluna: 'status', direcao: 'asc' }, CONTEXTO)
    expect(ids(ordenada)).toEqual(['ag', 'ap', 'r'])
  })

  it('deixa quem não tem o dado no fim, nas DUAS direções', () => {
    // A linha sem setor mostra "—". Se ela viajasse para o topo no decrescente,
    // a inversão pareceria ter perdido as linhas de cima.
    const lista = [
      diaria('sem', { setor: null }),
      diaria('a', { setor: 'Almoxarifado' }),
      diaria('c', { setor: 'Comercial' }),
    ]
    expect(ids(ordenarHistorico(lista, { coluna: 'setor', direcao: 'asc' }, CONTEXTO))).toEqual([
      'a',
      'c',
      'sem',
    ])
    expect(ids(ordenarHistorico(lista, { coluna: 'setor', direcao: 'desc' }, CONTEXTO))).toEqual([
      'c',
      'a',
      'sem',
    ])
  })

  it('mantém a ordem de chegada entre linhas empatadas', () => {
    const lista = [
      diaria('primeira', { valor: 125 }),
      diaria('segunda', { valor: 125 }),
      diaria('terceira', { valor: 125 }),
    ]
    const ordenada = ordenarHistorico(lista, { coluna: 'valor', direcao: 'desc' }, CONTEXTO)
    expect(ids(ordenada)).toEqual(['primeira', 'segunda', 'terceira'])
  })
})

/**
 * A BUSCA DA COLUNA ESCOLHIDA.
 *
 * Ela procura no TEXTO QUE A CÉLULA MOSTRA, e não no dado cru: quem digita
 * "125" está olhando para "R$ 125,00", e quem digita "10/08" está olhando para
 * "10/08/2026" — procurar no número solto ou no ISO devolveria nada e pareceria
 * busca quebrada.
 */
describe('filtrar o histórico', () => {
  const LISTA = [
    diaria('ana', {
      beneficiario_id: 'ua',
      setor: 'Comercial',
      valor: 125,
      data_ocorrencia: '2026-08-10',
      status: 'aprovada',
    }),
    diaria('bruno', {
      beneficiario_id: 'ub',
      setor: 'Almoxarifado',
      valor: 1250,
      data_ocorrencia: '2026-09-03',
      status: 'aguardando_aprovacao',
      motivo: 'turbo',
    }),
  ]

  it('devolve tudo quando a busca está vazia', () => {
    expect(ids(filtrarHistorico(LISTA, 'colaborador', '', CONTEXTO))).toEqual(['ana', 'bruno'])
  })

  it('ignora só espaço em branco — não é busca, é campo em branco', () => {
    expect(ids(filtrarHistorico(LISTA, 'colaborador', '   ', CONTEXTO))).toEqual(['ana', 'bruno'])
  })

  it('procura pelo nome do colaborador', () => {
    expect(ids(filtrarHistorico(LISTA, 'colaborador', 'bru', CONTEXTO))).toEqual(['bruno'])
  })

  it('acha "Ângela" para quem digitou "angela", sem acento e em minúscula', () => {
    // Ninguém digita acento em campo de busca.
    expect(ids(filtrarHistorico(LISTA, 'colaborador', 'angela', CONTEXTO))).toEqual(['ana'])
  })

  it('procura no setor quando é a coluna escolhida', () => {
    expect(ids(filtrarHistorico(LISTA, 'setor', 'almox', CONTEXTO))).toEqual(['bruno'])
  })

  it('procura no valor pelo texto formatado — "1.250" acha R$ 1.250,00', () => {
    expect(ids(filtrarHistorico(LISTA, 'valor', '1.250', CONTEXTO))).toEqual(['bruno'])
  })

  it('acha o valor com espaço comum depois do "R$"', () => {
    // `toLocaleString('pt-BR')` devolve ESPAÇO NÃO-QUEBRÁVEL entre o "R$" e o
    // número. O teclado de quem busca só tem o espaço comum.
    expect(ids(filtrarHistorico(LISTA, 'valor', 'R$ 125,00', CONTEXTO))).toEqual(['ana'])
  })

  it('procura na data no formato que a tabela mostra', () => {
    expect(ids(filtrarHistorico(LISTA, 'data', '03/09', CONTEXTO))).toEqual(['bruno'])
  })

  it('procura no status pelo rótulo em português', () => {
    expect(ids(filtrarHistorico(LISTA, 'status', 'aguardando', CONTEXTO))).toEqual(['bruno'])
  })

  it('procura no motivo pelo rótulo', () => {
    expect(ids(filtrarHistorico(LISTA, 'motivo', 'turbo', CONTEXTO))).toEqual(['bruno'])
  })

  it('devolve lista vazia quando nada casa', () => {
    expect(filtrarHistorico(LISTA, 'colaborador', 'zzz', CONTEXTO)).toEqual([])
  })

  it('não mexe no array recebido', () => {
    filtrarHistorico(LISTA, 'colaborador', 'ana', CONTEXTO)
    expect(ids(LISTA)).toEqual(['ana', 'bruno'])
  })

  it('tem rótulo para toda coluna ordenável — é ele que nomeia a busca', () => {
    expect(ROTULO_DA_COLUNA.colaborador).toBe('Colaborador')
    expect(ROTULO_DA_COLUNA.valor).toBe('Valor')
  })
})
