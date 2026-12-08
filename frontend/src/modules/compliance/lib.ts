/**
 * Tipos e helpers do módulo Compliance (espelham `politicas`,
 * `politica_versoes` e `aceites_conduta`) + conteúdo estático da aba
 * LGPD & dados, portado do material institucional da BRL.
 */

export interface PoliticaVersao {
  id: string
  politica_id: string
  versao: string
  vigencia: string | null
  conteudo: string
  resumo: string | null
  termo: string | null
  hash_sha256: string | null
  criado_por: string | null
  created_at: string
}

export interface Politica {
  id: string
  chave: string
  titulo: string
  categoria: string | null
  obrigatoria: boolean
  ativo: boolean
  versao_atual_id: string | null
  created_at: string
  updated_at: string
  /** Versão atual embutida no select (`politica_versoes!versao_atual_id`). */
  versao_atual?: PoliticaVersao | null
}

export interface Aceite {
  id: string
  user_id: string
  politica_id: string
  politica_versao_id: string
  versao: string | null
  hash_sha256: string | null
  aceito_em: string
}

/** Resumo de perfil usado na trilha (nomes e adesão). */
export interface PerfilResumo {
  id: string
  nome: string | null
  setor: string | null
}

/* ────────────────────────── Status do aceite ───────────────────────────── */

export type StatusAceite = 'pendente' | 'reaceite' | 'aceito'

/**
 * O usuário precisa (re)aceitar a política? True quando NÃO existe aceite
 * dele apontando exatamente para a versão atual (`politica_versao_id =
 * versao_atual_id`). Nova versão publicada ⇒ reaceite pendente.
 */
export function needsAceite(aceitesDoUser: Aceite[], politica: Politica): boolean {
  if (!politica.versao_atual_id) return false
  return !aceitesDoUser.some(
    (a) => a.politica_id === politica.id && a.politica_versao_id === politica.versao_atual_id,
  )
}

/** Classifica o estado do aceite do usuário para o card da política. */
export function statusAceite(aceitesDoUser: Aceite[], politica: Politica): StatusAceite {
  if (!needsAceite(aceitesDoUser, politica)) return 'aceito'
  const jaAceitouAlguma = aceitesDoUser.some((a) => a.politica_id === politica.id)
  return jaAceitouAlguma ? 'reaceite' : 'pendente'
}

/** O aceite do usuário na versão ATUAL da política (para exibir data/versão). */
export function aceiteAtual(aceitesDoUser: Aceite[], politica: Politica): Aceite | null {
  return (
    aceitesDoUser.find(
      (a) => a.politica_id === politica.id && a.politica_versao_id === politica.versao_atual_id,
    ) ?? null
  )
}

export const STATUS_ACEITE_LABEL: Record<StatusAceite, string> = {
  pendente: 'Aceite pendente',
  reaceite: 'Nova versão · reaceite pendente',
  aceito: 'Aceito',
}

/** Mapeia o status do aceite para a variante visual do <Pill>. */
export const STATUS_ACEITE_PILL: Record<StatusAceite, 'draft' | 'rev' | 'info' | 'ok' | 'bad'> = {
  pendente: 'draft',
  reaceite: 'rev',
  aceito: 'ok',
}

/* ─────────────────── Render simples do conteúdo (markdown) ─────────────── */

export type BlocoConteudo =
  | { tipo: 'h'; texto: string }
  | { tipo: 'p'; texto: string }
  | { tipo: 'l'; itens: string[] }

/**
 * Converte o `conteudo` (markdown simples: `## título`, `- item`, parágrafos
 * separados por linha em branco) em blocos para render, preservando quebras.
 */
export function parseConteudo(conteudo: string): BlocoConteudo[] {
  const blocos: BlocoConteudo[] = []
  let lista: string[] | null = null
  let paragrafo: string[] = []

  const fechaLista = () => {
    if (lista && lista.length > 0) blocos.push({ tipo: 'l', itens: lista })
    lista = null
  }
  const fechaParagrafo = () => {
    if (paragrafo.length > 0) blocos.push({ tipo: 'p', texto: paragrafo.join('\n') })
    paragrafo = []
  }

  for (const linhaBruta of conteudo.split('\n')) {
    const linha = linhaBruta.trimEnd()
    if (linha.startsWith('## ')) {
      fechaLista()
      fechaParagrafo()
      blocos.push({ tipo: 'h', texto: linha.slice(3).trim() })
    } else if (/^[-*]\s+/.test(linha)) {
      fechaParagrafo()
      lista = lista ?? []
      lista.push(linha.replace(/^[-*]\s+/, ''))
    } else if (linha.trim() === '') {
      fechaLista()
      fechaParagrafo()
    } else {
      fechaLista()
      paragrafo.push(linha)
    }
  }
  fechaLista()
  fechaParagrafo()
  return blocos
}

