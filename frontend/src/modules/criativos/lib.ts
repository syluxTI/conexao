import { apiFetch } from '../../shared/services/api'
import { blobParaDataUrl } from './svg'

/**
 * Tipos e helpers do módulo Criativos.
 * As LEITURAS (profiles/fichas/desligamentos) vão direto ao Supabase (RLS
 * limita a RH/C-Level); a FOTO vive em bucket privado e só sai por signed URL do
 * backend — aqui ela é baixada e convertida em dataURL (exigência do canvas).
 */

/** Colaborador ATIVO montado de `profiles` + `fichas` (join por id = user_id). */
export interface Colaborador {
  id: string
  nome: string
  cargo: string | null
  /** Para a lista mostrar "Nome · Setor", como toda lista de pessoas do portal. */
  setor: string | null
  data_contrato: string | null
  nascimento: string | null
  foto_path: string | null
}

/** Recorte de `profiles` lido pelo módulo. */
export interface PerfilRow {
  id: string
  nome: string | null
  cargo: string | null
  setor: string | null
  data_contrato: string | null
}

/** Recorte de `fichas` lido pelo módulo. */
export interface FichaRow {
  user_id: string
  nascimento: string | null
  foto_path: string | null
}

/** Cache em memória por userId e medida — evita rebaixar a mesma foto a cada card. */
const cacheFotos = new Map<string, Promise<string | null>>()

export type MedidaDaFoto = 'rostoGrande' | 'arte' | 'original'

/**
 * Foto do colaborador como dataURL (ou null se não tem foto / 404):
 * GET /api/cadastro/prestadores/:id/foto → signed URL → fetch → blob → dataURL.
 *
 * A `medida` é o que o servidor assina: a grade pede o recorte de 480px, a arte
 * o de 1080px e só o botão de baixar pede o arquivo original — a foto da ficha
 * passa dos 4 MB, e a grade inteira em tamanho real era a tela mais pesada do
 * portal.
 */
export function carregarFoto(
  userId: string,
  medida: MedidaDaFoto = 'rostoGrande',
): Promise<string | null> {
  const chave = `${medida}:${userId}`
  const existente = cacheFotos.get(chave)
  if (existente) return existente

  const promessa = (async (): Promise<string | null> => {
    try {
      const { url } = await apiFetch<{ url: string }>(
        `/api/cadastro/prestadores/${userId}/foto?medida=${medida}`,
      )
      const res = await fetch(url)
      if (!res.ok) return null
      const blob = await res.blob()
      return await blobParaDataUrl(blob)
    } catch {
      return null // 404 (sem foto) ou falha de rede → placeholder de iniciais
    }
  })()
  cacheFotos.set(chave, promessa)
  return promessa
}

/** '2026-07-28' → { mes: 7, dia: 28 } sem passar por Date (evita fuso). */
export function mesDiaDeIso(iso: string): { mes: number; dia: number } {
  const [, m, d] = iso.split('-')
  return { mes: Number(m), dia: Number(d) }
}

/** 'DD/MM' do nascimento ISO (rótulo do card de aniversário). */
export function diaMesLabel(iso: string): string {
  const { mes, dia } = mesDiaDeIso(iso)
  return `${String(dia).padStart(2, '0')}/${String(mes).padStart(2, '0')}`
}
