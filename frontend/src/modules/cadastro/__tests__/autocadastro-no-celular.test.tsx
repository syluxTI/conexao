import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

const { fetchMock } = vi.hoisted(() => ({ fetchMock: vi.fn() }))

vi.stubGlobal('fetch', fetchMock)
vi.stubEnv('VITE_API_URL', 'http://api.teste')

const { default: AutocadastroPage } = await import('../pages/AutocadastroPage')

const CONVITE = {
  convite: { nome: 'Ana Souza', tipo_contrato: 'clt', cargo: 'Analista', setor: 'Marketing' },
}

const CSS = (() => {
  for (const caminho of ['src/index.css', 'frontend/src/index.css']) {
    try {
      return readFileSync(resolve(process.cwd(), caminho), 'utf8')
    } catch {
      continue
    }
  }
  throw new Error('index.css não encontrado a partir de ' + process.cwd())
})()

function blocoDeMedia(condicao: string): string {
  const inicio = CSS.indexOf(`@media ${condicao}`)
  if (inicio < 0) return ''
  let nivel = 0
  for (let i = CSS.indexOf('{', inicio); i < CSS.length; i++) {
    if (CSS[i] === '{') nivel++
    if (CSS[i] === '}') nivel--
    if (nivel === 0) return CSS.slice(inicio, i + 1)
  }
  return ''
}

function regra(seletor: string, dentroDe = CSS): string {
  const inicio = dentroDe.indexOf(seletor)
  if (inicio < 0) return ''
  const abre = dentroDe.indexOf('{', inicio)
  const fecha = dentroDe.indexOf('}', abre)
  return dentroDe.slice(abre + 1, fecha)
}

function campo(id: string): HTMLInputElement {
  const el = document.getElementById(id)
  if (el == null) throw new Error(`Campo #${id} não existe na tela.`)
  return el as HTMLInputElement
}

async function abrir() {
  render(
    <MemoryRouter initialEntries={['/convite/tok123']}>
      <Routes>
        <Route path="/convite/:token" element={<AutocadastroPage />} />
      </Routes>
    </MemoryRouter>,
  )
  await screen.findByLabelText(/Nome completo/)
}

beforeEach(() => {
  fetchMock.mockReset()
  fetchMock.mockResolvedValue({ ok: true, json: async () => CONVITE })
})

describe('o autocadastro aberto pelo celular', () => {
  it('os campos têm 16px no toque, o mínimo para o Safari do iPhone não dar zoom ao focar', () => {
    const toque = blocoDeMedia('(hover: none) and (pointer: coarse)')
    expect(toque).toContain('.autocad')
    expect(regra('.autocad input', toque)).toMatch(/font-size:\s*16px/)
    expect(regra('.autocad select', toque)).toMatch(/font-size:\s*16px/)
  })

  it('a data de nascimento vazia não encolhe no iPhone, que some com o campo de data sem valor', () => {
    const toque = blocoDeMedia('(hover: none) and (pointer: coarse)')
    expect(toque).toContain('.autocad input[type=date]')
    expect(toque).toMatch(/-webkit-appearance:\s*none/)
    expect(regra('.autocad input[type=date] {', toque)).toMatch(/min-height/)
    expect(toque).toContain('.autocad input[type=date]::-webkit-date-and-time-value')
  })

  it('o nome do arquivo anexado quebra em vez de vazar da seção', () => {
    expect(regra('.autocad-doc-linha')).toMatch(/flex-wrap:\s*wrap/)
    expect(regra('.autocad-doc-nome')).toMatch(/overflow-wrap:\s*anywhere/)
  })

  it('o celular abre o teclado de telefone e aceita o número que o aparelho preenche sozinho', async () => {
    await abrir()
    const cel = campo('ac-cel')
    expect(cel.type).toBe('tel')
    expect(cel.autocomplete).toBe('tel-national')
    fireEvent.change(cel, { target: { value: '(11) 98888-7777' } })
    expect(cel.value).toBe('11988887777')
  })

  it('e-mail, nome, nascimento e endereço aceitam o preenchimento automático do aparelho', async () => {
    await abrir()
    expect(campo('ac-email').autocomplete).toBe('email')
    expect(campo('ac-nome').autocomplete).toBe('name')
    expect(campo('ac-nasc').autocomplete).toBe('bday')
    expect(campo('ac-cep').autocomplete).toBe('postal-code')
    expect(campo('ac-end').autocomplete).toBe('street-address')
    expect(campo('ac-cidade').autocomplete).toBe('address-level2')
  })

  it('o CEP preenchido com traço pelo aparelho vira só dígitos', async () => {
    await abrir()
    const cep = campo('ac-cep')
    fireEvent.change(cep, { target: { value: '01001-000' } })
    expect(cep.value).toBe('01001000')
  })

  it('o anexo de documento aceita a câmera e a galeria, e não só PDF', async () => {
    await abrir()
    const inputs = [...document.querySelectorAll('input[type=file]')] as HTMLInputElement[]
    expect(inputs).toHaveLength(3)
    for (const input of inputs) expect(input.accept).toContain('image/*')
  })
})
