import type { ReactNode } from 'react'

import { ThOrdenavel } from './ThOrdenavel'
import type { OrdemDe } from '../lib/ordenacaoDeTabela'

/**
 * O `<tr>` do cabeçalho, DESENHADO A PARTIR DO CATÁLOGO de colunas.
 *
 * Existe por aritmética: são 53 tabelas, e escrever `<ThOrdenavel>` coluna por
 * coluna em cada uma significaria 330 chamadas à mão, cada uma com a chance de
 * passar a `coluna` de uma e o `rotulo` de outra. Aqui o catálogo — a mesma
 * lista que a pílula de busca usa — é a fonte do cabeçalho, e um rótulo
 * trocado no catálogo troca nos dois lugares de uma vez.
 *
 * ⚠️ NEM TODA COLUNA ORDENA, e a que não ordena NÃO vira botão. Uma coluna de
 *    ações, ou de anexo, embaralharia a lista sem responder pergunta nenhuma —
 *    e um botão que não faz nada é pior do que texto. `semOrdem` no catálogo é
 *    o que marca isso, e aqui ela sai como `<th>` simples.
 *
 * ⚠️ AS COLUNAS QUE NÃO SÃO DADO FICAM FORA DO CATÁLOGO e entram por `extras`.
 *    "Ação", "Comprovante" e companhia não têm texto que a busca procure nem
 *    grandeza que ordene; declará-las no catálogo só para esconder depois seria
 *    dar à pílula uma opção que não filtra nada.
 */
interface CabecalhoOrdenavelProps<C extends string> {
  colunas: readonly { chave: C; label: string; semOrdem?: boolean }[]
  /** A ordem em vigor, ou `null` — a tabela abre na ordem do servidor. */
  ordem: OrdemDe<C> | null
  aoOrdenar: (coluna: C) => void
  /**
   * Os `<th>` que vêm DEPOIS das colunas de dado — ações, anexos, o que a
   * tabela desenha e não se ordena. Recebem `<th>` prontos porque algumas são
   * condicionais ao papel de quem olha.
   */
  extras?: ReactNode
}

export function CabecalhoOrdenavel<C extends string>({
  colunas,
  ordem,
  aoOrdenar,
  extras,
}: CabecalhoOrdenavelProps<C>) {
  return (
    <tr>
      {colunas.map((c) =>
        c.semOrdem === true ? (
          <th key={c.chave}>{c.label}</th>
        ) : (
          <ThOrdenavel
            key={c.chave}
            coluna={c.chave}
            rotulo={c.label}
            ordem={ordem}
            aoOrdenar={aoOrdenar}
          />
        ),
      )}
      {extras}
    </tr>
  )
}
