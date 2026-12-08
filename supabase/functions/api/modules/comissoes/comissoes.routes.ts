import { Hono } from 'hono'
import { requireAuth } from '../../_shared/auth.ts'
import { requireAcesso } from '../../_shared/requireRole.ts'
import type { AppEnv } from '../../_shared/types.ts'
import { deleteImportacao, getArquivo, postImportar } from './comissoes.controller.ts'

/**
 * Rotas do módulo Comissões (montado em /api/comissoes).
 *
 * O §5 é explícito: "Somente usuários com permissão de Financeiro poderão fazer
 * upload da planilha". Então é a função específica que abre a porta — e o RH
 * NÃO entra, o que é incomum neste portal e está certo: quem apura comissão é
 * quem paga, não quem cuida de pessoas.
 *
 * O C-Level entra junto porque a folha inteira já é dele, e uma importação que
 * ele vê na tela mas não consegue abrir seria um beco sem saída.
 *
 * As leituras (lista de importações, itens) vão direto ao Supabase, escopadas
 * pelo RLS da 0058.
 */
export const comissoesRoutes = new Hono<AppEnv>()

comissoesRoutes.use('*', requireAuth)

/**
 * ESCREVER é só da função financeiro — o §5 é explícito, e nem o RH nem o
 * C-Level entram. LER o arquivo é mais largo: o C-Level responde pela folha
 * inteira, e uma importação que ele vê na tela mas não consegue abrir seria um
 * beco sem saída.
 */
const soFinanceiro = requireAcesso({ funcoes: ['financeiro'] })
const podeBaixar = requireAcesso({ papeis: ['cfo'], funcoes: ['financeiro'] })

// Sem multer aqui: o multipart é lido pelo `lerCorpoComArquivo` do controller.
comissoesRoutes.post('/importar', soFinanceiro, postImportar)

comissoesRoutes.get('/:id/arquivo', podeBaixar, getArquivo)
comissoesRoutes.delete('/:id', soFinanceiro, deleteImportacao)
