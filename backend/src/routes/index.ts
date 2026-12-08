import { Router } from 'express'
import { requireAuthPrimeiroAcesso } from '../middlewares/auth'
import { blogRoutes } from '../modules/blog/blog.routes'
import { cadastroPublicRoutes, cadastroRoutes } from '../modules/cadastro/cadastro.routes'
import { loginPublicRoutes } from '../modules/auth/login.routes'
import { complianceRoutes } from '../modules/compliance/compliance.routes'
import { contaRoutes } from '../modules/conta/conta.routes'
import { culturaRoutes } from '../modules/cultura/cultura.routes'
import { denunciaRoutes } from '../modules/denuncia/denuncia.routes'
import { destaquesRoutes } from '../modules/destaques/destaques.routes'
import { documentosRoutes } from '../modules/documentos/documentos.routes'
import { equipamentosRoutes } from '../modules/equipamentos/equipamentos.routes'
import { feedbackPdiRoutes } from '../modules/feedbackPdi/feedbackPdi.routes'
import { financeiroRoutes } from '../modules/financeiro/financeiro.routes'
import { folgasRoutes } from '../modules/folgas/folgas.routes'
import { jdRoutes } from '../modules/jd/jd.routes'
import { kanbanRoutes } from '../modules/kanban/kanban.routes'
import { checklistRoutes } from '../modules/checklist/checklist.routes'
import { muralRoutes } from '../modules/mural/mural.routes'
import { nr1Routes } from '../modules/nr1/nr1.routes'
import { peopleRoutes } from '../modules/people/people.routes'
import {
  pesquisasRoutes,
  saidaFormPublicRoutes,
  saidaFormRoutes,
} from '../modules/pesquisas/pesquisas.routes'
import { planoSaudeRoutes } from '../modules/planoSaude/planoSaude.routes'
import { pontoRoutes } from '../modules/ponto/ponto.routes'
import { requisicoesRoutes } from '../modules/requisicoes/requisicoes.routes'
import { saidaRoutes } from '../modules/saida/saida.routes'
import { solicitacoesRoutes } from '../modules/solicitacoes/solicitacoes.routes'
import { tempoDeCasaRoutes } from '../modules/tempoDeCasa/tempoDeCasa.routes'
import { testesPublicRoutes, testesRoutes } from '../modules/testes/testes.routes'
import { treinamentosRoutes } from '../modules/treinamentos/treinamentos.routes'
import { vagasPublicRoutes, vagasRoutes } from '../modules/vagas/vagas.routes'

export const routes = Router()

/** Health check público (usado por monitoramento/deploy). */
routes.get('/health', (_req, res) => {
  res.status(200).json({ status: 'ok' })
})

/**
 * Prova da cadeia de autenticação + papel:
 * exige Bearer token válido e devolve o usuário atual com o papel carregado
 * da tabela `profiles`. Rotas restritas por papel devem adicionar
 * `requireRole('rh', 'cfo')` após `requireAuth`.
 */
routes.get('/api/me', requireAuthPrimeiroAcesso, (req, res) => {
  res.status(200).json({ user: req.user })
})

/** Módulo Blog RH — comunicados do RH; todos leem e reagem, o RH publica. */
routes.use('/api/blog', blogRoutes)

/** Módulo Cadastro — gestão de prestadores PJ (escritas restritas ao RH). */
routes.use('/api/cadastro', cadastroRoutes)

/*
 * MÓDULO COMISSÕES REMOVIDO (0108) — a importação de planilha saiu do portal.
 *
 * Eram três rotas: `POST /api/comissoes/importar` (upload da planilha do
 * Financeiro), `GET /:id/arquivo` (baixar o original) e `DELETE /:id` (desfazer
 * a importação). Comissão passou a ser LANÇADA À MÃO e APROVADA, como sétimo
 * tipo de `solicitacoes_financeiras` — ver a 0108 e `solicitarComissao`.
 *
 * AS TABELAS FICAM: `comissao_importacoes` e `comissao_itens` continuam no
 * banco com os dados que têm, e `computarFolha` continua lendo as duas. O que
 * já foi importado segue na folha da competência dele — apagar isso mudaria
 * folhas fechadas. O que não existe mais é porta para importar, desfazer ou
 * baixar; se a capacidade voltar, o módulo está no histórico do git.
 */

/** Módulo Compliance — políticas versionadas + trilha de aceite imutável. */
routes.use('/api/compliance', complianceRoutes)

