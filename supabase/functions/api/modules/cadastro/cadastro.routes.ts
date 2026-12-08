import { Hono } from 'hono'
import { requireAuth } from '../../_shared/auth.ts'
import { requireAcesso, requireRole } from '../../_shared/requireRole.ts'
import type { AppEnv } from '../../_shared/types.ts'
import {
  deleteArquivoFicha,
  deletePrestador,
  getArquivoFichaUrl,
  getArquivosFicha,
  getFotoSignedUrl,
  getPreviaExclusao,
  postDesligar,
  postFoto,
  postPrestador,
  postReverter,
  postArquivoFicha,
  postNumeroDocumento,
  postSenha,
  putMinimoGarantido,
  putPrestador,
} from './cadastro.controller.ts'
import {
  deleteConvite,
  getConvitePublico,
  postCadastroPorConvite,
  postConvite,
} from './convites.controller.ts'

/**
 * Rotas do módulo Cadastro (montado em /api/cadastro).
 * Todas exigem autenticação; TODAS as escritas exigem papel RH
 * (o C-Level só lê — e as leituras vão direto ao Supabase, escopadas pelo RLS).
 * Exceção controlada: a FOTO do prestador vive em bucket privado, então até a
 * leitura passa pelo backend (signed URL de 300s, restrita a RH/C-Level).
 *
 * No lugar do multer, o controller da rota de upload da foto lê o multipart
 * com `lerCorpoComArquivo` (campo de arquivo `foto`); formato e limite de
 * 10 MB são validados no service.
 */
export const cadastroRoutes = new Hono<AppEnv>()

cadastroRoutes.use('*', requireAuth)

/*
 * A LEITURA da foto e dos anexos: RH, C-Level e a função Financeiro (0132) —
 * os mesmos que leem `fichas` pela policy. Só lê; quem escreve é o RH.
 */
const deLeitura = requireAcesso({ papeis: ['rh', 'cfo'], funcoes: ['financeiro'] })

cadastroRoutes.post('/prestadores', requireRole('rh'), postPrestador)
cadastroRoutes.put('/prestadores/:id', requireRole('rh'), putPrestador)
cadastroRoutes.post('/prestadores/:id/desligar', requireRole('rh'), postDesligar)
cadastroRoutes.post('/prestadores/:id/reverter', requireRole('rh'), postReverter)
cadastroRoutes.post('/prestadores/:id/senha', requireRole('rh'), postSenha)
cadastroRoutes.get('/prestadores/:id/exclusao', requireRole('rh'), getPreviaExclusao)
cadastroRoutes.delete('/prestadores/:id', requireRole('rh'), deletePrestador)
cadastroRoutes.put('/prestadores/:id/minimo-garantido', requireRole('rh'), putMinimoGarantido)
cadastroRoutes.post('/prestadores/:id/foto', requireRole('rh'), postFoto)
cadastroRoutes.get('/prestadores/:id/foto', deLeitura, getFotoSignedUrl)

// Anexos do bloco 10 da ficha. Leitura para quem lê a ficha (RH, C-Level e
// Financeiro só leem, como no resto do módulo); escrita e remoção só para o RH.
cadastroRoutes.get('/prestadores/:id/arquivos', deLeitura, getArquivosFicha)
cadastroRoutes.post('/prestadores/:id/arquivos', requireRole('rh'), postArquivoFicha)
cadastroRoutes.get('/prestadores/:id/arquivos/:arquivoId', deLeitura, getArquivoFichaUrl)
cadastroRoutes.delete('/prestadores/:id/arquivos/:arquivoId', requireRole('rh'), deleteArquivoFicha)

/*
 * NUMERAR o documento. É POST porque ESCREVE: a primeira chamada aloca o número
 * e grava, e as seguintes devolvem o mesmo — o número tem de sobreviver a
 * desligamentos e admissões, senão o papel assinado e a tela discordam (0071).
 *
 * O .docx em si é montado no NAVEGADOR, com o modelo e os dados que a tela já
 * tem. O servidor só entra aqui, onde há uma sequência para proteger.
 */
cadastroRoutes.post('/prestadores/:id/documentos/:tipo', requireRole('rh'), postNumeroDocumento)

// Convites de autocadastro. A LISTA não tem rota: o RH lê `convites_cadastro`
// direto do Supabase sob RLS, como faz com profiles/fichas — e como a tabela
// guarda só o hash do token, não há o que vazar por ali.
cadastroRoutes.post('/convites', requireRole('rh'), postConvite)
cadastroRoutes.delete('/convites/:id', requireRole('rh'), deleteConvite)

/**
 * Rotas PÚBLICAS do autocadastro (SEM requireAuth) — o prestador ainda não tem
 * conta. Router separado, no mesmo padrão de `vagasPublicRoutes`. Montado em
 * /api/public.
 */
export const cadastroPublicRoutes = new Hono<AppEnv>()

cadastroPublicRoutes.get('/convites/:token', getConvitePublico)
cadastroPublicRoutes.post('/convites/:token/cadastro', postCadastroPorConvite)
