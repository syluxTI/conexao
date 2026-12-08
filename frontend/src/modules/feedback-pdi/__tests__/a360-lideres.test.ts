import { describe, expect, it } from 'vitest'
import { validarLideres, type BlocoLider } from '../lib'

/** Um bloco preenchido por inteiro — o ponto de partida dos casos. */
function completo(lider_id: string): BlocoLider {
  return { lider_id, notas: [5, 4, 5, 4, 5, 4], manter: '', melhorar: '' }
}

/** Um bloco recém-aberto pelo "Avaliar mais líderes": nada preenchido. */
function vazio(): BlocoLider {
  return { lider_id: '', notas: [null, null, null, null, null, null], manter: '', melhorar: '' }
}

describe('validarLideres', () => {
  it('exige que o primeiro bloco tenha um líder escolhido', () => {
    const r = validarLideres([vazio()])
    expect(r.ok).toBe(false)
    expect(r.ok === false && r.erro).toMatch(/seu líder/i)
  })

  it('recusa lista sem nenhum bloco', () => {
    const r = validarLideres([])
    expect(r.ok).toBe(false)
    expect(r.ok === false && r.erro).toMatch(/ao menos um líder/i)
  })

  it('exige as seis notas do líder direto', () => {
    const r = validarLideres([{ ...completo('lider-1'), notas: [5, 4, null, 4, 5, 4] }])
    expect(r.ok).toBe(false)
    expect(r.ok === false && r.erro).toMatch(/todas as perguntas/i)
  })

  it('aceita o líder direto sozinho, com os textos abertos em branco', () => {
    const r = validarLideres([completo('lider-1')])
    expect(r.ok).toBe(true)
    expect(r.ok === true && r.lideres).toEqual([
      { lider_id: 'lider-1', notas: [5, 4, 5, 4, 5, 4], manter: '', melhorar: '' },
    ])
  })

  it('ignora o bloco extra que ficou totalmente em branco', () => {
    const r = validarLideres([completo('lider-1'), vazio()])
    expect(r.ok).toBe(true)
    expect(r.ok === true && r.lideres.length).toBe(1)
  })

  it('não descarta em silêncio o bloco extra com nota respondida e sem líder', () => {
    const r = validarLideres([completo('lider-1'), { ...vazio(), notas: [3, null, null, null, null, null] }])
    expect(r.ok).toBe(false)
    expect(r.ok === false && r.erro).toMatch(/líder a ser avaliado/i)
  })

  it('não descarta em silêncio o bloco extra que só tem texto escrito', () => {
    const r = validarLideres([completo('lider-1'), { ...vazio(), melhorar: 'delegar mais' }])
    expect(r.ok).toBe(false)
    expect(r.ok === false && r.erro).toMatch(/líder a ser avaliado/i)
  })

  it('exige as seis notas também do líder adicional', () => {
    const r = validarLideres([completo('lider-1'), { ...completo('lider-2'), notas: [4, 4, 4, 4, 4, null] }])
    expect(r.ok).toBe(false)
    expect(r.ok === false && r.erro).toMatch(/líder adicional/i)
  })

  it('recusa o mesmo líder avaliado duas vezes', () => {
    const r = validarLideres([completo('lider-1'), completo('lider-1')])
    expect(r.ok).toBe(false)
    expect(r.ok === false && r.erro).toMatch(/mesmo líder/i)
  })

  it('devolve todos os líderes avaliados, na ordem dos blocos', () => {
    const r = validarLideres([completo('lider-1'), completo('lider-2'), completo('lider-3')])
    expect(r.ok).toBe(true)
    expect(r.ok === true && r.lideres.map((l) => l.lider_id)).toEqual([
      'lider-1',
      'lider-2',
      'lider-3',
    ])
  })

  it('preserva os textos de manter e melhorar de cada líder', () => {
    const r = validarLideres([{ ...completo('lider-1'), manter: 'a clareza', melhorar: 'o prazo' }])
    expect(r.ok === true && r.lideres[0]).toMatchObject({
      manter: 'a clareza',
      melhorar: 'o prazo',
    })
  })
})
