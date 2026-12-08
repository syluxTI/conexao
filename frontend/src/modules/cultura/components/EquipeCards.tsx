import { useEffect, useState } from 'react'
import { EsqueletoDeCards } from '../../../shared/components'
import { nomeCurto } from '../../../shared/lib/nomes'
import { apiFetch } from '../../../shared/services/api'
import { iniciaisDoNome, type MembroEquipe } from '../lib'

/**
 * O rosto do card: a foto quando existe, as iniciais quando não.
 *
 * A URL assinada VENCE (poucos minutos). Uma aba deixada aberta e revisitada
 * depois disso carregaria o ícone de imagem quebrada em cima do nome do colega
 * — daí o `onError` cair de volta nas iniciais, que é o mesmo desenho de quem
 * nunca teve foto.
 *
 * `alt=""` e `aria-hidden`, como no mural do Início: o nome está escrito ao
 * lado, e um leitor de tela anunciando "foto de Ana, Ana" lê duas vezes a mesma
 * pessoa.
 */
function Rosto({ membro }: { membro: MembroEquipe }) {
  const [falhou, setFalhou] = useState(false)

  // A lista é remontada a cada troca de setor, e com ela vêm URLs novas: sem
  // este reset, um card que falhou uma vez ficaria nas iniciais para sempre.
  useEffect(() => {
    setFalhou(false)
  }, [membro.fotoUrl])

  if (membro.fotoUrl == null || falhou) {
    return (
      <span className="onb-time-foto onb-time-iniciais" aria-hidden>
        {iniciaisDoNome(membro.nome)}
      </span>
    )
  }
  return (
    <img
      className="onb-time-foto"
      src={membro.fotoUrl}
      alt=""
      aria-hidden
      loading="lazy"
      onError={() => setFalhou(true)}
    />
  )
}

/**
 * Cards da equipe da seção 'time' da trilha de onboarding — GET
 * /api/cultura/equipe?setor=…
 *
 * Fica em `components/` e não dentro da página porque é o que dá para montar em
 * teste sem arrastar a `CulturaPage` inteira (mesmo motivo do `ModalVerSquad`).
 *
 * A FOTO VEM JUNTO DA LISTA, já assinada pelo backend: uma requisição para a
 * equipe toda, e não uma por pessoa. Quem organiza a permissão é o service
 * (`fotosDaEquipe`) — o bucket é privado e a régua é o alvo, não quem pede.
 */
export function EquipeCards({ setor }: { setor: string | null }) {
  const [equipe, setEquipe] = useState<MembroEquipe[] | null>(null)
  const [erro, setErro] = useState('')

  useEffect(() => {
    let ativo = true
    setEquipe(null)
    setErro('')
    apiFetch<{ equipe: MembroEquipe[] }>(
      `/api/cultura/equipe?setor=${encodeURIComponent(setor ?? '')}`,
    )
      .then(({ equipe }) => {
        if (ativo) setEquipe(equipe)
      })
      .catch((e: unknown) => {
        if (ativo) setErro(e instanceof Error ? e.message : 'Não foi possível carregar a equipe.')
      })
    return () => {
      ativo = false
    }
  }, [setor])

  if (erro) return <p className="login-err">{erro}</p>
  if (equipe == null) {
    return <EsqueletoDeCards quantidade={4} altura={92} minimo={210} rotulo="Carregando a equipe…" />
  }
  if (equipe.length === 0) {
    return (
      <p className="cult-empty">
        {setor
          ? `Nenhuma pessoa do setor “${setor}” encontrada no Cadastro.`
          : 'Nenhuma pessoa encontrada no Cadastro.'}
      </p>
    )
  }
  return (
    <div className="onb-time">
      {equipe.map((m, i) => (
        <div key={i} className="onb-time-card">
          <Rosto membro={m} />
          <div className="onb-time-info">
            <b>{nomeCurto(m.nome) || 'Sem nome'}</b>
            {(m.cargo || m.setor) && <span>{[m.cargo, m.setor].filter(Boolean).join(' · ')}</span>}
          </div>
        </div>
      ))}
    </div>
  )
}
