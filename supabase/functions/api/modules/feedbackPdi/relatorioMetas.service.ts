import { rhIrrestrito } from '../../_shared/rhIrrestrito.ts'
import Anthropic from 'npm:@anthropic-ai/sdk@^0.115.0'
import { supabaseAdmin } from '../../_shared/supabaseAdmin.ts'
import { timeDoLider } from '../../_shared/time.ts'
import { AppError } from '../../_shared/errors.ts'
import type { AuthUser } from '../../_shared/types.ts'

/**
 * Análise do relatório de metas, escrita pela IA (Claude).
 *
 * DUAS DECISÕES DE SEGURANÇA, e as duas importam:
 *
 * 1. AS METAS SÃO LIDAS AQUI, do banco — nunca vêm no corpo do pedido. Se o
 *    texto viesse do frontend, qualquer pessoa autenticada poderia usar a chave
 *    da Anthropic da BRL como um chat de uso geral, na conta da empresa.
 *
 * 2. NENHUM NOME SAI DAQUI. O que vai para a API é título, situação, setor e
 *    prazo. Quem cumpriu o quê aparece no PDF, montado no navegador com os
 *    dados que o portal já tem. A análise fala de setor e de número; a lista
 *    nominal nunca atravessa a fronteira.
 *
 * A chave vive em `ANTHROPIC_API_KEY`, no ambiente do servidor — nunca em
 * `VITE_*`, nunca no browser (a mesma regra da service_role).
 *
 * Falhar aqui NÃO é erro da rota: a resposta volta com `analise: null` e o
 * relatório sai só com os números. Um relatório sem comentário ainda serve
 * para apresentar; um botão que dá erro, não.
 */

import { montarPayloadAnonimo, type MetaCrua } from './payloadMetas.ts'

/** A forma que a tela espera (`frontend/src/modules/feedback-pdi/relatorioMetas.ts`). */
export interface AnaliseDeMetas {
  resumo: string
  destaques: string[]
  riscos: string[]
  recomendacoes: string[]
}

export interface RespostaAnalise {
  analise: AnaliseDeMetas | null
  /** Por que não veio, quando não veio. Vai para o log, não para a tela. */
  indisponivel: string | null
}

/**
 * Sonnet, por escolha do RH. O texto é curto e a tarefa é resumir números que
 * já vêm prontos — não é onde a inteligência do Opus faria diferença.
 */
const MODELO = 'claude-sonnet-5'

/**
 * Teto de metas enviadas. Não é limite técnico (a janela é de 1M tokens): é
 * teto de custo, para o relatório de uma empresa de 40 pessoas não virar uma
 * chamada de 300 mil tokens no dia em que alguém importar um histórico.
 */
const MAX_METAS = 400

/**
 * As metas que ESTE usuário pode ver, com a mesma régua da tela: RH e C-Level
 * enxergam a empresa; o líder, os liderados diretos e as próprias.
 *
 * Refeito aqui porque o service_role ignora a RLS — repetir a regra é o preço
 * de escrever com a chave que passa por cima dela.
 */
const COLUNAS = 'user_id, setor, titulo, descricao, data_venc, status'

