import { useEffect, useState } from 'react'
import { Sparkles } from 'lucide-react'
import { apiFetch } from '../../shared/services/api'
import { supabase } from '../../shared/services/supabaseClient'
import { CATEGORIA_LABEL, competenciaLabel, primeiroDiaDoMes } from '../../modules/destaques/lib'
import { iniciais } from './mural'
import { organizarDestaques } from './destaquesDoMes'
import type { LinhaDoDestaque, PessoaDestacada } from './destaquesDoMes'

const cacheFotos = new Map<string, Promise<string | null>>()

function carregarFoto(id: string): Promise<string | null> {
  const existente = cacheFotos.get(id)
  if (existente) return existente

  const promessa = apiFetch<{ url: string }>(`/api/destaques/${id}/foto`)
    .then((r) => r.url)
    .catch(() => null)
  cacheFotos.set(id, promessa)
  return promessa
}

function Rosto({ pessoa }: { pessoa: PessoaDestacada }) {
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

  return (
    <span className="dq-rosto">
      {foto != null ? (
        <img src={foto} alt="" aria-hidden width={76} height={76} loading="lazy" decoding="async" />
      ) : (
        <span className="dq-iniciais" aria-hidden>
          {iniciais(pessoa.nome)}
        </span>
      )}
    </span>
  )
}

export function DashDestaques() {
  const [pessoas, setPessoas] = useState<PessoaDestacada[] | null>(null)
  const competencia = primeiroDiaDoMes()

  useEffect(() => {
    let vivo = true
    supabase.rpc('destaques_do_mes', { referencia: competencia }).then(({ data }) => {
      if (vivo) setPessoas(organizarDestaques((data ?? []) as LinhaDoDestaque[]))
    })
    return () => {
      vivo = false
    }
  }, [competencia])

  if (pessoas == null || pessoas.length === 0) return null

  return (
    <section className="dq" aria-labelledby="dq-titulo">
      <header className="dq-cab">
        <h2 id="dq-titulo">
          <Sparkles size={15} aria-hidden /> Destaques do mês
        </h2>
        <p>Quem a liderança reconheceu em {competenciaLabel(competencia).toLowerCase()}</p>
      </header>

      <ul className="dq-grade">
        {pessoas.map((p, i) => (
          <li key={`${p.id}-${p.categoria}-${i}`} className={`dq-card dq-${p.categoria}`}>
            <Rosto pessoa={p} />
            <b className="dq-nome">{p.nome}</b>
            {p.cargo != null && p.cargo !== '' && <span className="dq-cargo">{p.cargo}</span>}
            <span className="dq-chip">{CATEGORIA_LABEL[p.categoria]}</span>
            {p.justificativa != null && <p className="dq-just">{p.justificativa}</p>}
          </li>
        ))}
      </ul>
    </section>
  )
}
