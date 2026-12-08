import { useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { CampoIntegrantes, type IntegrantesForm } from '../components/CampoIntegrantes'
import type { PessoaOrganograma } from '../lib'

/**
 * O CAMPO "INTEGRANTES" NO MODAL DA SQUAD — vincular e desvincular.
 *
 * O que só se vê montando o componente:
 *
 * 1. A lista de colaboradores está SEMPRE à vista, com quem é da squad
 *    marcado. Vincular é marcar; desvincular é desmarcar — sem um passo antes.
 * 2. Squad que segue o setor mostra o setor marcado. A primeira mexida fixa a
 *    lista a partir do que estava na tela, e o campo diz que ela deixou de se
 *    atualizar sozinha.
 * 3. Pessoa que está em outra squad vem com o nome dela ao lado, para ninguém
 *    ser posto em duas por descuido.
 * 4. Sem as pessoas carregadas, o campo avisa e não deixa mexer: vincular às
 *    cegas gravaria uma lista errada por cima da certa.
 */

const PESSOAS: PessoaOrganograma[] = [
  { id: 'ana', nome: 'Ana Souza', cargo: 'Vendedora', setor: 'Comercial' },
  { id: 'bia', nome: 'Bia Lima', cargo: 'SDR', setor: 'Comercial' },
  { id: 'caio', nome: 'Caio Dias', cargo: 'Designer', setor: 'Marketing' },
  { id: 'davi', nome: 'Davi Rocha', cargo: 'Desenvolvedor', setor: 'TI' },
]

const onChange = vi.fn<(valor: IntegrantesForm) => void>()

/** O campo é controlado: aqui o estado mora num pai mínimo, como na página. */
function Campo({
  inicial = { modo: 'setor', ids: [] },
  pessoas = PESSOAS,
  erro = '',
  emOutraSquad = new Map(),
}: {
  inicial?: IntegrantesForm
  pessoas?: PessoaOrganograma[] | null
  erro?: string
  emOutraSquad?: ReadonlyMap<string, string[]>
}) {
  const [valor, setValor] = useState(inicial)
  return (
    <CampoIntegrantes
      setor="Comercial"
      pessoas={pessoas}
      erro={erro}
      emOutraSquad={emOutraSquad}
      valor={valor}
      onChange={(v) => {
        setValor(v)
        onChange(v)
      }}
    />
  )
}

const caixa = (nome: RegExp) => screen.getByRole('checkbox', { name: nome })
const voltarAoSetor = () => screen.queryByRole('button', { name: 'Voltar a seguir o setor' })

beforeEach(() => {
  onChange.mockReset()
})

describe('campo Integrantes do modal da squad', () => {
  it('seguindo o setor, a lista já vem à vista com o setor vinculado', () => {
    render(<Campo />)
    expect(caixa(/Ana Souza/)).toBeChecked()
    expect(caixa(/Bia Lima/)).toBeChecked()
    expect(caixa(/Caio Dias/)).not.toBeChecked()
    expect(screen.getByText('2 integrantes vinculados')).toBeInTheDocument()
    expect(screen.getByText(/se atualiza sozinha/)).toBeInTheDocument()
    expect(voltarAoSetor()).toBeNull()
  })

  it('desvincular alguém de uma squad que segue o setor fixa a lista com o resto do setor', () => {
    render(<Campo />)
    fireEvent.click(caixa(/Bia Lima/))

    expect(onChange).toHaveBeenLastCalledWith({ modo: 'escolha', ids: ['ana'] })
    expect(caixa(/Bia Lima/)).not.toBeChecked()
    expect(screen.getByText('1 integrante vinculado')).toBeInTheDocument()
    // A partir daqui a lista é do RH — e o campo avisa.
    expect(screen.getByText(/não se atualiza mais sozinha/)).toBeInTheDocument()
  })

  it('vincular alguém de outro setor soma à squad', () => {
    render(<Campo />)
    fireEvent.click(caixa(/Caio Dias/))
    expect(onChange).toHaveBeenLastCalledWith({ modo: 'escolha', ids: ['ana', 'bia', 'caio'] })
  })

  it('com a lista escolhida, marcar e desmarcar muda a lista e a contagem acompanha', () => {
    render(<Campo inicial={{ modo: 'escolha', ids: ['ana'] }} />)
    expect(screen.getByText('1 integrante vinculado')).toBeInTheDocument()

    fireEvent.click(caixa(/Caio Dias/))
    expect(onChange).toHaveBeenLastCalledWith({ modo: 'escolha', ids: ['ana', 'caio'] })
    expect(screen.getByText('2 integrantes vinculados')).toBeInTheDocument()

    fireEvent.click(caixa(/Ana Souza/))
    expect(onChange).toHaveBeenLastCalledWith({ modo: 'escolha', ids: ['caio'] })
  })

  it('"Voltar a seguir o setor" desfaz a escolha', () => {
    render(<Campo inicial={{ modo: 'escolha', ids: ['caio'] }} />)
    fireEvent.click(voltarAoSetor() as HTMLElement)

    expect(onChange).toHaveBeenLastCalledWith({ modo: 'setor', ids: [] })
    expect(caixa(/Ana Souza/)).toBeChecked()
    expect(caixa(/Caio Dias/)).not.toBeChecked()
  })

  it('a busca filtra a lista sem desvincular quem ficou escondido', () => {
    render(<Campo inicial={{ modo: 'escolha', ids: ['ana'] }} />)
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'dias' } })

    expect(screen.getAllByRole('checkbox')).toHaveLength(1)
    expect(caixa(/Caio Dias/)).toBeInTheDocument()
    // Ana saiu da vista, não da squad.
    expect(screen.getByText('1 integrante vinculado')).toBeInTheDocument()
  })

  it('quem está em outra squad vem com o nome dela ao lado', () => {
    render(<Campo emOutraSquad={new Map([['caio', ['Hunters']]])} />)
    expect(caixa(/Caio Dias/)).toHaveAccessibleName(/Hunters/)
    expect(caixa(/Davi Rocha/)).not.toHaveAccessibleName(/Hunters/)
  })

  it('sem as pessoas carregadas, avisa e não deixa mexer', () => {
    render(<Campo pessoas={null} erro="Não foi possível carregar as pessoas." />)
    expect(screen.getByText('Não foi possível carregar as pessoas.')).toBeInTheDocument()
    expect(screen.queryAllByRole('checkbox')).toHaveLength(0)
    expect(screen.queryByRole('searchbox')).toBeNull()
  })
})
