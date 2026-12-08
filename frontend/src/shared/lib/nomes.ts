const PARTICULAS = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'del', 'di', 'du', 'van', 'von'])

const SUFIXOS = new Set([
  'junior',
  'jr',
  'filho',
  'neto',
  'bisneto',
  'sobrinho',
  'segundo',
  'terceiro',
  'ii',
  'iii',
  'iv',
])

function chave(parte: string): string {
  return parte
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\.$/, '')
    .toLowerCase()
}

export function nomeCurto(nome: string | null | undefined): string {
  const partes = (nome ?? '').trim().split(/\s+/).filter(Boolean)

  while (partes.length > 1 && PARTICULAS.has(chave(partes[partes.length - 1]))) partes.pop()
  if (partes.length <= 1) return partes[0] ?? ''

  const ultima = partes[partes.length - 1]
  const anterior = partes[partes.length - 2]
  if (partes.length > 2 && SUFIXOS.has(chave(ultima)) && !PARTICULAS.has(chave(anterior))) {
    return `${partes[0]} ${anterior} ${ultima}`
  }
  return `${partes[0]} ${ultima}`
}
