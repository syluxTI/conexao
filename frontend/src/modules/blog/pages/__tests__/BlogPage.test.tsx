import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'

/**
 * O FEED COM DOIS TIPOS DE POST NA MESMA LISTA.
 *
 * A partir da 0066 um post pode ter o corpo em `conteudo` (documento) ou em
 * `texto` (legado). O que estes testes seguram é que **o legado não foi
 * tocado**: ele continua desenhado em `.bg-text`, cujo `white-space: pre-wrap`
 * é o que preserva as quebras de linha de tudo o que o RH já publicou.
 *
 * Converter o texto antigo em documento — na leitura ou numa migration — teria
 * sido mais simples e teria perdido espaçamento que hoje aparece certo. É a
 * mesma disciplina do `cabeNaMascara()` que o CLAUDE.md descreve para dado
 * legado, e é por isso que existe um teste só para o caminho velho.
 *
 * O EDITOR É SUBSTITUÍDO POR UM DUBLÊ. Não é preguiça: o ProseMirror depende de
 * `getClientRects()`, que no jsdom devolve zeros, e dirigir `contenteditable`
 * ali produz teste que passa sem medir nada — o CLAUDE.md avisa exatamente
 * sobre isso. O que se mede aqui é a FIAÇÃO da página: quem vê o quê, e o que
 * o botão "Editar" carrega.
 */

const { apiFetch, rpc, dados } = vi.hoisted(() => ({
  apiFetch: vi.fn(),
  rpc: vi.fn(),
  dados: {
    papel: 'rh' as string,
    blog_posts: [] as Record<string, unknown>[],
    blog_reacoes: [] as Record<string, unknown>[],
  },
}))

function consulta(tabela: string) {
  const passo: Record<string, unknown> = {
    select: () => passo,
    eq: () => passo,
    order: () => passo,
    then: (ok: (r: { data: unknown; error: null }) => unknown) =>
      Promise.resolve({
        data: (dados as unknown as Record<string, unknown[]>)[tabela] ?? [],
        error: null,
      }).then(ok),
  }
  return passo
}

vi.mock('../../../../shared/services/supabaseClient', () => ({
  supabase: { from: (t: string) => consulta(t), rpc },
}))

vi.mock('../../../../shared/services/api', () => ({ apiFetch }))

vi.mock('../../../auth/useAuth', () => ({
  useAuth: () => ({ role: dados.papel, profile: { id: 'u-rh', nome: 'Ana do RH' } }),
}))

/**
 * Dublê do editor.
 *
 * Expõe o que a PÁGINA precisa dele: o valor que recebe (para o teste de
 * "Editar") e um jeito de devolver um documento (para os testes de publicação).
 * O que fica de fora é o ProseMirror, que não funciona em jsdom — ver o
 * cabeçalho deste arquivo.
 */
vi.mock('../../EditorRico', () => ({
  EditorRico: ({
    valor,
    urls,
    aoMudar,
  }: {
    valor: unknown
    urls: Record<string, string>
    aoMudar: (d: unknown) => void
  }) => (
    <textarea
      data-testid="editor"
      aria-label="Texto da postagem"
      data-valor={JSON.stringify(valor)}
      data-urls={JSON.stringify(urls)}
      onChange={(e) =>
        aoMudar({
          type: 'doc',
          content: [{ type: 'paragraph', content: [{ type: 'text', text: e.target.value }] }],
        })
      }
    />
  ),
}))

const { default: BlogPage } = await import('../BlogPage')

/** O FormData enviado na chamada a `rota`. Falha com mensagem útil se não houve. */
function corpoEnviado(rota: string): FormData {
  const chamada = apiFetch.mock.calls.find((c) => c[0] === rota)
  if (chamada == null) throw new Error(`apiFetch não foi chamado com ${rota}`)
  return (chamada[1] as { body: FormData }).body
}

const BASE = {
  autor: 'Ana do RH',
  imagem_path: null,
  imagem_nome: null,
  capa_tipo: null,
  capa_video_provedor: null,
  capa_video_id: null,
  created_at: '2026-08-10T12:00:00.000Z',
  updated_at: null,
}

