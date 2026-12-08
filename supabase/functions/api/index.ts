import { Hono } from 'hono'
import { requireAuthPrimeiroAcesso } from './_shared/auth.ts'
import { corsMiddleware } from './_shared/cors.ts'
import { isHttpError, respostaErro } from './_shared/errors.ts'
import type { AppEnv } from './_shared/types.ts'
import { blogRoutes } from './modules/blog/blog.routes.ts'
import { cadastroPublicRoutes, cadastroRoutes } from './modules/cadastro/cadastro.routes.ts'
import { loginPublicRoutes } from './modules/auth/login.routes.ts'
import { complianceRoutes } from './modules/compliance/compliance.routes.ts'
import { contaRoutes } from './modules/conta/conta.routes.ts'
import { culturaRoutes } from './modules/cultura/cultura.routes.ts'
import { denunciaRoutes } from './modules/denuncia/denuncia.routes.ts'
import { destaquesRoutes } from './modules/destaques/destaques.routes.ts'
import { documentosRoutes } from './modules/documentos/documentos.routes.ts'
import { equipamentosRoutes } from './modules/equipamentos/equipamentos.routes.ts'
import { feedbackPdiRoutes } from './modules/feedbackPdi/feedbackPdi.routes.ts'
import { financeiroRoutes } from './modules/financeiro/financeiro.routes.ts'
import { folgasRoutes } from './modules/folgas/folgas.routes.ts'
import { jdRoutes } from './modules/jd/jd.routes.ts'
import { kanbanRoutes } from './modules/kanban/kanban.routes.ts'
import { checklistRoutes } from './modules/checklist/checklist.routes.ts'
import { muralRoutes } from './modules/mural/mural.routes.ts'
import { nr1Routes } from './modules/nr1/nr1.routes.ts'
import { peopleRoutes } from './modules/people/people.routes.ts'
import {
  pesquisasRoutes,
  saidaFormPublicRoutes,
  saidaFormRoutes,
} from './modules/pesquisas/pesquisas.routes.ts'
import { planoSaudeRoutes } from './modules/planoSaude/planoSaude.routes.ts'
import { pontoRoutes } from './modules/ponto/ponto.routes.ts'
import { requisicoesRoutes } from './modules/requisicoes/requisicoes.routes.ts'
import { saidaRoutes } from './modules/saida/saida.routes.ts'
import { solicitacoesRoutes } from './modules/solicitacoes/solicitacoes.routes.ts'
import { tempoDeCasaRoutes } from './modules/tempoDeCasa/tempoDeCasa.routes.ts'
import { testesPublicRoutes, testesRoutes } from './modules/testes/testes.routes.ts'
import { treinamentosRoutes } from './modules/treinamentos/treinamentos.routes.ts'
import { vagasPublicRoutes, vagasRoutes } from './modules/vagas/vagas.routes.ts'

/**
 * Edge Function `api` — espelha a API Express 1:1 (mesmas rotas /api/...,
 * mesmo modelo de segurança). Como a função se chama `api`, o path recebido
 * pelo runtime já começa em /api (…/functions/v1/api/<resto>), idêntico ao
 * prefixo do Express.
 *
 * verify_jwt = false no config.toml: a autenticação é NOSSA (requireAuth via
 * supabase.auth.getUser + papel da tabela profiles) e há rotas públicas
 * (/api/public/...) — o gateway não deve barrar nada.
 */
const app = new Hono<AppEnv>()

app.use('*', corsMiddleware)

/** Health check público (usado por monitoramento/deploy). */
app.get('/api/health', (c) => c.json({ status: 'ok' }, 200))

/**
 * Prova da cadeia de autenticação + papel:
 * exige Bearer token válido e devolve o usuário atual com o papel carregado
 * da tabela `profiles`. Rotas restritas por papel devem adicionar
 * `requireRole('rh', 'cfo')` após `requireAuth`.
 */
app.get('/api/me', requireAuthPrimeiroAcesso, (c) => c.json({ user: c.get('user') }, 200))

/** Módulo Blog RH — comunicados do RH; todos leem e reagem, o RH publica. */
app.route('/api/blog', blogRoutes)

/** Módulo Cadastro — gestão de prestadores PJ (escritas restritas ao RH). */
app.route('/api/cadastro', cadastroRoutes)

/** Módulo Comissões — importação da planilha do Financeiro para a folha. */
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
app.route('/api/compliance', complianceRoutes)

/** Módulo Conta — cada pessoa administra a própria (troca de senha). */
app.route('/api/conta', contaRoutes)

/** Módulo Cultura organizacional — documentos institucionais e organograma. */
app.route('/api/cultura', culturaRoutes)

/** Módulo Canal de denúncia — relatos 100% anônimos, acompanhados por protocolo. */
app.route('/api/denuncia', denunciaRoutes)

