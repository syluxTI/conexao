import { createClient } from '@supabase/supabase-js'

/**
 * Client Supabase do FRONTEND.
 *
 * Usa exclusivamente a chave ANON (publica) — a seguranca real e garantida
 * pelo Row Level Security (RLS) no banco. NUNCA coloque a service_role key
 * em variaveis VITE_* (tudo que comeca com VITE_ e embutido no bundle do browser).
 */
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error(
    '[Conexão RH] Variáveis de ambiente do Supabase ausentes.\n' +
      'Crie o arquivo frontend/.env.local (copie de frontend/.env.example) e preencha:\n' +
      '  VITE_SUPABASE_URL=       (Supabase → Settings → API → Project URL)\n' +
      '  VITE_SUPABASE_ANON_KEY=  (Supabase → Settings → API → anon public key)\n' +
      'Depois reinicie o servidor de desenvolvimento (npm run dev).',
  )
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey)
