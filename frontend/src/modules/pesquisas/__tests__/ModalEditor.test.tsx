import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { ModalEditor } from '../ModalEditor'
import type { Pergunta, Pesquisa } from '../lib'

/**
 * O CONSTRUTOR DE FORMULÁRIO.
 *
 * O que estes testes protegem é a MANIPULAÇÃO, não o desenho: reordenar de fato
 * reordena, excluir a opção do meio tira aquela opção (e não o texto da linha de
 * baixo), e o cabeçalho que a tela deixou de perguntar não é apagado do banco no
 * primeiro salvamento de uma pesquisa antiga.
 */

const { apiFetch } = vi.hoisted(() => ({ apiFetch: vi.fn() }))
vi.mock('../../../shared/services/api', () => ({ apiFetch }))

const PESQUISA: Pesquisa = {
  id: 'p1',
  nome: 'Pesquisa de Desligamento',
  descricao: 'Aplicada quando um colaborador é desligado.',
  alvo: 'setor',
  setor: 'Comercial',
  data_expiracao: '2026-12-31',
  status: 'ativa',
  mensagem_inicial: null,
  mensagem_final: null,
  criado_por: null,
  created_at: '2026-01-01T00:00:00Z',
}

function pergunta(over: Partial<Pergunta> & { id: string; texto: string }): Pergunta {
  return {
    pesquisa_id: 'p1',
    ordem: 0,
    tipo: 'texto',
    escala_min: null,
    escala_max: null,
    opcoes: null,
    ...over,
  }
}

function montar(props: Partial<Parameters<typeof ModalEditor>[0]> = {}) {
  return render(
    <ModalEditor
      pesquisa={null}
      perguntas={[]}
      aoFechar={vi.fn()}
      aoSalvo={vi.fn(async () => {})}
      {...props}
    />,
  )
}

/** Os títulos dos cards, na ordem em que estão empilhados na tela. */
function ordemDosCards(): string[] {
  return screen
    .getAllByRole('button', { expanded: false })
    .concat(screen.queryAllByRole('button', { expanded: true }))
    .map((b) => b.querySelector('.pqe-titulo')?.textContent ?? '')
}

beforeEach(() => {
  apiFetch.mockReset()
  apiFetch.mockResolvedValue({})
})

describe('lista de cards', () => {
  it('empilha uma pergunta por card, fechado, com o nome do formulário acima', () => {
    montar({
      pesquisa: PESQUISA,
      perguntas: [
        pergunta({ id: 'a', texto: 'Há quanto tempo você trabalhava aqui?' }),
        pergunta({ id: 'b', texto: 'Qual o principal motivo da saída?' }),
      ],
    })
    expect(screen.getByLabelText(/Nome do formulário/)).toHaveValue('Pesquisa de Desligamento')
    expect(ordemDosCards()).toEqual([
      'Há quanto tempo você trabalhava aqui?',
      'Qual o principal motivo da saída?',
    ])
    // Fechado: o enunciado editável só existe depois de abrir o card.
    expect(screen.queryByLabelText(/Enunciado/)).not.toBeInTheDocument()
  })

  it('clicar no card o expande', () => {
    montar({ pesquisa: PESQUISA, perguntas: [pergunta({ id: 'a', texto: 'Motivo da saída' })] })
    fireEvent.click(screen.getByRole('button', { name: /Pergunta 1: Motivo da saída/ }))
    expect(screen.getByLabelText(/Enunciado/)).toHaveValue('Motivo da saída')
  })

  it('o botão da linha exclui aquela pergunta, não a lista', () => {
    montar({
      pesquisa: PESQUISA,
      perguntas: [
        pergunta({ id: 'a', texto: 'Primeira' }),
        pergunta({ id: 'b', texto: 'Segunda' }),
      ],
    })
    fireEvent.click(screen.getByLabelText('Excluir pergunta 1'))
    expect(ordemDosCards()).toEqual(['Segunda'])
  })

  it('card novo nasce aberto — quem clicou em adicionar vai digitar agora', () => {
    montar()
    fireEvent.click(screen.getByRole('button', { name: /Adicionar pergunta/ }))
    expect(screen.getByLabelText(/Enunciado/)).toHaveValue('')
  })
})

