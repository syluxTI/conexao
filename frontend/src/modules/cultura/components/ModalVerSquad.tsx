import { useEffect, useState } from 'react'
import { EsqueletoDePilha, Modal } from '../../../shared/components'
import { apiFetch } from '../../../shared/services/api'
import { supabase } from '../../../shared/services/supabaseClient'
import {
  INDICADORES_SQUAD,
  historicoDeAvaliacoes,
  itensDeLinha,
  mediaDaAvaliacao,
  resumoDoSetor,
  rotuloDaCompetencia,
  type AvaliacaoSquad,
  type PessoaOrganograma,
  type ResumoMetasSetor,
  type Squad,
} from '../lib'
import { RoscaDeMetas } from './RoscaDeMetas'

/**
 * "Ver squad" — a identidade completa da squad, aberta em janela.
 *
 * É SÓ LEITURA e é para TODO MUNDO: quem edita a identidade é o RH (pelo
 * "Lançar informações") e quem avalia é o líder do setor ou o RH. Aqui qualquer
 * pessoa da empresa vê a squad dos colegas — que é o ponto do projeto de squads.
 *
 * `membros` são os integrantes EFETIVOS (`integrantesDaSquad`): a escolha do RH
 * quando há, o setor quando não há — a mesma conta do card.
 *
 * O HISTÓRICO é buscado ao abrir, e não junto com a tela: a página carrega só a
 * avaliação do mês corrente para montar os cartões, e trazer o histórico de
 * todas as squads de uma vez seria pagar por dados que quase nunca são vistos.
 */
export function ModalVerSquad({
  squad,
  membros,
  onFechar,
}: {
  squad: Squad
  membros: PessoaOrganograma[]
  onFechar: () => void
}) {
  const [avaliacoes, setAvaliacoes] = useState<AvaliacaoSquad[] | null>(null)
  const [bandeiraUrl, setBandeiraUrl] = useState<string | null>(null)
  const [resumoDeMetas, setResumoDeMetas] = useState<ResumoMetasSetor[] | null>(null)

  useEffect(() => {
    let ativo = true
    // Leitura direta pelo supabase: a policy da 0038 libera o select a qualquer
    // autenticado, e não há recorte por papel a fazer aqui.
    supabase
      .from('squad_avaliacoes')
      .select('*')
      .eq('squad_id', squad.id)
      .then(({ data }) => {
        if (ativo) setAvaliacoes((data ?? []) as AvaliacaoSquad[])
      })
    return () => {
      ativo = false
    }
  }, [squad.id])

  /*
   * A situação das metas do setor HOJE — não mais o retrato do mês da última
   * folha fechada, que era a régua da 0106 e saiu na 0114.
   *
   * É uma RPC, e não uma consulta a `metas`, porque a meta do vizinho não é
   * entregue ao colaborador (`metas_select`, 0105) e este modal é aberto por
   * qualquer autenticado. A função devolve CONTAGENS por setor, e nada além.
   *
   * ⚠️ A MESMA RPC JÁ FOI LIDA PELA PÁGINA, para desenhar a rosca nos cards da
   * grade — e ela devolve todos os setores de uma vez, não só o desta squad.
   * Este efeito a lê de novo porque o modal não recebe a linha por prop; dá
   * para passá-la de `CulturaPage`, que já tem a lista inteira em mão.
   *
   * Falha em silêncio: o gráfico é um extra num modal que já tem conteúdo, e um
   * erro de leitura aqui não pode esconder a identidade da squad.
   */
  useEffect(() => {
    let ativo = true
    supabase
      .rpc('metas_resumo_por_setor')
      .then(({ data }) => {
        if (ativo) setResumoDeMetas((data ?? []) as ResumoMetasSetor[])
      })
    return () => {
      ativo = false
    }
  }, [])

  useEffect(() => {
    if (squad.bandeira_path == null) return
    let ativo = true
    // URL assinada, curta: a bandeira mora num bucket privado.
    apiFetch<{ url: string }>(`/api/cultura/squads/${squad.id}/bandeira`)
      .then((r) => {
        if (ativo) setBandeiraUrl(r.url)
      })
      .catch(() => undefined)
    return () => {
      ativo = false
    }
  }, [squad.id, squad.bandeira_path])

  const historicoOrdenado = historicoDeAvaliacoes(avaliacoes)
  const mediaAtual = mediaDaAvaliacao(historicoOrdenado[0]?.notas)
  // A cor da squad, com queda para o navy da marca quando o RH não escolheu uma.
  const cor = /^#[0-9a-f]{6}$/i.test(squad.cor ?? '') ? (squad.cor as string) : '#26356E'
  const valores = itensDeLinha(squad.valores)
  // A função devolve uma linha por setor; este modal é de UMA squad.
  const metasDoSetor = resumoDoSetor(resumoDeMetas, squad.setor)
  const postura = itensDeLinha(squad.postura)
  const historico = historicoOrdenado

  return (
    <Modal
      open
      title={squad.nome || `${squad.setor} · squad a definir`}
      subtitle={`${squad.setor} · ${membros.length} ${membros.length === 1 ? 'integrante' : 'integrantes'}`}
      onClose={onFechar}
    >
      <div className="sqv">
        {/*
          A bandeira sangra de ponta a ponta (margem negativa contra o padding
          do `.modal-body`) e é o primeiro que se vê. Sem bandeira, o degradê da
          COR da squad ocupa o lugar — o cartão já faz isso, e um retângulo
          cinza no lugar de uma foto parece defeito.
        */}
        <div
          className={`sqv-hero${bandeiraUrl == null ? ' sem-foto' : ''}`}
          style={
            bandeiraUrl != null
              ? { backgroundImage: `url("${bandeiraUrl}")` }
              : { background: `linear-gradient(135deg, ${cor}, ${escurecer(cor)})` }
          }
        >
          <div className="sqv-hero-fade" />
          <div className="sqv-hero-txt">
            {squad.slogan && <p className="sqv-hero-slogan">“{squad.slogan}”</p>}
          </div>
          {mediaAtual != null && (
            <div className="sqv-hero-media" title="Média da avaliação mais recente">
              <span>Média</span>
              <b>{mediaAtual.toFixed(1)}</b>
            </div>
          )}
        </div>

        {/*
          O RETRATO DO MÊS vem antes da identidade: a missão não muda, o
          desempenho do mês é o que há de novo a cada vez que alguém abre esta
          janela. Sem mês fechado, sem linha para o setor ou com poucas metas, a
          0106 não devolve linha e aqui não sobra espaço reservado nenhum.
        */}
        {metasDoSetor != null && <RoscaDeMetas resumo={metasDoSetor} />}

        {squad.missao && (
          <section className="sqv-sec sqv-missao" style={{ borderLeftColor: cor }}>
            <h5>Missão</h5>
            <p>{squad.missao}</p>
          </section>
        )}

        {(valores.length > 0 || postura.length > 0) && (
          <div className="sqv-duas">
            {valores.length > 0 && (
              <section className="sqv-sec">
                <h5>Valores</h5>
                <div className="sqv-chips">
                  {valores.map((v) => (
                    <span key={v} className="sqv-chip" style={{ borderColor: `${cor}55` }}>
                      {v}
                    </span>
                  ))}
                </div>
              </section>
            )}
            {postura.length > 0 && (
              <section className="sqv-sec">
                <h5>Postura</h5>
                <div className="sqv-chips">
                  {postura.map((v) => (
                    <span key={v} className="sqv-chip" style={{ borderColor: `${cor}55` }}>
                      {v}
                    </span>
                  ))}
                </div>
              </section>
            )}
          </div>
        )}

        {(squad.dna || squad.grito) && (
          <div className="sqv-duas">
            {squad.dna && (
              <section className="sqv-destaque" style={{ background: `${cor}12` }}>
                <h5>DNA da squad</h5>
                <p className="sqv-dna">“{squad.dna}”</p>
              </section>
            )}
            {squad.grito && (
              <section className="sqv-destaque" style={{ background: `${cor}12` }}>
                <h5>Grito de guerra</h5>
                <p className="sqv-grito" style={{ color: cor }}>
                  {squad.grito}
                </p>
              </section>
            )}
          </div>
        )}

        <section className="sqv-sec">
          <h5>Organização</h5>
          <div className="sqv-meta">
            <div>
              <span>Líder</span>
              <b>{squad.lider || '—'}</b>
            </div>
            {squad.vice && (
              <div>
                <span>Vice-líder</span>
                <b>{squad.vice}</b>
              </div>
            )}
          </div>
          {membros.length > 0 && (
            <div className="sqv-chips" style={{ marginTop: 8 }}>
              {membros.map((m) => (
                <span key={m.id} className="sqv-chip">
                  {m.nome}
                </span>
              ))}
            </div>
          )}
        </section>

        <section className="sqv-sec">
          <h5>Avaliações mensais</h5>
          {avaliacoes == null && (
            <EsqueletoDePilha quantidade={2} altura={64} rotulo="Carregando as avaliações…" />
          )}
          {avaliacoes != null && historico.length === 0 && (
            <p className="sqv-vazio">Nenhuma avaliação mensal registrada ainda.</p>
          )}
          {historico.map((a) => (
            <AvaliacaoDoMes key={a.id} avaliacao={a} />
          ))}
        </section>
      </div>
    </Modal>
  )
}

