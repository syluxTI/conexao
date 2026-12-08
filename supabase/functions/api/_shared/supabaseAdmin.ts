import { createClient } from '@supabase/supabase-js'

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
 *
 * No Edge Runtime as variáveis SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY são
 * injetadas automaticamente pela plataforma (fail-fast se ausentes).
 */
const url = Deno.env.get('SUPABASE_URL')
const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')

if (!url || !serviceRoleKey) {
  throw new Error(
    '[Conexão RH · api] Variáveis SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY ausentes no ambiente da função.',
  )
}

export const supabaseAdmin = createClient(url, serviceRoleKey, {
  auth: {
    autoRefreshToken: false,
    persistSession: false,
  },
})
