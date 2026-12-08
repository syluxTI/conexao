import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { ModalEditor } from '../ModalEditor'
import type { Pergunta, Pesquisa } from '../lib'

/**
 * AS DUAS MENSAGENS DO FORMULÁRIO — a de abertura e a de encerramento.
 *
 * Quem responde a pesquisa de desligamento chega por um link e cai direto na
 * primeira pergunta. As mensagens são o que dá contexto antes disso e o que se
 * diz depois, e quem escreve as duas é o RH, aqui no editor — não o programador,
 * dentro do componente da página pública.
 *
 * O que estes testes protegem é o TRÂNSITO do texto: o que foi digitado chega no
 * corpo do pedido, e o que já estava gravado volta nos campos. Mensagem que o RH
 * escreve e o salvamento não leva junto é pior que mensagem que não existe —
 * ele acredita que a pessoa vai ler algo que nunca foi gravado.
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
  mensagem_inicial: 'Antes de começar: leia com calma.',
  mensagem_final: 'Obrigado por responder com sinceridade.',
  criado_por: null,
  created_at: '2026-01-01T00:00:00Z',
}

const PERGUNTA: Pergunta = {
  id: 'a',
  pesquisa_id: 'p1',
  ordem: 0,
  texto: 'Qual o principal motivo da saída?',
  tipo: 'texto',
  escala_min: null,
  escala_max: null,
  opcoes: null,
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

/** O corpo do único pedido que o salvamento disparou. */
function corpoEnviado(): Record<string, unknown> {
  return JSON.parse(apiFetch.mock.calls[0][1].body)
}

beforeEach(() => {
  apiFetch.mockReset()
  apiFetch.mockResolvedValue({})
})

describe('os campos no editor', () => {
  it('oferece as duas mensagens logo abaixo do nome do formulário', () => {
    montar()
    const campos = Array.from(
      document.querySelectorAll('.pqe-topo input, .pqe-topo textarea'),
    ).map((c) => c.getAttribute('id'))
    expect(campos).toEqual(['pqe-nome', 'pqe-msg-inicial', 'pqe-msg-final'])
  })

  it('traz as mensagens já gravadas para quem está editando', () => {
    montar({ pesquisa: PESQUISA, perguntas: [PERGUNTA] })
    expect(screen.getByLabelText(/Mensagem de abertura/)).toHaveValue(
      'Antes de começar: leia com calma.',
    )
    expect(screen.getByLabelText(/Mensagem de encerramento/)).toHaveValue(
      'Obrigado por responder com sinceridade.',
    )
  })

  it('no formulário novo as duas nascem vazias', () => {
    montar()
    expect(screen.getByLabelText(/Mensagem de abertura/)).toHaveValue('')
    expect(screen.getByLabelText(/Mensagem de encerramento/)).toHaveValue('')
  })
})

describe('o que o salvamento leva', () => {
  it('manda as duas mensagens que o RH digitou no formulário novo', () => {
    montar()
    fireEvent.change(screen.getByLabelText(/Nome do formulário/), {
      target: { value: 'Pesquisa de Desligamento' },
    })
    fireEvent.change(screen.getByLabelText(/Mensagem de abertura/), {
      target: { value: 'Esta conversa é confidencial.' },
    })
    fireEvent.change(screen.getByLabelText(/Mensagem de encerramento/), {
      target: { value: 'Boa sorte no que vem agora.' },
    })
    fireEvent.click(screen.getByRole('button', { name: /Pergunta 1:/ }))
    fireEvent.change(screen.getByLabelText(/Enunciado/), { target: { value: 'Por que saiu?' } })
    fireEvent.click(screen.getByRole('button', { name: 'Criar formulário' }))

    expect(corpoEnviado()).toMatchObject({
      mensagem_inicial: 'Esta conversa é confidencial.',
      mensagem_final: 'Boa sorte no que vem agora.',
    })
  })

  it('mensagem em branco viaja como null — e não como string vazia', () => {
    montar()
    fireEvent.change(screen.getByLabelText(/Nome do formulário/), { target: { value: 'Clima' } })
    fireEvent.click(screen.getByRole('button', { name: /Pergunta 1:/ }))
    fireEvent.change(screen.getByLabelText(/Enunciado/), { target: { value: 'Como vai?' } })
    fireEvent.click(screen.getByRole('button', { name: 'Criar formulário' }))

    expect(corpoEnviado()).toMatchObject({ mensagem_inicial: null, mensagem_final: null })
  })

  /**
   * Apagar o campo é um ATO: quem limpa a mensagem quer que ela pare de
   * aparecer. O caminho é o mesmo do campo que nunca foi preenchido — null —,
   * senão a página pública mostraria uma tela de abertura em branco.
   */
  it('apagar a mensagem gravada a remove de verdade', () => {
    montar({ pesquisa: PESQUISA, perguntas: [PERGUNTA] })
    fireEvent.change(screen.getByLabelText(/Mensagem de abertura/), { target: { value: '   ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar formulário' }))

    expect(corpoEnviado()).toMatchObject({
      mensagem_inicial: null,
      mensagem_final: 'Obrigado por responder com sinceridade.',
    })
  })
})