describe('reordenar', () => {
  it('arrastar um card para cima troca a ordem das perguntas', () => {
    const { container } = montar({
      pesquisa: PESQUISA,
      perguntas: [
        pergunta({ id: 'a', texto: 'Primeira' }),
        pergunta({ id: 'b', texto: 'Segunda' }),
        pergunta({ id: 'c', texto: 'Terceira' }),
      ],
    })
    const cards = container.querySelectorAll('.pqe-card')
    fireEvent.dragStart(cards[2].querySelector('.pqe-card-h') as Element)
    fireEvent.dragOver(cards[0])
    fireEvent.drop(cards[0])
    expect(ordemDosCards()).toEqual(['Terceira', 'Primeira', 'Segunda'])
  })

  it('as setas do teclado movem o card em foco — arrastar não pode ser a única forma', () => {
    montar({
      pesquisa: PESQUISA,
      perguntas: [
        pergunta({ id: 'a', texto: 'Primeira' }),
        pergunta({ id: 'b', texto: 'Segunda' }),
      ],
    })
    fireEvent.keyDown(screen.getByRole('button', { name: /Pergunta 1: Primeira/ }), {
      key: 'ArrowDown',
    })
    expect(ordemDosCards()).toEqual(['Segunda', 'Primeira'])
  })

  it('a numeração dos cubos acompanha a nova ordem', () => {
    const { container } = montar({
      pesquisa: PESQUISA,
      perguntas: [
        pergunta({ id: 'a', texto: 'Primeira' }),
        pergunta({ id: 'b', texto: 'Segunda' }),
      ],
    })
    fireEvent.keyDown(screen.getByRole('button', { name: /Pergunta 1: Primeira/ }), {
      key: 'ArrowDown',
    })
    const cubos = [...container.querySelectorAll('.pqe-card .pqe-num')].map((e) => e.textContent)
    expect(cubos).toEqual(['1', '2'])
    expect(screen.getByRole('button', { name: /Pergunta 1: Segunda/ })).toBeInTheDocument()
  })
})

describe('opções de resposta', () => {
  function abrirEscolha() {
    montar({
      pesquisa: PESQUISA,
      perguntas: [
        pergunta({
          id: 'a',
          texto: 'Motivo da saída',
          tipo: 'multipla_escolha',
          opcoes: ['Remuneração', 'Liderança', 'Crescimento'],
        }),
      ],
    })
    fireEvent.click(screen.getByRole('button', { name: /Pergunta 1: Motivo da saída/ }))
  }

  it('o card aberto mostra cada opção numerada, com barra e botão de excluir', () => {
    abrirEscolha()
    expect(screen.getByLabelText('Opção 1')).toHaveValue('Remuneração')
    expect(screen.getByLabelText('Opção 3')).toHaveValue('Crescimento')
    expect(screen.getByLabelText('Excluir opção 2')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Adicionar opção/ })).toBeInTheDocument()
  })

  it('excluir a opção do meio tira aquela opção — as de baixo não sobem de texto', () => {
    abrirEscolha()
    fireEvent.click(screen.getByLabelText('Excluir opção 2'))
    expect(screen.getByLabelText('Opção 1')).toHaveValue('Remuneração')
    expect(screen.getByLabelText('Opção 2')).toHaveValue('Crescimento')
    expect(screen.queryByLabelText('Opção 3')).not.toBeInTheDocument()
  })

  it('adicionar opção acrescenta uma barra em branco no fim', () => {
    abrirEscolha()
    fireEvent.click(screen.getByRole('button', { name: /Adicionar opção/ }))
    expect(screen.getByLabelText('Opção 4')).toHaveValue('')
  })

  it('só o tipo de escolha mostra as opções — escala mostra mínimo e máximo', () => {
    montar({ pesquisa: PESQUISA, perguntas: [pergunta({ id: 'a', texto: 'Nota' })] })
    fireEvent.click(screen.getByRole('button', { name: /Pergunta 1: Nota/ }))
    expect(screen.queryByRole('button', { name: /Adicionar opção/ })).not.toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Tipo da pergunta 1'), {
      target: { value: 'escala' },
    })
    expect(screen.getByLabelText('Escala mínima da pergunta 1')).toHaveValue(0)
    fireEvent.change(screen.getByLabelText('Tipo da pergunta 1'), {
      target: { value: 'selecao' },
    })
    expect(screen.getByRole('button', { name: /Adicionar opção/ })).toBeInTheDocument()
  })
})