const LEGADO = {
  ...BASE,
  id: 'p-velho',
  titulo: 'Comunicado antigo',
  texto: 'Primeira linha.\n\nSegunda linha.',
  conteudo: null,
}

const NOVO = {
  ...BASE,
  id: 'p-novo',
  titulo: 'Comunicado novo',
  texto: 'Encontro de agosto\n\nO time fechou o ciclo.',
  conteudo: {
    type: 'doc',
    content: [
      { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Encontro de agosto' }] },
      {
        type: 'bulletList',
        content: [
          {
            type: 'listItem',
            content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Retrospectiva' }] }],
          },
        ],
      },
    ],
  },
}

beforeEach(() => {
  apiFetch.mockReset()
  rpc.mockReset()
  rpc.mockResolvedValue({ data: [], error: null })
  apiFetch.mockResolvedValue({ capa: null, imagens: {} })
  dados.papel = 'rh'
  dados.blog_posts = []
  dados.blog_reacoes = []
})

describe('o post legado', () => {
  it('continua desenhado pelo campo texto, no container que preserva as quebras', async () => {
    dados.blog_posts = [LEGADO]
    const { container } = render(<BlogPage />)
    await screen.findByText('Comunicado antigo')

    const corpo = container.querySelector('.bg-text')
    expect(corpo).not.toBeNull()
    expect(corpo?.textContent).toBe('Primeira linha.\n\nSegunda linha.')
    // Não pode ter virado o caminho novo: `.bg-rich` não tem `pre-wrap`.
    expect(container.querySelector('.bg-rich')).toBeNull()
  })

  it('não pede mídia nenhuma quando não tem capa nem documento', async () => {
    // Uma requisição por post é o custo já existente; um post só de texto não
    // deve acrescentar outra.
    dados.blog_posts = [LEGADO]
    render(<BlogPage />)
    await screen.findByText('Comunicado antigo')
    await waitFor(() => expect(apiFetch).not.toHaveBeenCalled())
  })
})

describe('o post formatado', () => {
  it('desenha título e lista, e não usa o container do legado', async () => {
    dados.blog_posts = [NOVO]
    const { container } = render(<BlogPage />)
    await screen.findByText('Comunicado novo')

    expect(container.querySelector('.bg-rich h2')?.textContent).toBe('Encontro de agosto')
    expect(container.querySelector('.bg-rich li')?.textContent).toBe('Retrospectiva')
    expect(container.querySelector('.bg-text')).toBeNull()
  })

  it('convive com o legado na mesma lista', async () => {
    dados.blog_posts = [NOVO, LEGADO]
    const { container } = render(<BlogPage />)
    await screen.findByText('Comunicado novo')
    await screen.findByText('Comunicado antigo')
    expect(container.querySelector('.bg-rich')).not.toBeNull()
    expect(container.querySelector('.bg-text')).not.toBeNull()
  })
})

describe('o rótulo de edição', () => {
  it('não aparece em post publicado e nunca alterado', async () => {
    // `updated_at` nulo é isso, e chamá-lo de editado seria mentira.
    dados.blog_posts = [LEGADO]
    render(<BlogPage />)
    await screen.findByText('Comunicado antigo')
    expect(screen.queryByText(/editado em/)).not.toBeInTheDocument()
  })

  it('aparece com a data quando o post foi editado', async () => {
    dados.blog_posts = [{ ...LEGADO, updated_at: '2026-08-19T09:00:00.000Z' }]
    render(<BlogPage />)
    expect(await screen.findByText(/editado em 19\/08\/2026/)).toBeInTheDocument()
  })
})

describe('quem edita e quem só lê', () => {
  it('o colaborador não vê Editar, Excluir, nem a aba de escrever', async () => {
    dados.papel = 'colaborador'
    dados.blog_posts = [NOVO]
    render(<BlogPage />)
    await screen.findByText('Comunicado novo')
    expect(screen.queryByRole('button', { name: /Editar/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Excluir/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Nova postagem/ })).not.toBeInTheDocument()
  })

  it('o RH carrega o post no formulário ao clicar em Editar', async () => {
    dados.blog_posts = [NOVO]
    render(<BlogPage />)
    fireEvent.click(await screen.findByRole('button', { name: /Editar/ }))

    // Título e documento vão para o formulário, e o botão muda de intenção:
    // salvar alterações não é publicar de novo.
    expect(await screen.findByDisplayValue('Comunicado novo')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Salvar alterações/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Cancelar edição/ })).toBeInTheDocument()
    expect(screen.getByTestId('editor').getAttribute('data-valor')).toContain('Encontro de agosto')
  })

  it('cancelar a edição limpa o formulário e volta a intenção de publicar', async () => {
    dados.blog_posts = [NOVO]
    render(<BlogPage />)
    fireEvent.click(await screen.findByRole('button', { name: /Editar/ }))
    fireEvent.click(await screen.findByRole('button', { name: /Cancelar edição/ }))

    expect(screen.getByRole('button', { name: /Publicar postagem/ })).toBeInTheDocument()
    expect(screen.getByTestId('editor').getAttribute('data-valor')).toBe('null')
  })

  it('o editor JÁ NASCE com as URLs das imagens do post', async () => {
    /*
     * A ordem importa e é o conserto de um crash real.
     *
     * O editor lê o documento UMA VEZ, na montagem — a versão anterior trocava
     * o conteúdo depois, por um efeito que chamava `editor.commands
     * .setContent()`, e isso quebrava a página inteira: o React remonta efeitos
     * em desenvolvimento, e o segundo rodava sobre a instância já destruída do
     * editor ("this.commandManager is null").
     *
     * Com o conteúdo entrando só na montagem, as URLs precisam chegar ANTES —
     * senão o editor nasce com as imagens sem `src`, em branco, e quem edita
     * acha que sumiram. Este teste é o que segura essa ordem.
     */
    apiFetch.mockResolvedValue({ capa: null, imagens: { 'corpo/a.png': 'https://assinada' } })
    dados.blog_posts = [NOVO]
    render(<BlogPage />)
    fireEvent.click(await screen.findByRole('button', { name: /Editar/ }))

    const editor = await screen.findByTestId('editor')
    expect(apiFetch).toHaveBeenCalledWith('/api/blog/posts/p-novo/midias')
    // Já na PRIMEIRA vez que o editor aparece, e não numa atualização depois.
    expect(JSON.parse(editor.getAttribute('data-urls') ?? '{}')).toEqual({
      'corpo/a.png': 'https://assinada',
    })
  })
})

