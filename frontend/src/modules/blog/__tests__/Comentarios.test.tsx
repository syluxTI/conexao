import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'

/**
 * A CONVERSA EMBAIXO DO POST.
 *
 * Ao contrário do editor rico, aqui NADA precisa de dublê: o campo é um
 * `<textarea>`, as reações são `<button>` e expandir é um `<button>`. O
 * ProseMirror e o `getClientRects()` não entram na história, então o teste
 * exercita a coisa de verdade — e os dois únicos mocks são os limites que o
 * módulo já mocka em todo lugar: o cliente do Supabase e o `apiFetch`.
 *
 * O que estes testes seguram, em ordem de importância:
 *
 * 1. A seção NASCE FECHADA e não busca nada antes do clique. É o pedido, e é
 *    também o que impede o feed de baixar a conversa de vinte posts.
 * 2. Reabrir NÃO busca de novo — a decisão de cache, que é invisível na tela e
 *    silenciosa quando quebra.
 * 3. Quem vê "apagar" em quê. A régua real é do servidor; aqui prova-se que a
 *    tela não oferece o botão que ele recusaria.
 */

const { apiFetch, dados, consultas } = vi.hoisted(() => ({
  apiFetch: vi.fn(),
  consultas: [] as string[],
  dados: {
    blog_comentarios: [] as Record<string, unknown>[],
    blog_comentario_reacoes: [] as Record<string, unknown>[],
  },
}))

/** Encadeamento do supabase-js que honra `.eq` e registra o que foi consultado. */
function consulta(tabela: string) {
  consultas.push(tabela)
  const filtros: [string, unknown][] = []
  const passo: Record<string, unknown> = {
    select: () => passo,
    eq: (coluna: string, valor: unknown) => {
      filtros.push([coluna, valor])
      return passo
    },
    order: () => passo,
    then: (ok: (r: { data: unknown; error: null }) => unknown) => {
      const linhas = (dados as unknown as Record<string, Record<string, unknown>[]>)[tabela] ?? []
      const filtradas = linhas.filter((l) => filtros.every(([c, v]) => l[c] === v))
      return Promise.resolve({ data: filtradas, error: null }).then(ok)
    },
  }
  return passo
}

vi.mock('../../../shared/services/supabaseClient', () => ({
  supabase: { from: (t: string) => consulta(t) },
}))

vi.mock('../../../shared/services/api', () => ({ apiFetch }))

const { Comentarios } = await import('../Comentarios')

const EU = 'u-eu'
const OUTRO = 'u-outro'

function comentario(id: string, userId: string, texto: string, extra: Record<string, unknown> = {}) {
  return {
    id,
    post_id: 'p1',
    user_id: userId,
    user_nome: userId === EU ? 'Ana Souza' : 'Bia Lima',
    texto,
    created_at: '2026-08-19T14:30:00.000Z',
    updated_at: null,
    ...extra,
  }
}

function desenhar(props: Record<string, unknown> = {}) {
  return render(
    <Comentarios
      postId="p1"
      contagemInicial={0}
      meuId={EU}
      papel="colaborador"
      aberto
      aoAvisar={vi.fn()}
      {...props}
    />,
  )
}

beforeEach(() => {
  apiFetch.mockReset()
  consultas.length = 0
  dados.blog_comentarios = [comentario('c1', OUTRO, 'Primeiro comentário.')]
  dados.blog_comentario_reacoes = []
})

describe('abrir e fechar', () => {
  it('nasce fechada e não busca nada', async () => {
    desenhar({ contagemInicial: 3 })
    expect(screen.queryByText('Primeiro comentário.')).not.toBeInTheDocument()
    // O ponto: com a seção fechada, o feed não paga por conversa nenhuma.
    expect(consultas).toHaveLength(0)
  })

  it('mostra a contagem sem abrir a lista', () => {
    desenhar({ contagemInicial: 3 })
    expect(screen.getByRole('button', { name: /3 comentários/ })).toBeInTheDocument()
  })

  it('um clique abre a lista E o campo de escrever, juntos', async () => {
    // É o pedido: clicar no ícone expande os comentários abrindo o campo.
    desenhar()
    fireEvent.click(screen.getByRole('button', { name: /Comentar/ }))
    expect(await screen.findByText('Primeiro comentário.')).toBeInTheDocument()
    expect(screen.getByLabelText('Escreva um comentário')).toBeInTheDocument()
  })

  it('busca comentários e reações do post, escopados, numa abertura só', async () => {
    desenhar()
    fireEvent.click(screen.getByRole('button', { name: /Comentar/ }))
    await screen.findByText('Primeiro comentário.')
    expect(consultas).toEqual(['blog_comentarios', 'blog_comentario_reacoes'])
  })

  it('fechar e reabrir NÃO busca de novo', async () => {
    // A decisão de cache. Sem este teste ela é invisível: quebrar só produz
    // requisições a mais, que ninguém nota até a conta chegar.
    desenhar()
    const botao = screen.getByRole('button', { name: /Comentar/ })
    fireEvent.click(botao)
    await screen.findByText('Primeiro comentário.')
    const depoisDaPrimeira = consultas.length

    fireEvent.click(botao)
    fireEvent.click(botao)
    await screen.findByText('Primeiro comentário.')
    expect(consultas).toHaveLength(depoisDaPrimeira)
  })

  it('a lista passa a valer mais que a contagem depois de carregada', async () => {
    // A RPC é uma foto do momento em que a página abriu; a lista é a verdade.
    dados.blog_comentarios = [comentario('c1', OUTRO, 'a'), comentario('c2', EU, 'b')]
    desenhar({ contagemInicial: 9 })
    fireEvent.click(screen.getByRole('button', { name: /9 comentários/ }))
    expect(await screen.findByRole('button', { name: /2 comentários/ })).toBeInTheDocument()
  })
})

