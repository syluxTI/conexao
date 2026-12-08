/// <reference types="node" />
// A referência fica AQUI, e não no tsconfig.app.json, pelo mesmo motivo de
// `chave-de-tema-flutuante.test.tsx`: `types: ['node']` na config do app
// deixaria `process` visível ao código de tela, que roda no navegador.
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { RouterProvider, createMemoryRouter } from 'react-router-dom'
import NaoEncontradaPage from '../NaoEncontradaPage'

/**
 * A TELA DE ENDEREÇO QUE NÃO EXISTE (404).
 *
 * O que se cobre aqui é o que a tela PROMETE, e cada item já foi um defeito ou
 * é a regra que impede a volta dele:
 *
 *   1. ela EXPLICA, em vez de redirecionar em silêncio — e mostra o endereço,
 *      que é o que a pessoa repete ao pedir ajuda;
 *   2. o cânion é decoração, e o "404" gigante é desenho: quem usa leitor de
 *      tela recebe o recado em texto de verdade;
 *   3. o parallaxe não persegue o cursor de quem pediu menos movimento;
 *   4. a rota curinga do portal aponta para cá, e não para `/` (é a regra que
 *      o desenho da tabela de rotas tem de manter — ver o fim do arquivo).
 */

function montar(endereco: string) {
  const router = createMemoryRouter([{ path: '*', element: <NaoEncontradaPage /> }], {
    initialEntries: [endereco],
  })
  return render(<RouterProvider router={router} />)
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('a tela de 404', () => {
  it('diz que a página não existe e mostra qual endereço foi pedido', () => {
    montar('/vagas/requisicao-antiga')
    expect(screen.getByRole('heading', { name: 'Página não encontrada' })).toBeInTheDocument()
    // O endereço é o que a pessoa repete ao abrir chamado: ele tem de estar na
    // tela, e não só na barra do navegador.
    expect(screen.getByText('/vagas/requisicao-antiga')).toBeInTheDocument()
  })

  it('oferece a volta ao início como link de verdade, e a volta ao histórico como botão', () => {
    montar('/nao-existe')
    expect(screen.getByRole('link', { name: 'Voltar ao início' })).toHaveAttribute('href', '/')
    // A volta ao histórico é botão: não há endereço para apontar.
    expect(screen.getByRole('button', { name: 'Voltar à página anterior' })).toBeInTheDocument()
  })

  it('anuncia o código em texto, porque o 404 da cena é desenho', () => {
    const { container } = montar('/nao-existe')
    expect(screen.getByText('Erro 404')).toBeInTheDocument()
    // A cena inteira é `aria-hidden`: o "404" desenhado nela é um <text> de
    // SVG, e sem a marca o leitor de tela leria "404" duas vezes — uma delas
    // sem contexto nenhum.
    expect(container.querySelector('.p404-cena')).toHaveAttribute('aria-hidden', 'true')
  })

  it('move os planos da cena conforme o cursor', async () => {
    const { container } = montar('/nao-existe')
    const cena = container.querySelector('.p404-cena') as SVGSVGElement

    // Sem `matchMedia` (jsdom sem polyfill) a cena se mexe: a ausência da API
    // não é a pessoa pedindo menos movimento.
    fireEvent.mouseMove(window, { clientX: window.innerWidth, clientY: window.innerHeight })

    // O canto inferior direito é o extremo: 0,5 em cada eixo. É esse número que
    // cada plano multiplica pela própria profundidade, no `calc()` do
    // `transform` — mexer num `style` só, e não em estado do React, é o que
    // dispensa remontar os ~40 cactos a cada quadro.
    await waitFor(() => {
      expect(cena.style.getPropertyValue('--p404-mx')).toBe('0.5')
      expect(cena.style.getPropertyValue('--p404-my')).toBe('0.5')
    })
  })

  it('não persegue o cursor de quem pediu menos movimento', async () => {
    vi.stubGlobal('matchMedia', (consulta: string) => ({
      matches: consulta.includes('prefers-reduced-motion'),
      media: consulta,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      onchange: null,
      dispatchEvent: () => false,
    }))

    const { container } = montar('/nao-existe')
    const cena = container.querySelector('.p404-cena') as SVGSVGElement

    fireEvent.mouseMove(window, { clientX: window.innerWidth, clientY: window.innerHeight })
    // Dois quadros de folga: se o listener tivesse sido instalado, já teria
    // escrito a variável.
    await new Promise((pronto) => requestAnimationFrame(() => requestAnimationFrame(pronto)))

    expect(cena.style.getPropertyValue('--p404-mx')).toBe('')
    // A cena continua inteira — o que o regime calmo corta é o movimento, não
    // o desenho.
    expect(cena).toBeInTheDocument()
  })
})

/*
 * A tabela de rotas é lida do DISCO, e não importada: `routes/index.tsx`
 * importa as ~30 páginas do portal e, com elas, o client do Supabase, que
 * explode sem as variáveis `VITE_*` — que o CI não tem. Mesmo caminho de
 * `chave-de-tema-flutuante.test.tsx`: a suíte roda de dentro de `frontend/`, e
 * a segunda opção cobre quem a chamar da raiz.
 */
const FONTE_DAS_ROTAS = (() => {
  for (const caminho of ['src/routes/index.tsx', 'frontend/src/routes/index.tsx']) {
    try {
      return readFileSync(resolve(process.cwd(), caminho), 'utf8')
    } catch {
      /* tenta o próximo */
    }
  }
  throw new Error('routes/index.tsx não encontrado a partir de ' + process.cwd())
})()

describe('a rota do endereço que não existe', () => {
  it('é a tela de 404, e não um redirecionamento mudo para o início', () => {
    // O defeito que isto guarda: `{ path: '*', element: <Navigate to="/" /> }`
    // dentro do `AppLayout`. Ele não dá erro nenhum — só desliga a explicação
    // para TODO MUNDO que está logado, que é a maioria de quem erra endereço.
    expect(FONTE_DAS_ROTAS).toContain("{ path: '*', element: <NaoEncontradaPage /> }")
    expect(FONTE_DAS_ROTAS).not.toMatch(/path: '\*', element: <Navigate/)
  })

  it('fica fora do ProtectedRoute, para explicar também a quem não está logado', () => {
    // A rota curinga vem DEPOIS do bloco do `ProtectedRoute` e no primeiro
    // nível de `ROTAS`: dentro dele, endereço errado de quem não tem sessão
    // viraria um pulo para o login, que não explica nada.
    const curinga = FONTE_DAS_ROTAS.indexOf("{ path: '*', element: <NaoEncontradaPage /> }")
    const protegidas = FONTE_DAS_ROTAS.indexOf('element: <ProtectedRoute />')
    expect(protegidas).toBeGreaterThan(-1)
    expect(curinga).toBeGreaterThan(protegidas)
    // Dois espaços de indentação = primeiro nível do array `ROTAS`.
    expect(FONTE_DAS_ROTAS).toContain("\n  { path: '*', element: <NaoEncontradaPage /> },")
  })
})