/**
 * A CAPA DEIXA DE SER SÓ IMAGEM.
 *
 * A 0066 abriu três formas: arquivo de imagem, arquivo de vídeo e vídeo
 * incorporado por link. `capa_tipo` é o campo que diz como ler as outras
 * colunas — sem ele, `imagem_path` seria ambíguo, porque a mesma coluna guarda
 * a key do arquivo nos dois casos de upload.
 *
 * O link guarda PROVEDOR + ID, nunca a URL: o endereço do iframe é montado de
 * template, então não existe onde um `javascript:` morar.
 */
describe('a capa do post', () => {
  it('desenha imagem quando a capa é imagem', async () => {
    apiFetch.mockResolvedValue({ capa: 'https://storage/capa.png', imagens: {} })
    dados.blog_posts = [{ ...LEGADO, imagem_path: 'capa/a.png', capa_tipo: 'imagem' }]
    const { container } = render(<BlogPage />)
    await screen.findByText('Comunicado antigo')
    await waitFor(() => expect(container.querySelector('img.bg-img')).not.toBeNull())
    expect(container.querySelector('video')).toBeNull()
  })

  it('desenha player de arquivo quando a capa é vídeo enviado', async () => {
    apiFetch.mockResolvedValue({ capa: 'https://storage/capa.mp4', imagens: {} })
    dados.blog_posts = [{ ...LEGADO, imagem_path: 'capa/a.mp4', capa_tipo: 'video_arquivo' }]
    const { container } = render(<BlogPage />)
    await screen.findByText('Comunicado antigo')
    await waitFor(() => expect(container.querySelector('video')).not.toBeNull())
    expect(container.querySelector('video')?.getAttribute('src')).toBe('https://storage/capa.mp4')
    expect(container.querySelector('img.bg-img')).toBeNull()
  })

  it('monta o iframe de template quando a capa é link, sem pedir mídia ao servidor', async () => {
    // Vídeo por link não tem arquivo no bucket: pedir `/midias` seria uma
    // requisição para nada em todo post desse tipo.
    dados.blog_posts = [
      {
        ...LEGADO,
        capa_tipo: 'video_link',
        capa_video_provedor: 'youtube',
        capa_video_id: 'dQw4w9WgXcQ',
      },
    ]
    const { container } = render(<BlogPage />)
    await screen.findByText('Comunicado antigo')
    await waitFor(() => expect(container.querySelector('iframe')).not.toBeNull())
    expect(container.querySelector('iframe')?.getAttribute('src')).toBe(
      'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ',
    )
    expect(apiFetch).not.toHaveBeenCalled()
  })
})

