import { describe, expect, it } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import PaginasResumo, {
  POR_PAGINA,
  inicioDaJanela,
  totalDePaginas,
} from '../components/PaginasResumo'
import type { CartaoResumo } from '../lib'

/**
 * A PAGINAÇÃO DO "RESUMO DAS RESPOSTAS" — seis perguntas por página.
 *
 * Era um carrossel de um cartão à vista. Comparar a pergunta 3 com a 4 custava
 * uma virada e a memória de quem olhava; em seis por página, lado a lado, as
 * perguntas vizinhas se leem juntas — que é como o RH percorre a entrevista.
 *
 * SEIS, e não cinco: a grade dá três colunas no portal, e seis fecha duas
 * fileiras cheias. Com cinco, a segunda fileira abria com um buraco.
 *
 * O ranking em si é testado em `resumoDasRespostas.test.ts`, sobre as funções
 * puras — aqui não se calcula nada. O que se cobre é o RECORTE: quantos cartões
 * cada página mostra, o que sobra na última, e a navegação entre elas.
 *
 * Os cartões chegam como HTML pronto (o mesmo que vai ao PDF), então o teste
 * monta um markup mínimo: quem garante o conteúdo deles é o teste do `lib`.
 */

function cartoes(n: number): CartaoResumo[] {
  return Array.from({ length: n }, (_, i) => ({
    ordem: i + 1,
    titulo: `Pergunta ${i + 1}`,
    html: `<div class="pa-card full pa-rr"><h3>${i + 1}. Pergunta ${i + 1}</h3></div>`,
  }))
}

/** Os títulos à vista, na ordem — só a página atual está no DOM. */
function visiveis(): string[] {
  return screen.getAllByRole('heading').map((h) => h.textContent ?? '')
}

/** Os números de página desenhados, na ordem. */
function numeros(): string[] {
  return [...screen.getByLabelText('Páginas do resumo').querySelectorAll('button')].map(
    (b) => b.textContent ?? '',
  )
}

describe('totalDePaginas', () => {
  it('arredonda para cima: o resto também é uma página', () => {
    // 27 perguntas = quatro páginas cheias de 6 e três na quinta.
    expect(totalDePaginas(27)).toBe(5)
    expect(totalDePaginas(24)).toBe(4)
    expect(totalDePaginas(1)).toBe(1)
  })

  it('lista vazia não tem página nenhuma', () => {
    expect(totalDePaginas(0)).toBe(0)
  })
})

describe('inicioDaJanela', () => {
  it('centraliza a janela na página atual', () => {
    expect(inicioDaJanela(10, 26)).toBe(7)
  })

  it('não passa do começo nem do fim da lista', () => {
    expect(inicioDaJanela(0, 26)).toBe(0)
    expect(inicioDaJanela(1, 26)).toBe(0)
    expect(inicioDaJanela(25, 26)).toBe(19)
  })

  it('mostra tudo quando cabe', () => {
    expect(inicioDaJanela(2, 3)).toBe(0)
  })
})

