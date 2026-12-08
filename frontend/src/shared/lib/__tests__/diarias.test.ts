import { describe, expect, it } from 'vitest'
import {
  CATEGORIAS_DIARIA,
  CONTEXTOS_DIARIA,
  MOTIVOS_DIARIA,
  MOTIVOS_REEMBOLSO,
  categoriaDoSetor,
  exigeObservacao,
  rotuloDoMotivo,
  valorDaDiaria,
} from '../diarias'

/**
 * A TABELA DE DIÁRIAS do §8, e os motivos de reembolso do §7.
 *
 * A tabela vive aqui e no backend, como o catálogo de prêmios: só o frontend
 * tem suíte, então a versão testável é esta. Se as duas divergirem, o valor
 * pago deixa de ser o valor mostrado — e é este arquivo que percebe.
 */

/* Sexta-feira: a tabela é medida num DIA ÚTIL, para estes testes falarem da
   linha escolhida e não da regra de fim de semana — que tem arquivo próprio
   (`diaria-fim-de-semana.test.ts`). */
const DIA_UTIL = '2026-09-04'

describe('tabela de valores da diária', () => {
  it('cobre as quatro categorias e os três contextos — só viagem+limpeza fica de fora', () => {
    // 4 x 3 - 1 = 11 pares com valor. Um par sem valor viraria diária de R$ 0
    // na hora do pedido; o único buraco legítimo é o N/A da tabela oficial.
    for (const categoria of CATEGORIAS_DIARIA) {
      for (const contexto of CONTEXTOS_DIARIA) {
        const valor = valorDaDiaria(categoria.chave, contexto.chave, DIA_UTIL)
        if (categoria.chave === 'limpeza' && contexto.chave === 'viagem') {
          expect(valor).toBeNull()
        } else {
          expect(valor ?? 0).toBeGreaterThan(0)
        }
      }
    }
  })

  it('paga a linha de Brasília, dia útil no espaço interno', () => {
    expect(valorDaDiaria('operacao', 'interno_dia_util', DIA_UTIL)).toBe(125)
    expect(valorDaDiaria('lideranca', 'interno_dia_util', DIA_UTIL)).toBe(150)
    expect(valorDaDiaria('producao', 'interno_dia_util', DIA_UTIL)).toBe(250)
    expect(valorDaDiaria('limpeza', 'interno_dia_util', DIA_UTIL)).toBe(100)
  })

  it('paga a linha de Brasília, fora do espaço ou fim de semana', () => {
    expect(valorDaDiaria('operacao', 'externo_ou_fds', DIA_UTIL)).toBe(250)
    expect(valorDaDiaria('lideranca', 'externo_ou_fds', DIA_UTIL)).toBe(300)
    expect(valorDaDiaria('producao', 'externo_ou_fds', DIA_UTIL)).toBe(500)
    expect(valorDaDiaria('limpeza', 'externo_ou_fds', DIA_UTIL)).toBe(200)
  })

  it('paga a linha de viagem para fora de Brasília — e a limpeza não viaja', () => {
    expect(valorDaDiaria('operacao', 'viagem', DIA_UTIL)).toBe(450)
    expect(valorDaDiaria('lideranca', 'viagem', DIA_UTIL)).toBe(600)
    expect(valorDaDiaria('producao', 'viagem', DIA_UTIL)).toBe(900)
    // N/A na tabela oficial: null, e nunca zero ou um valor emprestado.
    expect(valorDaDiaria('limpeza', 'viagem', DIA_UTIL)).toBeNull()
  })

  it('o líder tem coluna própria, acima da operação', () => {
    // A separação que a tabela oficial faz entre líderes e o colaborador
    // comum — era o que faltava: todos caíam nos mesmos números.
    for (const ctx of CONTEXTOS_DIARIA) {
      const operacao = valorDaDiaria('operacao', ctx.chave, DIA_UTIL) ?? 0
      const lider = valorDaDiaria('lideranca', ctx.chave, DIA_UTIL) ?? 0
      expect(lider).toBeGreaterThan(operacao)
    }
  })

  it('sobe o valor conforme o contexto se afasta do espaço interno', () => {
    // A regra que a tabela expressa: mais deslocamento, mais diária. É o que
    // pega uma linha trocada na transcrição. O par ausente (viagem+limpeza)
    // fica fora da comparação — não há valor a comparar.
    for (const c of CATEGORIAS_DIARIA) {
      const interno = valorDaDiaria(c.chave, 'interno_dia_util', DIA_UTIL) ?? 0
      const externo = valorDaDiaria(c.chave, 'externo_ou_fds', DIA_UTIL) ?? 0
      const viagem = valorDaDiaria(c.chave, 'viagem', DIA_UTIL)
      expect(externo).toBeGreaterThan(interno)
      if (viagem != null) expect(viagem).toBeGreaterThan(externo)
    }
  })

  it('devolve null para par que não existe na tabela', () => {
    // Não inventa um valor: quem chamar com lixo recebe null e trata.
    expect(valorDaDiaria('financeiro', 'viagem', DIA_UTIL)).toBeNull()
    expect(valorDaDiaria('lideranca', 'feriado', DIA_UTIL)).toBeNull()
  })
})

