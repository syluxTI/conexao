/**
 * A regra da foto de perfil no navegador — usada em Minha conta e nos dois
 * caminhos de cadastro.
 *
 * Mora em `shared/` porque três telas de módulos diferentes fazem a MESMA
 * pergunta. O backend revalida em `lib/fotoPerfil.ts`; esta cópia existe para
 * avisar antes de subir 10 MB por uma conexão de celular.
 */

/** Teto da foto de perfil, igual ao do backend (`lib/fotoPerfil.ts`). */
export const FOTO_MAX = 10 * 1024 * 1024

/**
 * Primeiro problema da foto escolhida, ou null se der para enviar.
 *
 * O backend revalida — esta cópia existe para avisar ANTES de subir 10 MB por
 * uma conexão de celular só para o servidor recusar no fim.
 */
export function problemaNaFoto(arquivo: File | null | undefined): string | null {
  if (arquivo == null) return 'Escolha uma imagem para enviar.'
  if (!arquivo.type.startsWith('image/')) return 'O arquivo precisa ser uma imagem.'
  // 0 byte é o que o navegador entrega quando a leitura do arquivo falha —
  // acontece com foto ainda sincronizando na nuvem do celular. Enviar assim
  // grava um objeto vazio e a pessoa fica sem foto, sem erro nenhum.
  if (arquivo.size === 0) return 'O arquivo está vazio. Escolha a imagem de novo.'
  if (arquivo.size > FOTO_MAX) return 'Imagem muito grande. O tamanho máximo é 10 MB.'
  return null
}
