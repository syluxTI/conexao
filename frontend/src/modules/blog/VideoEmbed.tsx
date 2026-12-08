import type { ProvedorDeVideo } from './conteudo'

/**
 * Um vídeo incorporado — no corpo do post ou como capa.
 *
 * ─── O ENDEREÇO NASCE AQUI, DE TEMPLATE ────────────────────────────────────
 *
 * O banco guarda PROVEDOR + ID, nunca a URL. É a razão de este componente
 * existir separado: enquanto a montagem do `src` estiver num só lugar e for
 * feita a partir de um id validado (`[A-Za-z0-9_-]`), não existe onde um
 * `javascript:` ou um host de terceiro morar. Guardar a URL e devolvê-la ao
 * `<iframe>` seria dar ao banco o poder de escolher que página abre dentro do
 * portal.
 *
 * `youtube-nocookie` reduz o rastreio de terceiro dentro de uma ferramenta
 * interna — não elimina, e se um dia entrar CSP, `frame-src` vai precisar
 * liberar os dois hosts abaixo.
 */
const EMBED: Record<ProvedorDeVideo, (id: string) => string> = {
  youtube: (id) => `https://www.youtube-nocookie.com/embed/${id}`,
  vimeo: (id) => `https://player.vimeo.com/video/${id}`,
}

export function VideoEmbed({
  provedor,
  videoId,
  titulo = 'Vídeo da postagem',
}: {
  provedor: string | null
  videoId: string | null
  titulo?: string
}) {
  if (provedor == null || videoId == null) return null
  const montar = EMBED[provedor as ProvedorDeVideo]
  if (montar == null) return null

  return (
    <div className="bg-video">
      <iframe
        src={montar(videoId)}
        title={titulo}
        loading="lazy"
        allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
        referrerPolicy="strict-origin-when-cross-origin"
        allowFullScreen
      />
    </div>
  )
}
