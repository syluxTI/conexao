import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

const { fetchMock } = vi.hoisted(() => ({ fetchMock: vi.fn() }))

vi.stubGlobal('fetch', fetchMock)

/*
 * `VITE_API_URL` PRECISA existir antes de a página ser importada.
 *
 * `AutocadastroPage` lê a variável no topo do módulo e, sem ela, o `useEffect`
 * nem chega a chamar o `fetch`: a tela vai direto para "Portal mal configurado".
 *
 * Sem este stub o arquivo passava aqui e falhava no CI — porque a minha máquina
 * tem `.env.local` e o runner não tem env nenhuma. Um teste que depende da
 * configuração de quem o roda não está testando o produto.
 */
vi.stubEnv('VITE_API_URL', 'http://api.teste')

const { default: AutocadastroPage } = await import('../pages/AutocadastroPage')

const CONVITE = {
  convite: { nome: 'Ana Souza', tipo_contrato: 'clt', cargo: 'Analista', setor: 'Marketing' },
}

/** Um `File` de mentira, do tamanho que o navegador reportaria. */
function arquivo(nome: string, tipo: string, bytes = 1000): File {
  const f = new File(['x'], nome, { type: tipo })
  Object.defineProperty(f, 'size', { value: bytes })
  return f
}

function abrir() {
  return render(
    <MemoryRouter initialEntries={['/convite/tok123']}>
      <Routes>
        <Route path="/convite/:token" element={<AutocadastroPage />} />
      </Routes>
    </MemoryRouter>,
  )
}

/**
 * Os campos de texto, pelo ID.
 *
 * Por ID e não por rótulo porque "Conta" casa também com "Contato de
 * emergência" — e um seletor ambíguo produz falha que parece bug do produto.
 */
const CAMPOS: [string, string][] = [
  ['ac-nome', 'Ana Souza Lima'],
  ['ac-email', 'ana@exemplo.com'],
  ['ac-nasc', '1995-03-14'],
  ['ac-cpf', '39053344705'],
  ['ac-cel', '11988887777'],
  ['ac-end', 'Rua das Flores, 100'],
  ['ac-bairro', 'Centro'],
  ['ac-cidade', 'São Paulo'],
  ['ac-cep', '01001000'],
  ['ac-banco', 'Itaú'],
  ['ac-ag', '1234'],
  ['ac-conta', '567890'],
  ['ac-pix', 'ana@exemplo.com'],
  ['ac-familia', 'não'],
  ['ac-calca', '40'],
  ['ac-blusa', 'M'],
  ['ac-calcado', '38'],
  ['ac-emerg', 'Bia Lima 11977776666'],
  ['ac-rest', 'nenhuma'],
  ['ac-recom', 'nenhuma'],
  ['ac-medic', 'nenhuma'],
]

function campoPorId(id: string): HTMLElement {
  const el = document.getElementById(id)
  if (el == null) throw new Error(`Campo #${id} não existe na tela.`)
  return el
}

/** Escolhe um arquivo. A ordem dos inputs é foto, RG, comprovante. */
function anexar(qual: 'foto' | 'identidade' | 'residencia', file: File) {
  const inputs = [...document.querySelectorAll('input[type=file]')] as HTMLInputElement[]
  const indice = { foto: 0, identidade: 1, residencia: 2 }[qual]
  fireEvent.change(inputs[indice], { target: { files: [file] } })
}

/** Preenche TUDO, pulando o que for pedido. Cada teste tira uma coisa. */
async function preencher(pular: { campo?: string; anexo?: 'identidade' | 'residencia' } = {}) {
  abrir()
  await screen.findByLabelText(/Nome completo/)

  for (const [id, valor] of CAMPOS) {
    if (id === pular.campo) continue
    fireEvent.change(campoPorId(id), { target: { value: valor } })
  }

  anexar('foto', arquivo('rosto.jpg', 'image/jpeg'))
  if (pular.anexo !== 'identidade') anexar('identidade', arquivo('rg.pdf', 'application/pdf'))
  if (pular.anexo !== 'residencia') anexar('residencia', arquivo('luz.pdf', 'application/pdf'))
}

function enviar() {
  fireEvent.click(screen.getByRole('button', { name: /Enviar cadastro/ }))
}

/**
 * A mensagem de erro do formulário.
 *
 * Lida do `.login-err`, e não por texto solto: "comprovante de residência"
 * também é o RÓTULO de um campo, e casar pelo texto acharia os dois.
 */
async function mensagemDeErro(): Promise<string> {
  const el = await waitFor(() => {
    const achado = document.querySelector('.login-err')
    if (achado == null) throw new Error('nenhuma mensagem de erro na tela')
    return achado
  })
  return el.textContent ?? ''
}

beforeEach(() => {
  fetchMock.mockReset()
  // A primeira chamada é o GET do convite; as demais são o POST do cadastro.
  fetchMock.mockResolvedValue({ ok: true, json: async () => CONVITE })
})