describe('salvar', () => {
  it('formulário novo grava só nome e perguntas; o resto do cabeçalho vai null', async () => {
    montar()
    fireEvent.change(screen.getByLabelText(/Nome do formulário/), {
      target: { value: 'Clima 2º semestre' },
    })
    fireEvent.click(screen.getByRole('button', { name: /Pergunta 1:/ }))
    fireEvent.change(screen.getByLabelText(/Enunciado/), {
      target: { value: 'Como você avalia a liderança?' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Criar formulário' }))

    await vi.waitFor(() => expect(apiFetch).toHaveBeenCalled())
    const [rota, init] = apiFetch.mock.calls[0]
    expect(rota).toBe('/api/pesquisas')
    expect(init.method).toBe('POST')
    expect(JSON.parse(init.body)).toEqual({
      nome: 'Clima 2º semestre',
      descricao: null,
      alvo: 'empresa',
      setor: null,
      data_expiracao: null,
      status: 'ativa',
      // As duas mensagens do formulário (0103) — vazias, viajam como null.
      mensagem_inicial: null,
      mensagem_final: null,
      perguntas: [
        { texto: 'Como você avalia a liderança?', tipo: 'escala', escala_min: 0, escala_max: 10 },
      ],
    })
  })

  /**
   * A tela deixou de perguntar alvo, setor e prazo. Se o PUT mandasse null
   * nesses campos, salvar o questionário de uma pesquisa do Comercial a
   * transformaria, calada, em pesquisa de toda a empresa.
   */
  it('editar preserva o alvo, o setor e o prazo que a tela não mostra mais', async () => {
    montar({ pesquisa: PESQUISA, perguntas: [pergunta({ id: 'a', texto: 'Motivo da saída' })] })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar formulário' }))

    await vi.waitFor(() => expect(apiFetch).toHaveBeenCalled())
    const [rota, init] = apiFetch.mock.calls[0]
    expect(rota).toBe('/api/pesquisas/p1')
    expect(init.method).toBe('PUT')
    expect(JSON.parse(init.body)).toMatchObject({
      alvo: 'setor',
      setor: 'Comercial',
      data_expiracao: '2026-12-31',
      descricao: 'Aplicada quando um colaborador é desligado.',
    })
  })

  it('a ordem dos cards na tela é a ordem enviada ao banco', async () => {
    montar({
      pesquisa: PESQUISA,
      perguntas: [
        pergunta({ id: 'a', texto: 'Primeira' }),
        pergunta({ id: 'b', texto: 'Segunda' }),
      ],
    })
    fireEvent.keyDown(screen.getByRole('button', { name: /Pergunta 1: Primeira/ }), {
      key: 'ArrowDown',
    })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar formulário' }))

    await vi.waitFor(() => expect(apiFetch).toHaveBeenCalled())
    const enviado = JSON.parse(apiFetch.mock.calls[0][1].body)
    expect(enviado.perguntas.map((p: { texto: string }) => p.texto)).toEqual([
      'Segunda',
      'Primeira',
    ])
  })

  it('não chama a API quando um card está sem enunciado, e diz qual é', () => {
    montar({ pesquisa: PESQUISA, perguntas: [pergunta({ id: 'a', texto: 'Primeira' })] })
    fireEvent.click(screen.getByRole('button', { name: /Adicionar pergunta/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Salvar formulário' }))
    expect(screen.getByText('Informe o enunciado da pergunta 2.')).toBeInTheDocument()
    expect(apiFetch).not.toHaveBeenCalled()
  })
})

describe('excluir o formulário', () => {
  it('o botão fica no topo do form, e só quando o formulário já existe', () => {
    const aoExcluir = vi.fn(async () => {})
    const { unmount, container } = montar({ pesquisa: PESQUISA, perguntas: [], aoExcluir })
    const topo = container.querySelector('.pqe-topo') as HTMLElement
    fireEvent.click(within(topo).getByRole('button', { name: /Excluir formulário/ }))
    expect(aoExcluir).toHaveBeenCalled()

    unmount()
    montar({ aoExcluir })
    expect(screen.queryByRole('button', { name: /Excluir formulário/ })).not.toBeInTheDocument()
  })
})
