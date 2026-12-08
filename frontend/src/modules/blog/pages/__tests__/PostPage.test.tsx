import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

/**
 * A PÁGINA DE UM POST — o destino do botão "compartilhar".
 *
 * Este arquivo nasceu de dois bugs que chegaram ao usuário, e os dois pela
 * mesma causa: eu escrevi a página SEM teste e deixei atalhos que pareciam
 * inofensivos no diff.
 *
 *   1. `onReagir` era um PLACEHOLDER — clicar num emoji avisava "abra o Blog RH
 *      para reagir", o que não faz sentido nenhum para quem já está logado e
 *      olhando o post.
 *   2. A conversa nascia ABERTA e VAZIA: `abertoInicial` marcava o estado como
 *      aberto e ninguém chamava o carregamento. A seção ficava eternamente sem
 *      comentário, sem erro e sem indício.
 *
 * Nenhum dos dois é sutil — os dois são "não implementei e segui". O que
 * faltava era um teste que ABRISSE a página e usasse.
 */

const { apiFetch, dados, consultas } = vi.hoisted(() => ({
  apiFetch: vi.fn(),
  consultas: [] as string[],
  dados: {
    blog_posts: [] as Record<string, unknown>[],
    blog_reacoes: [] as Record<string, unknown>[],
    blog_comentarios: [] as Record<string, unknown>[],
    blog_comentario_reacoes: [] as Record<string, unknown>[],
  },
}))

function consulta(tabela: string) {
  consultas.push(tabela)
  const filtros: [string, unknown][] = []
  let unico = false
  const passo: Record<string, unknown> = {
    select: () => passo,
    eq: (coluna: string, valor: unknown) => {
      filtros.push([coluna, valor])
      return passo
    },
    order: () => passo,
    maybeSingle: () => {
      unico = true
      return passo
    },
    then: (ok: (r: { data: unknown; error: null }) => unknown) => {
      const linhas = (dados as unknown as Record<string, Record<string, unknown>[]>)[tabela] ?? []
      const filtradas = linhas.filter((l) => filtros.every(([c, v]) => l[c] === v))
      return Promise.resolve({ data: unico ? (filtradas[0] ?? null) : filtradas, error: null }).then(ok)
    },
  }
  return passo
}

vi.mock('../../../../shared/services/supabaseClient', () => ({
  supabase: { from: (t: string) => consulta(t) },
}))

vi.mock('../../../../shared/services/api', () => ({ apiFetch }))

vi.mock('../../../auth/useAuth', () => ({
  useAuth: () => ({ role: 'colaborador', profile: { id: 'u-eu', nome: 'Ana Souza' } }),
}))

const { default: PostPage } = await import('../PostPage')

const ID = '11111111-2222-3333-4444-555555555555'

const POST = {
  id: ID,
  titulo: 'Encontro de agosto',
  texto: 'O time fechou o ciclo.',
  conteudo: null,
  autor: 'Ana do RH',
  imagem_path: null,
  imagem_nome: null,
  capa_tipo: null,
  capa_video_provedor: null,
  capa_video_id: null,
  created_at: '2026-08-10T12:00:00.000Z',
  updated_at: null,
  comentarios_abertos: true,
}

/** Monta a rota de verdade — é ela que injeta o `:id` que a página lê. */
function abrir(id: string) {
  return render(
    <MemoryRouter initialEntries={[`/blog/${id}`]}>
      <Routes>
        <Route path="/blog/:id" element={<PostPage />} />
      </Routes>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  apiFetch.mockReset()
  apiFetch.mockResolvedValue({ reacted: true })
  consultas.length = 0
  dados.blog_posts = [POST]
  dados.blog_reacoes = []
  dados.blog_comentarios = []
  dados.blog_comentario_reacoes = []
})