describe('paginação do resumo das respostas', () => {
  it('mostra seis perguntas por página — duas fileiras cheias de três', () => {
    render(<PaginasResumo cartoes={cartoes(27)} />)
    expect(POR_PAGINA).toBe(6)
    expect(visiveis()).toEqual([
      '1. Pergunta 1',
      '2. Pergunta 2',
      '3. Pergunta 3',
      '4. Pergunta 4',
      '5. Pergunta 5',
      '6. Pergunta 6',
    ])
  })

  it('só a página atual fica no DOM — nada escondido atrás', () => {
    render(<PaginasResumo cartoes={cartoes(27)} />)
    expect(screen.getAllByRole('heading', { hidden: true })).toHaveLength(6)
  })

  it('avança e volta pela navegação', () => {
    render(<PaginasResumo cartoes={cartoes(27)} />)
    fireEvent.click(screen.getByRole('button', { name: 'Próxima página' }))
    expect(visiveis()[0]).toBe('7. Pergunta 7')
    fireEvent.click(screen.getByRole('button', { name: 'Página anterior' }))
    expect(visiveis()[0]).toBe('1. Pergunta 1')
  })

  it('a última página mostra só o que sobrou', () => {
    render(<PaginasResumo cartoes={cartoes(27)} />)
    fireEvent.click(screen.getByRole('button', { name: 'Página 5' }))
    expect(visiveis()).toEqual(['25. Pergunta 25', '26. Pergunta 26', '27. Pergunta 27'])
  })

  it('não gira em círculo: a seta morre na ponta', () => {
    render(<PaginasResumo cartoes={cartoes(27)} />)
    expect(screen.getByRole('button', { name: 'Página anterior' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Página 5' }))
    expect(screen.getByRole('button', { name: 'Próxima página' })).toBeDisabled()
  })

  it('marca a página atual para quem vê e para o leitor de tela', () => {
    render(<PaginasResumo cartoes={cartoes(27)} />)
    fireEvent.click(screen.getByRole('button', { name: 'Página 3' }))
    const atual = screen.getByRole('button', { name: 'Página 3' })
    expect(atual).toHaveAttribute('aria-current', 'true')
    expect(atual).toHaveAttribute('data-atual', 'true')
  })

  it('diz a FAIXA de perguntas à vista, não a posição de um cartão', () => {
    render(<PaginasResumo cartoes={cartoes(27)} />)
    expect(within(screen.getByRole('status')).getByText('1–6 de 27')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Página 5' }))
    expect(within(screen.getByRole('status')).getByText('25–27 de 27')).toBeInTheDocument()
  })

  it('anda com as setas do teclado', () => {
    render(<PaginasResumo cartoes={cartoes(27)} />)
    const lista = screen.getByRole('group', { name: 'Cartões das perguntas' })
    fireEvent.keyDown(lista, { key: 'ArrowRight' })
    expect(visiveis()[0]).toBe('7. Pergunta 7')
    fireEvent.keyDown(lista, { key: 'ArrowLeft' })
    expect(visiveis()[0]).toBe('1. Pergunta 1')
  })

  it('a troca de página remonta os cartões — é o que faz a animação tocar de novo', () => {
    /*
     * A animação de entrada é CSS no `.pa-pag-item`, e animação só reinicia em
     * elemento NOVO. A `key` de cada cartão é a `ordem` da pergunta, e nenhuma
     * ordem se repete entre páginas: virar a página sempre monta nós novos.
     * Trocar essa `key` pelo índice na página (0..5) reaproveitaria os mesmos
     * seis nós, e a página seguinte entraria estática — sem erro e sem log.
     */
    render(<PaginasResumo cartoes={cartoes(27)} />)
    const antes = screen.getAllByRole('heading')[0]
    fireEvent.click(screen.getByRole('button', { name: 'Próxima página' }))
    expect(screen.getAllByRole('heading')[0]).not.toBe(antes)
  })

  it('nunca desenha mais de sete números de página', () => {
    // 60 perguntas = dez páginas. A janela desliza com a atual, como a
    // indexação do carrossel fazia: é a conta que silenciosamente volta a
    // desenhar tudo se a entrevista crescer.
    render(<PaginasResumo cartoes={cartoes(60)} />)
    expect(numeros()).toEqual(['1', '2', '3', '4', '5', '6', '7'])
    fireEvent.click(screen.getByRole('button', { name: 'Página 7' }))
    expect(numeros()).toEqual(['4', '5', '6', '7', '8', '9', '10'])
  })

  it('cabendo tudo numa página, não há navegação para mostrar', () => {
    render(<PaginasResumo cartoes={cartoes(4)} />)
    expect(visiveis()).toHaveLength(4)
    expect(screen.queryByRole('button', { name: 'Próxima página' })).toBeNull()
    expect(screen.queryByLabelText('Páginas do resumo')).toBeNull()
  })

  it('o tamanho da página é ajustável por quem monta a seção', () => {
    render(<PaginasResumo cartoes={cartoes(27)} porPagina={10} />)
    expect(visiveis()).toHaveLength(10)
    expect(within(screen.getByRole('status')).getByText('1–10 de 27')).toBeInTheDocument()
  })

  it('sem cartão nenhum, não desenha nada', () => {
    const { container } = render(<PaginasResumo cartoes={[]} />)
    expect(container.firstChild).toBeNull()
  })
})