async function metasVisiveis(user: AuthUser): Promise<{ metas: MetaCrua[]; escopo: string }> {
  const ehGestao = user.papel === 'rh' || user.papel === 'cfo'

  if (ehGestao) {
    const { data, error } = await supabaseAdmin
      .from('metas')
      .select(COLUNAS)
      .limit(MAX_METAS)
    if (error) throw error
    return { metas: (data ?? []) as MetaCrua[], escopo: 'Toda a empresa' }
  }

  // O time do líder: os liderados diretos, a squad que ele lidera (0098) e os
  // colaboradores do setor dele (0102).
  const ids = [user.id, ...(await timeDoLider(user.id))]
  const { data, error } = await supabaseAdmin
    .from('metas')
    .select(COLUNAS)
    .in('user_id', ids)
    .limit(MAX_METAS)
  if (error) throw error

  /*
   * AS METAS DO SETOR DELE entram no mesmo relatório (0105), e vêm numa
   * consulta separada: `user_id` é NULL nelas, e nenhum `.in('user_id', …)` as
   * alcança.
   *
   * Busca as do setor preenchido e filtra aqui, em vez de comparar o nome no
   * banco: o setor é texto do Cadastro e a comparação tem de ignorar caixa e
   * espaços, o que no PostgREST sairia como `ilike` com o nome interpolado — e
   * um `%` no meio de um nome de setor viraria curinga sem ninguém notar.
   * Metas de setor são poucas; o filtro em memória é honesto aqui.
   */
  const meu = chaveDoSetor(await setorDoUsuario(user.id))
  let doSetor: MetaCrua[] = []
  if (meu !== '') {
    const r = await supabaseAdmin
      .from('metas')
      .select(COLUNAS)
      .not('setor', 'is', null)
      .limit(MAX_METAS)
    if (r.error) throw r.error
    doSetor = ((r.data ?? []) as MetaCrua[]).filter((m) => chaveDoSetor(m.setor) === meu)
  }

  const metas = [...((data ?? []) as MetaCrua[]), ...doSetor].slice(0, MAX_METAS)
  return { metas, escopo: 'Seus liderados' }
}

/** 'Customer Success ' e 'customer success' são o mesmo setor. */
function chaveDoSetor(setor: string | null | undefined): string {
  return (setor ?? '').trim().toLowerCase()
}

/** O setor da ficha de quem pediu o relatório. */
async function setorDoUsuario(userId: string): Promise<string | null> {
  const { data, error } = await supabaseAdmin
    .from('profiles')
    .select('setor')
    .eq('id', userId)
    .maybeSingle()
  if (error) throw error
  return (data as { setor: string | null } | null)?.setor ?? null
}

/** Setor de cada dono, para agrupar SEM levar nome nenhum para a API. */
async function setoresDe(ids: string[]): Promise<Record<string, string>> {
  if (ids.length === 0) return {}
  const { data, error } = await supabaseAdmin
    .from('profiles')
    .select('id, setor')
    .in('id', ids)
  if (error) throw error
  const mapa: Record<string, string> = {}
  for (const p of (data ?? []) as { id: string; setor: string | null }[]) {
    mapa[p.id] = p.setor ?? 'Sem setor'
  }
  return mapa
}

const SISTEMA = `Você escreve a análise de um relatório de metas do RH da BRL Educação, que será apresentado à diretoria.

Escreva em português do Brasil, em tom profissional e direto, para quem vai ler em uma reunião.

Baseie-se APENAS nos dados recebidos. Não invente número, pessoa, setor ou causa: os dados não dizem POR QUE uma meta venceu, então não afirme o motivo — no máximo aponte onde vale investigar.

Você recebe metas sem nomes, de propósito. Fale de setores e de números, nunca de indivíduos.

Se houver pouca meta, diga isso em vez de forçar uma leitura. Nada de elogio vazio nem de alarme sem base nos números.`

/** JSON com forma garantida — evita ficar analisando prosa com regex. */
const FORMATO = {
  type: 'json_schema' as const,
  schema: {
    type: 'object',
    properties: {
      resumo: {
        type: 'string',
        description: 'Duas a quatro frases com o panorama geral do período.',
      },
      destaques: {
        type: 'array',
        items: { type: 'string' },
        description: 'Até 4 pontos positivos concretos, cada um em uma frase.',
      },
      riscos: {
        type: 'array',
        items: { type: 'string' },
        description: 'Até 4 pontos de atenção, cada um em uma frase.',
      },
      recomendacoes: {
        type: 'array',
        items: { type: 'string' },
        description: 'Até 4 ações práticas para o RH ou a liderança, cada uma em uma frase.',
      },
    },
    required: ['resumo', 'destaques', 'riscos', 'recomendacoes'],
    additionalProperties: false,
  },
}

