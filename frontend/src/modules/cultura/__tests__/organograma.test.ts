import { describe, expect, it } from 'vitest'
import {
  SETOR_COR,
  ehCargoDeLideranca,
  montarOrganograma,
  normalizarSetor,
  totalDePessoas,
  type PessoaOrganograma,
} from '../organograma'

/**
 * O organograma do original agrupa por SETOR, não pela cadeia de gestor: um
 * bloco por área, com o líder destacado, sob três colunas de C-level.
 * Estes testes fixam as regras que produzem esse desenho.
 */

function p(nome: string, cargo: string, setor: string): PessoaOrganograma {
  return { id: nome, nome, cargo, setor }
}

describe('normalizarSetor', () => {
  it('unifica as grafias que a importação deixou diferentes', () => {
    expect(normalizarSetor('TI')).toBe('Tecnologia')
    expect(normalizarSetor('RH')).toBe('Recursos Humanos')
    expect(normalizarSetor('Financeiro')).toBe('Administrativo / Financeiro')
    expect(normalizarSetor('Operacional')).toBe('Serviços Gerais')
  })

  it('junta C-Level e Diretoria numa liderança só', () => {
    expect(normalizarSetor('C-Level')).toBe('Liderança')
    expect(normalizarSetor('Diretoria')).toBe('Liderança')
  })

  it('não inventa setor: o que não reconhece, mantém', () => {
    expect(normalizarSetor('Jurídico')).toBe('Jurídico')
  })

  it('sem setor cai em "Outros", não em vazio', () => {
    expect(normalizarSetor(null)).toBe('Outros')
    expect(normalizarSetor('   ')).toBe('Outros')
  })

  it('a variação com acento e sem acento vai para o mesmo lugar', () => {
    expect(normalizarSetor('Serviços Gerais')).toBe('Serviços Gerais')
    expect(normalizarSetor('Servicos gerais')).toBe('Serviços Gerais')
  })
})

describe('ehCargoDeLideranca', () => {
  it('reconhece os cargos que lideram uma área', () => {
    for (const cargo of ['Gerente Comercial', 'Coordenador de TI', 'Head de CS', 'Diretora de RH']) {
      expect(ehCargoDeLideranca(cargo)).toBe(true)
    }
  })

  it('não promove analista nem assistente', () => {
    for (const cargo of ['Analista de Dados e IA', 'Assistente de Cobrança', 'Closer', 'SDR']) {
      expect(ehCargoDeLideranca(cargo)).toBe(false)
    }
  })

  it('cargo vazio não é liderança', () => {
    expect(ehCargoDeLideranca(null)).toBe(false)
  })
})

describe('montarOrganograma · topo', () => {
  const equipe = [
    p('Ravell Nava', 'CEO', 'C-Level'),
    p('Ricky Araujo', 'CRO', 'C-Level'),
    p('Anderson Lucas', 'CFO', 'C-Level'),
    p('Dulce Ribeiro', 'Diretora de RH', 'C-Level'),
    p('Matheus Cavalcante', 'Gerente Comercial', 'Comercial'),
  ]

  it('põe o CEO no topo, sozinho', () => {
    const o = montarOrganograma(equipe)
    expect(o.ceo?.nome).toBe('Ravell Nava')
  })

  it('entre dois cargos de CEO, o topo é o da liderança e não o primeiro da lista', () => {
    const o = montarOrganograma([p('admin', 'CEO', 'Tecnologia'), ...equipe])
    expect(o.ceo?.nome).toBe('Ravell Nava')
  })

  it('monta as colunas na ordem CRO · CFO · RH', () => {
    const o = montarOrganograma(equipe)
    expect(o.colunas.map((c) => c.chave)).toEqual(['cro', 'cfo', 'rh'])
    expect(o.colunas.map((c) => c.nome)).toEqual([
      'Ricky Araujo',
      'Anderson Lucas',
      'Dulce Ribeiro',
    ])
  })

  it('o CEO não vira também uma coluna de C-level', () => {
    const o = montarOrganograma(equipe)
    expect(o.colunas.some((c) => c.nome === 'Ravell Nava')).toBe(false)
  })

  it('sem CEO cadastrado, o topo fica vazio em vez de eleger alguém', () => {
    const o = montarOrganograma(equipe.filter((x) => x.cargo !== 'CEO'))
    expect(o.ceo).toBeNull()
  })

  it('posto de C-level vago vira coluna com "—", em vez de esconder as áreas dele', () => {
    const o = montarOrganograma([p('Matheus Cavalcante', 'Gerente Comercial', 'Comercial')])
    const cro = o.colunas.find((c) => c.chave === 'cro')
    expect(cro?.nome).toBe('—')
    expect(cro?.areas.map((a) => a.setor)).toEqual(['Comercial'])
  })
})

