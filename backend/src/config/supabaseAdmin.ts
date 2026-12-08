import { createClient } from '@supabase/supabase-js'
import { env } from './env'

/**
 * ATENÇÃO — CLIENT ADMINISTRATIVO (service_role).
 *
 * ESTE CLIENT IGNORA COMPLETAMENTE O ROW LEVEL SECURITY (RLS).
 * Ele existe apenas para operações do servidor (validação de tokens,
 * leituras administrativas, jobs). NUNCA:
 *   - exponha a SUPABASE_SERVICE_ROLE_KEY ao frontend ou a qualquer bundle;
 *   - retorne dados lidos por este client sem antes aplicar as regras de
 *     autorização da aplicação (papel/segmento do usuário autenticado);
 *   - use este client em código compartilhado com o browser.
 */
export const supabaseAdmin = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: {
    autoRefreshToken: false,
    persistSession: false,
  },
})
