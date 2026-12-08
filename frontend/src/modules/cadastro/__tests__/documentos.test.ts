import { describe, expect, it } from 'vitest'
import {
  SEPARADOR_ITEM,
  atribuicoesDoCargo,
  dataPorExtenso,
  documentoComTipo,
  mesPorExtenso,
  nomeDoArquivo,
  valorPorExtenso,
  valoresDoContrato,
  valoresDoDistrato,
  valoresDoNda,
} from '../documentos'
import type { JobDescription } from '../documentos'
import type { Desligamento, Ficha, Prestador } from '../lib'

/**
 * OS VALORES QUE ENTRAM NO CONTRATO E NO NDA.
 *
 * Tudo aqui é puro: recebe prestador + ficha + descrições de cargo e devolve o
 * mapa de marcadores. Quem escreve o arquivo é o motor (`shared/lib/docx.ts`).
 *
 * É documento ASSINADO. Um valor por extenso errado, um CPF sem máscara ou uma
 * atribuição em branco não são detalhe de tela — vão para o papel e ficam.
 */

function p(over: Partial<Prestador> = {}): Prestador {
  return {
    id: 'u1',
    nome: 'Ana Souza',
    papel: 'colaborador',
    funcao_especifica: null,
    setor: 'Comercial',
    cargo: 'Coordenador de Audiovisual',
    gestor_id: null,
    data_contrato: '2018-11-28',
    ...over,
  } as Prestador
}

function f(over: Partial<Ficha> = {}): Ficha {
  return {
    user_id: 'u1',
    cpf: '01234567890',
    cnpj: null,
    endereco: 'Quadra 3 Lote 39',
    bairro: 'Jardim Nova Jerusalém',
    cidade: 'Valparaíso de Goiás',
    estado: 'GO',
    cep: '72865015',
    valor_mensal: 4500,
    ...over,
  } as Ficha
}

const HOJE = '2026-08-25'

const JDS: JobDescription[] = [
  { cargo: 'Coordenador de Audiovisual', dia_a_dia: ['Gravar as aulas', 'Editar os cortes'] },
  { cargo: 'SDR — Representante de Desenvolvimento de Vendas', dia_a_dia: ['Prospectar leads'] },
]

/* ─────────────────────────── Valor por extenso ─────────────────────────── */

describe('valorPorExtenso', () => {
  it('4500 vira "quatro mil e quinhentos reais"', () => {
    expect(valorPorExtenso(4500)).toBe('quatro mil e quinhentos reais')
  })

  it('mil não é "um mil"', () => {
    expect(valorPorExtenso(1000)).toBe('mil reais')
  })

  it('1 é "um real", no singular', () => {
    expect(valorPorExtenso(1)).toBe('um real')
  })

  it('100 é "cem", 120 é "cento e vinte"', () => {
    expect(valorPorExtenso(100)).toBe('cem reais')
    expect(valorPorExtenso(120)).toBe('cento e vinte reais')
  })

  it('leva os centavos, e o singular deles', () => {
    expect(valorPorExtenso(2500.5)).toBe('dois mil e quinhentos reais e cinquenta centavos')
    expect(valorPorExtenso(3.01)).toBe('três reais e um centavo')
  })

  /*
   * A REGRA DO "E" QUE O SISTEMA ANTIGO ERRAVA. Em português o "e" liga o
   * milhar ao resto só quando o resto é menor que cem ou é centena redonda.
   * O antigo colava ' e ' sempre, e 2350 saía "dois mil e trezentos e
   * cinquenta" — num contrato assinado.
   */
  it('2350 é "dois mil trezentos e cinquenta", sem o "e" do milhar', () => {
    expect(valorPorExtenso(2350)).toBe('dois mil trezentos e cinquenta reais')
  })

  it('mas 2050 e 2300 mantêm o "e"', () => {
    expect(valorPorExtenso(2050)).toBe('dois mil e cinquenta reais')
    expect(valorPorExtenso(2300)).toBe('dois mil e trezentos reais')
  })

  it('chega aos milhões', () => {
    expect(valorPorExtenso(1000000)).toBe('um milhão de reais')
    expect(valorPorExtenso(2000000)).toBe('dois milhões de reais')
  })

  it('valor ausente não vira "zero real" escondido', () => {
    // Um contrato com "zero real" impresso é pior do que um que não gera.
    expect(valorPorExtenso(null)).toBeNull()
  })
})

