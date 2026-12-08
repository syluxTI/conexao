/**
 * A regra dos anexos da ficha no navegador — RG/CNH e comprovante de
 * residência, enviados pelo prestador no autocadastro.
 *
 * Irmã de `foto.ts`, e mora aqui pelo mesmo motivo: o backend revalida (em
 * `cadastro.service.ts`, com a MESMA régua que o RH já usa ao anexar pela
 * ficha), e esta cópia existe para avisar ANTES de subir 10 MB por uma conexão
 * de celular só para o servidor recusar no fim.
 *
 * A DIFERENÇA PARA A FOTO, que é o ponto todo: documento também vem em PDF.
 * Conta de luz baixada do site da distribuidora é PDF, e RG escaneado no
 * trabalho costuma ser PDF. Aceitar só imagem obrigaria a pessoa a converter o
 * arquivo no celular — ou a desistir do cadastro.
 *
 * Não confundir com `documento.ts`, que é sobre CPF e CNPJ.
 */

/** Teto do anexo, igual ao do backend (`FOTO_MAX` em `lib/fotoPerfil`). */
export const ANEXO_MAX = 10 * 1024 * 1024

/** O que o RH consegue ABRIR e conferir na tela — espelha `MIMETYPES_DOC`. */
const TIPOS = [
  'image/',
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
]

/**
 * Primeiro problema do arquivo escolhido, ou null se der para enviar.
 *
 * `comoDizer` entra na mensagem porque a tela tem DOIS campos de anexo: "envie
 * o arquivo" não diz qual dos dois faltou.
 */
export function problemaNoAnexo(arquivo: File | null | undefined, comoDizer: string): string | null {
  if (arquivo == null) return `Anexe ${comoDizer}.`
  if (!TIPOS.some((t) => arquivo.type.startsWith(t))) {
    return `Formato inválido para ${comoDizer}. Envie uma imagem ou um PDF.`
  }
  // 0 byte é o que o navegador entrega quando a leitura falha — acontece com
  // arquivo ainda sincronizando na nuvem do celular. Enviar assim grava um
  // objeto vazio, e a pessoa fica sem o documento, sem erro nenhum.
  if (arquivo.size === 0) return `O arquivo de ${comoDizer} está vazio. Escolha de novo.`
  if (arquivo.size > ANEXO_MAX) return 'Arquivo muito grande. O tamanho máximo é 10 MB.'
  return null
}
