import { describe, expect, it } from 'vitest'
import {
  cadeiaDeAprovacao,
  notasDaCadeia,
  previsaoDeEntrega,
  problemasDaRequisicao,
} from '../requisicao'
import type { RequisicaoForm } from '../requisicao'

/**
 * A CADEIA DE ALÇADAS DA REQUISIÇÃO DE PESSOAL.
 *
 * Transcrita do `renderFlow` do portal antigo, que é onde a regra realmente
 * mora — o cabeçalho da fila de lá diz só "Reposição aprova o RH; nova vaga
 * aprova o CFO e depois o RH", e a cadeia de verdade tem CEO e um ramo próprio
 * para exceção salarial.
 *
 * Vale um teste porque é a regra que decide quem assina o quê: errar aqui faz
 * uma vaga nascer sem o aval de quem paga por ela.
 */

function form(over: Partial<RequisicaoForm> = {}): RequisicaoForm {
  return {
    cargo: 'Analista de RH',
    tipo: 'reposicao',
    sla_dias: 30,
    posicoes: 1,
    data_inicio: '',
    regime: 'CLT',
    modelo: 'Presencial',
    substituido: '',
    data_desligamento: '',
    disc: 'Comunicador',
    requisitos: '',
    responsabilidades: '',
    justificativa: 'Time perdeu uma pessoa.',
    meta: '',
    impacto: '',
    risco: '',
    excecao: false,
    nova_funcao: '',
    salario_pretendido: '',
    justificativa_excecao: '',
    ...over,
  }
}

/** Só os papéis da cadeia, na ordem — é o que interessa comparar. */
const papeis = (f: RequisicaoForm) => cadeiaDeAprovacao(f).map((p) => p.papel)

describe('a cadeia começa e termina sempre igual', () => {
  it('abre no gestor solicitante e fecha no Sólides', () => {
    const c = cadeiaDeAprovacao(form())
    expect(c[0]).toMatchObject({ papel: 'gestor', titulo: 'Gestor solicitante' })
    expect(c[c.length - 1]).toMatchObject({ papel: 'solides' })
  })

  it('põe o RH logo depois do gestor, em qualquer caminho', () => {
    // A triagem do RH é a única etapa que não depende de nada.
    for (const tipo of ['reposicao', 'aumento', 'nova'] as const) {
      expect(papeis(form({ tipo }))[1]).toBe('rh')
    }
  })
})

describe('reposição — o caminho curto', () => {
  it('vai do RH direto ao CEO, que só toma ciência', () => {
    expect(papeis(form({ tipo: 'reposicao' }))).toEqual(['gestor', 'rh', 'ceo', 'solides'])
  })

  it('não aciona o CFO: reposição não abre orçamento novo', () => {
    expect(papeis(form({ tipo: 'reposicao' }))).not.toContain('cfo')
  })

  it('diz que o CEO apenas toma ciência, e não que aprova', () => {
    const ceo = cadeiaDeAprovacao(form({ tipo: 'reposicao' })).find((p) => p.papel === 'ceo')
    expect(ceo?.detalhe).toBe('ciência')
  })
})

describe('aumento de quadro e vaga nova — o caminho longo', () => {
  it('acrescenta o aval orçamentário do CFO e a aprovação do CEO', () => {
    expect(papeis(form({ tipo: 'aumento' }))).toEqual(['gestor', 'rh', 'cfo', 'ceo', 'solides'])
  })

  it('trata vaga nova igual a aumento de quadro', () => {
    // As duas abrem headcount; o que muda é o nome, não a alçada.
    expect(papeis(form({ tipo: 'nova' }))).toEqual(papeis(form({ tipo: 'aumento' })))
  })

  it('no CEO a etapa é aprovação final, não ciência', () => {
    const ceo = cadeiaDeAprovacao(form({ tipo: 'aumento' })).find((p) => p.papel === 'ceo')
    expect(ceo?.detalhe).toBe('aprovação final')
  })
})

