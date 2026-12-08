/**
 * As regras de um comentário do Blog: quem apaga, quem edita, e o que é texto.
 *
 * ─── POR QUE ESTE ARQUIVO NÃO TEM UM ÚNICO `import` ────────────────────────
 *
 * Pelo mesmo motivo de `conteudo.ts`: ele existe em TRÊS cópias — esta,
 * `backend/src/modules/blog/blog.comentario.ts` e
 * `supabase/functions/api/modules/blog/blog.comentario.ts` — e as três são
 * idênticas byte a byte, o que `copias-gemeas.test.ts` prova com um `toBe`.
 * Sem import não há o que divergir.
 *
 * ─── POR QUE A REGRA DE MODERAÇÃO MORA AQUI, E NÃO NO SERVICE ──────────────
 *
 * Quem decide de verdade é o SERVIDOR, contra o banco — a tela nunca é
 * autoridade sobre apagar o comentário de outra pessoa. Só que `backend/` e
 * `supabase/functions/` não têm um único arquivo de teste, então a régua
 * ficaria num ramo de service que suíte nenhuma alcança.
 *
 * Extraindo, o servidor continua mandando e a regra dele passa a ter prova. É
 * o mesmo caminho de `podeAbrirRelatorioSolides` (módulo de testes) e de
 * `arquivosParaRemover` (blog), e nos dois casos foi assim que um bug apareceu
 * antes de chegar ao usuário.
 */

/** Teto do texto. O custo de um comentário gigante é de quem lê, não de quem escreve. */
export const COMENTARIO_MAX = 2000

/** Erro de forma do comentário. Cada backend o traduz no seu 400. */
export class ComentarioInvalido extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ComentarioInvalido'
  }
}

export interface QuemEQuando {
  /** Id de quem está pedindo. `null` = sem sessão. */
  meuId: string | null
  /** Papel de quem está pedindo — no servidor, o REAL, nunca o do "ver como". */
  papel: string | null
  /** Id de quem escreveu o comentário. */
  autorId: string
}

/**
 * Quem apaga um comentário: o autor e o RH.
 *
 * O RH entra porque responde pelo canal — é ele que tira do ar o que não pode
 * ficar. Líder e C-Level NÃO entram: liderar não é moderar, e estender isso a
 * quem chefia transformaria o feed do blog num instrumento de hierarquia.
 */
export function podeApagarComentario({ meuId, papel, autorId }: QuemEQuando): boolean {
  if (meuId == null || papel == null) return false
  if (meuId === autorId) return true
  return papel === 'rh'
}

/**
 * Quem edita um comentário: só o autor, e nem o RH.
 *
 * Apagar é moderação; editar seria pôr palavra na boca de alguém. O RH tira o
 * que não deve ficar, e não reescreve o que a pessoa disse.
 */
export function podeEditarComentario({ meuId, papel, autorId }: QuemEQuando): boolean {
  if (meuId == null || papel == null) return false
  return meuId === autorId
}

/**
 * O texto aceito, aparado. Lança quando não há o que gravar.
 *
 * A ordem importa: apara PRIMEIRO e mede depois. Espaço sobrando no fim não
 * pode custar a publicação de um comentário que cabe.
 */
export function textoDoComentario(valor: unknown): string {
  const aparado = typeof valor === 'string' ? valor.trim() : ''
  if (aparado === '') {
    throw new ComentarioInvalido('Escreva o comentário.')
  }
  if (aparado.length > COMENTARIO_MAX) {
    throw new ComentarioInvalido(
      `Comentário muito longo. O máximo é ${COMENTARIO_MAX} caracteres.`,
    )
  }
  return aparado
}