/** Sanidade sobre o que voltou: schema garante a forma, não o conteúdo útil. */
function limpar(bruto: unknown): AnaliseDeMetas | null {
  if (bruto == null || typeof bruto !== 'object') return null
  const o = bruto as Record<string, unknown>
  const lista = (v: unknown): string[] =>
    Array.isArray(v)
      ? v.filter((i): i is string => typeof i === 'string' && i.trim() !== '').slice(0, 4)
      : []
  const resumo = typeof o.resumo === 'string' ? o.resumo.trim() : ''
  if (resumo === '') return null
  return {
    resumo,
    destaques: lista(o.destaques),
    riscos: lista(o.riscos),
    recomendacoes: lista(o.recomendacoes),
  }
}

export async function analisarMetas(user: AuthUser): Promise<RespostaAnalise> {
  // Quem não gere metas não tem relatório para apresentar. A rota também exige
  // o papel; esta é a segunda tranca, no service, como no resto do módulo.
  if (user.papel !== 'rh' && user.papel !== 'cfo' && user.papel !== 'lider') {
    if (!rhIrrestrito(user)) {
      throw new AppError(403, 'Apenas a liderança e o RH geram este relatório.')
    }
  }

  const { metas, escopo } = await metasVisiveis(user)
  if (metas.length === 0) {
    return { analise: null, indisponivel: 'Nenhuma meta no escopo — nada a analisar.' }
  }

  const chave = Deno.env.get('ANTHROPIC_API_KEY')
  if (chave == null || chave.trim() === '') {
    return { analise: null, indisponivel: 'ANTHROPIC_API_KEY não configurada no servidor.' }
  }

  const hoje = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' })
  // Só as metas com dono PESSOA precisam do mapa de setores; a do setor já
  // carrega o dela (0105).
  const donos = [...new Set(metas.map((m) => m.user_id).filter((id): id is string => id != null))]
  const setores = await setoresDe(donos)

  const anonimas = montarPayloadAnonimo(metas, setores, hoje)

  const contagem = {
    total: anonimas.length,
    cumpridas: anonimas.filter((m) => m.situacao === 'cumprida').length,
    vencidas: anonimas.filter((m) => m.situacao === 'vencida').length,
    andamento: anonimas.filter((m) => m.situacao === 'andamento').length,
  }

  try {
    const claude = new Anthropic({ apiKey: chave })
    const resposta = await claude.messages.create({
      model: MODELO,
      max_tokens: 4000,
      system: SISTEMA,
      // Esforço médio: a tarefa é resumir números prontos, e o relatório é
      // pedido no meio de uma reunião — latência conta.
      output_config: { effort: 'medium', format: FORMATO },
      messages: [
        {
          role: 'user',
          content:
            `Escopo do relatório: ${escopo}. Data de hoje: ${hoje}.\n\n` +
            `Contagem: ${JSON.stringify(contagem)}\n\n` +
            `Metas (sem identificação das pessoas):\n${JSON.stringify(anonimas)}`,
        },
      ],
    })

    if (resposta.stop_reason === 'refusal') {
      return { analise: null, indisponivel: 'A IA recusou a solicitação.' }
    }

    const texto = resposta.content.find((b) => b.type === 'text')
    if (texto == null || texto.type !== 'text') {
      return { analise: null, indisponivel: 'A IA respondeu sem texto.' }
    }

    const analise = limpar(JSON.parse(texto.text) as unknown)
    return analise == null
      ? { analise: null, indisponivel: 'A IA respondeu fora do formato esperado.' }
      : { analise, indisponivel: null }
  } catch (e) {
    // Chave inválida, cota estourada, rede fora — nada disso justifica derrubar
    // o relatório. Registra e devolve os números.
    const motivo = e instanceof Error ? e.message : 'erro desconhecido'
    console.error('[relatorio-metas] análise indisponível:', motivo)
    return { analise: null, indisponivel: motivo }
  }
}