/** Um tom mais escuro da mesma cor, para o degradê de quem não tem bandeira. */
function escurecer(hex: string): string {
  const n = Number.parseInt(hex.slice(1), 16)
  const f = (deslocamento: number) =>
    Math.max(0, Math.round(((n >> deslocamento) & 255) * 0.72))
      .toString(16)
      .padStart(2, '0')
  return `#${f(16)}${f(8)}${f(0)}`
}

/** Um mês do histórico: as notas em barras, a média e os três textos. */
function AvaliacaoDoMes({ avaliacao }: { avaliacao: AvaliacaoSquad }) {
  const media = mediaDaAvaliacao(avaliacao.notas)
  return (
    <div className="sqv-hist">
      <div className="sqv-hist-h">
        <b>{rotuloDaCompetencia(avaliacao.competencia)}</b>
        <span className="sqv-media">{media?.toFixed(1) ?? '—'}</span>
      </div>
      <div className="sqv-bars">
        {INDICADORES_SQUAD.map((rotulo, i) => {
          const nota = avaliacao.notas[i] ?? 0
          return (
            <div key={rotulo} className="sqv-bar">
              <span className="sqv-bar-l">{rotulo}</span>
              <div className="sqv-bar-t">
                {/* As notas vão de 0 a 10 — a largura é a própria nota em %. */}
                <i style={{ width: `${nota * 10}%` }} />
              </div>
              <b className="sqv-bar-v">{nota}</b>
            </div>
          )
        })}
      </div>
      {avaliacao.destaque && (
        <p className="sqv-texto">
          <b>Destaque:</b> {avaliacao.destaque}
        </p>
      )}
      {avaliacao.conquistas && (
        <p className="sqv-texto sqv-texto-sec">
          <b>Conquistas:</b> {avaliacao.conquistas}
        </p>
      )}
      {avaliacao.dificuldades && (
        <p className="sqv-texto sqv-texto-sec">
          <b>Dificuldades:</b> {avaliacao.dificuldades}
        </p>
      )}
    </div>
  )
}
