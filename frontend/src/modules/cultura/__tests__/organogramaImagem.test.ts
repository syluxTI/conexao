import { describe, expect, it } from 'vitest'
import { montarOrganograma, totalDePessoas } from '../organograma'
import { montarSvgDoOrganograma, nomeDoArquivoDoOrganograma } from '../organogramaImagem'
import type { PessoaOrganograma } from '../organograma'

/**
 * O PNG do organograma é DESENHADO a partir do modelo, não capturado da tela.
 *
 * Capturar a tela exigiria html2canvas — uma dependência a mais para
 * reproduzir, com erro, um layout que já temos em dados. Desenhar do modelo dá
 * um arquivo igual em qualquer navegador, e deixa o desenho testável sem DOM:
 * o que estes testes fazem é ler o SVG antes de ele virar bitmap.
 */

function pessoa(over: Partial<PessoaOrganograma> & { id: string }): PessoaOrganograma {
  return { nome: 'Sem nome', cargo: null, setor: null, ...over }
}

const ELENCO: PessoaOrganograma[] = [
  pessoa({ id: '1', nome: 'Ana Prado', cargo: 'CEO · Proprietária', setor: 'Liderança' }),
  pessoa({ id: '2', nome: 'Bruno Lima', cargo: 'CFO', setor: 'Liderança' }),
  pessoa({ id: '3', nome: 'Carla Dias', cargo: 'Gerente Comercial', setor: 'Comercial' }),
  pessoa({ id: '4', nome: 'Davi Reis', cargo: 'Consultor', setor: 'Comercial' }),
  pessoa({ id: '5', nome: 'Eva Souza', cargo: 'Analista', setor: 'Marketing' }),
]

function svgDe(pessoas: PessoaOrganograma[]) {
  return montarSvgDoOrganograma(montarOrganograma(pessoas))
}

describe('montarSvgDoOrganograma', () => {
  it('desenha o CEO, os C-levels, as áreas e cada pessoa', () => {
    const { svg } = svgDe(ELENCO)

    expect(svg).toContain('Ana Prado')
    expect(svg).toContain('Bruno Lima')
    expect(svg).toContain('Comercial')
    expect(svg).toContain('Carla Dias')
    expect(svg).toContain('Davi Reis')
    expect(svg).toContain('Eva Souza')
  })

  it('sai um SVG fechado, com viewBox do tamanho declarado', () => {
    const { svg, largura, altura } = svgDe(ELENCO)

    expect(svg.startsWith('<svg')).toBe(true)
    expect(svg.trimEnd().endsWith('</svg>')).toBe(true)
    expect(svg).toContain(`viewBox="0 0 ${largura} ${altura}"`)
    expect(largura).toBeGreaterThan(0)
    expect(altura).toBeGreaterThan(0)
  })

  it('cresce em altura quando a área ganha gente', () => {
    // Altura fixa cortaria o time grande pela metade — e o corte só apareceria
    // depois de baixar o arquivo.
    const poucos = svgDe(ELENCO).altura
    const muitos = svgDe([
      ...ELENCO,
      ...Array.from({ length: 12 }, (_, i) =>
        pessoa({ id: `x${i}`, nome: `Pessoa ${i}`, cargo: 'Analista', setor: 'Comercial' }),
      ),
    ]).altura

    expect(muitos).toBeGreaterThan(poucos)
  })

  it('escapa o que veio do banco — nome não vira marcação', () => {
    // Nome e cargo são texto livre do Cadastro. Sem escape, um `<` deixaria o
    // SVG inválido e a imagem sairia em branco, sem erro nenhum.
    const { svg } = svgDe([
      pessoa({ id: '1', nome: 'Ana', cargo: 'CEO', setor: 'Liderança' }),
      pessoa({ id: '9', nome: '<script>x</script>', cargo: 'Analista', setor: 'Comercial' }),
    ])

    expect(svg).not.toContain('<script>')
    expect(svg).toContain('&lt;script&gt;')
  })

  it('a pessoa sem nome aparece como "Sem nome", e não sumida', () => {
    const { svg } = svgDe([
      pessoa({ id: '1', nome: 'Ana', cargo: 'CEO', setor: 'Liderança' }),
      pessoa({ id: '7', nome: null, cargo: 'Analista', setor: 'Comercial' }),
    ])
    expect(svg).toContain('Sem nome')
  })

  it('sem CEO e sem C-level ainda desenha as áreas', () => {
    // O organograma é montado do Cadastro: um banco sem cargo de CEO é estado
    // possível, e devolver imagem vazia esconderia o time inteiro.
    const { svg } = svgDe([pessoa({ id: '3', nome: 'Carla', setor: 'Comercial' })])
    expect(svg).toContain('Carla')
  })
})

describe('montarSvgDoOrganograma · o arquivo é o que está na tela', () => {
  it('não desenha mais a coluna "Demais áreas"', () => {
    const { svg } = svgDe([
      ...ELENCO,
      pessoa({ id: '8', nome: 'Fora do Mapa', cargo: 'Analista', setor: 'Jurídico' }),
    ])
    expect(svg).not.toContain('Demais áreas')
  })

  it('desenha exatamente as colunas do modelo, nem uma a mais', () => {
    const org = montarOrganograma(ELENCO)
    const { svg } = montarSvgDoOrganograma(org)
    for (const coluna of org.colunas) {
      expect(svg).toContain(coluna.rotulo)
    }
    expect(org.avulsas.flatMap((a) => a.membros.map((m) => m.nome))).toEqual([])
  })

  it('área que a tela não desenha também não entra no arquivo', () => {
    const { svg } = svgDe([
      ...ELENCO,
      pessoa({ id: '8', nome: 'Fora do Mapa', cargo: 'Analista', setor: 'Jurídico' }),
    ])
    expect(svg).not.toContain('Fora do Mapa')
  })
})

describe('montarSvgDoOrganograma · o topo', () => {
  it('a caixa do topo diz só CEO, sem "Proprietário"', () => {
    const { svg } = svgDe(ELENCO)
    expect(svg).toContain('>CEO<')
    expect(svg).not.toContain('Proprietário')
  })
})

describe('montarSvgDoOrganograma · o total de colaboradores', () => {
  it('leva o total no canto, com o mesmo número que a tela mostra', () => {
    const org = montarOrganograma(ELENCO)
    const { svg } = montarSvgDoOrganograma(org)
    expect(svg).toContain(`>${totalDePessoas(org)}<`)
    expect(svg).toContain('COLABORADORES')
  })

  it('uma pessoa só é "colaborador", no singular', () => {
    const { svg } = svgDe([pessoa({ id: '1', nome: 'Ana', cargo: 'CEO', setor: 'Liderança' })])
    expect(svg).toContain('COLABORADOR<')
  })

  it('a caixa do total cabe na largura, sem pisar no subtítulo', () => {
    const { svg, largura } = svgDe([pessoa({ id: '3', nome: 'Carla', setor: 'Comercial' })])
    const x = Number(/<rect x="([0-9.]+)" y="[0-9.]+" width="104"/.exec(svg)?.[1] ?? '0')
    expect(x).toBeGreaterThan(420)
    expect(x).toBeLessThan(largura)
  })
})

describe('nomeDoArquivoDoOrganograma', () => {
  it('leva a data no nome, para dois downloads não se confundirem', () => {
    expect(nomeDoArquivoDoOrganograma('2026-09-23')).toBe('Organograma BRL - 2026-09-23.png')
  })
})
