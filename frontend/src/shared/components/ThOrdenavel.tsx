import { Tooltip } from './Tooltip'
import { rotuloDaDirecao, type OrdemDe } from '../lib/ordenacaoDeTabela'

/* ─────────────── O cabeçalho que ORDENA (clique = crescente/decrescente) ─── */

interface ThOrdenavelProps<C extends string> {
  coluna: C
  /** O nome na tela. Vem de fora porque cada tabela tem o seu vocabulário. */
  rotulo: string
  ordem: OrdemDe<C> | null
  aoOrdenar: (coluna: C) => void
}

/**
 * Um `<th>` clicável.
 *
 * Nasceu dentro de `FinanceiroPage` e saiu de lá quando o histórico de
 * ausências passou a ordenar também: o cabeçalho é a mesma peça nas três
 * tabelas, e duplicado ele divergiria no primeiro ajuste de acessibilidade.
 *
 * O clicável é um `<button>` DENTRO do `<th>`, e não o `<th>` com `onClick`:
 * assim o teclado chega nele pelo Tab sozinho, e o leitor de tela anuncia "botão
 * Valor" em vez de ler uma célula muda. O `aria-sort` no `<th>` é o que diz a
 * direção — e é dele que o CSS tira a seta, sem texto nenhum no DOM, porque o
 * `Table` copia o `textContent` do cabeçalho para o `data-label` do cartão do
 * celular: uma seta escrita aqui viraria "Valor ▾" ao lado de cada número.
 */
export function ThOrdenavel<C extends string>({
  coluna,
  rotulo,
  ordem,
  aoOrdenar,
}: ThOrdenavelProps<C>) {
  const ativa = ordem?.coluna === coluna
  return (
    /* `data-acento` é a cor DA COLUNA: o mesmo atributo vai no campo de busca e
       nas células, e um bloco só de CSS define as variáveis dos três. */
    <th
      className={`th-ord${ativa ? ' ord-ativa' : ''}`}
      data-acento={coluna}
      aria-sort={ativa ? (ordem.direcao === 'asc' ? 'ascending' : 'descending') : 'none'}
    >
      {/* A dica diz a ordem QUE ESTÁ VALENDO, e por isso a coluna que não
          ordena nada não tem dica: prometer "crescente" onde ainda não há ordem
          seria descrever o próximo clique, não o estado. É a mesma informação
          do `aria-sort` do <th> — a bolha só a desenha para quem usa o mouse. */}
      <Tooltip texto={rotuloDaDirecao(ordem, coluna)}>
        <button type="button" onClick={() => aoOrdenar(coluna)}>
          {rotulo}
        </button>
      </Tooltip>
    </th>
  )
}

/* ──────────── O cabeçalho que FILTRA ciclando (Tipo, Status) ───────────── */

interface ThCicloProps<V extends string> {
  /** Serve de `data-acento`: a cor da coluna sai daqui, como no `ThOrdenavel`. */
  coluna: string
  rotulo: string
  /** O valor em vigor. `''` é "todos" — a coluna sem filtro. */
  valor: '' | V
  /** O nome na tela de cada valor possível. */
  rotuloDoValor: (valor: V) => string
  aoCiclar: () => void
}

/**
 * Um `<th>` cujo clique TROCA O FILTRO da coluna, em vez de ordenar.
 *
 * Existe para Tipo e Status, e a razão é que as duas colunas não são grandezas:
 * ordenar por "Folga, Liberação, Recesso" é a ordem alfabética de três
 * etiquetas, que não responde pergunta nenhuma. O que se quer ali é "me mostre
 * só as recusadas" — e esse é o ciclo.
 *
 * O ciclo sempre volta a "todos" no fim da volta: um filtro que só se liga é
 * uma armadilha, porque quem o ligou sem querer não tem como desfazer no mesmo
 * controle.
 *
 * O valor escolhido é desenhado `aria-hidden`: o `Table` copia o texto visível
 * do cabeçalho para o `data-label` do cartão do celular, e sem isso cada célula
 * de tipo ganharia o rótulo "TipoRecesso" — que ainda mudaria a cada clique. O
 * `aria-label` do botão é quem conta o estado a quem usa leitor de tela.
 */
export function ThCiclo<V extends string>({
  coluna,
  rotulo,
  valor,
  rotuloDoValor,
  aoCiclar,
}: ThCicloProps<V>) {
  const ativa = valor !== ''
  const escolhido = ativa ? rotuloDoValor(valor) : 'todos'
  return (
    <th className={`th-ord th-ciclo${ativa ? ' ord-ativa' : ''}`} data-acento={coluna}>
      <Tooltip texto={ativa ? `Só ${escolhido.toLowerCase()}` : ''}>
        <button
          type="button"
          onClick={aoCiclar}
          aria-label={`${rotulo}: ${escolhido}. Clique para o próximo filtro.`}
        >
          {rotulo}
          {ativa && (
            <span className="th-ciclo-val" aria-hidden="true">
              {escolhido}
            </span>
          )}
        </button>
      </Tooltip>
    </th>
  )
}
