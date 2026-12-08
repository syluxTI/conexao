import { describe, expect, it } from 'vitest'
import { podeEditarComentarioDoPdi } from '../lib'

/**
 * Quem escreve em "Comentários do colaborador".
 *
 * O campo nasceu como espaço exclusivo do dono do PDI — e ficava BLOQUEADO para
 * quem gerencia. Na prática o RH conduz a conversa de PDI e é quem registra o
 * que a pessoa disse, então o bloqueio só fazia a caixa existir vazia.
 *
 * O líder segue de fora: ele já tem as três caixas da "Avaliação final do
 * ciclo" para a leitura dele, e esta é a voz do colaborador.
 */

const DONO = 'dono'
const OUTRO = 'outro'

describe('podeEditarComentarioDoPdi', () => {
  it('o RH escreve, que é o que passou a valer', () => {
    expect(podeEditarComentarioDoPdi('rh', OUTRO, DONO)).toBe(true)
  })

  it('o C-Level também — os dois são a gestão geral em todo o módulo', () => {
    expect(podeEditarComentarioDoPdi('cfo', OUTRO, DONO)).toBe(true)
  })

  it('o dono escreve o próprio comentário', () => {
    expect(podeEditarComentarioDoPdi('colaborador', DONO, DONO)).toBe(true)
  })

  it('o líder NÃO escreve no comentário do liderado', () => {
    expect(podeEditarComentarioDoPdi('lider', OUTRO, DONO)).toBe(false)
  })

  it('mas o líder escreve no PDI DELE — antes nem isso dava', () => {
    // `disabled={podeGerir}` bloqueava todo mundo que gerencia, inclusive quem
    // estava olhando o próprio plano.
    expect(podeEditarComentarioDoPdi('lider', DONO, DONO)).toBe(true)
  })

  it('sem dono na tela, não há o que escrever', () => {
    expect(podeEditarComentarioDoPdi('rh', OUTRO, '')).toBe(false)
  })

  it('sem papel carregado, e não sendo o dono, não', () => {
    expect(podeEditarComentarioDoPdi(null, OUTRO, DONO)).toBe(false)
  })
})
