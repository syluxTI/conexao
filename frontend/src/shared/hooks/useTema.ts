import { useSyncExternalStore } from 'react'
import { ouvirTema, temaAtual, trocarTema } from '../lib/tema'
import type { Tema } from '../lib/tema'

/**
 * O tema de agora e como trocá-lo.
 *
 * `useSyncExternalStore` em vez de `useState`: a preferência é uma só para a
 * página, e quem chama este hook em dois lugares precisa ver a mesma coisa no
 * mesmo quadro — ver `shared/lib/tema.ts`.
 */
export function useTema(): { tema: Tema; escuro: boolean; alternar: () => void } {
  const tema = useSyncExternalStore(ouvirTema, temaAtual, () => 'claro' as Tema)
  return {
    tema,
    escuro: tema === 'escuro',
    alternar: () => trocarTema(tema === 'escuro' ? 'claro' : 'escuro'),
  }
}
