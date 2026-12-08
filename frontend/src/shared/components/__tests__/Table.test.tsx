import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { Table } from '../Table'

/**
 * No celular a tabela vira cartão: cada célula ganha o rótulo da coluna do lado.
 *
 * O rótulo já existe no `<th>` — o que faltava era ele chegar até a célula. O
 * `Table` carimba `data-label` em cada `<td>`, e o CSS o desenha com
 * `content: attr(data-label)`. Testar aqui é o que segura a parte que falha
 * CALADA: sem o carimbo, o celular mostra uma pilha de valores sem dizer o que
 * é cada um — pior do que a rolagem lateral que existia antes.
 */

function Simples() {
  return (
    <Table>
      <thead>
        <tr>
          <th>Nome</th>
          <th>Setor</th>
          <th>Situação</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>Ana Lima</td>
          <td>Marketing</td>
          <td>Ativa</td>
        </tr>
      </tbody>
    </Table>
  )
}

function rotulos(): (string | null)[] {
  return [...document.querySelectorAll('tbody td')].map((td) => td.getAttribute('data-label'))
}

describe('Table · rótulo da coluna em cada célula', () => {
  it('carimba o cabeçalho na célula da mesma posição', () => {
    render(<Simples />)
    expect(rotulos()).toEqual(['Nome', 'Setor', 'Situação'])
  })

  it('o enfeite `aria-hidden` do cabeçalho não entra no rótulo', () => {
    // É o caso real do cabeçalho que ordena: a bolha do `Tooltip` mora dentro
    // do <th> e escreve "Crescente". Pelo `textContent` cru, o cartão do
    // celular mostraria "ValorCrescente" ao lado de cada número — e o rótulo
    // mudaria a cada clique no cabeçalho.
    render(
      <Table>
        <thead>
          <tr>
            <th>
              <span>
                <button type="button">Valor</button>
                <span aria-hidden="true">Crescente</span>
              </span>
            </th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>R$ 125,00</td>
          </tr>
        </tbody>
      </Table>,
    )
    expect(rotulos()).toEqual(['Valor'])
  })

  it('não carimba a linha de "nenhum registro" — ela ocupa a largura toda', () => {
    // É o formato dos 26 `colSpan` do portal: uma célula só, que não corresponde
    // a coluna nenhuma. Carimbada, ela apareceria como "Nome: nenhum registro".
    render(
      <Table>
        <thead>
          <tr>
            <th>Nome</th>
            <th>Setor</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td colSpan={2}>Nenhum registro encontrado.</td>
          </tr>
        </tbody>
      </Table>,
    )
    expect(rotulos()).toEqual([null])
  })

  it('recarimba quando as linhas mudam — as listas são filtradas o tempo todo', () => {
    function Lista() {
      const [nomes, setNomes] = useState(['Ana Lima'])
      return (
        <>
          <button type="button" onClick={() => setNomes(['Caio Reis', 'Dulce Martins'])}>
            filtrar
          </button>
          <Table>
            <thead>
              <tr>
                <th>Nome</th>
                <th>Setor</th>
              </tr>
            </thead>
            <tbody>
              {nomes.map((n) => (
                <tr key={n}>
                  <td>{n}</td>
                  <td>Comercial</td>
                </tr>
              ))}
            </tbody>
          </Table>
        </>
      )
    }
    render(<Lista />)
    fireEvent.click(screen.getByText('filtrar'))
    expect(rotulos()).toEqual(['Nome', 'Setor', 'Nome', 'Setor'])
  })

  it('`scroll` mantém a tabela rolando de lado, sem carimbo', () => {
    // Escape para as tabelas de COMPARAÇÃO, onde a coluna ao lado é o sentido da
    // tabela e empilhar destrói a leitura.
    render(
      <Table scroll>
        <thead>
          <tr>
            <th>Mês</th>
            <th>Saídas</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Janeiro</td>
            <td>2</td>
          </tr>
        </tbody>
      </Table>,
    )
    expect(rotulos()).toEqual([null, null])
    expect(document.querySelector('.tbl-wrap')?.className).toContain('so-rolagem')
  })
})
