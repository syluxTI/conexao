import { supabaseAdmin } from '../config/supabaseAdmin'

/**
 * O TIME DE UM LÍDER (0098): quem tem ele como gestor direto MAIS os
 * integrantes das squads que ele lidera (`squads.lider_id`) MAIS, para o papel
 * líder, os colaboradores do próprio setor (0102).
 *
 * A regra mora numa função SQL só, `public.lidera` — é ela que as policies de
 * leitura usam (via `eh_do_meu_time`) e é ela que o servidor pergunta antes de
 * deixar o líder gravar. Uma cópia da regra aqui em TypeScript divergiria da
 * do banco no primeiro ajuste, e a tela mostraria o que o servidor recusa.
 *
 * Folgas NÃO usam isto: lá quem vê é quem decide, e decide o gestor direto
 * (0045). Ver o cabeçalho da 0098.
 */
export async function lidera(liderId: string, colaboradorId: string): Promise<boolean> {
  const { data, error } = await supabaseAdmin.rpc('lidera', {
    p_lider: liderId,
    p_colaborador: colaboradorId,
  })
  if (error) throw error
  return data === true
}

/** Os ids do time de `liderId` (sem ele), pela mesma regra de `lidera`. */
export async function timeDoLider(liderId: string): Promise<string[]> {
  const { data, error } = await supabaseAdmin.rpc('time_do_lider', { p_lider: liderId })
  if (error) throw error
  return ((data ?? []) as { user_id: string }[]).map((l) => l.user_id)
}
