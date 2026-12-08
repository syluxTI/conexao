import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import FormularioSaidaPage from '../pages/FormularioSaidaPage'

/**
 * NENHUMA PERGUNTA EM BRANCO no formulário do link de saída.
 *
 * O RH marca "obrigatória" pergunta por pergunta no editor, e essa marca vale
 * para a pesquisa de clima. No LINK DE SAÍDA ela não vale: ali toda pergunta é
 * obrigatória, marcada ou não. A entrevista de desligamento é respondida UMA
 * vez na vida da pessoa, e logo depois o acesso dela cai — pergunta pulada ali
 * não tem segunda chance de ser respondida.
 *
 * O que estes testes protegem:
 *
 *   • não existe caminho que avance sem resposta — nem pelo "Continuar", nem
 *     pelo "Finalizar";
 *   • a tela DIZ que a pergunta é obrigatória, em vez de só desabilitar o botão
 *     e deixar quem responde procurando o que falta;
 *   • o envio leva um item por pergunta;
 *   • e a trava não vira armadilha: a pergunta de escolha que o RH cadastrou
 *     SEM opções (as três importadas do portal anterior) não prende ninguém
 *     numa tela sem nada para marcar.
 */

const { apiFetch, auth } = vi.hoisted(() => ({
  apiFetch: vi.fn(),
  auth: {
    session: { user: { id: 'u1' } } as unknown,
    loading: false,
    signIn: vi.fn(async () => ({ error: null })),
    signOut: vi.fn(async () => {}),
  },
}))

vi.mock('../../../shared/services/api', () => ({ apiFetch }))
vi.mock('../../auth/useAuth', () => ({ useAuth: () => auth }))

/** Responde cada rota como o backend responderia. */
function backend(perguntas: unknown[]) {
  apiFetch.mockImplementation(async (rota: string) => {
    if (rota.startsWith('/api/public/saida/')) {
      return { primeiro_nome: 'Ana', formulario: 'Pesquisa de Desligamento' }
    }
    if (rota === '/api/saida-form/tok123') {
      return {
        formulario: {
          id: 'p1',
          nome: 'Pesquisa de Desligamento',
          descricao: null,
          mensagem_inicial: null,
          mensagem_final: null,
        },
        perguntas,
        respondido: false,
      }
    }
    return { ok: true }
  })
}

function montar() {
  return render(
    <MemoryRouter initialEntries={['/saida/tok123/ana-souza']}>
      <Routes>
        <Route path="/saida/:token/:nome" element={<FormularioSaidaPage />} />
      </Routes>
    </MemoryRouter>,
  )
}

function pergunta(over: Record<string, unknown> = {}) {
  return {
    id: 'q1',
    ordem: 0,
    texto: 'Pergunta',
    tipo: 'texto',
    escala_min: null,
    escala_max: null,
    opcoes: null,
    ...over,
  }
}

/** O corpo que foi para a rota de gravação, ou undefined se nada foi enviado. */
function envio(): { itens: unknown[] } | undefined {
  const chamada = apiFetch.mock.calls.find((c) => c[0] === '/api/saida-form/tok123/responder')
  return chamada == null ? undefined : JSON.parse(chamada[1].body)
}

beforeEach(() => {
  apiFetch.mockReset()
  auth.session = { user: { id: 'u1' } }
  auth.signOut.mockClear()
})

describe('a múltipla seleção exige ao menos uma marcada', () => {
  const multipla = pergunta({
    tipo: 'selecao_multipla',
    texto: 'O que pesou na sua saída?',
    opcoes: ['Remuneração', 'Liderança'],
  })

  it('não envia nada com nenhuma opção marcada', async () => {
    backend([multipla])
    montar()
    await screen.findByText('O que pesou na sua saída?')
    const finalizar = screen.getByRole('button', { name: /Finalizar/ })
    expect(finalizar).toBeDisabled()
    fireEvent.click(finalizar)
    expect(envio()).toBeUndefined()
  })

  it('diz que a pergunta é obrigatória, em vez de só travar o botão', async () => {
    backend([multipla])
    montar()
    await screen.findByText('O que pesou na sua saída?')
    expect(screen.getByText(/ao menos uma opção/i)).toBeInTheDocument()
    expect(screen.getByText(/obrigatória/i)).toBeInTheDocument()
  })

  it('uma marcada já libera o envio', async () => {
    backend([multipla])
    montar()
    await screen.findByText('O que pesou na sua saída?')
    fireEvent.click(screen.getByRole('button', { name: /Liderança/ }))
    fireEvent.click(screen.getByRole('button', { name: /Finalizar/ }))
    await screen.findByText(/Obrigado, Ana/)
    expect(envio()).toEqual({ itens: [{ pergunta_id: 'q1', valor_opcoes: ['Liderança'] }] })
  })
})

