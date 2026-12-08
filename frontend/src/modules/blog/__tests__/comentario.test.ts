import { describe, expect, it } from 'vitest'
import {
  COMENTARIO_MAX,
  podeApagarComentario,
  podeEditarComentario,
  textoDoComentario,
} from '../comentario'

/**
 * AS REGRAS DO COMENTÁRIO.
 *
 * ─── POR QUE ELAS MORAM NUMA FUNÇÃO PURA ───────────────────────────────────
 *
 * Quem decide se um comentário pode ser apagado é o SERVIDOR, contra o banco —
 * a tela nunca é autoridade sobre isso. Só que `backend/` e
 * `supabase/functions/` não têm um único arquivo de teste: a régua de
 * moderação ficaria no ramo de um service que suíte nenhuma alcança.
 *
 * A saída é a mesma que o módulo de testes já usou em
 * `podeAbrirRelatorioSolides` e que a #109 usou em `arquivosParaRemover`:
 * a decisão vira função pura, testada aqui, e o service apenas a chama. O
 * servidor continua sendo quem manda; o que muda é que a regra dele passa a
 * ter prova.
 *
 * Este arquivo é copiado byte a byte para as duas cópias do backend, como
 * `conteudo.ts` — e `copias-gemeas.test.ts` prova a igualdade.
 */

const EU = 'u-eu'
const OUTRO = 'u-outro'

describe('quem apaga um comentário', () => {
  it('o autor apaga o próprio', () => {
    expect(podeApagarComentario({ meuId: EU, papel: 'colaborador', autorId: EU })).toBe(true)
  })

  it('o RH apaga o de qualquer um — ele responde pelo canal', () => {
    expect(podeApagarComentario({ meuId: EU, papel: 'rh', autorId: OUTRO })).toBe(true)
  })

  it('o colaborador NÃO apaga o dos outros', () => {
    expect(podeApagarComentario({ meuId: EU, papel: 'colaborador', autorId: OUTRO })).toBe(false)
  })

  it('o líder também não — liderar não é moderar', () => {
    // Quem responde pelo canal é o RH. Estender a moderação a quem lidera
    // transformaria o feed do blog num instrumento de hierarquia.
    expect(podeApagarComentario({ meuId: EU, papel: 'lider', autorId: OUTRO })).toBe(false)
  })

  it('o C-Level também não, pelo mesmo motivo', () => {
    expect(podeApagarComentario({ meuId: EU, papel: 'cfo', autorId: OUTRO })).toBe(false)
  })

  it('sem sessão ninguém apaga nada', () => {
    expect(podeApagarComentario({ meuId: null, papel: 'rh', autorId: OUTRO })).toBe(false)
    expect(podeApagarComentario({ meuId: EU, papel: null, autorId: OUTRO })).toBe(false)
  })
})

describe('quem edita um comentário', () => {
  it('só o autor, e nem o RH', () => {
    // Apagar é moderação; EDITAR seria pôr palavra na boca de alguém. O RH tira
    // o que não deve ficar, e não reescreve o que a pessoa disse.
    expect(podeEditarComentario({ meuId: EU, papel: 'colaborador', autorId: EU })).toBe(true)
    expect(podeEditarComentario({ meuId: EU, papel: 'rh', autorId: OUTRO })).toBe(false)
  })

  it('sem sessão ninguém edita', () => {
    expect(podeEditarComentario({ meuId: null, papel: 'colaborador', autorId: EU })).toBe(false)
  })
})

describe('o texto do comentário', () => {
  it('apara as bordas', () => {
    expect(textoDoComentario('  oi  ')).toBe('oi')
  })

  it('recusa vazio e recusa só espaço', () => {
    // Um comentário em branco é um lugar vazio na conversa com o nome de
    // alguém em cima.
    for (const entrada of ['', '   ', '\n\n', '\t']) {
      expect(() => textoDoComentario(entrada)).toThrow(/escreva/i)
    }
  })

  it('recusa o que não é texto', () => {
    for (const entrada of [null, undefined, 42, {}, []]) {
      expect(() => textoDoComentario(entrada)).toThrow(/escreva/i)
    }
  })

  it('aceita exatamente no teto e recusa um a mais', () => {
    // O teto existe porque o custo de um comentário gigante não é de quem
    // escreve — é de todo mundo que abre a conversa.
    expect(textoDoComentario('x'.repeat(COMENTARIO_MAX))).toHaveLength(COMENTARIO_MAX)
    expect(() => textoDoComentario('x'.repeat(COMENTARIO_MAX + 1))).toThrow(/longo|máximo/i)
  })

  it('mede o teto DEPOIS de aparar', () => {
    // Espaço no fim não pode custar a publicação de um comentário que cabe.
    const noLimite = `${'x'.repeat(COMENTARIO_MAX)}   `
    expect(textoDoComentario(noLimite)).toHaveLength(COMENTARIO_MAX)
  })

  it('não engole quebra de linha do meio', () => {
    // A conversa tem parágrafos; aparar é das bordas, não do miolo.
    expect(textoDoComentario('primeira\n\nsegunda')).toBe('primeira\n\nsegunda')
  })
})
