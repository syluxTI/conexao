import { describe, expect, it } from 'vitest'
import { textoDoAnuncio } from '../anuncio'
import type { JobDescription } from '../../jd/lib'

/**
 * O TEXTO DO ANÚNCIO, MONTADO A PARTIR DO JOB DESCRIPTION.
 *
 * No portal antigo o anúncio nasce do catálogo de cargos — o RH escolhe o
 * cargo, revisa e copia. Não há um segundo cadastro de texto de vaga: o que
 * muda no Job Description muda no anúncio, e é isso que impede os dois de
 * divergirem com o tempo.
 *
 * A referência é `anText()` em `<scratchpad>/legado/05-js-vagas.js`.
 */

function jd(over: Partial<JobDescription> = {}): JobDescription {
  return {
    id: 'j1',
    dept: 'COMERCIAL',
    cargo: 'Coordenador de Vendas',
    missao: 'O Coordenador lidera o time comercial e responde pela meta.',
    perfil_comp: null,
    perfil_tec: null,
    metas: [],
    escolaridade: [
      { item: 'Ensino médio', desc: 'Completo' },
      { item: 'Superior', desc: 'Administração, Marketing ou áreas afins' },
      { item: 'Diferencial', desc: 'inglês intermediário; vivência em educação' },
    ],
    conhecimentos: ['CRM', 'Funil de vendas'],
    anuncio: null,
    dia_a_dia: ['Acompanhar indicadores do time', 'Fazer 1:1 semanal'],
    ordem: 1,
    criado_por: null,
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
    ...over,
  }
}

describe('o cabeçalho e a abertura', () => {
  it('flexiona o cargo no masculino e feminino', () => {
    // "um(a) Coordenador(a)": o anúncio do original não escolhe um gênero.
    expect(textoDoAnuncio(jd())).toContain('um(a) Coordenador(a) de Vendas')
  })

  it('não inventa flexão em cargo que não tem forma listada', () => {
    expect(textoDoAnuncio(jd({ cargo: 'Social Seller' }))).toContain('um(a) Social Seller')
  })

  it('abre com o local e o formato fixos da BRL', () => {
    expect(textoDoAnuncio(jd())).toContain('*Vaga: Coordenador(a) de Vendas – Presencial | Brasília/DF*')
  })

  it('usa a missão do cargo como apresentação', () => {
    expect(textoDoAnuncio(jd())).toContain('responde pela meta')
  })

  it('não deixa sobrar espaço quando o cargo não tem missão escrita', () => {
    const texto = textoDoAnuncio(jd({ missao: null }))
    expect(texto).not.toContain('time. \n')
    expect(texto).toContain('para fortalecer o nosso time.')
  })
})

describe('os requisitos', () => {
  it('põe a formação superior como primeira linha dos requisitos', () => {
    // Das linhas de escolaridade, a que vale é a segunda (a superior); a
    // primeira é o ensino médio, que não diz nada num anúncio.
    expect(textoDoAnuncio(jd())).toContain('Formação: Administração, Marketing ou áreas afins')
  })

  it('cai na primeira linha quando só existe uma', () => {
    const so = jd({ escolaridade: [{ item: 'Superior', desc: 'Pedagogia' }] })
    expect(textoDoAnuncio(so)).toContain('Formação: Pedagogia')
  })

  it('lista os conhecimentos abaixo da formação', () => {
    const texto = textoDoAnuncio(jd())
    expect(texto).toContain('CRM')
    expect(texto.indexOf('Formação:')).toBeLessThan(texto.indexOf('CRM'))
  })
})

describe('os diferenciais', () => {
  it('quebra a linha de diferencial em itens, pelo ponto e vírgula', () => {
    const texto = textoDoAnuncio(jd())
    expect(texto).toContain('Inglês intermediário')
    expect(texto).toContain('Vivência em educação')
  })

  it('sempre acrescenta a experiência prévia no próprio cargo', () => {
    // Vale até para o cargo sem linha de diferencial no catálogo.
    const sem = jd({ escolaridade: [{ item: 'Superior', desc: 'Qualquer' }] })
    expect(textoDoAnuncio(sem)).toContain(
      'Experiência prévia como Coordenador de Vendas ou em função equivalente',
    )
  })
})

describe('o corpo fixo', () => {
  it('traz responsabilidades a partir do dia a dia do cargo', () => {
    expect(textoDoAnuncio(jd())).toContain('Fazer 1:1 semanal')
  })

  it('traz os benefícios da BRL', () => {
    expect(textoDoAnuncio(jd())).toContain('Day off no aniversário')
  })

  it('fecha convidando para a área com o nome que se usa na rua', () => {
    // No catálogo o departamento é 'TECNOLOGIA DA INFORMAÇÃO (TI)'; num
    // anúncio isso vira 'Tecnologia'.
    const ti = jd({ dept: 'TECNOLOGIA DA INFORMAÇÃO (TI)' })
    expect(textoDoAnuncio(ti)).toContain('contribuir para a área de Tecnologia')
  })

  it('mantém o departamento como está quando não há tradução', () => {
    expect(textoDoAnuncio(jd({ dept: 'Núcleo Novo' }))).toContain('área de Núcleo Novo')
  })

  it('termina com o contato do RH para envio de currículo', () => {
    expect(textoDoAnuncio(jd()).trimEnd()).toMatch(/Envie seu currículo para: .+Head de RH\*$/)
  })
})
