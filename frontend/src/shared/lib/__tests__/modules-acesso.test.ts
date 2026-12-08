import { describe, expect, it } from 'vitest'
import { MODULES, moduloVisivel } from '../modules'
import { ROLES } from '../roles'

/**
 * O `roles` de cada módulo alimenta o menu E o `RoleRoute` das rotas — trocar um
 * item aqui abre ou fecha uma tela inteira. Estes testes fixam os limites que
 * não podem escorregar sem alguém decidir por escrever.
 */
function papeisDe(id: string): readonly string[] {
  const modulo = MODULES.find((m) => m.id === id)
  if (modulo == null) throw new Error(`módulo "${id}" não existe mais em MODULES`)
  return modulo.roles
}

/** Menu do líder no original (`data-roles` do template): o que sobra depois do filtro. */
const MENU_DO_LIDER = [
  'blog',
  'compliance',
  'cultura',
  'denuncia',
  'destaques',
  'feedback-pdi',
  'financeiro',
  'folgas',
  'nr1',
  'plano-saude',
  'testes',
  'treinamentos',
  'vagas',
]

describe('acesso por módulo', () => {
  it('People Analytics é só do RH e do C-Level — o líder não entra', () => {
    expect([...papeisDe('people')].sort()).toEqual(['cfo', 'rh'])
  })

  it('Cadastro é só do RH e do C-Level', () => {
    expect([...papeisDe('cadastro')].sort()).toEqual(['cfo', 'rh'])
  })

  it('Pesquisas é só do RH — nem o C-Level entra, nem se responde por aqui', () => {
    expect(papeisDe('pesquisas')).toEqual(['rh'])
  })

  it('Criativos é só do RH, dono das artes', () => {
    expect(papeisDe('criativos')).toEqual(['rh'])
  })

  /*
   * O C-LEVEL ENTRA AQUI, e não é generosidade de menu: a aba de Premiações
   * PEDE premiação, e o backend já aceitava o pedido dele —
   * `requireRole('lider','rh','cfo')` na rota de premiações. O RLS da 0056
   * também já o lista. Faltava só o gate da tela, que o mantinha fora de uma
   * página que o resto do sistema inteiro já autorizava.
   */
  it('Destaques do mês é do líder que elege, do RH que apura e do C-Level que também premia', () => {
    expect([...papeisDe('destaques')].sort()).toEqual(['cfo', 'lider', 'rh'])
  })

  /*
   * O ACESSO DO CFO ALCANÇA DOIS MÓDULOS, e só estes dois.
   *
   * Financeiro, para assinar; e Destaques do mês, porque o C-Level e o CFO
   * reconhecem o time como o líder reconhece. Abrir o gate não bastou: medido
   * em Postgres, o acesso lia ZERO destaques e UM perfil (o dele), e a tela
   * viria vazia — a 0069 é que o faz enxergar.
   *
   * A lista é fixada por igualdade, e não por `toContain`, para o terceiro
   * módulo do acesso exigir que alguém decida por escrever.
   */
  it('o acesso do CFO alcança o Financeiro, os Destaques e as Folgas, e nada além', () => {
    const doAprovador = MODULES.filter((m) => moduloVisivel(m, 'aprovador_financeiro'))
      .map((m) => m.id)
      .sort()
    expect(doAprovador).toEqual(['destaques', 'financeiro', 'folgas'])
  })

  /*
   * A função `financeiro` TEM OS MESMOS ACESSOS DO CFO (0101), e mais os dela
   * (Cadastro, a triagem da compra, a entrega). O caso é escrito pela
   * propriedade, e não por lista: um módulo novo aberto ao CFO sem o Financeiro
   * fica vermelho aqui, em vez de separar os dois de novo por descuido.
   */
  it('a função financeiro alcança todo módulo que o acesso do CFO alcança', () => {
    const doAprovador = MODULES.filter((m) => moduloVisivel(m, 'aprovador_financeiro'))
    for (const m of doAprovador) {
      expect(moduloVisivel(m, 'financeiro'), m.id).toBe(true)
    }
  })

  /*
   * O ACESSO DO CRO (0099) é o Financeiro, e só ele: é lá, na aba Diárias, que
   * fica a etapa dele. Folgas e Destaques NÃO vêm junto — o CRO não decide
   * ausência nem assina premiação.
   */
  it('o acesso do CRO alcança só o Financeiro', () => {
    const doCro = MODULES.filter((m) => moduloVisivel(m, 'aprovador_cro')).map((m) => m.id)
    expect(doCro).toEqual(['financeiro'])
  })

  it('nenhum módulo restrito ao RH abre para colaborador', () => {
    for (const id of ['people', 'cadastro', 'pesquisas', 'criativos']) {
      expect(papeisDe(id)).not.toContain('colaborador')
    }
  })

  it('a função financeiro alcança exatamente Cadastro, Destaques, Equipamentos, Financeiro e Folgas', () => {
    const doFinanceiro = MODULES.filter((m) => moduloVisivel(m, 'financeiro'))
      .map((m) => m.id)
      .sort()
    expect(doFinanceiro).toEqual(['cadastro', 'destaques', 'equipamentos', 'financeiro', 'folgas'])
  })

  /**
   * O teste que existe por causa do `const ALL`. Onze módulos o usam; se a
   * função entrasse na lista de papéis, os onze abririam de uma vez e em
   * silêncio — nenhum outro `it()` daqui olha o conteúdo de `ALL`.
   *
   * A lista de exceções é ESCRITA À MÃO, e é isso que mantém o teste valendo:
   * `folgas` entrou porque alguém decidiu abrir a tabela de aprovações ao
   * financeiro, não porque um `ALL` escorregou. Um décimo segundo módulo
   * universal que abra para a função vai ficar vermelho aqui, que é o serviço.
   */
  const UNIVERSAIS_ABERTOS_A_FUNCAO = ['financeiro', 'folgas']

  it('nenhum módulo aberto a todos os papéis se abre para a função sem estar nesta lista', () => {
    const universais = MODULES.filter((m) => ROLES.every((r) => m.roles.includes(r)))
    expect(universais.length).toBeGreaterThan(0)
    for (const m of universais) {
      expect(moduloVisivel(m, 'financeiro')).toBe(UNIVERSAIS_ABERTOS_A_FUNCAO.includes(m.id))
    }
  })

  it('a função concede acesso, e não o papel de quem a tem', () => {
    const cadastro = MODULES.find((m) => m.id === 'cadastro')!
    expect(moduloVisivel(cadastro, 'financeiro')).toBe(true)
    expect(moduloVisivel(cadastro, 'colaborador')).toBe(false)
  })

  it('o menu do líder é exatamente o do original — nada a mais', () => {
    const doLider = MODULES.filter((m) => m.roles.includes('lider'))
      .map((m) => m.id)
      .sort()
    expect(doLider).toEqual([...MENU_DO_LIDER].sort())
  })
})