describe('montarOrganograma · quem responde a quem', () => {
  const equipe = [
    p('Ravell Nava', 'CEO', 'C-Level'),
    p('Ricky Araujo', 'CRO', 'C-Level'),
    p('Anderson Lucas', 'CFO', 'C-Level'),
    p('Dulce Ribeiro', 'Diretora de RH', 'C-Level'),
    p('Matheus Cavalcante', 'Gerente Comercial', 'Comercial'),
    p('Lucas Brito', 'Designer grafico', 'Marketing'),
    p('Nayara Almeida', 'Analista de Customer Success', 'Customer Success'),
    p('Renata Santos', 'Consultora de RH', 'Consultoria'),
    p('Danillo Brito', 'Produtor de Eventos', 'Eventos'),
    p('Victor Hugo', 'Desenvolvedor Full Stack', 'Tecnologia'),
    p('Thiago Vieira', 'Analista Financeiro', 'Financeiro'),
    p('Aurilia Silva', 'Serviços Gerais', 'Operacional'),
    p('Victoria Menezes', 'Assistente de RH', 'RH'),
  ]

  function areasDe(chave: string): string[] {
    const o = montarOrganograma(equipe)
    return o.colunas.find((c) => c.chave === chave)?.areas.map((a) => a.setor) ?? []
  }

  it('Comercial, Marketing, CS, Consultoria e Eventos voltam a responder ao CRO', () => {
    expect(areasDe('cro')).toEqual([
      'Comercial',
      'Marketing',
      'Customer Success',
      'Consultoria',
      'Eventos',
    ])
  })

  it('a Tecnologia é do CFO, e não do CRO — ele não tem mais vínculo com a T.I', () => {
    expect(areasDe('cfo')).toEqual([
      'Tecnologia',
      'Administrativo / Financeiro',
      'Serviços Gerais',
    ])
  })

  it('Recursos Humanos fica com a Diretoria de RH', () => {
    expect(areasDe('rh')).toEqual(['Recursos Humanos'])
  })

  it('nenhuma área fica órfã — não há mais "demais áreas" para desenhar', () => {
    expect(montarOrganograma(equipe).avulsas).toEqual([])
  })
})

describe('montarOrganograma · áreas', () => {
  const equipe = [
    p('Ricky Araujo', 'CRO', 'C-Level'),
    p('Matheus Cavalcante', 'Gerente Comercial', 'Comercial'),
    p('Caio Borges', 'Closer', 'Comercial'),
    p('Ana Beatriz', 'Coordenadora de arte visual', 'Marketing'),
    p('Thiago Valentim', 'Coordenador de Marketing', 'Marketing'),
    p('Lucas Brito', 'Designer grafico', 'Marketing'),
  ]

  it('conta as pessoas de cada área', () => {
    const o = montarOrganograma(equipe)
    const areas = o.colunas.flatMap((c) => c.areas)
    expect(areas.find((a) => a.setor === 'Comercial')?.total).toBe(2)
    expect(areas.find((a) => a.setor === 'Marketing')?.total).toBe(3)
  })

  it('destaca o líder da área e deixa o resto na lista', () => {
    const o = montarOrganograma(equipe)
    const comercial = o.colunas.flatMap((c) => c.areas).find((a) => a.setor === 'Comercial')
    expect(comercial?.lider?.nome).toBe('Matheus Cavalcante')
    expect(comercial?.membros.map((m) => m.nome)).toEqual(['Caio Borges'])
  })

  it('entre dois líderes, o do próprio setor vem na frente', () => {
    const o = montarOrganograma(equipe)
    const mkt = o.colunas.flatMap((c) => c.areas).find((a) => a.setor === 'Marketing')
    // Ambos coordenam; só o Thiago coordena MARKETING.
    expect(mkt?.lider?.nome).toBe('Thiago Valentim')
  })

  it('cargo que gere uma COISA não lidera a área — o gestor de tráfego não é chefe do Marketing', () => {
    const o = montarOrganograma([
      p('Elker Costa', 'Gestor de tráfego pago', 'Marketing'),
      p('Stephany Sa', 'Social Media / Storymaker', 'Marketing'),
    ])
    const mkt = [...o.colunas.flatMap((c) => c.areas), ...o.avulsas].find(
      (a) => a.setor === 'Marketing',
    )
    expect(mkt?.lider).toBeNull()
    expect(mkt?.membros.map((m) => m.nome)).toEqual(['Elker Costa', 'Stephany Sa'])
  })

  it('o chefe do próprio setor continua destacado, mesmo com um gestor ao lado', () => {
    const o = montarOrganograma([
      p('Elker Costa', 'Gestor de tráfego pago', 'Marketing'),
      p('Thiago Valentim', 'Coordenador de Marketing', 'Marketing'),
    ])
    const mkt = o.colunas.flatMap((c) => c.areas).find((a) => a.setor === 'Marketing')
    expect(mkt?.lider?.nome).toBe('Thiago Valentim')
    expect(mkt?.membros.map((m) => m.nome)).toEqual(['Elker Costa'])
  })

  it('área sem nenhum líder mostra todo mundo na lista', () => {
    const o = montarOrganograma([p('Lara', 'Assistente de Cobrança', 'Financeiro')])
    const fin = [...o.colunas.flatMap((c) => c.areas), ...o.avulsas].find(
      (a) => a.setor === 'Administrativo / Financeiro',
    )
    expect(fin?.lider).toBeNull()
    expect(fin?.membros.map((m) => m.nome)).toEqual(['Lara'])
  })

  it('cada área carrega a cor da marca definida para ela', () => {
    const o = montarOrganograma(equipe)
    const comercial = o.colunas.flatMap((c) => c.areas).find((a) => a.setor === 'Comercial')
    expect(comercial?.cor).toBe(SETOR_COR['Comercial'])
  })
})