describe('a pergunta de número', () => {
  const numero = pergunta({ tipo: 'numero', texto: 'Quantos anos de casa?' })

  /**
   * ESTA ERA A PORTA TRANCADA, e não uma pergunta pulável: o campo de número
   * escrevia em `texto`, e "respondida" cobra `valor`. O "Finalizar" ficava
   * desabilitado para sempre, com a pessoa já desligada presa na tela.
   */
  it('aceita o número digitado e libera o envio', async () => {
    backend([numero])
    montar()
    await screen.findByText('Quantos anos de casa?')
    const campo = screen.getByLabelText('Quantos anos de casa?')
    expect(screen.getByRole('button', { name: /Finalizar/ })).toBeDisabled()
    fireEvent.change(campo, { target: { value: '7' } })
    fireEvent.click(screen.getByRole('button', { name: /Finalizar/ }))
    await screen.findByText(/Obrigado, Ana/)
    expect(envio()).toEqual({ itens: [{ pergunta_id: 'q1', valor_num: 7 }] })
  })

  it('o que não é número não passa por resposta', async () => {
    backend([numero])
    montar()
    await screen.findByText('Quantos anos de casa?')
    fireEvent.change(screen.getByLabelText('Quantos anos de casa?'), { target: { value: 'uns' } })
    expect(screen.getByRole('button', { name: /Finalizar/ })).toBeDisabled()
  })
})

describe('texto e data também são obrigatórios', () => {
  it('texto em branco não finaliza; só espaço também não', async () => {
    backend([pergunta({ tipo: 'resposta_longa', texto: 'Quer deixar um recado?' })])
    montar()
    await screen.findByText('Quer deixar um recado?')
    expect(screen.getByRole('button', { name: /Finalizar/ })).toBeDisabled()
    fireEvent.change(screen.getByLabelText('Quer deixar um recado?'), { target: { value: '   ' } })
    expect(screen.getByRole('button', { name: /Finalizar/ })).toBeDisabled()
  })

  it('data vazia não finaliza', async () => {
    backend([pergunta({ tipo: 'data', texto: 'Quando você decidiu sair?' })])
    montar()
    await screen.findByText('Quando você decidiu sair?')
    expect(screen.getByRole('button', { name: /Finalizar/ })).toBeDisabled()
  })
})

describe('o caminho inteiro', () => {
  it('toda pergunta sai no envio — uma resposta por enunciado', async () => {
    backend([
      pergunta({ id: 'q1', tipo: 'multipla_escolha', texto: 'Motivo?', opcoes: ['Trajeto'] }),
      pergunta({
        id: 'q2',
        ordem: 1,
        tipo: 'escala',
        texto: 'Nota?',
        escala_min: 0,
        escala_max: 10,
      }),
      pergunta({ id: 'q3', ordem: 2, tipo: 'resposta_curta', texto: 'O que melhorar?' }),
    ])
    montar()
    await screen.findByText('Motivo?')
    fireEvent.click(screen.getByRole('button', { name: /Trajeto/ }))
    await screen.findByText('Nota?')
    fireEvent.click(screen.getByRole('button', { name: '6' }))
    await screen.findByText('O que melhorar?')
    fireEvent.change(screen.getByLabelText('O que melhorar?'), { target: { value: 'o café' } })
    fireEvent.click(screen.getByRole('button', { name: /Finalizar/ }))
    await screen.findByText(/Obrigado, Ana/)
    expect(envio()!.itens).toHaveLength(3)
  })
})

/**
 * A TRAVA NÃO PODE VIRAR ARMADILHA.
 *
 * Pergunta de escolha sem opções cadastradas não tem o que marcar — exigir
 * resposta dela prenderia na tela alguém que já está desligado, sem RH do outro
 * lado e sem botão de sair. A tela diz o que aconteceu e deixa seguir.
 */
describe('a pergunta que ninguém consegue responder', () => {
  const semOpcoes = pergunta({ tipo: 'selecao', texto: 'Como soube da vaga?', opcoes: [] })

  it('não prende quem responde: dá para seguir e concluir', async () => {
    backend([semOpcoes])
    montar()
    await screen.findByText('Como soube da vaga?')
    expect(screen.getByText(/sem opções de resposta/i)).toBeInTheDocument()
    const finalizar = screen.getByRole('button', { name: /Finalizar/ })
    expect(finalizar).toBeEnabled()
    fireEvent.click(finalizar)
    await screen.findByText(/Obrigado, Ana/)
    expect(envio()).toEqual({ itens: [] })
  })

  it('e não oferece campo de texto no lugar das opções que faltam', async () => {
    backend([semOpcoes])
    montar()
    await screen.findByText('Como soube da vaga?')
    expect(screen.queryByLabelText('Como soube da vaga?')).not.toBeInTheDocument()
  })
})
