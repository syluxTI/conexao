import { useCallback, useEffect, useRef, useState } from 'react'
import gsap from 'gsap'
import { ChevronDown, ChevronUp, Trophy } from 'lucide-react'
import { apiFetch } from '../../shared/services/api'
import { supabase } from '../../shared/services/supabaseClient'
import { iniciais } from './mural'
import { METAL, ordemDoPodio, organizarRanking, rotuloDeVotos } from './ranking'
import type { LinhaDoRanking, PerguntaDoRanking, VotadoNoPodio } from './ranking'

const cacheFotos = new Map<string, Promise<string | null>>()

function carregarFoto(id: string): Promise<string | null> {
  const existente = cacheFotos.get(id)
  if (existente) return existente
  const promessa = apiFetch<{ url: string }>(`/api/pesquisas/ranking/${id}/foto`)
    .then((r) => r.url)
    .catch(() => null)
  cacheFotos.set(id, promessa)
  return promessa
}

function semMovimento(): boolean {
  return (
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  )
}

function Rosto({ pessoa }: { pessoa: VotadoNoPodio }) {
  const [foto, setFoto] = useState<string | null>(null)

  useEffect(() => {
    if (!pessoa.temFoto) return
    let vivo = true
    void carregarFoto(pessoa.id).then((url) => {
      if (vivo) setFoto(url)
    })
    return () => {
      vivo = false
    }
  }, [pessoa.id, pessoa.temFoto])

  return foto != null ? (
    <img src={foto} alt="" aria-hidden width={96} height={96} loading="lazy" decoding="async" />
  ) : (
    <span className="rk-iniciais" aria-hidden>
      {iniciais(pessoa.nome)}
    </span>
  )
}

function Lugar({ pessoa }: { pessoa: VotadoNoPodio }) {
  return (
    <li className={`rk-lugar rk-${METAL[pessoa.lugar]}`} data-lugar={pessoa.lugar}>
      <div className="rk-flutua">
        <span className="rk-halo" aria-hidden />
        <span className="rk-rosto">
          <Rosto pessoa={pessoa} />
        </span>
        <span className="rk-medalha" aria-hidden>
          {pessoa.lugar}
        </span>
        <div className="rk-balao" role="tooltip">
          <b>{pessoa.nome}</b>
          <span>{rotuloDeVotos(pessoa.votos)}</span>
        </div>
      </div>
      <b className="rk-nome">{pessoa.nome}</b>
      <span className="rk-votos">{rotuloDeVotos(pessoa.votos)}</span>
    </li>
  )
}

export function DashRanking() {
  const [perguntas, setPerguntas] = useState<PerguntaDoRanking[] | null>(null)
  const [atual, setAtual] = useState(0)
  const palco = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let vivo = true
    supabase.rpc('ranking_de_colaboradores').then(({ data }) => {
      if (vivo) setPerguntas(organizarRanking((data ?? []) as LinhaDoRanking[]))
    })
    return () => {
      vivo = false
    }
  }, [])

  const pergunta = perguntas?.[atual] ?? null

  useEffect(() => {
    if (pergunta == null || palco.current == null) return
    if (semMovimento()) return

    const ctx = gsap.context(() => {
      gsap.fromTo(
        '.rk-titulo-txt',
        { opacity: 0, y: 14, filter: 'blur(6px)' },
        { opacity: 1, y: 0, filter: 'blur(0px)', duration: 0.55, ease: 'power3.out' },
      )
      gsap.fromTo(
        '.rk-lugar',
        { opacity: 0, y: 26, scale: 0.9 },
        {
          opacity: 1,
          y: 0,
          scale: 1,
          duration: 0.6,
          ease: 'back.out(1.5)',
          stagger: { each: 0.09, from: 'center' },
        },
      )
      gsap.to('.rk-flutua', {
        y: -7,
        duration: 2.6,
        ease: 'sine.inOut',
        repeat: -1,
        yoyo: true,
        stagger: { each: 0.35, from: 'center' },
      })
      gsap.to('.rk-halo', {
        opacity: 0.85,
        scale: 1.08,
        duration: 3.2,
        ease: 'sine.inOut',
        repeat: -1,
        yoyo: true,
        stagger: 0.5,
      })
    }, palco)

    return () => ctx.revert()
  }, [pergunta])

  const trocar = useCallback(
    (passo: number) => {
      if (perguntas == null || perguntas.length < 2) return
      const proxima = (atual + passo + perguntas.length) % perguntas.length
      if (palco.current == null || semMovimento()) {
        setAtual(proxima)
        return
      }
      gsap.to(palco.current.querySelectorAll('.rk-lugar, .rk-titulo-txt'), {
        opacity: 0,
        y: passo > 0 ? -18 : 18,
        duration: 0.26,
        ease: 'power2.in',
        stagger: 0.04,
        onComplete: () => setAtual(proxima),
      })
    },
    [atual, perguntas],
  )

  if (perguntas == null || perguntas.length === 0 || pergunta == null) return null

  return (
    <section className="rk" aria-labelledby="rk-titulo">
      <div className="rk-palco" ref={palco}>
        <header className="rk-titulo">
          <span className="rk-eyebrow">
            <Trophy size={13} aria-hidden /> {pergunta.pesquisa}
          </span>
          <h2 id="rk-titulo" className="rk-titulo-txt">
            {pergunta.texto}
          </h2>
          <span className="rk-total">{rotuloDeVotos(pergunta.totalDeVotos)} no total</span>
        </header>

        <ul className="rk-podio">
          {ordemDoPodio(pergunta.podio).map((p) => (
            <Lugar key={`${pergunta.perguntaId}-${p.id}`} pessoa={p} />
          ))}
        </ul>
      </div>

      {perguntas.length > 1 && (
        <div className="rk-troca" role="group" aria-label="Trocar a pergunta do ranking">
          <button type="button" aria-label="Pergunta anterior" onClick={() => trocar(-1)}>
            <ChevronUp size={16} />
          </button>
          <span className="rk-pontos" aria-hidden>
            {perguntas.map((p, i) => (
              <i key={p.perguntaId} className={i === atual ? 'ativo' : undefined} />
            ))}
          </span>
          <button type="button" aria-label="Próxima pergunta" onClick={() => trocar(1)}>
            <ChevronDown size={16} />
          </button>
        </div>
      )}
    </section>
  )
}
