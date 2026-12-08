import type { AppContext } from './types.ts'

/**
 * Helpers de leitura do corpo da requisição — substituem o express.json e o
 * multer (memória) do backend Express. O Hono cacheia o corpo parseado, então
 * chamar `c.req.formData()` mais de uma vez na mesma requisição é seguro.
 */

/**
 * Arquivo recebido via multipart — equivalente ao `req.file` do multer, mas
 * com `buffer: Uint8Array` (não existe Buffer aqui; o `.upload()` do Storage
 * aceita Uint8Array no Deno).
 */
export interface ArquivoUpload {
  originalname: string
  mimetype: string
  size: number
  buffer: Uint8Array
}

/**
 * Corpo JSON como objeto — equivalente ao `req.body ?? {}` do Express
 * (corpo ausente ou inválido vira `{}`, nunca lança).
 */
export async function lerJson(c: AppContext): Promise<Record<string, unknown>> {
  return (await c.req.json().catch(() => ({}))) as Record<string, unknown>
}

/** Lê o arquivo `campo` do multipart; undefined se o campo não for um File. */
export async function lerArquivo(c: AppContext, campo: string): Promise<ArquivoUpload | undefined> {
  const form = await c.req.formData()
  const valor = form.get(campo)
  if (!(valor instanceof File)) return undefined
  return {
    originalname: valor.name,
    mimetype: valor.type,
    size: valor.size,
    buffer: new Uint8Array(await valor.arrayBuffer()),
  }
}

/**
 * Todos os arquivos enviados no MESMO campo — o equivalente ao
 * `multer().array(campo)`, que preenche `req.files`.
 *
 * `getAll` e não `get`: um `<input multiple>` manda uma entrada de multipart
 * por arquivo, todas com o mesmo nome, e `get` devolveria só a primeira — o
 * resto subiria pela rede e seria descartado aqui, calado.
 */
export async function lerArquivos(c: AppContext, campo: string): Promise<ArquivoUpload[]> {
  const form = await c.req.formData()
  const arquivos: ArquivoUpload[] = []
  for (const valor of form.getAll(campo)) {
    if (!(valor instanceof File)) continue
    arquivos.push({
      originalname: valor.name,
      mimetype: valor.type,
      size: valor.size,
      buffer: new Uint8Array(await valor.arrayBuffer()),
    })
  }
  return arquivos
}

/**
 * Rotas que no Express usavam multer: lê campos de texto + arquivo do
 * multipart. Se a requisição NÃO for multipart, cai no JSON (o multer também
 * deixava passar JSON — o express.json global parseava o body e req.file
 * ficava undefined).
 */
export async function lerCorpoComArquivo(
  c: AppContext,
  campo: string,
): Promise<{ body: Record<string, unknown>; file: ArquivoUpload | undefined }> {
  const contentType = c.req.header('content-type') ?? ''
  if (!contentType.includes('multipart/form-data')) {
    return { body: await lerJson(c), file: undefined }
  }

  const form = await c.req.formData()
  const body: Record<string, unknown> = {}
  for (const [chave, valor] of form.entries()) {
    if (typeof valor === 'string') body[chave] = valor
  }
  return { body, file: await lerArquivo(c, campo) }
}

/**
 * O mesmo, para o campo de arquivo MÚLTIPLO — `multer().array(campo)`.
 *
 * Corpo não-multipart devolve lista vazia, e não `undefined`: quem chama itera,
 * e um campo ausente é "nenhum arquivo", que é exatamente o que a lista vazia
 * diz. Quem decide se nenhum arquivo é erro é o service.
 */
export async function lerCorpoComArquivos(
  c: AppContext,
  campo: string,
): Promise<{ body: Record<string, unknown>; files: ArquivoUpload[] }> {
  const contentType = c.req.header('content-type') ?? ''
  if (!contentType.includes('multipart/form-data')) {
    return { body: await lerJson(c), files: [] }
  }

  const form = await c.req.formData()
  const body: Record<string, unknown> = {}
  for (const [chave, valor] of form.entries()) {
    if (typeof valor === 'string') body[chave] = valor
  }
  return { body, files: await lerArquivos(c, campo) }
}