/** Módulo Destaques do mês — o líder elege o funcionário do mês. */
app.route('/api/destaques', destaquesRoutes)

/** Módulo Documentos — cofre institucional (acesso restrito ao RH/C-Level). */
app.route('/api/documentos', documentosRoutes)

/** Controle de equipamentos — entregue na entrada, devolvido na saída (RH, C-Level, Financeiro). */
app.route('/api/equipamentos', equipamentosRoutes)

/** Módulo Feedback & PDI — feedbacks SBI, planos de desenvolvimento e metas. */
app.route('/api/feedback-pdi', feedbackPdiRoutes)

/** Módulo Financeiro — adiantamentos e folha de pagamentos (derivada). */
app.route('/api/financeiro', financeiroRoutes)

/** Módulo Folgas & recessos — solicitações, aprovações e saldo de recesso. */
app.route('/api/folgas', folgasRoutes)

/** Módulo Job Description — catálogo de descrições de cargo (escritas do RH). */
app.route('/api/jd', jdRoutes)

/** Kanban — controle de demandas do RH (0116). Só o RH. */
app.route('/api/kanban', kanbanRoutes)

/** Checklists operacionais do RH (0121): admissão, demissão e outros. Só o RH. */
app.route('/api/checklists', checklistRoutes)

/** Módulo Mural — aniversariantes e boas-vindas do mês, na tela de Início. */
app.route('/api/mural', muralRoutes)

/** Módulo NR-1 — autoavaliação de riscos psicossociais 100% anônima e agregada. */
app.route('/api/nr1', nr1Routes)

/** Módulo People Analytics — relatório agregado (o líder recebe sem dinheiro). */
app.route('/api/people', peopleRoutes)

/** Módulo Pesquisas — pesquisas internas de clima, eNPS e feedback. */
app.route('/api/pesquisas', pesquisasRoutes)

/** Formulário de saída: o questionário que a própria pessoa responde pelo link
 * de uso único. Exige login (do dono do link), não exige papel. */
app.route('/api/saida-form', saidaFormRoutes)

/** Módulo Plano de saúde — adesão do colaborador (dado sensível: dono + RH/C-Level). */
app.route('/api/plano-saude', planoSaudeRoutes)

/** Módulo Ponto eletrônico — jornada dos CLT (gestão restrita ao RH/C-Level). */
app.route('/api/ponto', pontoRoutes)

/** Módulo Requisição de Pessoal — a abertura formal de vaga pela liderança. */
app.route('/api/requisicoes', requisicoesRoutes)

/** Módulo Saída · offboarding — checklist de saída e equipamentos a devolver. */
app.route('/api/saida', saidaRoutes)

/** Módulo Solicitações financeiras — premiações e a fila de aprovação do CFO. */
app.route('/api/solicitacoes', solicitacoesRoutes)

app.route('/api/tempo-de-casa', tempoDeCasaRoutes)

/** Módulo Testes comportamentais — Perfil, DISC, 16 Tipos e IE autorrespondidos. */
app.route('/api/testes', testesRoutes)

/** Módulo Treinamentos — catálogo / plano de desenvolvimento de 6 meses. */
app.route('/api/treinamentos', treinamentosRoutes)

/** Módulo Vagas — gestão de recrutamento (escritas restritas ao RH/C-Level). */
app.route('/api/vagas', vagasRoutes)

/** Rotas PÚBLICAS (SEM requireAuth) — página de candidatura do site. */
app.route('/api/public', vagasPublicRoutes)

/** Rotas PÚBLICAS do autocadastro por convite (SEM requireAuth). */
app.route('/api/public', cadastroPublicRoutes)
// Login por CNPJ/CPF: público por definição — quem entra ainda não tem sessão.
app.route('/api/public', loginPublicRoutes)

/** Link de saída: o mínimo que a tela de login do link precisa saber. */
app.route('/api/public', saidaFormPublicRoutes)

app.route('/api/public', testesPublicRoutes)

/** 404 padrão para rotas não mapeadas. */
app.notFound((c) => c.json({ error: 'Rota não encontrada.' }, 404))

/**
 * Rede de segurança de erros. Os controllers já traduzem os erros de domínio
 * (AppError) em `{ error }` — o que chega aqui é inesperado: loga completo no
 * servidor e devolve mensagem genérica, sem vazar stack trace ou detalhes
 * internos em um portal com dados sigilosos.
 */
app.onError((err, c) => {
  if (isHttpError(err)) return respostaErro(c, err)
  console.error(`[erro] ${c.req.method} ${c.req.path}:`, err)
  return c.json({ error: 'Erro interno do servidor.' }, 500)
})

Deno.serve(app.fetch)
