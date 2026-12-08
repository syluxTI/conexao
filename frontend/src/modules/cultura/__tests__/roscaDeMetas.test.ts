import { describe, expect, it } from 'vitest'
import { fatiasDeMetas, resumoDoSetor, STATUS_DO_RESUMO } from '../lib'
import type { ResumoMetasSetor } from '../lib'

/**
 * A ROSCA DE METAS do card e do modal "Ver squad": a composição das metas do
 * setor por desfecho, na situação de HOJE.
 *
 * Era "no mês em que o RH fechou a folha" (0106); a 0114 trocou a régua por
 * hoje e tirou o piso de 5 metas por setor. Isso é regra do BANCO e não muda
 * nada aqui — este arquivo testa só a geometria e a aritmética da rosca, que
 * recebe o resumo pronto.
 *
 * Os números vêm prontos de `metas_resumo_por_setor` — aqui só se decide quanto
 * cada fatia ocupa e quanto ela vale em porcentagem. Duas coisas que parecem
 * detalhe e não são:
 *
 *   AS PORCENTAGENS SOMAM 100. Arredondar cada fatia por conta própria produz
 *   99% ou 101% com frequência alta (três fatias iguais já bastam), e um
 *   gráfico de composição que não fecha em 100 faz quem lê desconfiar do resto
 *   da tela. A distribuição é por maior resto.
 *
 *   A CONTAGEM ANDA JUNTO DA PORCENTAGEM. Uma fatia de 1 meta em 500 arredonda
 *   para 0%, e "0%" sozinho ao lado de uma fatia desenhada parece defeito. Com
 *   o número cru ao lado, a legenda nunca mente.
 */

function resumo(over: Partial<ResumoMetasSetor> = {}): ResumoMetasSetor {
  return {
    competencia: '2026-09-01',
    setor: 'Comercial',
    alcancadas: 0,
    em_andamento: 0,
    atrasadas: 0,
    inconclusas: 0,
    nao_alcancadas: 0,
    total: 0,
    ...over,
  }
}

describe('STATUS_DO_RESUMO', () => {
  it('tem os cinco desfechos, na ordem dos blocos da aba Metas', () => {
    expect(STATUS_DO_RESUMO.map((s) => s.k)).toEqual([
      'alcancadas',
      'em_andamento',
      'atrasadas',
      'inconclusas',
      'nao_alcancadas',
    ])
  })

  it('repete as cores que a aba Metas já usa para cada desfecho', () => {
    // Uma paleta própria aqui faria "verde" significar duas coisas diferentes
    // em duas telas do mesmo portal.
    const porK = Object.fromEntries(STATUS_DO_RESUMO.map((s) => [s.k, s.cor]))
    expect(porK.alcancadas).toBe('var(--green)')
    expect(porK.atrasadas).toBe('var(--orange)')
    expect(porK.inconclusas).toBe('var(--muted)')
    expect(porK.nao_alcancadas).toBe('var(--red)')
  })

  it('a fatia de ATRASADAS leva hachura — é a que colide com o verde em deuteranopia', () => {
    // ΔE 3,8 no OKLab entre #ef8219 e #8bbf4a (medido, não estimado; o piso é
    // 8). Sem a textura, "alcançadas" e "atrasadas" são a mesma fatia para
    // quem tem deuteranopia — e são justamente os dois desfechos opostos.
    const atrasadas = STATUS_DO_RESUMO.find((s) => s.k === 'atrasadas')
    expect(atrasadas?.hachura).toBe(true)
    expect(STATUS_DO_RESUMO.filter((s) => s.hachura)).toHaveLength(1)
  })
})

