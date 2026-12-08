/** Tamanho mínimo da senha escolhida pelo usuário — igual ao do backend. */
export const SENHA_MIN = 8

export interface TrocaDeSenha {
  atual: string
  nova: string
  confirmacao: string
}

/**
 * Primeiro problema do formulário de troca de senha, ou null se estiver tudo
 * certo. O backend revalida tudo isso — aqui é para dar o aviso na hora, sem
 * gastar uma ida ao servidor.
 *
 * Nada de `trim()`: ' senha1234' e 'senha1234' são senhas diferentes para o
 * Auth, e aparar aqui gravaria uma e mandaria o usuário digitar a outra no
 * login.
 */
export function problemaNaTrocaDeSenha({ atual, nova, confirmacao }: TrocaDeSenha): string | null {
  if (atual === '') return 'Informe sua senha atual.'
  if (nova.length < SENHA_MIN) return `A nova senha precisa ter ao menos ${SENHA_MIN} caracteres.`
  if (nova.trim() === '') return 'A nova senha não pode ser só espaços.'
  if (nova === atual) return 'A nova senha precisa ser diferente da atual.'
  if (nova !== confirmacao) return 'A confirmação não confere com a nova senha.'
  return null
}