/* ──────────────────────────── Data por extenso ──────────────────────────── */

describe('dataPorExtenso', () => {
  it('a data do documento é a de ADMISSÃO, não a de hoje', () => {
    // Regra herdada do sistema antigo, e dita na legenda da aba de lá:
    // "A data do documento é a data de admissão."
    expect(dataPorExtenso('2018-11-28', HOJE)).toBe('28 de novembro de 2018')
  })

  it('sem data de admissão, cai para hoje em vez de sair em branco', () => {
    expect(dataPorExtenso(null, HOJE)).toBe('25 de agosto de 2026')
  })

  it('não passa por Date, então não escorrega de fuso', () => {
    // O dia 1º não pode virar dia 31 do mês anterior.
    expect(dataPorExtenso('2026-03-01', HOJE)).toBe('1 de março de 2026')
  })
})

/* ───────────────────────────── Documento ────────────────────────────────── */

describe('documentoComTipo', () => {
  it('quem tem CNPJ sai como CNPJ', () => {
    expect(documentoComTipo(f({ cnpj: '12345678000195' }))).toEqual({
      tipo: 'CNPJ',
      valor: '12.345.678/0001-95',
    })
  })

  it('sem CNPJ, sai o CPF', () => {
    expect(documentoComTipo(f())).toEqual({ tipo: 'CPF', valor: '012.345.678-90' })
  })

  it('CNPJ incompleto não vence o CPF completo', () => {
    // Ficha legada com o CNPJ pela metade existe; o documento tem que sair
    // com o CPF, e não com um CNPJ truncado.
    expect(documentoComTipo(f({ cnpj: '123' })).tipo).toBe('CPF')
  })
})

/* ────────────────────────── Atribuições do cargo ────────────────────────── */

describe('atribuicoesDoCargo', () => {
  it('vêm do job description do cargo', () => {
    expect(atribuicoesDoCargo('Coordenador de Audiovisual', JDS)).toEqual([
      '• Gravar as aulas',
      '• Editar os cortes',
    ])
  })

  it('acha o cargo mesmo com hierarquia e acento diferentes', () => {
    // 'Analista de Audiovisual' casa com 'Coordenador de Audiovisual': o que
    // define as atribuições é a ÁREA, não o degrau.
    expect(atribuicoesDoCargo('analista de audiovisual', JDS)).toHaveLength(2)
  })

  it('cargo sem job description cai na frase genérica, e não em branco', () => {
    const r = atribuicoesDoCargo('Astronauta', JDS)
    expect(r).toHaveLength(1)
    expect(r[0]).toContain('Astronauta')
    expect(r[0]).not.toContain('•')
  })

  it('sem cargo nenhum, ainda assim escreve algo', () => {
    expect(atribuicoesDoCargo(null, JDS)[0]).toContain('prestador de serviços')
  })
})

/* ─────────────────────── Os mapas de marcador ──────────────────────────── */

