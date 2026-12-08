/// <reference types="node" />
// A referência fica AQUI, e não no tsconfig.app.json, pelo mesmo motivo de
// `test/migracoes-numeradas.test.ts`: `types: ['node']` na config do app
// deixaria `process` visível ao código de tela, que roda no navegador.
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { RouterProvider, createMemoryRouter } from 'react-router-dom'
import type { RouteObject } from 'react-router-dom'
import { CHAVE_TEMA, trocarTema } from '../../lib/tema'
import { CHAVE_NA_LATERAL } from '../ChaveDeTemaFlutuante'
import { Raiz } from '../../layouts/Raiz'

/**
 * A CHAVE DO TEMA NAS TELAS SEM LATERAL — login, primeiro acesso, convite,
 * candidatura, banco de talentos e os dois formulários de saída.
 *
 * A chave da lateral (`layouts/__tests__/chave-de-tema.test.tsx`) só existe
 * para quem já está dentro do portal. Fora dele a pessoa ficava presa ao tema
 * que o `localStorage` guardasse — e quem nunca entrou no portal nem tinha um:
 * a tela de login abria clara e não havia o que clicar.
 *
 * SÃO DOIS TIPOS DE TESTE AQUI, de propósito:
 *
 *   1. COMPORTAMENTO — a chave flutuante montada num roteador de verdade,
 *      aparecendo fora do portal e sumindo dentro dele.
 *   2. ESTRUTURA — o desenho da tabela de rotas, que é o que faz a regra valer
 *      para TELA FUTURA: página nova entra em `ROTAS`, nasce sob a `Raiz` e
 *      já vem com a chave. Quem a pendurar fora dali nasce vermelho aqui.
 */

function montar(rotas: RouteObject[]) {
  const router = createMemoryRouter([{ element: <Raiz />, children: rotas }], {
    initialEntries: ['/'],
  })
  return render(<RouterProvider router={router} />)
}

/** O nome acessível é FIXO nos dois modos — ver `ChaveDeTema`. */
function chave() {
  return screen.queryByRole('switch', { name: 'Modo escuro' })
}

describe('a chave do tema fora do portal', () => {
  beforeEach(() => {
    localStorage.clear()
    trocarTema('claro')
  })

  afterEach(() => {
    trocarTema('claro')
    localStorage.clear()
  })

  it('aparece na tela que não tem lateral', () => {
    montar([{ index: true, element: <p>tela pública</p> }])
    expect(chave()).toBeInTheDocument()
  })

  it('o clique pinta o documento e grava a preferência, como a da lateral', () => {
    montar([{ index: true, element: <p>tela pública</p> }])
    fireEvent.click(chave()!)
    expect(document.documentElement.dataset.tema).toBe('escuro')
    expect(localStorage.getItem(CHAVE_TEMA)).toBe('escuro')
    expect(chave()).toHaveAttribute('aria-checked', 'true')
  })

  it('abre já no escuro para quem escolheu o escuro antes', () => {
    trocarTema('escuro')
    montar([{ index: true, element: <p>tela pública</p> }])
    expect(chave()).toHaveAttribute('aria-checked', 'true')
  })

  it('não aparece dentro do portal, onde a lateral já tem a sua', () => {
    // Duas chaves na mesma tela seriam dois controles com o MESMO nome
    // acessível ("Modo escuro") — indistinguíveis para quem navega por voz.
    montar([
      {
        element: <p>portal</p>,
        handle: CHAVE_NA_LATERAL,
        children: [{ index: true, element: <p>tela do portal</p> }],
      },
    ])
    expect(chave()).not.toBeInTheDocument()
  })
})

/*
 * A tabela de rotas é lida do DISCO, e não importada: `routes/index.tsx`
 * importa as ~30 páginas do portal e, com elas, o client do Supabase, que
 * explode sem as variáveis `VITE_*` — que o CI não tem. O caminho sai do
 * diretório de execução, como em `shared/lib/__tests__/tema.test.ts`: a suíte
 * roda de dentro de `frontend/`, e a segunda opção cobre quem a chamar da raiz.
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

describe('a tabela de rotas', () => {
  it('pendura TODA rota sob a Raiz, que é quem monta a chave', () => {
    expect(FONTE_DAS_ROTAS).toMatch(
      /createBrowserRouter\(\[\{ element: <Raiz \/>, children: ROTAS \}\]\)/,
    )
  })

  it('marca o AppLayout como a tela que já tem a chave na lateral', () => {
    // Entre as duas linhas cabe o comentário que explica a marca; o que se
    // cobre é que ela está NESTA rota — e, pela contagem, em nenhuma outra
    // (as duas ocorrências são o import e esta).
    expect(FONTE_DAS_ROTAS).toMatch(/element: <AppLayout \/>,[\s\S]{0,400}?handle: CHAVE_NA_LATERAL,/)
    expect(FONTE_DAS_ROTAS.match(/CHAVE_NA_LATERAL/g)).toHaveLength(2)
  })
})
