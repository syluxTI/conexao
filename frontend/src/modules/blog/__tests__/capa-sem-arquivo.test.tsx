import { describe, expect, it, vi } from 'vitest'
import { render } from '@testing-library/react'

/**
 * O OSSO DA CAPA SÓ EXISTE QUANDO HÁ CAPA PARA ESPERAR.
 *
 * O esqueleto da capa reserva o espaço do `.bg-img` enquanto a URL assinada não
 * volta de `/midias` — sem ele o card cresce de uma vez e empurra para baixo o
 * post que a pessoa está lendo.
 *
 * Só que a condição de "há o que esperar" estava errada: era
 * `imagem_path != null || conteudo != null`, e `conteudo` é o CORPO formatado,
 * que todo post novo tem. Resultado: postagem criada no Blog RH sem mídia
 * nenhuma — nem capa, nem imagem no corpo — ficava com um retângulo cinza de
 * 260px pulsando PARA SEMPRE acima do texto, porque `midias.capa` nunca chega
 * para uma capa que não existe.
 *
 * Quem decide se há capa é o ARQUIVO no bucket (`imagem_path`), e é só isso.
 * As imagens do corpo não entram: elas não têm osso — `ConteudoRender` não
 * desenha nada até a URL chegar.
 */

const { apiFetch } = vi.hoisted(() => ({ apiFetch: vi.fn(() => new Promise(() => {})) }))

// A conversa nasce fechada e não consulta nada antes do clique; o dublê existe
// só para o módulo não tentar criar o cliente de verdade na importação.
vi.mock('../../../shared/services/supabaseClient', () => ({
  supabase: { from: () => ({}) },
}))

vi.mock('../../../shared/services/api', () => ({ apiFetch }))

const { PostCard } = await import('../PostCard')

const BASE = {
  id: 'p1',
  titulo: 'Encontro de agosto',
  autor: 'Ana do RH',
  texto: 'O time fechou o ciclo.',
  conteudo: null,
  imagem_path: null,
  imagem_nome: null,
  capa_tipo: null,
  capa_video_provedor: null,
  capa_video_id: null,
  created_at: '2026-08-19T14:30:00.000Z',
  updated_at: null,
  comentarios_abertos: true,
}

const CORPO = {
  type: 'doc' as const,
  content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Só texto, nenhuma foto.' }] }],
}

function montar(post: Record<string, unknown>) {
  const { container } = render(
    <PostCard
      post={{ ...BASE, ...post } as never}
      resumo={new Map()}
      ehRh
      excluindo={false}
      onReagir={() => {}}
      onExcluir={() => {}}
      onEditar={() => {}}
      comentarios={0}
      meuId="u-eu"
      papel="rh"
      aoAvisar={() => {}}
    />,
  )
  return container
}

describe('o esqueleto da capa no card do post', () => {
  it('não aparece na postagem sem mídia nenhuma, mesmo com corpo formatado', () => {
    const container = montar({ conteudo: CORPO })
    expect(container.querySelector('.skel')).toBeNull()
  })

  it('não aparece no post legado de texto puro', () => {
    const container = montar({})
    expect(container.querySelector('.skel')).toBeNull()
  })

  it('aparece enquanto a URL da capa de IMAGEM não volta', () => {
    const container = montar({
      conteudo: CORPO,
      capa_tipo: 'imagem',
      imagem_path: 'posts/p1/capa.jpg',
    })
    expect(container.querySelector('.skel')).not.toBeNull()
  })

  it('aparece enquanto a URL do vídeo ENVIADO como capa não volta', () => {
    const container = montar({
      capa_tipo: 'video_arquivo',
      imagem_path: 'posts/p1/capa.mp4',
    })
    expect(container.querySelector('.skel')).not.toBeNull()
  })

  it('não aparece na capa de vídeo por LINK — não há arquivo no bucket', () => {
    const container = montar({
      capa_tipo: 'video_link',
      capa_video_provedor: 'youtube',
      capa_video_id: 'abc123',
    })
    expect(container.querySelector('.skel')).toBeNull()
  })
})
