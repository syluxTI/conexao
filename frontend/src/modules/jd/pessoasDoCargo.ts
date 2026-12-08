import { ehEmail } from '../../shared/lib/documento'
import { normalizarSetor } from '../cultura/organograma'
import type { JobDescription } from './lib'

export interface PessoaDoCargo {
  id: string
  nome: string | null
  cargo: string | null
  setor: string | null
}

export function ehPessoaCatalogavel(p: { nome?: string | null }): boolean {
  const nome = (p.nome ?? '').trim()
  return nome !== '' && !ehEmail(nome)
}

const SINONIMOS: [RegExp, string][] = [
  [/\bcs\b/g, 'customer success'],
  [/\bti\b/g, 'tecnologia da informacao'],
  [/\brh\b/g, 'recursos humanos'],
]

export function normalizarCargo(cargo: string | null | undefined): string {
  let t = (cargo ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .split(/[—–]|\s-\s/)[0]
    .replace(/[^a-z0-9/ ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  t = t.replace(/\b(\w*?(?:dor|tor|sor))a\b/g, '$1')
  for (const [de, para] of SINONIMOS) t = t.replace(de, para)
  return t.replace(/\s+/g, ' ').trim()
}

function segmentos(chave: string): string[] {
  return chave
    .split('/')
    .map((s) => s.trim())
    .filter((s) => s !== '')
}

export function cargoCasa(cargoDoCatalogo: string, cargoDaFicha: string | null | undefined): boolean {
  const chave = normalizarCargo(cargoDoCatalogo)
  const ficha = normalizarCargo(cargoDaFicha)
  if (chave === '' || ficha === '') return false
  if (ficha === chave) return true
  if (chave.includes(ficha)) return true
  return segmentos(chave).some((s) => ficha.includes(s))
}

function pesoDoCasamento(cargoDoCatalogo: string): number {
  return normalizarCargo(cargoDoCatalogo).length
}

export function pessoasPorCargo(
  catalogo: readonly JobDescription[],
  pessoas: readonly PessoaDoCargo[],
): Record<string, PessoaDoCargo[]> {
  const porId: Record<string, { jdId: string; peso: number }> = {}

  for (const pessoa of pessoas) {
    if (!ehPessoaCatalogavel(pessoa)) continue
    const setor = normalizarSetor(pessoa.setor)
    for (const jd of catalogo) {
      if (normalizarSetor(jd.dept) !== setor) continue
      if (!cargoCasa(jd.cargo, pessoa.cargo)) continue
      const peso = pesoDoCasamento(jd.cargo)
      const atual = porId[pessoa.id]
      if (atual == null || peso > atual.peso) porId[pessoa.id] = { jdId: jd.id, peso }
    }
  }

  const mapa: Record<string, PessoaDoCargo[]> = {}
  for (const jd of catalogo) mapa[jd.id] = []
  for (const pessoa of pessoas) {
    const escolhido = porId[pessoa.id]
    if (escolhido != null) mapa[escolhido.jdId].push(pessoa)
  }
  for (const id of Object.keys(mapa)) {
    mapa[id].sort((a, b) => (a.nome ?? '').localeCompare(b.nome ?? '', 'pt-BR'))
  }
  return mapa
}

export interface AreaComPessoas {
  dept: string
  pessoas: PessoaDoCargo[]
}

export function pessoasPorArea(
  catalogo: readonly JobDescription[],
  pessoas: readonly PessoaDoCargo[],
): AreaComPessoas[] {
  const depts: string[] = []
  for (const jd of catalogo) {
    const dept = jd.dept?.trim() || 'Sem departamento'
    if (!depts.includes(dept)) depts.push(dept)
  }

  return depts.map((dept) => ({
    dept,
    pessoas: pessoas
      .filter((p) => ehPessoaCatalogavel(p) && normalizarSetor(p.setor) === normalizarSetor(dept))
      .sort((a, b) => (a.nome ?? '').localeCompare(b.nome ?? '', 'pt-BR')),
  }))
}