describe('escolher a capa no formulário', () => {
  beforeEach(() => {
    dados.papel = 'rh'
    dados.blog_posts = []
  })

  it('manda o tipo da capa junto, para o servidor saber como ler o arquivo', async () => {
    render(<BlogPage />)
    fireEvent.click(screen.getByRole('button', { name: /Nova postagem/ }))
    fireEvent.change(await screen.findByLabelText(/Título/), { target: { value: 'Com vídeo' } })
    fireEvent.change(screen.getByLabelText(/Texto da postagem/), { target: { value: 'Corpo.' } })
    fireEvent.change(screen.getByLabelText(/Tipo de capa/), { target: { value: 'video_link' } })
    fireEvent.change(screen.getByLabelText(/Link do vídeo/), {
      target: { value: 'https://youtu.be/dQw4w9WgXcQ' },
    })
    fireEvent.click(screen.getByRole('button', { name: /Publicar postagem/ }))

    await waitFor(() => expect(apiFetch).toHaveBeenCalled())
    const corpo = corpoEnviado('/api/blog/posts')
    expect(corpo.get('capa_tipo')).toBe('video_link')
    expect(corpo.get('capa_video_url')).toBe('https://youtu.be/dQw4w9WgXcQ')
  })

  it('recusa link de vídeo que não é de provedor conhecido, sem chamar o servidor', async () => {
    // A mesma régua do servidor, aplicada antes: recusar aqui poupa a pessoa de
    // descobrir só depois de escrever o post inteiro.
    render(<BlogPage />)
    fireEvent.click(screen.getByRole('button', { name: /Nova postagem/ }))
    fireEvent.change(await screen.findByLabelText(/Título/), { target: { value: 'x' } })
    fireEvent.change(screen.getByLabelText(/Texto da postagem/), { target: { value: 'Corpo.' } })
    fireEvent.change(screen.getByLabelText(/Tipo de capa/), { target: { value: 'video_link' } })
    fireEvent.change(screen.getByLabelText(/Link do vídeo/), {
      target: { value: 'https://exemplo.com/video/1' },
    })
    fireEvent.click(screen.getByRole('button', { name: /Publicar postagem/ }))

    // Casa com a mensagem de erro, não com o rótulo do seletor — os dois falam
    // de YouTube e Vimeo.
    expect(await screen.findByText(/Link de vídeo não reconhecido/i)).toBeInTheDocument()
    expect(apiFetch).not.toHaveBeenCalled()
  })
})

