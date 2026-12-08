/**
 * Setup global dos testes.
 *
 * O subpath `/vitest` registra os matchers no `expect` do Vitest (toBeDisabled,
 * toBeInTheDocument, ...) em vez de depender de global do Jest.
 *
 * Sem polyfills por enquanto: nada aqui usa matchMedia, IntersectionObserver ou
 * crypto.subtle. Acrescente quando um teste precisar, não antes.
 */
import '@testing-library/jest-dom/vitest'

import { configure } from '@testing-library/react'

/**
 * 5s PARA `findBy*` E `waitFor`, e não o 1s de fábrica do Testing Library.
 *
 * É a mesma conta do `testTimeout` de 15s no `vitest.config.ts`: os arquivos
 * rodam em paralelo montando páginas de milhares de linhas, e um `findByRole`
 * que leva 200ms sozinho passa de um segundo com oito workers disputando a CPU.
 * O sintoma era um arquivo inteiro vermelho na suíte completa (36 testes de
 * `compras.test.tsx` em 04/11/2026, "Unable to find role=heading") e verde ao
 * rodar sozinho — vermelho que não aponta defeito. O teto do teste continua
 * sendo os 15s; isto só impede a espera assíncrona de desistir antes dele.
 */
configure({ asyncUtilTimeout: 5000 })

if (typeof HTMLCanvasElement !== 'undefined') {
  HTMLCanvasElement.prototype.getContext = (() => null) as typeof HTMLCanvasElement.prototype.getContext
}