describe('escrever', () => {
  async function abrir() {
    desenhar()
    fireEvent.click(screen.getByRole('button', { name: /Comentar/ }))
    return screen.findByLabelText('Escreva um comentário')
  }

  it('não envia comentário vazio nem só com espaço', async () => {
    const campo = await abrir()
    fireEvent.change(campo, { target: { value: '   ' } })
    // O botão nem fica disponível — não há o que enviar.
    expect(screen.getByRole('button', { name: 'Comentar' })).toBeDisabled()
    expect(apiFetch).not.toHaveBeenCalled()
  })

  it('envia o texto aparado para a rota do post', async () => {
    apiFetch.mockResolvedValue({ comentario: comentario('c9', EU, 'Novo comentário.') })
    const campo = await abrir()
    fireEvent.change(campo, { target: { value: '  Novo comentário.  ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Comentar' }))

    await waitFor(() => expect(apiFetch).toHaveBeenCalled())
    const [rota, opcoes] = apiFetch.mock.calls[0]
    expect(rota).toBe('/api/blog/posts/p1/comentarios')
    expect(JSON.parse((opcoes as { body: string }).body)).toEqual({ texto: 'Novo comentário.' })
  })

  it('o comentário enviado aparece SEM recarregar a lista inteira', async () => {
    apiFetch.mockResolvedValue({ comentario: comentario('c9', EU, 'Novo comentário.') })
    const campo = await abrir()
    const antes = consultas.length
    fireEvent.change(campo, { target: { value: 'Novo comentário.' } })
    fireEvent.click(screen.getByRole('button', { name: 'Comentar' }))

    expect(await screen.findByText('Novo comentário.')).toBeInTheDocument()
    // A API devolve a linha criada; recarregar a conversa a cada frase custaria
    // uma viagem por comentário e faria a lista piscar.
    expect(consultas).toHaveLength(antes)
  })

  it('erro do servidor vira mensagem E não apaga o que a pessoa escreveu', async () => {
    // Perder três parágrafos porque a rede caiu é o pior desfecho possível.
    apiFetch.mockRejectedValue(new Error('Comentário muito longo.'))
    const campo = await abrir()
    fireEvent.change(campo, { target: { value: 'Texto que não pode sumir' } })
    fireEvent.click(screen.getByRole('button', { name: 'Comentar' }))

    expect(await screen.findByText('Comentário muito longo.')).toBeInTheDocument()
    expect(campo).toHaveValue('Texto que não pode sumir')
  })

  it('post com comentários desligados mostra o aviso e não oferece campo', async () => {
    desenhar({ aberto: false })
    fireEvent.click(screen.getByRole('button', { name: /Comentar/ }))
    expect(await screen.findByText(/Comentários desativados/)).toBeInTheDocument()
    expect(screen.queryByLabelText('Escreva um comentário')).not.toBeInTheDocument()
  })
})