describe('o post no endereço dele', () => {
  it('desenha o post pedido', async () => {
    abrir(ID)
    expect(await screen.findByText('Encontro de agosto')).toBeInTheDocument()
    expect(screen.getByText('O time fechou o ciclo.')).toBeInTheDocument()
  })

  it('oferece o caminho de volta ao feed', async () => {
    abrir(ID)
    await screen.findByText('Encontro de agosto')
    expect(screen.getByRole('link', { name: /Voltar ao Blog RH/ })).toHaveAttribute('href', '/blog')
  })

  it('post inexistente avisa, em vez de mandar para o feed em silêncio', async () => {
    // Cair no feed calado faz um link de post excluído parecer app quebrado, e
    // quem recebeu o link fica sem saber o que houve.
    dados.blog_posts = []
    abrir(ID)
    expect(await screen.findByText(/Postagem não encontrada/)).toBeInTheDocument()
  })

  it('id malformado não vira erro de banco na tela', async () => {
    // Sem a guarda de uuid o Postgres devolve 22P02 e a pessoa lê um erro em
    // inglês. A guarda faz cair na mesma tela amigável.
    abrir('nao-e-uuid')
    expect(await screen.findByText(/Postagem não encontrada/)).toBeInTheDocument()
    expect(consultas).not.toContain('blog_posts')
  })
})

describe('reagir na página do post', () => {
  it('reage DE VERDADE, sem mandar a pessoa para outro lugar', async () => {
    /*
     * O bug relatado: `onReagir` era um placeholder que avisava "abra o Blog RH
     * para reagir a esta postagem" — para alguém que está logado, olhando o
     * post, e clicou no emoji.
     */
    abrir(ID)
    await screen.findByText('Encontro de agosto')
    fireEvent.click(screen.getByRole('button', { name: /Curti/ }))

    await waitFor(() =>
      expect(apiFetch).toHaveBeenCalledWith(`/api/blog/posts/${ID}/reacoes`, expect.anything()),
    )
    expect(screen.queryByText(/Abra o Blog RH/)).not.toBeInTheDocument()
  })

  it('a contagem aparece depois de reagir', async () => {
    abrir(ID)
    await screen.findByText('Encontro de agosto')
    dados.blog_reacoes = [
      { post_id: ID, user_id: 'u-eu', user_nome: 'Ana Souza', emoji: '👍' },
    ]
    fireEvent.click(screen.getByRole('button', { name: /Curti/ }))

    await waitFor(() =>
      expect(screen.getByRole('button', { name: /Curti/ })).toHaveTextContent('1'),
    )
  })
})

describe('a conversa na página do post', () => {
  it('nasce aberta E CARREGADA — não vazia para sempre', async () => {
    /*
     * O segundo bug: `abertoInicial` marcava o estado como aberto e ninguém
     * chamava o carregamento. A seção ficava eternamente sem comentário, sem
     * erro e sem indício de que algo faltava.
     */
    dados.blog_comentarios = [
      {
        id: 'c1',
        post_id: ID,
        user_id: 'u-outro',
        user_nome: 'Bia Lima',
        texto: 'Que encontro bom.',
        created_at: '2026-08-11T10:00:00.000Z',
        updated_at: null,
      },
    ]
    abrir(ID)
    expect(await screen.findByText('Que encontro bom.')).toBeInTheDocument()
    expect(screen.getByLabelText('Escreva um comentário')).toBeInTheDocument()
  })

  it('mostra a contagem certa sem depender da RPC do feed', async () => {
    // Esta página não chama a RPC de contagens — ela carrega a conversa inteira
    // de uma vez, então o número tem de sair da lista.
    dados.blog_comentarios = [
      { id: 'c1', post_id: ID, user_id: 'x', user_nome: 'X', texto: 'a', created_at: '2026-08-11T10:00:00Z', updated_at: null },
      { id: 'c2', post_id: ID, user_id: 'y', user_nome: 'Y', texto: 'b', created_at: '2026-08-11T11:00:00Z', updated_at: null },
    ]
    abrir(ID)
    expect(await screen.findByRole('button', { name: /2 comentários/ })).toBeInTheDocument()
  })
})
