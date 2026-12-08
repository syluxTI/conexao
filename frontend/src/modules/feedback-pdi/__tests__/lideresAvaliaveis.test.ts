import { describe, expect, it } from 'vitest'
import { ehAvaliavelComoLider, lideresAvaliaveis, rotuloDoLider } from '../lib'
import type { PessoaAvaliavel } from '../lib'

/**
 * QUEM APARECE NO SELECT "Qual líder você está avaliando?" DA 360.
 *
 * O bug: a lista filtrava `papel === 'lider'` e oferecia cinco nomes. Ficavam
 * de fora o CEO, o CRO (gestor direto de cinco pessoas), a Diretora de RH e o
 * CFO — e quem responde a eles não tinha como avaliá-los. A 360 existe para o
 * líder receber o retorno do time; sem ele na lista, o time entrega o
 * formulário sem avaliar ninguém, e nada dá erro na tela.
 *
 * O cenário abaixo é o dos dados reais que motivaram a correção, com os nomes
 * de verdade — inclusive os dois que NÃO devem entrar, que são o motivo de a
 * regra não ser um simples `papel in ('lider','rh','cfo')`.
 */

function pessoa(over: Partial<PessoaAvaliavel> & { nome: string }): PessoaAvaliavel {
  return {
    id: over.nome.toLowerCase().replace(/\s+/g, '-'),
    cargo: null,
    setor: null,
    papel: 'colaborador',
    lidera_alguem: false,
    ...over,
  }
}

/** O elenco real da BRL no dia em que o bug foi visto. */
const MATHEUS = pessoa({ nome: 'Matheus Machado', papel: 'lider', setor: 'TI', lidera_alguem: true })
const MARCIA = pessoa({ nome: 'Márcia Rejane', papel: 'lider', setor: 'Consultoria' })
const RAVELL = pessoa({ nome: 'Ravell Nava', papel: 'cfo', cargo: 'CEO', lidera_alguem: false })
const RICKY = pessoa({ nome: 'Ricky Araujo', papel: 'cfo', cargo: 'CRO', lidera_alguem: true })
const DULCE = pessoa({
  nome: 'Dulce Ribeiro',
  papel: 'rh',
  cargo: 'Diretora de RH',
  lidera_alguem: true,
})
const ANDERSON_CFO = pessoa({
  nome: 'Anderson Lucas Trajano',
  papel: 'cfo',
  cargo: 'CFO',
  lidera_alguem: true,
})
const VICTORIA = pessoa({
  nome: 'Victoria Rodrigues',
  papel: 'rh',
  cargo: 'Assistente de RH',
  lidera_alguem: false,
})
const CONTA_TI = pessoa({ nome: 'conta.ti@exemplo.test', papel: 'rh', lidera_alguem: false })
const ANDERSON_COLAB = pessoa({
  nome: 'Anderson da Silva Castro',
  papel: 'colaborador',
  setor: 'Consultoria',
})

const ELENCO = [
  MATHEUS,
  MARCIA,
  RAVELL,
  RICKY,
  DULCE,
  ANDERSON_CFO,
  VICTORIA,
  CONTA_TI,
  ANDERSON_COLAB,
]

describe('quem é avaliável como líder', () => {
  it('inclui quem tem o papel de líder', () => {
    expect(ehAvaliavelComoLider(MATHEUS)).toBe(true)
  })

  it('inclui o líder que ainda não tem liderado cadastrado', () => {
    // O papel já diz que a pessoa lidera; esperar o `gestor_id` aparecer faria
    // um líder recém-promovido sumir da lista do próprio time.
    expect(ehAvaliavelComoLider(MARCIA)).toBe(true)
  })

  it('inclui o CEO, que lidera por posição e não por gestor_id', () => {
    // Ninguém aponta para o Ravell, e ele continua sendo o líder de todos.
    expect(RAVELL.lidera_alguem).toBe(false)
    expect(ehAvaliavelComoLider(RAVELL)).toBe(true)
  })

  it('inclui o CRO, que é gestor direto de cinco pessoas', () => {
    expect(ehAvaliavelComoLider(RICKY)).toBe(true)
  })

  it('inclui a Diretora de RH, que é gestora e não tem papel de líder', () => {
    // É o caso que quebra o filtro por papel: papel 'rh', mas lidera.
    expect(DULCE.papel).toBe('rh')
    expect(ehAvaliavelComoLider(DULCE)).toBe(true)
  })

  it('inclui o CFO do financeiro', () => {
    expect(ehAvaliavelComoLider(ANDERSON_CFO)).toBe(true)
  })

  it('NÃO inclui a Assistente de RH, que não lidera ninguém', () => {
    // É o motivo de a regra não ser `papel in ('lider','rh','cfo')`: avaliar
    // como líder quem não é líder de ninguém joga nota no consolidado alheio.
    expect(ehAvaliavelComoLider(VICTORIA)).toBe(false)
  })

  it('NÃO inclui a conta administrativa do TI', () => {
    expect(ehAvaliavelComoLider(CONTA_TI)).toBe(false)
  })

  it('NÃO inclui colaborador comum', () => {
    expect(ehAvaliavelComoLider(ANDERSON_COLAB)).toBe(false)
  })
})

