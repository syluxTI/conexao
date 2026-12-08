import { useEffect, useState } from 'react'
import { Cake, PartyPopper } from 'lucide-react'
import { Block } from '../../shared/components'
import { apiFetch } from '../../shared/services/api'
import { supabase } from '../../shared/services/supabaseClient'
import { iniciais, muralVazio, organizarMural } from './mural'
import type { LinhaDoMural, Mural, PessoaDoMural } from './mural'

/** Cache por id — o mesmo rosto aparece nas duas listas e em cada re-render. */
const cacheFotos = new Map<string, Promise<string | null>>()

/**
 * Foto do mural como URL assinada.
 *
 * Passa pelo BACKEND, e não pelo Storage direto, porque o bucket é privado. A
 * rota `/api/mural/:id/foto` confere se a pessoa está no mural DESTE MÊS antes
 * de assinar — a permissão é do alvo, não de quem pede. Falha vira `null`, que
 * a tela desenha como iniciais: mural sem foto é mural, mural quebrado não.
 */
function carregarFoto(id: string): Promise<string | null> {
  const existente = cacheFotos.get(id)
  if (existente) return existente

  const promessa = apiFetch<{ url: string }>(`/api/mural/${id}/foto`)
    .then((r) => r.url)
    .catch(() => null)
  cacheFotos.set(id, promessa)
  return promessa
}

function Rosto({ pessoa }: { pessoa: PessoaDoMural }) {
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

  // `alt=""` e `aria-hidden`: o nome vem escrito logo ao lado, e um leitor de
  // tela anunciando "foto de Ana, Ana" lê a mesma pessoa duas vezes.
  return foto != null ? (
    <img
      className="mural-foto"
      src={foto}
      alt=""
      aria-hidden
      width={34}
      height={34}
      loading="lazy"
      decoding="async"
    />
  ) : (
    <span className="mural-foto mural-iniciais" aria-hidden>
      {iniciais(pessoa.nome)}
    </span>
  )
}

export function Lista({ pessoas }: { pessoas: PessoaDoMural[] }) {
  return (
    <ul className="mural-lista">
      {pessoas.map((p) => (
        <li key={p.id} className="mural-i">
          <Rosto pessoa={p} />
          <div className="mural-txt">
            <b>{p.nome}</b>
            {p.cargo != null && <span className="mural-cargo">{p.cargo}</span>}
          </div>
          <span className="mural-dia">dia {p.dia}</span>
        </li>
      ))}
    </ul>
  )
}

/**
 * Mural do mês na tela de Início: aniversariantes e quem chegou (§2.1 e §2.2).
 *
 * Não há botão de atualizar nem cadastro mensal: a lista é derivada das datas
 * que já estão na ficha e no perfil, e no dia 1º ela vira sozinha porque a
 * pergunta feita ao banco muda. É o §17 (virada de mês) resolvido por consulta.
 *
 * O bloco SOME quando não há ninguém, em vez de mostrar "nenhum aniversariante
 * este mês": num mês vazio o espaço em branco é mais honesto que um cartão que
 * existe só para dizer que está vazio.
 */
export function DashMural() {
  const [mural, setMural] = useState<Mural | null>(null)

  useEffect(() => {
    let vivo = true
    supabase.rpc('mural_do_mes').then(({ data }) => {
      if (vivo) setMural(organizarMural((data ?? []) as LinhaDoMural[]))
    })
    return () => {
      vivo = false
    }
  }, [])

  if (mural == null || muralVazio(mural)) return null

  return (
    <div className="dash-cols mural-cols">
      {mural.aniversariantes.length > 0 && (
        <Block
          number={<Cake size={15} />}
          title="Aniversariantes do mês"
          subtitle="Quem faz aniversário neste mês"
        >
          <Lista pessoas={mural.aniversariantes} />
        </Block>
      )}
      

      {mural.boasVindas.length > 0 && (
        <Block
          number={<PartyPopper size={15} />}
          title="Boas-vindas"
          subtitle="Quem chegou à BRL neste mês"
        >
          <Lista pessoas={mural.boasVindas} />
        </Block>
      )}
    </div>
  )
}
