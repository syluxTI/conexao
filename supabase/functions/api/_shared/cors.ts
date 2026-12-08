import { cors } from 'hono/cors'

/**
 * CORS da API — espelha o `cors({ origin: env.CORS_ORIGIN })` do Express.
 * CORS_ORIGIN vem dos secrets da função (`supabase secrets set CORS_ORIGIN=...`);
 * aceita múltiplas origens separadas por vírgula. O fallback '*' existe SÓ para
 * desenvolvimento local — configure CORS_ORIGIN em produção.
 */
const raw = Deno.env.get('CORS_ORIGIN')?.trim()

const origin =
  raw == null || raw === ''
    ? '*'
    : raw.includes(',')
      ? raw.split(',').map((o) => o.trim()).filter((o) => o !== '')
      : raw

export const corsMiddleware = cors({
  origin,
  allowHeaders: ['Authorization', 'apikey', 'Content-Type'],
  allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
})
