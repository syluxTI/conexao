/**
 * COMO UMA PESSOA APARECE NUMA LISTA DE ESCOLHA DO PORTAL: "Nome · Setor".
 *
 * Só o nome não basta para escolher: há homônimos e nomes parecidos, e quem
 * escolhe pensa "a Ana do Comercial". O setor desfaz a dúvida sem abrir a ficha.
 * Toda lista de colaboradores (seletor, menu, filtro) usa ESTE rótulo, para a
 * mesma pessoa não aparecer escrita de dois jeitos em telas diferentes.
 *
 * Sem setor cadastrado, fica só o nome — um "· —" no fim só polui a lista.
 * O mesmo rótulo é montado pelo servidor nos resultados da pergunta
 * "Colaboradores" das pesquisas (`rotuloDoColaborador` em pesquisas.service).
 */
export function rotuloDoColaborador(
  p: { nome?: string | null; setor?: string | null; cargo?: string | null },
  complemento: 'setor' | 'cargo' = 'setor',
): string {
  const nome = p.nome?.trim() || 'Sem nome'
  const extra = (complemento === 'cargo' ? p.cargo : p.setor)?.trim()
  return extra ? `${nome} · ${extra}` : nome
}
