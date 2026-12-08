import { useEffect, useState } from 'react'
import { supabase } from '../services/supabaseClient'

/**
 * O TIME de quem está logado, pelo banco (`meu_time()`, 0098): os liderados
 * diretos (`gestor_id`) MAIS os integrantes das squads que a pessoa lidera
 * MAIS, para o papel líder, os colaboradores do próprio setor (0102).
 * É a mesma regra (`public.lidera`) que as policies e o servidor aplicam — a
 * tela não reimplementa a regra da squad, só pergunta.
 *
 * Enquanto carrega, ou se a função ainda não existir no banco (deploy fora de
 * ordem), devolve vazio. Quem usa SOMA o gestor direto que já tem em `perfis`:
 * no pior caso a tela fica como era antes da 0098, e nunca menor.
 */
export function useMeuTime(): ReadonlySet<string> {
  const [ids, setIds] = useState<ReadonlySet<string>>(() => new Set())
  useEffect(() => {
    let vivo = true
    void supabase.rpc('meu_time').then(({ data }) => {
      if (vivo) setIds(new Set(((data ?? []) as { user_id: string }[]).map((l) => l.user_id)))
    })
    return () => {
      vivo = false
    }
  }, [])
  return ids
}