/**
 * A CAPA SÓ MUDA SE ALGUÉM PEDIR.
 *
 * O servidor já trata `capa_tipo` ausente como "mantenha a que está" — foi a
 * correção de um bug real na PR da fundação, onde toda edição tratava a capa
 * como órfã e a apagava do Storage.
 *
 * Estes dois testes seguram o LADO DA TELA da mesma regra: o formulário
 * preenche o seletor com o tipo atual só para exibir, e isso não pode virar um
 * pedido de troca. Sem eles, corrigir uma vírgula apagaria a imagem do post.
 */
describe('a capa na edição', () => {
  const COM_CAPA = {
    ...LEGADO,
    id: 'p-capa',
    imagem_path: 'capa/a.png',
    capa_tipo: 'imagem',
  }

  async function editarESalvar() {
    render(<BlogPage />)
    fireEvent.click(await screen.findByRole('button', { name: /Editar/ }))
    fireEvent.change(await screen.findByLabelText(/Texto da postagem/), {
      target: { value: 'Corpo corrigido.' },
    })
    fireEvent.click(screen.getByRole('button', { name: /Salvar alterações/ }))
    await waitFor(() => expect(apiFetch).toHaveBeenCalledWith('/api/blog/posts/p-capa', expect.anything()))
    return corpoEnviado('/api/blog/posts/p-capa')
  }

  it('NÃO manda troca de capa quando só o texto foi editado', async () => {
    dados.blog_posts = [COM_CAPA]
    const corpo = await editarESalvar()
    // Ausente = "mantenha a que está". Mandar 'imagem' sem arquivo faria o
    // servidor entender "troque para nenhuma" e apagar o arquivo.
    expect(corpo.get('capa_tipo')).toBeNull()
  })

  it('manda a remoção quando a pessoa escolhe "Sem capa"', async () => {
    dados.blog_posts = [COM_CAPA]
    render(<BlogPage />)
    fireEvent.click(await screen.findByRole('button', { name: /Editar/ }))
    fireEvent.change(await screen.findByLabelText(/Texto da postagem/), { target: { value: 'x' } })
    fireEvent.change(screen.getByLabelText(/Tipo de capa/), { target: { value: '' } })
    fireEvent.click(screen.getByRole('button', { name: /Salvar alterações/ }))

    await waitFor(() => expect(apiFetch).toHaveBeenCalledWith('/api/blog/posts/p-capa', expect.anything()))
    const corpo = corpoEnviado('/api/blog/posts/p-capa')
    // String vazia é diferente de ausente: é o pedido explícito de tirar.
    expect(corpo.get('capa_tipo')).toBe('')
  })
})

describe('a contagem de comentários no feed', () => {
  it('é pedida UMA vez, e não uma por post', async () => {
    /*
     * O freio mais barato contra alguém trocar a RPC por um N+1 depois.
     *
     * A contagem existe para o ícone mostrar o número com a conversa fechada.
     * Uma consulta por post transformaria um feed de vinte postagens em vinte
     * requisições — e a alternativa que parece mais simples (baixar todos os
     * comentários e contar no cliente) cresce com o histórico da empresa para
     * sempre.
     */
    dados.blog_posts = [LEGADO, NOVO, { ...LEGADO, id: 'p-3', titulo: 'Terceiro' }]
    render(<BlogPage />)
    await screen.findByText('Terceiro')
    await waitFor(() => expect(rpc).toHaveBeenCalledTimes(1))
    expect(rpc).toHaveBeenCalledWith('blog_comentarios_por_post')
  })

  it('mostra no ícone o número que veio da RPC', async () => {
    rpc.mockResolvedValue({ data: [{ post_id: 'p-velho', total: 4 }], error: null })
    dados.blog_posts = [LEGADO]
    render(<BlogPage />)
    expect(await screen.findByRole('button', { name: /4 comentários/ })).toBeInTheDocument()
  })

  it('convida a comentar quando não há comentário nenhum', async () => {
    // "0 comentários" é um número que não serve para nada; "Comentar" é o convite.
    dados.blog_posts = [LEGADO]
    render(<BlogPage />)
    expect(await screen.findByRole('button', { name: /Comentar/ })).toBeInTheDocument()
  })
})