describe('valoresDoContrato', () => {
  const monta = (over: { prestador?: Prestador; ficha?: Ficha } = {}) =>
    valoresDoContrato({
      prestador: over.prestador ?? p(),
      ficha: over.ficha ?? f(),
      jds: JDS,
      hoje: HOJE,
    })

  it('preenche todos os marcadores do modelo', () => {
    const { valores, listas } = monta()
    expect(Object.keys(valores).sort()).toEqual([
      '{{CARGO}}', '{{CEP}}', '{{CNPJ}}', '{{CPF}}',
      '{{DATA_ATUAL}}', '{{ENDERECO}}', '{{NOME}}', '{{VALOR_EXTENSO}}', '{{VALOR}}',
    ])
    expect(Object.keys(listas)).toEqual(['{{FUNCOES}}'])
  })

  it('o valor vai sem o "R$" — o cifrão já está no modelo', () => {
    expect(monta().valores['{{VALOR}}']).toBe('4.500,00')
  })

  it('CPF e CEP saem mascarados, e não como estão no banco', () => {
    const { valores } = monta()
    expect(valores['{{CPF}}']).toBe('012.345.678-90')
    expect(valores['{{CEP}}']).toBe('72865-015')
  })

  it('cada atribuição vira um PARÁGRAFO próprio, e não uma quebra de linha', () => {
    /*
     * No modelo o parágrafo das atribuições é JUSTIFICADO. Com <w:br/> dentro
     * dele — que é o que o sistema antigo faz — o Word estica cada linha até a
     * margem, e "• Gravar as aulas" sai com o bullet à esquerda e o texto colado
     * na direita. Conferi isso no PDF gerado a partir do modelo real.
     *
     * Por isso o teste NÃO compara com a constante (comparar `X` com `X` não
     * mede nada): ele exige que o separador feche e abra parágrafo de verdade.
     */
    expect(SEPARADOR_ITEM).toContain('</w:p>')
    expect(SEPARADOR_ITEM).toContain('<w:p>')
    expect(SEPARADOR_ITEM).not.toContain('<w:br/>')

    const { listas } = monta()
    expect(listas['{{FUNCOES}}'].separador).toBe(SEPARADOR_ITEM)
    // Os itens chegam ao motor SEPARADOS do XML — é o que garante que o escape
    // aconteça neles e não no separador. Ver `ListaDeItens` em `docx.ts`.
    expect(listas['{{FUNCOES}}'].itens).toEqual(['• Gravar as aulas', '• Editar os cortes'])
  })

  it('recusa montar sem os dados essenciais, em vez de gerar documento furado', () => {
    expect(() => monta({ ficha: f({ valor_mensal: null }) })).toThrow(/valor/i)
    expect(() => monta({ ficha: f({ cpf: null, cnpj: null }) })).toThrow(/CPF|CNPJ/)
    expect(() => monta({ ficha: f({ endereco: null }) })).toThrow(/endereço/i)
  })
})

describe('valoresDoNda', () => {
  const monta = (over: { ficha?: Ficha } = {}) =>
    valoresDoNda({ prestador: p(), ficha: over.ficha ?? f(), numero: 7, ano: 2027, hoje: HOJE })

  it('preenche todos os marcadores do modelo', () => {
    expect(Object.keys(monta().valores).sort()).toEqual([
      '{{BAIRRO}}', '{{CEP}}', '{{CIDADE}}', '{{DATA_ATUAL}}', '{{DOCUMENTO}}',
      '{{ENDERECO}}', '{{ESTADO}}', '{{NOME}}', '{{NUMERO}}/2026', '{{TIPO_DOCUMENTO}}',
    ])
  })

  /*
   * O ANO ESTÁ FIXO NO MODELO: ele traz `Nº {{NUMERO}}/2026`. Trocar só o
   * número deixaria todo NDA de 2027 dizendo 2026. Por isso o marcador
   * substituído é o PAR inteiro.
   */
  it('o número leva o ano do banco, e não o 2026 fixo do modelo', () => {
    expect(monta().valores['{{NUMERO}}/2026']).toBe('007/2027')
  })

  it('a cidade e o estado vêm da ficha, e não são Brasília/DF fixos', () => {
    const { valores } = monta()
    expect(valores['{{CIDADE}}']).toBe('Valparaíso de Goiás')
    expect(valores['{{ESTADO}}']).toBe('GO')
  })

  it('estado ainda não preenchido não inventa DF', () => {
    expect(monta({ ficha: f({ estado: null }) }).valores['{{ESTADO}}']).toBe('')
  })
})

/* ─────────────────────────────── Distrato ───────────────────────────────── */

