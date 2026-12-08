import { beforeEach, describe, expect, it, vi } from 'vitest'

const { preencherDocx, apiFetch, abrirJanela, imprimir } = vi.hoisted(() => ({
  preencherDocx: vi.fn(),
  apiFetch: vi.fn(),
  abrirJanela: vi.fn(),
  imprimir: vi.fn(),
}))

vi.mock('../../../shared/lib/docx', () => ({ preencherDocx }))
vi.mock('../../../shared/services/api', () => ({ apiFetch }))
vi.mock('../imprimirDocx', () => ({
  abrirJanelaDeImpressao: abrirJanela,
  imprimirDocxNaJanela: imprimir,
}))

const { gerarDocumento } = await import('../gerarDocumento')

const PRESTADOR = {
  id: 'p1', nome: 'Ana Souza', cargo: 'Coordenadora de RH', setor: 'RH',
  papel: 'rh', funcao_especifica: null, gestor_id: null, data_contrato: '2025-01-06',
} as never

const FICHA = {
  user_id: 'p1', cpf: '03172234290', cnpj: null, endereco: 'Quadra 3 Lote 39',
  cep: '72865015', valor_mensal: 4500, cidade: 'Brasília', estado: 'DF',
} as never

const BYTES = new Uint8Array([1, 2, 3])

describe('gerarDocumento em PDF', () => {
  let janela: { close: ReturnType<typeof vi.fn> }

  beforeEach(() => {
    preencherDocx.mockReset().mockResolvedValue(BYTES)
    abrirJanela.mockReset()
    imprimir.mockReset().mockResolvedValue(undefined)
    janela = { close: vi.fn() }
    abrirJanela.mockReturnValue(janela)
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, arrayBuffer: async () => new ArrayBuffer(4) }))
    URL.createObjectURL = vi.fn(() => 'blob:x')
    URL.revokeObjectURL = vi.fn()
  })

  it('abre a janela no mesmo instante do clique, antes de qualquer await', () => {
    const pendente = gerarDocumento({ tipo: 'contrato', formato: 'pdf', prestador: PRESTADOR, ficha: FICHA, jds: [] })
    expect(abrirJanela).toHaveBeenCalledTimes(1)
    expect(abrirJanela).toHaveBeenCalledWith('Contrato - Ana Souza')
    return pendente
  })

  it('imprime o .docx preenchido na janela, com o nome do arquivo como título', async () => {
    await gerarDocumento({ tipo: 'contrato', formato: 'pdf', prestador: PRESTADOR, ficha: FICHA, jds: [] })
    expect(imprimir).toHaveBeenCalledWith(BYTES, janela, 'Contrato - Ana Souza')
    expect(janela.close).not.toHaveBeenCalled()
  })

  it('fecha a janela que abriu quando a ficha impede a geração', async () => {
    const semValor = { ...(FICHA as object), valor_mensal: null } as never
    await expect(
      gerarDocumento({ tipo: 'contrato', formato: 'pdf', prestador: PRESTADOR, ficha: semValor, jds: [] }),
    ).rejects.toThrow(/valor mensal/)
    expect(janela.close).toHaveBeenCalledTimes(1)
    expect(imprimir).not.toHaveBeenCalled()
  })

  it('no .docx não abre janela nenhuma', async () => {
    await gerarDocumento({ tipo: 'contrato', formato: 'docx', prestador: PRESTADOR, ficha: FICHA, jds: [] })
    expect(abrirJanela).not.toHaveBeenCalled()
    expect(imprimir).not.toHaveBeenCalled()
  })
})
