/**
 * As regras da foto de perfil, num lugar só.
 *
 * Dois caminhos sobem a mesma foto para o mesmo bucket: o RH, pela ficha em
 * Cadastro, e a própria pessoa, em Minha conta. Se as regras morassem nos dois
 * serviços, apertar o limite ou o formato num deles deixaria o outro para trás
 * — e o frouxo é o que vale, porque basta usar a outra rota.
 *
 * Aqui não há `throw`: cada módulo tem a sua classe de erro (`CadastroError`,
 * `ContaError`), então a função devolve o PROBLEMA e quem chama decide como
 * reclamar. Espelhado em `supabase/functions/api/_shared/fotoPerfil.ts`.
 */

/** Bucket PRIVADO das fotos de rosto. Não confundir com `documentos-pessoais`. */
export const BUCKET_FOTOS = 'fotos-prestadores'

/** Teto do upload, em bytes. Igual no multer, no Deno e na tela. */
export const FOTO_MAX = 10 * 1024 * 1024

/** O que o Storage precisa saber do arquivo recebido. */
export interface ArquivoDeFoto {
  originalname: string
  mimetype: string
  size: number
}

/**
 * Primeiro problema da foto recebida, ou null se estiver boa.
 *
 * O `size === 0` não é preciosismo: um multipart truncado chega aqui como
 * arquivo de zero byte, e sem esta linha o objeto vazio é gravado e vira a
 * foto da pessoa — sem erro em lugar nenhum.
 */
export function problemaNaFoto(arquivo: ArquivoDeFoto | undefined): string | null {
  if (!arquivo) return 'Envie o arquivo da foto no campo "foto".'
  if (!arquivo.mimetype.startsWith('image/')) {
    return 'Formato de arquivo inválido. Envie uma imagem.'
  }
  if (arquivo.size === 0) return 'O arquivo chegou vazio. Envie a imagem de novo.'
  if (arquivo.size > FOTO_MAX) return 'Arquivo muito grande. O tamanho máximo é 10 MB.'
  return null
}