describe('a lista do select', () => {
  it('oferece os seis líderes de verdade do elenco real', () => {
    expect(lideresAvaliaveis(ELENCO).map((p) => p.nome)).toEqual([
      'Matheus Machado',
      'Márcia Rejane',
      'Ravell Nava',
      'Ricky Araujo',
      'Dulce Ribeiro',
      'Anderson Lucas Trajano',
    ])
  })

  it('deixa de fora quem não lidera, mesmo com papel de gestão', () => {
    const nomes = lideresAvaliaveis(ELENCO).map((p) => p.nome)
    expect(nomes).not.toContain('Victoria Rodrigues')
    expect(nomes).not.toContain('conta.ti@exemplo.test')
    expect(nomes).not.toContain('Anderson da Silva Castro')
  })

  it('não inventa ninguém quando o elenco está vazio', () => {
    expect(lideresAvaliaveis([])).toEqual([])
  })

  it('preserva a ordem que o banco mandou', () => {
    // A RPC já devolve `order by p.nome`; reordenar aqui só criaria uma segunda
    // ordenação para divergir da primeira.
    const invertido = [...ELENCO].reverse()
    expect(lideresAvaliaveis(invertido)[0].nome).toBe('Anderson Lucas Trajano')
  })

  it('tolera a RPC antiga, que não manda `lidera_alguem`', () => {
    // Janela entre os dois deploys: a tela nova conversa com o banco antigo. O
    // campo vem `undefined`, e o que sobra é o comportamento de antes — cinco
    // líderes — em vez de uma lista vazia.
    const antigo = [
      { ...MATHEUS, lidera_alguem: undefined as unknown as boolean },
      { ...DULCE, lidera_alguem: undefined as unknown as boolean },
    ]
    expect(lideresAvaliaveis(antigo).map((p) => p.nome)).toEqual(['Matheus Machado'])
  })
})

/**
 * O RÓTULO DE CADA LÍDER NA LISTA.
 *
 * O select mostrava só o nome. Como a lista é a da empresa inteira — e sempre
 * foi: nunca houve filtro por setor —, quem é de um setor não tinha como saber
 * de onde é cada líder, e dois nomes parecidos de setores diferentes viravam a
 * mesma linha. O setor já é público dentro da empresa (sai na mesma RPC, e os
 * cards de Squads o mostram), e é o que falta para escolher sem adivinhar.
 */
describe('o rótulo de cada líder na lista', () => {
  it('traz o setor depois do nome', () => {
    expect(rotuloDoLider(MATHEUS)).toBe('Matheus Machado · TI')
  })

  it('fica só com o nome quando a pessoa não tem setor', () => {
    // O CEO lidera por posição e não tem setor na ficha; "Ravell Nava · " seria
    // um separador pendurado no fim do nome.
    expect(rotuloDoLider(RAVELL)).toBe('Ravell Nava')
  })

  it('ignora setor em branco, que é o nulo disfarçado do cadastro antigo', () => {
    expect(rotuloDoLider({ ...MARCIA, setor: '   ' })).toBe('Márcia Rejane')
  })

  it('devolve o id quando o nome não veio, para a opção não nascer vazia', () => {
    expect(rotuloDoLider({ ...RICKY, nome: null })).toBe('ricky-araujo')
  })
})