function d(over: Partial<Desligamento> = {}): Desligamento {
  return {
    user_id: 'u1',
    motivo: 'a_pedido_prestador',
    data: '2026-08-15',
    obs: null,
    decidido_por: null,
    created_at: '2026-08-15T12:00:00Z',
    ...over,
  } as Desligamento
}

describe('mesPorExtenso', () => {
  it('vira o mês e o ano por extenso', () => {
    expect(mesPorExtenso('2026-08-15')).toBe('agosto de 2026')
    expect(mesPorExtenso('2026-01-02')).toBe('janeiro de 2026')
  })
})

describe('valoresDoDistrato', () => {
  const monta = (over: { prestador?: Prestador; ficha?: Ficha; deslig?: Desligamento } = {}) =>
    valoresDoDistrato({
      prestador: over.prestador ?? p(),
      ficha: over.ficha ?? f(),
      desligamento: over.deslig ?? d(),
      hoje: HOJE,
    })

  it('preenche todos os marcadores do modelo', () => {
    expect(Object.keys(monta().valores).sort()).toEqual([
      '{{CARGO}}', '{{CNPJ}}', '{{CPF}}', '{{DATA_CONTRATO}}',
      '{{DATA_DISTRATO}}', '{{ENDERECO}}', '{{MES_PAGAMENTO}}', '{{NOME}}',
    ])
  })

  it('a data do distrato é a DATA DE SAÍDA, não a de hoje', () => {
    expect(monta().valores['{{DATA_DISTRATO}}']).toBe('15 de agosto de 2026')
  })

  it('a data do contrato é a de ADMISSÃO — é o contrato que se está extinguindo', () => {
    expect(monta().valores['{{DATA_CONTRATO}}']).toBe('28 de novembro de 2018')
  })

  /*
   * O CASO QUE UM FALLBACK ESCONDERIA. `dataPorExtenso` cai para hoje quando a
   * data falta — o que serve para o "Brasília, <data>" do contrato, e é ERRADO
   * aqui: um distrato dizendo "contrato datado de 25 de agosto de 2026" afirma
   * que o contrato foi assinado hoje, no dia em que está sendo desfeito.
   */
  it('sem data de admissão, recusa em vez de dizer que o contrato é de hoje', () => {
    expect(() => monta({ prestador: p({ data_contrato: null }) })).toThrow(/admiss|contrato/i)
  })

  it('o mês de pagamento é o mês da saída', () => {
    expect(monta().valores['{{MES_PAGAMENTO}}']).toBe('agosto de 2026')
    expect(monta({ deslig: d({ data: '2026-02-03' }) }).valores['{{MES_PAGAMENTO}}']).toBe(
      'fevereiro de 2026',
    )
  })

  it('recusa sem os dados essenciais, como os outros dois documentos', () => {
    expect(() => monta({ ficha: f({ cpf: null, cnpj: null }) })).toThrow(/CPF|CNPJ/)
    expect(() => monta({ ficha: f({ endereco: null }) })).toThrow(/endereço/i)
  })
})

describe('nomeDoArquivo', () => {
  it('seguem o padrão que o RH já conhece do sistema antigo', () => {
    expect(nomeDoArquivo('nda', 'Ana Souza')).toBe('NDA - Ana Souza.docx')
    expect(nomeDoArquivo('contrato', 'Ana Souza')).toBe('Contrato - Ana Souza.docx')
    expect(nomeDoArquivo('distrato', 'Ana Souza')).toBe('Distrato - Ana Souza.docx')
  })

  it('tira o que o sistema de arquivos não aceita no nome', () => {
    expect(nomeDoArquivo('nda', 'Ana / Souza: "a"')).toBe('NDA - Ana   Souza   a.docx')
  })
})

describe('nomeDoArquivo em PDF', () => {
  it('troca só a extensão: o RH acha os dois formatos lado a lado na pasta', () => {
    expect(nomeDoArquivo('contrato', 'Ana Souza', 'pdf')).toBe('Contrato - Ana Souza.pdf')
    expect(nomeDoArquivo('contrato', 'Ana Souza', 'docx')).toBe('Contrato - Ana Souza.docx')
  })
})