describe('fatiasDeMetas', () => {
  it('sem meta nenhuma, não há fatia — o gráfico não é desenhado', () => {
    expect(fatiasDeMetas(resumo())).toEqual([])
  })

  it('descarta o desfecho zerado, em vez de desenhar uma fatia de comprimento zero', () => {
    // Arco de comprimento zero ainda pinta a ponta do traço e deixa um respingo
    // de cor na borda — o mesmo cuidado da rosca do Pesquisas e da pizza do NR-1.
    const fatias = fatiasDeMetas(resumo({ alcancadas: 3, nao_alcancadas: 1, total: 4 }))
    expect(fatias.map((f) => f.k)).toEqual(['alcancadas', 'nao_alcancadas'])
  })

  it('as porcentagens somam exatamente 100, mesmo com terços', () => {
    // 33+33+33 = 99 com arredondamento solto. A sobra vai para a fatia de maior
    // resto e, no empate perfeito dos terços, para a PRIMEIRA — desempate pela
    // ordem, para o resultado não depender da ordenação do motor.
    const fatias = fatiasDeMetas(
      resumo({ alcancadas: 1, em_andamento: 1, atrasadas: 1, total: 3 }),
    )
    expect(fatias.map((f) => f.pct)).toEqual([34, 33, 33])
    expect(fatias.reduce((s, f) => s + f.pct, 0)).toBe(100)
  })

  it('também fecha em 100 no caso de três sétimos', () => {
    const fatias = fatiasDeMetas(
      resumo({ alcancadas: 3, em_andamento: 2, atrasadas: 2, total: 7 }),
    )
    expect(fatias.reduce((s, f) => s + f.pct, 0)).toBe(100)
  })

  it('um desfecho só ocupa a rosca inteira: 100%', () => {
    const fatias = fatiasDeMetas(resumo({ alcancadas: 9, total: 9 }))
    expect(fatias).toHaveLength(1)
    expect(fatias[0].pct).toBe(100)
  })

  it('a fatia guarda a contagem crua, e não só a porcentagem', () => {
    const fatias = fatiasDeMetas(resumo({ alcancadas: 7, atrasadas: 3, total: 10 }))
    expect(fatias.map((f) => [f.k, f.valor, f.pct])).toEqual([
      ['alcancadas', 7, 70],
      ['atrasadas', 3, 30],
    ])
  })

  it('fatia minúscula arredonda para 0% e mantém a contagem — a legenda não mente', () => {
    const fatias = fatiasDeMetas(
      resumo({ alcancadas: 499, nao_alcancadas: 1, total: 500 }),
    )
    const minuscula = fatias.find((f) => f.k === 'nao_alcancadas')
    expect(minuscula?.valor).toBe(1)
    expect(minuscula?.pct).toBe(0)
  })

  it('cada fatia começa onde a anterior terminou', () => {
    // `offset` negativo é como o `stroke-dashoffset` anda no sentido horário; o
    // primeiro arco tem de ser 0 e não "-0", que suja o atributo no DOM.
    const fatias = fatiasDeMetas(resumo({ alcancadas: 1, atrasadas: 1, total: 2 }))
    expect(fatias[0].offset).toBe(0)
    expect(Object.is(fatias[0].offset, -0)).toBe(false)
    expect(fatias[1].offset).toBeLessThan(0)
  })

  it('não conta o que o banco não mandou: o total manda, não a soma dos cinco', () => {
    // `total` vem do banco. Se um dia ele divergir da soma, quem decide a
    // porcentagem é a soma dos desfechos — é ela que o desenho representa.
    const fatias = fatiasDeMetas(resumo({ alcancadas: 2, atrasadas: 2, total: 99 }))
    expect(fatias.map((f) => f.pct)).toEqual([50, 50])
  })
})

describe('resumoDoSetor', () => {
  const linhas = [
    resumo({ setor: 'Comercial', alcancadas: 4, total: 4 }),
    resumo({ setor: 'Marketing', atrasadas: 2, total: 2 }),
  ]

  it('acha a linha do setor da squad', () => {
    expect(resumoDoSetor(linhas, 'Comercial')?.alcancadas).toBe(4)
  })

  it("'comercial ' e 'Comercial' são o mesmo setor", () => {
    // O setor é texto do Cadastro, e a comparação ignora caixa e espaços em
    // todo o portal.
    expect(resumoDoSetor(linhas, 'comercial ')?.alcancadas).toBe(4)
  })

  it('setor sem linha devolve nulo — e aí não há gráfico', () => {
    expect(resumoDoSetor(linhas, 'TI')).toBeNull()
    expect(resumoDoSetor(linhas, '')).toBeNull()
  })

  it('lista ausente não quebra', () => {
    expect(resumoDoSetor(null, 'Comercial')).toBeNull()
    expect(resumoDoSetor(undefined, 'Comercial')).toBeNull()
  })
})