/* ───────────────────────────── Formatação ──────────────────────────────── */

/** '2026-07-24' → '24/07/2026' (sem passar por Date, evita fuso). null → '—'. */
export function formatarData(iso: string | null | undefined): string {
  if (!iso) return '—'
  const [y, m, d] = iso.slice(0, 10).split('-')
  return `${d}/${m}/${y}`
}

/** Timestamptz → '24/07/2026 14:32' no fuso local. */
export function formatarDataHora(iso: string | null | undefined): string {
  if (!iso) return '—'
  const d = new Date(iso)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`
}

/** Hash SHA-256 resumido para exibição em tabela: 'a1b2c3d4e5f6…'. */
export function hashResumido(hash: string | null | undefined): string {
  if (!hash) return '—'
  return `${hash.slice(0, 12)}…`
}

/* ──────────────────────────────── CSV ──────────────────────────────────── */

/** Escapa um valor de célula do CSV (separador `;`): aspas quando necessário. */
function celulaCsv(valor: string): string {
  if (/[";\r\n]/.test(valor)) return `"${valor.replace(/"/g, '""')}"`
  return valor
}

/**
 * Baixa um CSV (UTF-8 com BOM — abre certo no Excel; separador `;`).
 * `linhas` inclui o cabeçalho como primeira linha.
 */
export function baixarCsv(nomeArquivo: string, linhas: string[][]): void {
  const csv = '\ufeff' + linhas.map((l) => l.map(celulaCsv).join(';')).join('\r\n')
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = nomeArquivo
  link.click()
  URL.revokeObjectURL(url)
}

/* ──────────────── Conteúdo estático · aba LGPD & dados ─────────────────── */

export const LGPD_LEAD =
  'A BRL Educação trata dados pessoais conforme a Lei Geral de Proteção de Dados ' +
  '(Lei 13.709/2018). Abaixo estão o mapa de dados, as bases legais, os direitos ' +
  'dos titulares e como agir diante de um incidente.'

export interface LinhaMapaDados {
  dado: string
  finalidade: string
  base: string
  retencao: string
}

export const LGPD_MAPA_DADOS: LinhaMapaDados[] = [
  {
    dado: 'Cadastrais (nome, CPF, RG, endereço)',
    finalidade: 'Execução do contrato e obrigações legais',
    base: 'Contrato e obrigação legal',
    retencao: 'Durante o contrato e prazos legais',
  },
  {
    dado: 'Bancários e PIX',
    finalidade: 'Pagamento de honorários',
    base: 'Execução do contrato',
    retencao: 'Durante o contrato e prazos fiscais',
  },
  {
    dado: 'Saúde (plano, atestados)',
    finalidade: 'Gestão de benefícios e ausências',
    base: 'Consentimento e tutela da saúde',
    retencao: 'Enquanto durar o benefício',
  },
  {
    dado: 'Perfil comportamental (Sólides, testes)',
    finalidade: 'Desenvolvimento e alocação',
    base: 'Legítimo interesse',
    retencao: 'Durante o contrato',
  },
  {
    dado: 'Candidatos (currículo, contato)',
    finalidade: 'Recrutamento e seleção',
    base: 'Consentimento',
    retencao: 'Até 6 meses após o processo',
  },
  {
    dado: 'Imagem (foto, vídeos)',
    finalidade: 'Comunicação interna e institucional',
    base: 'Consentimento',
    retencao: 'Até a revogação',
  },
]

export const LGPD_DIREITOS = [
  'Confirmação da existência de tratamento e acesso aos dados',
  'Correção de dados incompletos ou desatualizados',
  'Anonimização, bloqueio ou eliminação',
  'Portabilidade e informação sobre compartilhamento',
  'Revogação do consentimento a qualquer momento',
]

export const LGPD_DIREITOS_NOTA = 'Solicitações ao RH, com resposta em até 15 dias.'

export const LGPD_MEDIDAS = [
  'Acesso restrito ao mínimo necessário para a função',
  'Senhas individuais e fortes, sem compartilhar credenciais',
  'Proteção reforçada para dados sensíveis',
  'Cópias de segurança e controle de acesso',
  'Comunicação imediata de qualquer incidente ao RH',
]

export const LGPD_INCIDENTE = [
  'Conter o incidente e preservar as evidências',
  'Comunicar imediatamente ao RH',
  'Avaliar o risco aos titulares',
  'Se houver risco relevante, notificar a ANPD e os titulares',
  'Registrar o caso e aplicar as correções',
]

export const LGPD_NOTA =
  'Ponto focal de privacidade: RH (rh@brleducacao.com.br). O Encarregado (DPO) formal será designado.'
