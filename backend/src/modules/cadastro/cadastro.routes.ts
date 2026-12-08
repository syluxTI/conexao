import { Router } from 'express'
import multer from 'multer'
import { requireAuth } from '../../middlewares/auth'
import { requireAcesso, requireRole } from '../../middlewares/requireRole'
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
} from './cadastro.controller'
import {
  deleteConvite,
  getConvitePublico,
  postCadastroPorConvite,
  postConvite,
} from './convites.controller'

/**
 * Rotas do módulo Cadastro (montado em /api/cadastro).
 * Todas exigem autenticação; TODAS as escritas exigem papel RH
 * (o C-Level só lê — e as leituras vão direto ao Supabase, escopadas pelo RLS).
 * Exceção controlada: a FOTO do prestador vive em bucket privado, então até a
 * leitura passa pelo backend (signed URL de 300s, restrita a RH/C-Level).
 *
 * O multer (memória) roda SÓ na rota de upload da foto, para receber o
 * multipart com o campo de arquivo `foto` (10 MB); o formato é validado no service.
 */
const uploadFoto = multer({ limits: { fileSize: 10 * 1024 * 1024 } }).single('foto')
/** Anexos do bloco 10: campo `arquivo` + campo de texto `tipo` no mesmo multipart. */
const uploadAnexo = multer({ limits: { fileSize: 10 * 1024 * 1024 } }).single('arquivo')

export const cadastroRoutes = Router()

cadastroRoutes.use(requireAuth)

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
cadastroRoutes.post('/prestadores/:id/foto', requireRole('rh'), uploadFoto, postFoto)
cadastroRoutes.get('/prestadores/:id/foto', deLeitura, getFotoSignedUrl)

// Anexos do bloco 10 da ficha. Leitura para quem lê a ficha (RH, C-Level e
// Financeiro só leem, como no resto do módulo); escrita e remoção só para o RH.
cadastroRoutes.get('/prestadores/:id/arquivos', deLeitura, getArquivosFicha)
cadastroRoutes.post('/prestadores/:id/arquivos', requireRole('rh'), uploadAnexo, postArquivoFicha)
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
 * conta. Router separado, no mesmo padrão de `vagasPublicRoutes`: o requireAuth
 * é aplicado por `.use()` no router autenticado e este simplesmente nunca o
 * recebe. Montado em /api/public.
 */
/*
 * TRÊS arquivos, e não mais um: a foto de rosto, o RG/CNH e o comprovante de
 * residência. Os três são obrigatórios desde que o autocadastro passou a exigir
 * documento — quem valida cada um é o service, que é a régua que vale.
 */
const uploadDoConvite = multer({ limits: { fileSize: 10 * 1024 * 1024 } }).fields([
  { name: 'foto', maxCount: 1 },
  { name: 'doc_identidade', maxCount: 1 },
  { name: 'doc_residencia', maxCount: 1 },
])

export const cadastroPublicRoutes = Router()

cadastroPublicRoutes.get('/convites/:token', getConvitePublico)
cadastroPublicRoutes.post('/convites/:token/cadastro', uploadDoConvite, postCadastroPorConvite)