/** Módulo Conta — cada pessoa administra a própria (troca de senha). */
routes.use('/api/conta', contaRoutes)

/** Módulo Cultura organizacional — documentos institucionais e organograma. */
routes.use('/api/cultura', culturaRoutes)

/** Módulo Canal de denúncia — relatos 100% anônimos, acompanhados por protocolo. */
routes.use('/api/denuncia', denunciaRoutes)

/** Módulo Destaques do mês — o líder elege o funcionário do mês. */
routes.use('/api/destaques', destaquesRoutes)

/** Módulo Documentos — cofre institucional (acesso restrito ao RH/C-Level). */
routes.use('/api/documentos', documentosRoutes)

/** Controle de equipamentos — entregue na entrada, devolvido na saída (RH, C-Level, Financeiro). */
routes.use('/api/equipamentos', equipamentosRoutes)

/** Módulo Feedback & PDI — feedbacks SBI, planos de desenvolvimento e metas. */
routes.use('/api/feedback-pdi', feedbackPdiRoutes)

/** Módulo Financeiro — adiantamentos e folha de pagamentos (derivada). */
routes.use('/api/financeiro', financeiroRoutes)

/** Módulo Folgas & recessos — solicitações, aprovações e saldo de recesso. */
routes.use('/api/folgas', folgasRoutes)

/** Módulo Job Description — catálogo de descrições de cargo (escritas do RH). */
routes.use('/api/jd', jdRoutes)

/** Kanban — controle de demandas do RH (0116). Só o RH. */
routes.use('/api/kanban', kanbanRoutes)

/** Checklists operacionais do RH (0121): admissão, demissão e outros. Só o RH. */
routes.use('/api/checklists', checklistRoutes)

/** Módulo Mural — aniversariantes e boas-vindas do mês, na tela de Início. */
routes.use('/api/mural', muralRoutes)

/** Módulo NR-1 — autoavaliação de riscos psicossociais 100% anônima e agregada. */
routes.use('/api/nr1', nr1Routes)

/** Módulo People Analytics — relatório agregado (o líder recebe sem dinheiro). */
routes.use('/api/people', peopleRoutes)

/** Formulário de saída: o questionário que a própria pessoa responde pelo link
 * de uso único. Exige login (do dono do link), não exige papel. */
routes.use('/api/saida-form', saidaFormRoutes)

/** Módulo Pesquisas — pesquisas internas de clima, eNPS e feedback. */
routes.use('/api/pesquisas', pesquisasRoutes)

/** Módulo Plano de saúde — adesão do colaborador (dado sensível: dono + RH/C-Level). */
routes.use('/api/plano-saude', planoSaudeRoutes)

/** Módulo Ponto eletrônico — jornada dos CLT (gestão restrita ao RH/C-Level). */
routes.use('/api/ponto', pontoRoutes)

/** Módulo Requisição de Pessoal — a abertura formal de vaga pela liderança. */
routes.use('/api/requisicoes', requisicoesRoutes)

/** Módulo Saída · offboarding — checklist de saída e equipamentos a devolver. */
routes.use('/api/saida', saidaRoutes)

/** Módulo Solicitações financeiras — premiações e a fila de aprovação do CFO. */
routes.use('/api/solicitacoes', solicitacoesRoutes)

routes.use('/api/tempo-de-casa', tempoDeCasaRoutes)

/** Módulo Testes comportamentais — Perfil, DISC, 16 Tipos e IE autorrespondidos. */
routes.use('/api/testes', testesRoutes)

/** Módulo Treinamentos — catálogo / plano de desenvolvimento de 6 meses. */
routes.use('/api/treinamentos', treinamentosRoutes)

/** Módulo Vagas — gestão de recrutamento (escritas restritas ao RH/C-Level). */
routes.use('/api/vagas', vagasRoutes)

/** Rotas PÚBLICAS (SEM requireAuth) — página de candidatura do site. */
routes.use('/api/public', vagasPublicRoutes)

/** Rotas PÚBLICAS do autocadastro por convite (SEM requireAuth). */
routes.use('/api/public', cadastroPublicRoutes)
// Login por CNPJ/CPF: público por definição — quem entra ainda não tem sessão.
routes.use('/api/public', loginPublicRoutes)

/** Link de saída: o mínimo que a tela de login do link precisa saber. */
routes.use('/api/public', saidaFormPublicRoutes)

routes.use('/api/public', testesPublicRoutes)