describe('o cadastro completo', () => {
  it('envia quando tudo está preenchido', async () => {
    await preencher()
    enviar()
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2))
    expect((fetchMock.mock.calls[1][1] as { method: string }).method).toBe('POST')
  })

  it('manda os três arquivos, cada um no seu campo', async () => {
    await preencher()
    enviar()
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2))
    const corpo = (fetchMock.mock.calls[1][1] as { body: FormData }).body
    expect(corpo.get('foto')).toBeInstanceOf(File)
    expect(corpo.get('doc_identidade')).toBeInstanceOf(File)
    expect(corpo.get('doc_residencia')).toBeInstanceOf(File)
  })
})

describe('o que NÃO trava o envio', () => {
  async function envia(): Promise<FormData> {
    enviar()
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2))
    return (fetchMock.mock.calls[1][1] as { body: FormData }).body
  }

  it('o bairro em branco não trava, e o campo simplesmente não vai no envio', async () => {
    await preencher({ campo: 'ac-bairro' })
    const corpo = await envia()
    expect(corpo.has('bairro')).toBe(false)
    expect(document.querySelector('.login-err')).toBeNull()
  })

  it.each([
    ['nome', 'ac-nome'],
    ['CPF', 'ac-cpf'],
    ['celular', 'ac-cel'],
    ['endereço', 'ac-end'],
    ['cidade', 'ac-cidade'],
    ['CEP', 'ac-cep'],
    ['banco', 'ac-banco'],
    ['agência', 'ac-ag'],
    ['conta', 'ac-conta'],
    ['Pix', 'ac-pix'],
    ['família', 'ac-familia'],
    ['calça', 'ac-calca'],
    ['blusa', 'ac-blusa'],
    ['calçado', 'ac-calcado'],
    ['emergência', 'ac-emerg'],
    ['restrição alimentar', 'ac-rest'],
    ['recomendação médica', 'ac-recom'],
    ['medicação', 'ac-medic'],
  ])('sem %s envia mesmo assim', async (_nome, id) => {
    await preencher({ campo: id })
    await envia()
  })

  it('sem o RG envia, e o campo do arquivo vai vazio', async () => {
    await preencher({ anexo: 'identidade' })
    const corpo = await envia()
    expect(corpo.get('doc_identidade')).toBeNull()
  })

  it('sem o comprovante de residência envia', async () => {
    await preencher({ anexo: 'residencia' })
    const corpo = await envia()
    expect(corpo.get('doc_residencia')).toBeNull()
  })

  it('sem foto envia', async () => {
    abrir()
    await screen.findByLabelText(/Nome completo/)
    fireEvent.change(campoPorId('ac-email'), { target: { value: 'ana@exemplo.com' } })
    fireEvent.change(campoPorId('ac-nasc'), { target: { value: '1995-03-14' } })
    const corpo = await envia()
    expect(corpo.get('foto')).toBeNull()
  })

  it('nenhum campo é marcado com asterisco, fora os dois que a conta não existe sem', () => {
    abrir()
    return screen.findByLabelText(/Nome completo/).then(() => {
      const marcados = [...document.querySelectorAll('label .req')].map(
        (el) => el.parentElement?.textContent ?? '',
      )
      expect(marcados).toHaveLength(2)
      expect(marcados[0]).toMatch(/E-mail/)
      expect(marcados[1]).toMatch(/Data de nascimento/)
    })
  })
})

describe('o que ainda trava o envio', () => {
  async function naoEnvia() {
    enviar()
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
  }

  it('sem e-mail não há como criar a conta', async () => {
    await preencher({ campo: 'ac-email' })
    await naoEnvia()
    expect(await mensagemDeErro()).toMatch(/e-mail/i)
  })

  it('sem data de nascimento não há senha de primeiro acesso', async () => {
    await preencher({ campo: 'ac-nasc' })
    await naoEnvia()
    expect(await mensagemDeErro()).toMatch(/data de nascimento/i)
  })

  it('CPF digitado errado continua sendo recusado, porque é a chave do login', async () => {
    await preencher()
    fireEvent.change(campoPorId('ac-cpf'), { target: { value: '12345678900' } })
    await naoEnvia()
    expect(await mensagemDeErro()).toMatch(/CPF inválido/)
  })

  it('recusa documento em formato que o RH não abre', async () => {
    await preencher()
    anexar('identidade', arquivo('tudo.zip', 'application/zip'))
    await naoEnvia()
    expect(await mensagemDeErro()).toMatch(/Formato inválido/i)
  })

  it('recusa a foto vazia, que é leitura falha do celular', async () => {
    await preencher()
    anexar('foto', arquivo('vazio.jpg', 'image/jpeg', 0))
    await naoEnvia()
    expect(await mensagemDeErro()).toMatch(/vazi/i)
  })
})