describe('motivos da diária', () => {
  it('oferece os motivos do processo, Match e Iron entre eles', () => {
    expect(MOTIVOS_DIARIA.map((m) => m.chave)).toEqual([
      'turbo',
      'focus',
      'sallus',
      'fechamento',
      'jantar',
      'experience',
      'match',
      'iron',
      'outros',
    ])
  })

  it('mostra o Match pelo nome', () => {
    expect(rotuloDoMotivo(MOTIVOS_DIARIA, 'match')).toBe('Match')
  })

  it('não exige observação no Match — ele já diz o que é', () => {
    expect(exigeObservacao('match')).toBe(false)
  })

  it('exige observação quando o motivo é "Outros"', () => {
    expect(exigeObservacao('outros')).toBe(true)
  })

  it('não exige observação nos motivos nomeados', () => {
    // Eles já dizem o que são; obrigar texto viraria campo preenchido com "-".
    expect(exigeObservacao('turbo')).toBe(false)
    expect(exigeObservacao('fechamento')).toBe(false)
  })

  it('mostra o motivo pelo nome, não pela chave', () => {
    // "Salus" com um L só — o rótulo foi corrigido; a chave gravada no banco
    // continua 'sallus', senão as diárias antigas perderiam o nome na tela.
    expect(rotuloDoMotivo(MOTIVOS_DIARIA, 'sallus')).toBe('Salus')
  })

  it('devolve a própria chave quando ela sai do catálogo', () => {
    expect(rotuloDoMotivo(MOTIVOS_DIARIA, 'antigo')).toBe('antigo')
  })
})

describe('a categoria sai do setor de quem recebe', () => {
  /*
   * A CATEGORIA DEIXOU DE SER UM `<select>`. Quem lança escolhe a PESSOA, e a
   * coluna da tabela vem do setor dela — era o campo que mais errava, porque
   * "do trabalho, não do setor" não se lê num rótulo de 60px.
   *
   * O risco que a troca assume está nestes testes: `profiles.setor` é texto
   * livre, então o mapa precisa normalizar acento e caixa e precisa ter um
   * padrão explícito. A tela mostra o que foi derivado antes do envio, para o
   * engano não ser silencioso.
   */
  it('reconhece a limpeza, que tem coluna própria na tabela', () => {
    expect(categoriaDoSetor('Limpeza')).toBe('limpeza')
    expect(categoriaDoSetor('Serviços Gerais')).toBe('limpeza')
  })

  it('reconhece a produção', () => {
    expect(categoriaDoSetor('Produção')).toBe('producao')
    expect(categoriaDoSetor('Audiovisual')).toBe('producao')
  })

  it('manda a diretoria para a coluna de líderes', () => {
    expect(categoriaDoSetor('C-Level')).toBe('lideranca')
    expect(categoriaDoSetor('Diretoria')).toBe('lideranca')
  })

  it('ignora acento e caixa — `setor` é texto livre desde sempre', () => {
    expect(categoriaDoSetor('producao')).toBe('producao')
    expect(categoriaDoSetor('  LIMPEZA ')).toBe('limpeza')
    expect(categoriaDoSetor('c-level')).toBe('lideranca')
  })

  it('cai em Operação no setor comum e no setor desconhecido', () => {
    // Operação é o colaborador comum; é o padrão porque é a maioria e porque
    // é a coluna MAIS BARATA — errar para baixo se corrige por fora, errar
    // para cima já saiu da conta.
    expect(categoriaDoSetor('Comercial')).toBe('operacao')
    expect(categoriaDoSetor('Setor Que Ninguém Cadastrou')).toBe('operacao')
  })

  it('cai em Operação quando a pessoa não tem setor', () => {
    expect(categoriaDoSetor(null)).toBe('operacao')
    expect(categoriaDoSetor('')).toBe('operacao')
    expect(categoriaDoSetor(undefined)).toBe('operacao')
  })

  it('só devolve chave que a tabela de valores conhece', () => {
    // Uma chave fora do catálogo faria `valorDaDiaria` devolver null e a tela
    // barrar a diária com a mensagem errada (a do N/A de viagem+limpeza).
    const chaves = CATEGORIAS_DIARIA.map((c) => c.chave) as string[]
    for (const setor of ['Limpeza', 'Produção', 'C-Level', 'Comercial', 'nada']) {
      expect(chaves).toContain(categoriaDoSetor(setor))
    }
  })
})

describe('motivos do reembolso', () => {
  it('oferece Uber, estacionamento, papelaria e demais', () => {
    expect(MOTIVOS_REEMBOLSO.map((m) => m.chave)).toEqual([
      'uber',
      'estacionamento',
      'papelaria',
      'demais',
    ])
  })

  it('mostra o motivo pelo nome', () => {
    expect(rotuloDoMotivo(MOTIVOS_REEMBOLSO, 'uber')).toBe('Uber')
  })
})
