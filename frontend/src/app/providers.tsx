import type { ReactNode } from 'react'
import { AuthProvider } from '../modules/auth'

/** Composição de providers globais da aplicação. */
export function AppProviders({ children }: { children: ReactNode }) {
  return <AuthProvider>{children}</AuthProvider>
}
