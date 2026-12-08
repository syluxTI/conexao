import { Router } from 'express'
import multer from 'multer'
import { requireAuth } from '../../middlewares/auth'
import { requireAcesso } from '../../middlewares/requireRole'
import { deleteImportacao, getArquivo, postImportar } from './comissoes.controller'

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
export const comissoesRoutes = Router()

comissoesRoutes.use(requireAuth)

/**
 * ESCREVER é só da função financeiro — o §5 é explícito, e nem o RH nem o
 * C-Level entram. LER o arquivo é mais largo: o C-Level responde pela folha
 * inteira, e uma importação que ele vê na tela mas não consegue abrir seria um
 * beco sem saída.
 */
const soFinanceiro = requireAcesso({ funcoes: ['financeiro'] })
const podeBaixar = requireAcesso({ papeis: ['cfo'], funcoes: ['financeiro'] })

// O multer (memória) roda SÓ nesta rota — mesmo arranjo do upload de foto em
// Cadastro e do comprovante em Solicitações.
const uploadPlanilha = multer({ limits: { fileSize: 10 * 1024 * 1024 } }).single('planilha')
comissoesRoutes.post('/importar', soFinanceiro, uploadPlanilha, postImportar)

comissoesRoutes.get('/:id/arquivo', podeBaixar, getArquivo)
comissoesRoutes.delete('/:id', soFinanceiro, deleteImportacao)
