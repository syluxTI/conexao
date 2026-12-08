import { describe, expect, it } from 'vitest'
import {
  montarCorpoPerguntas,
  moverItem,
  novaOpcaoForm,
  novaPerguntaForm,
  paraForm,
  resumoDaPergunta,
} from '../editorForm'
import type { Pergunta } from '../lib'

/**
 * O CONSTRUTOR DE FORMULÁRIO — as regras que não são desenho.
 *
 * A tela nova é de cards arrastáveis, e o que dá para quebrar sem ninguém ver
 * mora aqui: a ordem que sai do arrasto é a `ordem` que vai para o banco, e
 * cada linha de opção precisa de identidade própria — sem isso, excluir a opção
 * do meio faz o React reaproveitar o input da linha seguinte e o texto "anda"
 * uma casa para cima na cara do usuário.
 */

describe('moverItem', () => {
  it('leva o card arrastado para a posição de destino e empurra os demais', () => {
    expect(moverItem(['a', 'b', 'c', 'd'], 0, 2)).toEqual(['b', 'c', 'a', 'd'])
  })

  it('move para cima sem perder ninguém pelo caminho', () => {
    expect(moverItem(['a', 'b', 'c', 'd'], 3, 1)).toEqual(['a', 'd', 'b', 'c'])
  })

  it('devolve a lista intacta quando o destino está fora do intervalo', () => {
    const lista = ['a', 'b']
    expect(moverItem(lista, 0, -1)).toEqual(lista)
    expect(moverItem(lista, 0, 2)).toEqual(lista)
    expect(moverItem(lista, 1, 1)).toEqual(lista)
  })

  it('não altera a lista original — o estado do React é substituído, não mutado', () => {
    const lista = ['a', 'b', 'c']
    moverItem(lista, 0, 2)
    expect(lista).toEqual(['a', 'b', 'c'])
  })
})

describe('identidade das linhas', () => {
  it('cada pergunta nasce com um id próprio, para o card sobreviver ao reordenar', () => {
    const um = novaPerguntaForm()
    const outro = novaPerguntaForm()
    expect(um.id).not.toBe(outro.id)
  })

  it('cada opção nasce com um id próprio, para excluir a do meio não deslocar o texto', () => {
    expect(novaOpcaoForm().id).not.toBe(novaOpcaoForm().id)
  })

  it('pergunta gravada vira card com as opções já como linhas editáveis', () => {
    const gravada: Pergunta = {
      id: 'p1',
      pesquisa_id: 'x',
      ordem: 0,
      texto: 'Qual o principal motivo da sua saída?',
      tipo: 'multipla_escolha',
      escala_min: null,
      escala_max: null,
      opcoes: ['Nova oportunidade', 'Remuneração'],
    }
    const form = paraForm(gravada)
    expect(form.texto).toBe('Qual o principal motivo da sua saída?')
    expect(form.opcoes.map((o) => o.texto)).toEqual(['Nova oportunidade', 'Remuneração'])
    expect(new Set(form.opcoes.map((o) => o.id)).size).toBe(2)
  })
})

describe('resumoDaPergunta', () => {
  it('mostra o enunciado no card fechado', () => {
    const p = { ...novaPerguntaForm(), texto: 'Como você avalia a liderança?' }
    expect(resumoDaPergunta(p)).toBe('Como você avalia a liderança?')
  })

  it('avisa que o card está sem enunciado em vez de exibir uma linha vazia', () => {
    expect(resumoDaPergunta({ ...novaPerguntaForm(), texto: '   ' })).toBe('Pergunta sem enunciado')
  })
})

describe('montarCorpoPerguntas', () => {
  it('a ordem dos cards é a ordem que vai para o banco', () => {
    const a = { ...novaPerguntaForm(), tipo: 'texto' as const, texto: 'Primeira' }
    const b = { ...novaPerguntaForm(), tipo: 'texto' as const, texto: 'Segunda' }
    const r = montarCorpoPerguntas([b, a])
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.perguntas.map((p) => p.texto)).toEqual(['Segunda', 'Primeira'])
  })

  it('recusa card sem enunciado, dizendo qual é', () => {
    const r = montarCorpoPerguntas([
      { ...novaPerguntaForm(), tipo: 'texto', texto: 'ok' },
      { ...novaPerguntaForm(), tipo: 'texto', texto: '' },
    ])
    expect(r).toEqual({ ok: false, erro: 'Informe o enunciado da pergunta 2.' })
  })

  it('descarta opção em branco antes de gravar', () => {
    const p = {
      ...novaPerguntaForm(),
      tipo: 'multipla_escolha' as const,
      texto: 'Motivo',
      opcoes: [
        { ...novaOpcaoForm(), texto: 'Remuneração' },
        { ...novaOpcaoForm(), texto: '   ' },
        { ...novaOpcaoForm(), texto: 'Liderança' },
      ],
    }
    const r = montarCorpoPerguntas([p])
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.perguntas[0].opcoes).toEqual(['Remuneração', 'Liderança'])
  })

  it('recusa pergunta de escolha em que nenhuma opção foi preenchida', () => {
    const p = {
      ...novaPerguntaForm(),
      tipo: 'selecao' as const,
      texto: 'Tempo de casa',
      opcoes: [novaOpcaoForm()],
    }
    expect(montarCorpoPerguntas([p])).toEqual({
      ok: false,
      erro: 'Informe ao menos uma opção de resposta na pergunta 1.',
    })
  })

  it('só a pergunta de escala leva escala_min e escala_max', () => {
    const escala = { ...novaPerguntaForm(), texto: 'Nota' }
    const livre = { ...novaPerguntaForm(), tipo: 'resposta_longa' as const, texto: 'Comentário' }
    const r = montarCorpoPerguntas([escala, livre])
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.perguntas[0]).toEqual({ texto: 'Nota', tipo: 'escala', escala_min: 0, escala_max: 10 })
    expect(r.perguntas[1]).toEqual({ texto: 'Comentário', tipo: 'resposta_longa' })
  })

  it('recusa escala com mínimo maior ou igual ao máximo', () => {
    const p = { ...novaPerguntaForm(), texto: 'Nota', escalaMin: '10', escalaMax: '10' }
    expect(montarCorpoPerguntas([p])).toEqual({
      ok: false,
      erro: 'Escala inválida na pergunta 1: use inteiros com o mínimo menor que o máximo.',
    })
  })

  it('recusa formulário sem nenhuma pergunta', () => {
    expect(montarCorpoPerguntas([])).toEqual({
      ok: false,
      erro: 'Adicione ao menos uma pergunta ao formulário.',
    })
  })
})
