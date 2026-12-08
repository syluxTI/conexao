import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { CampoArquivo } from '../CampoArquivo'
import { Field } from '../Field'

/**
 * O SELETOR DE ARQUIVO PRECISA SE PARECER COM UM BOTÃO.
 *
 * O `<input type="file">` cru desenha "Procurar… Nenhum arquivo selecionado":
 * texto cinza, sem borda, sem cursor de mão. Ninguém lê aquilo como algo
 * clicável, e o campo passava despercebido na tela de reembolso.
 *
 * O jeito da casa (nascido em Minha conta) é esconder o controle nativo e pôr
 * um botão de verdade na frente. Estes testes fixam esse contrato.
 */

const pdf = () => new File(['x'], 'nota-fiscal.pdf', { type: 'application/pdf' })

describe('o botão no lugar do controle nativo', () => {
  it('desenha um botão de verdade, e não o texto solto do navegador', () => {
    render(<CampoArquivo id="c" arquivo={null} onEscolher={vi.fn()} />)
    expect(screen.getByRole('button', { name: /Escolher arquivo/ })).toBeInTheDocument()
  })

  it('esconde o controle nativo — quem clica é o botão', () => {
    const { container } = render(<CampoArquivo id="c" arquivo={null} onEscolher={vi.fn()} />)
    const nativo = container.querySelector('input[type="file"]') as HTMLInputElement
    expect(nativo).toBeTruthy()
    expect(nativo.hidden).toBe(true)
  })

  it('abre o seletor nativo quando o botão é clicado', () => {
    const { container } = render(<CampoArquivo id="c" arquivo={null} onEscolher={vi.fn()} />)
    const nativo = container.querySelector('input[type="file"]') as HTMLInputElement
    const abriu = vi.spyOn(nativo, 'click')
    fireEvent.click(screen.getByRole('button', { name: /Escolher arquivo/ }))
    expect(abriu).toHaveBeenCalled()
  })

  it('aceita outro rótulo, para a tela dizer o que está pedindo', () => {
    render(<CampoArquivo id="c" arquivo={null} onEscolher={vi.fn()} rotulo="Escolher comprovante" />)
    expect(screen.getByRole('button', { name: /Escolher comprovante/ })).toBeInTheDocument()
  })
})

describe('o que o campo informa', () => {
  it('diz que nada foi escolhido enquanto está vazio', () => {
    render(<CampoArquivo id="c" arquivo={null} onEscolher={vi.fn()} />)
    expect(screen.getByText('Nenhum arquivo')).toBeInTheDocument()
  })

  it('mostra o nome do arquivo depois da escolha', () => {
    render(<CampoArquivo id="c" arquivo={pdf()} onEscolher={vi.fn()} />)
    expect(screen.getByText('nota-fiscal.pdf')).toBeInTheDocument()
    expect(screen.queryByText('Nenhum arquivo')).not.toBeInTheDocument()
  })

  it('entrega o arquivo escolhido a quem o pediu', () => {
    const aoEscolher = vi.fn()
    const { container } = render(<CampoArquivo id="c" arquivo={null} onEscolher={aoEscolher} />)
    const nativo = container.querySelector('input[type="file"]') as HTMLInputElement
    const arquivo = pdf()
    fireEvent.change(nativo, { target: { files: [arquivo] } })
    expect(aoEscolher).toHaveBeenCalledWith(arquivo)
  })

  it('devolve null quando a escolha é cancelada — o campo volta a ficar vazio', () => {
    const aoEscolher = vi.fn()
    const { container } = render(<CampoArquivo id="c" arquivo={null} onEscolher={aoEscolher} />)
    fireEvent.change(container.querySelector('input[type="file"]') as HTMLInputElement, {
      target: { files: [] },
    })
    expect(aoEscolher).toHaveBeenCalledWith(null)
  })

  it('deixa trocar o arquivo já escolhido — reescolher o mesmo dispara change', () => {
    // Sem limpar o value, escolher DE NOVO o mesmo arquivo não dispara evento
    // nenhum: o navegador entende que nada mudou. Quem corrigiu o anexo errado
    // e voltou ao certo ficaria com o campo mudo.
    const { container } = render(<CampoArquivo id="c" arquivo={pdf()} onEscolher={vi.fn()} />)
    const nativo = container.querySelector('input[type="file"]') as HTMLInputElement
    fireEvent.click(screen.getByRole('button', { name: /Trocar arquivo/ }))
    expect(nativo.value).toBe('')
  })
})

describe('o campo dentro do formulário', () => {
  it('continua respondendo pelo rótulo do Field — o id fica no input', () => {
    // O formulário associa <label for> ao id; se o id saísse do input nativo,
    // o rótulo deixaria de apontar para o controle e o leitor de tela perderia
    // o campo.
    render(
      <Field label="Comprovante" htmlFor="reemb-arquivo">
        <CampoArquivo id="reemb-arquivo" arquivo={null} onEscolher={vi.fn()} />
      </Field>,
    )
    expect((screen.getByLabelText(/Comprovante/) as HTMLInputElement).type).toBe('file')
  })

  it('repassa o accept, para o seletor já abrir filtrado', () => {
    const { container } = render(
      <CampoArquivo id="c" accept="application/pdf,image/*" arquivo={null} onEscolher={vi.fn()} />,
    )
    expect(container.querySelector('input[type="file"]')).toHaveAttribute(
      'accept',
      'application/pdf,image/*',
    )
  })

  it('não deixa escolher enquanto o envio está em curso', () => {
    render(<CampoArquivo id="c" arquivo={null} onEscolher={vi.fn()} disabled />)
    expect(screen.getByRole('button', { name: /Escolher arquivo/ })).toBeDisabled()
  })
})
