/**
 * O que sai da BRL para a API da Anthropic — e nada além disso.
 *
 * Mora sozinho, sem importar banco nem rede, por um motivo prático: assim o
 * teste que garante o anonimato roda sem subir meio servidor junto. Um arquivo
 * que não faz nada é um arquivo que dá para auditar.
 *
 * Espelhado em `supabase/functions/api/modules/feedbackPdi/payloadMetas.ts`.
 */

export interface MetaCrua {
  /** Dono PESSOA. NULL na meta do SETOR (0105). */
  user_id: string | null
  /** Dono SETOR (0105). NULL na meta individual — aí o setor sai do mapa de donos. */
  setor: string | null
  titulo: string | null
  descricao: string
  data_venc: string | null
  status: string
}

/** As situações que a análise enxerga — as mesmas que a tela mostra. */
export type SituacaoMeta = 'cumprida' | 'atrasada' | 'inconclusa' | 'vencida' | 'andamento'

/** Espelha `statusDaMeta` do frontend — desfecho gravado vence a data, sempre. */
export function situacao(m: MetaCrua, hoje: string): SituacaoMeta {
  if (m.status !== 'andamento') return m.status as SituacaoMeta
  if (m.data_venc != null && m.data_venc < hoje) return 'vencida'
  return 'andamento'
}

/** Uma meta como ela sai daqui: sem nome, sem id, sem e-mail. */
export interface MetaAnonima {
  meta: string
  setor: string
  situacao: SituacaoMeta
  prazo: string
}

/**
 * O ÚNICO lugar que monta o que atravessa a fronteira para a Anthropic.
 *
 * É função exportada, e não um `.map()` solto lá embaixo, porque é a promessa
 * que o relatório faz: a análise fala de setor e de número, e quem cumpriu o
 * quê nunca sai daqui. Promessa que ninguém consegue testar não é promessa —
 * há um teste que quebra se um campo com nome ou id entrar nesta lista.
 */
export function montarPayloadAnonimo(
  metas: MetaCrua[],
  setores: Record<string, string>,
  hoje: string,
): MetaAnonima[] {
  return metas.map((m) => ({
    // O texto da meta vai inteiro: é o que a análise lê. Cortado em 300 para
    // uma descrição gigante não dominar a chamada.
    meta: ((m.titulo ?? '').trim() || m.descricao).slice(0, 300),
    /*
     * A meta DO SETOR já diz de que setor é (0105); a individual não, e dela o
     * setor vem do mapa montado a partir do dono. Nos dois casos o que
     * atravessa a fronteira é só o nome do setor — nunca o id de ninguém.
     */
    setor: m.setor ?? setores[m.user_id ?? ''] ?? 'Sem setor',
    situacao: situacao(m, hoje),
    prazo: m.data_venc ?? 'sem prazo',
  }))
}
