import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

/**
 * Config do Vitest, separado do vite.config.ts de propósito: aquele arquivo tem
 * 7 linhas e descreve o build; misturar teste ali só o embaçaria.
 *
 * Diferenças conscientes em relação ao build:
 * - sem o plugin do Tailwind (nenhum teste importa CSS; só custaria startup);
 * - sem alias de path, porque o projeto não usa nenhum — os imports são todos
 *   relativos, e um PR de testes não é lugar de introduzir convenção nova.
 */
export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.{test,spec}.{ts,tsx}'],
    /**
     * 15s POR TESTE, e não os 5s de fábrica.
     *
     * O padrão do Vitest supõe teste de unidade. Boa parte desta suíte monta
     * páginas inteiras — `FinanceiroPage` tem ~4.800 linhas, `FeedbackPdiPage` e
     * `CulturaPage` são da mesma ordem —, e os arquivos rodam em PARALELO: um
     * `waitFor` que leva 300ms sozinho pode levar seis segundos quando oito
     * workers estão montando páginas desse tamanho ao mesmo tempo.
     *
     * O sintoma era o pior possível para uma trava de publicação: "Test timed
     * out in 5000ms" em arquivos que passam sozinhos, mudando de arquivo a cada
     * execução (`avaliacaoDoTimeNo360`, `resultado-na-hora`,
     * `metasFichaEAnexo`, `ordenacao-da-folha-na-tela`) e acusando um teste que
     * não tinha nada de errado. Vermelho que não aponta para um defeito ensina
     * a ignorar vermelho — e o hook de `testes-antes-de-publicar.sh` barrava o
     * PR por causa dele.
     *
     * NÃO É LICENÇA PARA TESTE LENTO: 15s continua sendo o teto, e teste que
     * encosta nele está esperando por algo que deveria ser mockado. O que o
     * número compra é margem para a VARIAÇÃO da carga, não para o custo real do
     * teste — a suíte inteira segue em ~2,5 min.
     */
    testTimeout: 15000,
    coverage: {
      provider: 'v8',
      reporter: ['text', 'lcov'],
      reportsDirectory: 'coverage',
      // Restrito ao que a suíte cobre de verdade. Apontar para `src/**` só
      // produziria um relatório de 3% que ninguém lê. Amplie junto com a suíte.
      include: [
        'src/shared/lib/**',
        'src/shared/components/InputMascarado.tsx',
        'src/app/inicio/**',
        'src/modules/testes/solidesProfiler.ts',
        'src/shared/components/PainelDeAba.tsx',
        // Blog: a allowlist do conteúdo e o renderizador que a espelha. São as
        // duas peças do módulo com teste denso, e a cobertura delas importa —
        // é onde mora a decisão de segurança de guardar documento em vez de HTML.
        'src/modules/blog/conteudo.ts',
        'src/modules/blog/ConteudoRender.tsx',
        'src/modules/blog/lib.ts',
      ],
      exclude: ['**/__tests__/**'],
    },
  },
})