describe('montarOrganograma · ninguém some', () => {
  it('área sem C-level conhecido aparece à parte, e não é descartada', () => {
    const o = montarOrganograma([p('Teste Um', 'Colaborador de teste', 'Teste')])
    expect(o.avulsas.map((a) => a.setor)).toEqual(['Teste'])
    expect(o.avulsas[0].membros.map((m) => m.nome)).toEqual(['Teste Um'])
  })

  it('o CRO ocupa a coluna dele, e não sobra como liderança avulsa', () => {
    const o = montarOrganograma([
      p('Ravell Nava', 'CEO', 'C-Level'),
      p('Ricky Araujo', 'CRO', 'C-Level'),
    ])
    expect(o.colunas.find((c) => c.chave === 'cro')?.nome).toBe('Ricky Araujo')
    expect(o.avulsas.some((a) => a.setor === 'Liderança')).toBe(false)
  })

  it('todo mundo entra em exatamente um lugar', () => {
    const equipe = [
      p('Ravell Nava', 'CEO', 'Diretoria'),
      p('Ricky Araujo', 'CRO', 'C-Level'),
      p('Dulce Ribeiro', 'Diretora de RH', 'C-Level'),
      p('Matheus Cavalcante', 'Gerente Comercial', 'Comercial'),
      p('Victoria', 'Assistente de RH', 'RH'),
      p('Teste Um', 'Colaborador de teste', 'Teste'),
    ]
    const o = montarOrganograma(equipe)
    const contados =
      (o.ceo ? 1 : 0) +
      o.colunas.filter((c) => c.nome !== '—').length +
      [...o.colunas.flatMap((c) => c.areas), ...o.avulsas].reduce((s, a) => s + a.total, 0)
    expect(contados).toBe(equipe.length)
  })

  it('as áreas saem na ordem do original, não em ordem alfabética', () => {
    const o = montarOrganograma([
      p('Ricky Araujo', 'CRO', 'C-Level'),
      p('Enzo', 'Analista de Dados e IA', 'TI'),
      p('Caio Borges', 'Closer', 'Comercial'),
      p('Lucas', 'Designer grafico', 'Marketing'),
    ])
    const cro = o.colunas.find((c) => c.chave === 'cro')
    expect(cro?.areas.map((a) => a.setor)).toEqual(['Comercial', 'Marketing'])
  })
})

describe('totalDePessoas', () => {
  const equipe = [
    p('Ravell Nava', 'CEO', 'C-Level'),
    p('Ricky Araujo', 'CRO', 'C-Level'),
    p('Anderson Lucas', 'CFO', 'C-Level'),
    p('Dulce Ribeiro', 'Diretora de RH', 'C-Level'),
    p('Matheus Cavalcante', 'Gerente Comercial', 'Comercial'),
    p('Caio Borges', 'Closer', 'Comercial'),
    p('Fora do Mapa', 'Analista', 'Jurídico'),
  ]

  it('conta uma vez cada pessoa que o organograma DESENHA', () => {
    const desenhadas = equipe.filter((x) => x.setor !== 'Jurídico')
    expect(totalDePessoas(montarOrganograma(equipe))).toBe(desenhadas.length)
  })

  it('não conta quem o mapa não desenha — o número promete rostos, e tem de bater', () => {
    const o = montarOrganograma(equipe)
    expect(o.avulsas.map((a) => a.setor)).toEqual(['Jurídico'])
    expect(totalDePessoas(o)).toBe(equipe.length - 1)
  })

  it('o posto vago não vira pessoa', () => {
    const semCro = equipe.filter((x) => x.cargo !== 'CRO' && x.setor !== 'Jurídico')
    const o = montarOrganograma(semCro)
    expect(o.colunas.find((c) => c.chave === 'cro')?.nome).toBe('—')
    expect(totalDePessoas(o)).toBe(semCro.length)
  })

  it('sem CEO cadastrado, o topo não entra na conta', () => {
    const semCeo = equipe.filter((x) => x.cargo !== 'CEO' && x.setor !== 'Jurídico')
    expect(totalDePessoas(montarOrganograma(semCeo))).toBe(semCeo.length)
  })

  it('organograma vazio conta zero, e não um', () => {
    expect(totalDePessoas(montarOrganograma([]))).toBe(0)
  })
})