describe('quem apaga e quem edita', () => {
  beforeEach(() => {
    dados.blog_comentarios = [
      comentario('c1', OUTRO, 'Do outro.'),
      comentario('c2', EU, 'Meu comentário.'),
    ]
  })

  function linhaDe(texto: string) {
    return within(screen.getByText(texto).closest('article') as HTMLElement)
  }

  it('o colaborador só apaga e edita o próprio', async () => {
    desenhar({ papel: 'colaborador' })
    fireEvent.click(screen.getByRole('button', { name: /Comentar/ }))
    await screen.findByText('Meu comentário.')

    expect(linhaDe('Meu comentário.').getByRole('button', { name: /Apagar/ })).toBeInTheDocument()
    expect(linhaDe('Meu comentário.').getByRole('button', { name: /Editar/ })).toBeInTheDocument()
    expect(linhaDe('Do outro.').queryByRole('button', { name: /Apagar/ })).toBeNull()
    expect(linhaDe('Do outro.').queryByRole('button', { name: /Editar/ })).toBeNull()
  })

  it('o RH apaga o de qualquer um, mas NÃO edita o dos outros', async () => {
    // Apagar é moderação; editar seria pôr palavra na boca de alguém.
    desenhar({ papel: 'rh' })
    fireEvent.click(screen.getByRole('button', { name: /Comentar/ }))
    await screen.findByText('Do outro.')

    expect(linhaDe('Do outro.').getByRole('button', { name: /Apagar/ })).toBeInTheDocument()
    expect(linhaDe('Do outro.').queryByRole('button', { name: /Editar/ })).toBeNull()
  })

  it('apagar chama a rota e tira a linha da lista', async () => {
    apiFetch.mockResolvedValue({ ok: true })
    desenhar()
    fireEvent.click(screen.getByRole('button', { name: /Comentar/ }))
    await screen.findByText('Meu comentário.')
    fireEvent.click(linhaDe('Meu comentário.').getByRole('button', { name: /Apagar/ }))

    await waitFor(() =>
      expect(apiFetch).toHaveBeenCalledWith('/api/blog/comentarios/c2', { method: 'DELETE' }),
    )
    await waitFor(() => expect(screen.queryByText('Meu comentário.')).not.toBeInTheDocument())
  })

  it('editar mostra o campo com o texto atual e salva pela rota do comentário', async () => {
    apiFetch.mockResolvedValue({
      comentario: comentario('c2', EU, 'Corrigido.', { updated_at: '2026-08-19T15:00:00.000Z' }),
    })
    desenhar()
    fireEvent.click(screen.getByRole('button', { name: /Comentar/ }))
    await screen.findByText('Meu comentário.')
    fireEvent.click(linhaDe('Meu comentário.').getByRole('button', { name: /Editar/ }))

    const campo = screen.getByLabelText('Editar o comentário')
    expect(campo).toHaveValue('Meu comentário.')
    fireEvent.change(campo, { target: { value: 'Corrigido.' } })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))

    await waitFor(() => expect(apiFetch).toHaveBeenCalledWith('/api/blog/comentarios/c2', expect.anything()))
    expect(await screen.findByText('Corrigido.')).toBeInTheDocument()
  })

  it('marca "editado" só quando houve edição', async () => {
    dados.blog_comentarios = [
      comentario('c1', EU, 'Nunca tocado.'),
      comentario('c2', EU, 'Mexido.', { updated_at: '2026-08-19T15:00:00.000Z' }),
    ]
    desenhar()
    fireEvent.click(screen.getByRole('button', { name: /Comentar/ }))
    await screen.findByText('Mexido.')

    expect(linhaDe('Mexido.').getByText(/editado/)).toBeInTheDocument()
    expect(linhaDe('Nunca tocado.').queryByText(/editado/)).toBeNull()
  })
})

describe('reagir ao comentário', () => {
  it('oferece as MESMAS seis reações do post', async () => {
    // Assertado contra a lista exportada, e não contra emojis escritos à mão:
    // um sétimo emoji futuro não pode divergir em silêncio.
    const { REACOES } = await import('../lib')
    desenhar()
    fireEvent.click(screen.getByRole('button', { name: /Comentar/ }))
    await screen.findByText('Primeiro comentário.')

    const linha = within(screen.getByText('Primeiro comentário.').closest('article') as HTMLElement)
    for (const { label } of REACOES) {
      expect(linha.getByRole('button', { name: new RegExp(label) })).toBeInTheDocument()
    }
  })

  it('reagir chama a rota do comentário com o emoji', async () => {
    apiFetch.mockResolvedValue({ reacted: true })
    desenhar()
    fireEvent.click(screen.getByRole('button', { name: /Comentar/ }))
    await screen.findByText('Primeiro comentário.')

    const linha = within(screen.getByText('Primeiro comentário.').closest('article') as HTMLElement)
    fireEvent.click(linha.getByRole('button', { name: /Curti/ }))

    await waitFor(() => expect(apiFetch).toHaveBeenCalled())
    const [rota, opcoes] = apiFetch.mock.calls[0]
    expect(rota).toBe('/api/blog/comentarios/c1/reacoes')
    expect(JSON.parse((opcoes as { body: string }).body)).toEqual({ emoji: '👍' })
  })

  it('mostra a contagem e marca a reação que é minha', async () => {
    dados.blog_comentario_reacoes = [
      { comentario_id: 'c1', post_id: 'p1', user_id: EU, user_nome: 'Ana', emoji: '👍' },
      { comentario_id: 'c1', post_id: 'p1', user_id: OUTRO, user_nome: 'Bia', emoji: '👍' },
    ]
    desenhar()
    fireEvent.click(screen.getByRole('button', { name: /Comentar/ }))
    await screen.findByText('Primeiro comentário.')

    const linha = within(screen.getByText('Primeiro comentário.').closest('article') as HTMLElement)
    const curti = linha.getByRole('button', { name: /Curti/ })
    expect(curti).toHaveTextContent('2')
    expect(curti.className).toContain('on')
    // O tooltip diz QUEM reagiu — é o mesmo social da barra do post.
    expect(curti.getAttribute('title')).toContain('Bia')
  })
})