describe('exceção salarial — o ramo próprio', () => {
  it('insere validação do RH e aprovação do CFO', () => {
    expect(papeis(form({ tipo: 'reposicao', excecao: true }))).toEqual([
      'gestor',
      'rh',
      'rh',
      'cfo',
      'ceo',
      'solides',
    ])
  })

  it('não duplica o CFO quando o tipo já o exigia', () => {
    // Aumento de quadro já chama o CFO para o aval orçamentário; com exceção,
    // ele entra pela exceção e não deve aparecer duas vezes.
    const c = papeis(form({ tipo: 'aumento', excecao: true }))
    expect(c.filter((p) => p === 'cfo')).toHaveLength(1)
  })

  it('distingue nova função de salário fora da faixa no detalhe', () => {
    const comFuncao = cadeiaDeAprovacao(form({ excecao: true, nova_funcao: 'Cientista de dados' }))
    expect(comFuncao.find((p) => p.detalhe === 'nova função')).toBeDefined()

    const soSalario = cadeiaDeAprovacao(form({ excecao: true }))
    expect(soSalario.find((p) => p.detalhe === 'salário fora da faixa')).toBeDefined()
  })
})

describe('as notas que explicam a cadeia', () => {
  it('sem tipo escolhido, pede que se escolha', () => {
    const n = notasDaCadeia(form({ tipo: '' }))
    expect(n).toHaveLength(1)
    expect(n[0]).toMatch(/tipo de movimentação/i)
  })

  it('explica que a reposição é o fluxo ágil', () => {
    expect(notasDaCadeia(form({ tipo: 'reposicao' })).join(' ')).toMatch(/fluxo ágil/i)
  })

  it('avisa que a exceção não altera o plano automaticamente', () => {
    // É a governança do original: aprovar exceção gera revisão manual.
    expect(notasDaCadeia(form({ excecao: true })).join(' ')).toMatch(/não altera o plano/i)
  })
})

describe('previsão de entrega pelo SLA', () => {
  it('soma os dias corridos à data da solicitação', () => {
    expect(previsaoDeEntrega('2026-08-18', 30)).toBe('2026-09-17')
  })

  it('atende os dois SLAs do original', () => {
    expect(previsaoDeEntrega('2026-08-18', 15)).toBe('2026-09-02')
  })

  it('devolve null sem SLA escolhido — o original mostra "selecione o SLA"', () => {
    expect(previsaoDeEntrega('2026-08-18', null)).toBeNull()
  })
})

describe('o que impede enviar para aprovação', () => {
  it('aceita a requisição mínima de reposição', () => {
    expect(problemasDaRequisicao(form())).toEqual([])
  })

  it('exige cargo', () => {
    expect(problemasDaRequisicao(form({ cargo: '' }))).toContain('Escolha o cargo.')
  })

  it('exige tipo de movimentação', () => {
    expect(problemasDaRequisicao(form({ tipo: '' }))).toContain('Escolha o tipo de movimentação.')
  })

  it('exige justificativa', () => {
    expect(problemasDaRequisicao(form({ justificativa: '' }))).toContain('Escreva a justificativa.')
  })

  it('exige meta e impacto quando é aumento de quadro', () => {
    // "Aumento de quadro exige justificativa reforçada, impacto e meta são
    // obrigatórios" — o aviso do bloco 04 do original.
    const p = problemasDaRequisicao(form({ tipo: 'aumento' }))
    expect(p).toContain('Informe a meta ou OKR que sustenta a vaga.')
    expect(p).toContain('Informe o impacto esperado.')
  })

  it('não cobra meta nem impacto numa reposição', () => {
    expect(problemasDaRequisicao(form({ tipo: 'reposicao' }))).toEqual([])
  })

  it('exige o salário pretendido e a justificativa da exceção', () => {
    const p = problemasDaRequisicao(form({ excecao: true }))
    expect(p).toContain('Informe o salário pretendido.')
    expect(p).toContain('Justifique a exceção.')
  })

  it('exige o nome da nova função quando o cargo não está no plano', () => {
    const p = problemasDaRequisicao(form({ cargo: '__nova__', excecao: true }))
    expect(p).toContain('Informe a nova função pretendida.')
  })

  it('junta todos os problemas de uma vez, e não só o primeiro', () => {
    // Um erro por tentativa faria o gestor reenviar o formulário cinco vezes.
    expect(problemasDaRequisicao(form({ cargo: '', tipo: '', justificativa: '' })).length).toBe(3)
  })
})
