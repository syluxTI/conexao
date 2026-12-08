import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { hojeLocal, type Equipamento, type PessoaDoControle } from '../lib'

/**
 * A TELA DO CONTROLE DE EQUIPAMENTOS — o que lista e o que envia.
 *
 * Quem alcança a rota é assunto do `RoleRoute` (ver `controle-de-equipamentos
 * .test.ts`); aqui a pessoa já entrou. RH, C-Level e Financeiro fazem as
 * mesmas coisas na tela, então não há variação por papel a testar.
 */

const { apiFetch, dados } = vi.hoisted(() => ({
  apiFetch: vi.fn(),
  dados: { equipamentos: [] as Equipamento[], pessoas: [] as PessoaDoControle[] },
}))

vi.mock('../../../shared/services/api', () => ({ apiFetch }))

const { default: EquipamentosPage } = await import('../pages/EquipamentosPage')

const PESSOAS: PessoaDoControle[] = [
  { id: 'ana', nome: 'Ana Souza', cargo: 'Analista', setor: 'Comercial', data_contrato: '2026-01-10', desligado_em: null },
  { id: 'bia', nome: 'Beatriz Lima', cargo: 'Designer', setor: 'Marketing', data_contrato: '2025-03-01', desligado_em: '2026-09-01' },
]

function item(campos: Partial<Equipamento>): Equipamento {
  return {
    id: 'e1',
    user_id: 'ana',
    descricao: 'Notebook Dell',
    quantidade: 1,
    numero_serie: null,
    valor: null,
    entregue_em: '2026-01-10',
    estado_entrega: 'novo',
    termo_path: null,
    termo_nome: null,
    status: 'em_uso',
    devolvido_em: null,
    estado_devolucao: null,
    observacao: null,
    registrado_por: null,
    baixa_por: null,
    created_at: '2026-01-10T12:00:00Z',
    updated_at: '2026-01-10T12:00:00Z',
    ...campos,
  }
}

const NOTEBOOK = item({
  id: 'e1',
  numero_serie: 'SN-1',
  valor: 4500,
  termo_path: 'ana/x-termo.pdf',
  termo_nome: 'termo.pdf',
})
const MONITOR = item({
  id: 'e2',
  user_id: 'bia',
  descricao: 'Monitor LG',
  status: 'devolvido',
  devolvido_em: '2026-09-02',
  estado_devolucao: 'bom',
})
const CRACHA = item({ id: 'e3', user_id: 'bia', descricao: 'Crachá', entregue_em: null, estado_entrega: null })

/** As chamadas ao backend, menos o GET da lista. */
function escritas() {
  return apiFetch.mock.calls.filter(([, opts]) => (opts as RequestInit | undefined)?.method != null)
}

function linhaDe(texto: string): HTMLElement {
  return screen.getByText(texto).closest('tr') as HTMLElement
}

async function abrir() {
  render(<EquipamentosPage />)
  await screen.findByText('Notebook Dell')
}

beforeEach(() => {
  dados.equipamentos = [NOTEBOOK, MONITOR, CRACHA]
  dados.pessoas = PESSOAS
  apiFetch.mockReset()
  apiFetch.mockImplementation(async (path: string, opts?: RequestInit) => {
    if (opts?.method == null && path === '/api/equipamentos') {
      return { equipamentos: dados.equipamentos, pessoas: dados.pessoas }
    }
    if (opts?.method == null && path.endsWith('/termo')) {
      return { url: 'https://assinada.example/termo', nome: 'termo.pdf' }
    }
    return { equipamento: NOTEBOOK, ok: true }
  })
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('a lista do controle', () => {
  it('mostra cada item com a pessoa, a entrega e a situação', async () => {
    await abrir()
    const notebook = within(linhaDe('Notebook Dell'))
    expect(notebook.getByText('Ana Souza')).toBeInTheDocument()
    expect(notebook.getByText(/SN-1/)).toBeInTheDocument()
    expect(notebook.getByText('10/01/2026')).toBeInTheDocument()
    expect(notebook.getByText('Com o colaborador')).toBeInTheDocument()

    const monitor = within(linhaDe('Monitor LG'))
    expect(monitor.getByText('Devolvido')).toBeInTheDocument()
    expect(monitor.getByText(/02\/09\/2026/)).toBeInTheDocument()
  })

  it('o item acrescentado só na saída aparece como não registrado na entrada', async () => {
    await abrir()
    expect(within(linhaDe('Crachá')).getByText('Não registrado na entrada')).toBeInTheDocument()
  })

  it('aponta o que ainda está com quem já saiu da empresa', async () => {
    await abrir()
    expect(screen.getByText('1 com quem já saiu')).toBeInTheDocument()
    expect(within(linhaDe('Crachá')).getByText(/Saiu em 01\/09\/2026/)).toBeInTheDocument()
  })

  it('filtra pela situação', async () => {
    await abrir()
    fireEvent.change(screen.getByLabelText('Situação'), { target: { value: 'devolvido' } })
    expect(screen.getByText('Monitor LG')).toBeInTheDocument()
    expect(screen.queryByText('Notebook Dell')).toBeNull()
    expect(screen.queryByText('Crachá')).toBeNull()
  })

  it('busca pela pessoa na coluna Colaborador, que é a padrão', async () => {
    /*
     * ERA UMA BUSCA GLOBAL, num campo "Buscar" que varria nome, setor, cargo,
     * descrição e nº de série de uma vez. Hoje é a pílula por coluna das outras
     * tabelas do portal, e a coluna padrão é a primeira — Colaborador.
     *
     * O caso continua o mesmo de propósito: procurar pela pessoa é o que esta
     * tela pede primeiro, e tem que seguir funcionando sem ninguém escolher
     * coluna nenhuma.
     */
    await abrir()
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'beatriz' } })
    expect(screen.queryByText('Notebook Dell')).toBeNull()
    expect(screen.getByText('Monitor LG')).toBeInTheDocument()
  })

  it('o setor entra na busca de Colaborador, porque a célula o mostra', async () => {
    // A célula tem o nome e, embaixo, "setor · cargo". Quem digita um setor
    // está lendo aquela linha de apoio — e a busca global antiga também o achava.
    await abrir()
    const coluna = screen.getByRole('combobox', { name: 'Coluna onde pesquisar' })
    expect(coluna).toBeInTheDocument()
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'beatriz' } })
    expect(screen.getByText('Monitor LG')).toBeInTheDocument()
  })

  it('procurar o nº de série exige a coluna Equipamento — e a acha', async () => {
    /*
     * O QUE A TROCA CUSTOU, dito por um teste: o nº de série vive na célula de
     * Equipamento, e a busca global o achava sem que ninguém escolhesse nada.
     * Agora é preciso trocar a coluna no dropdown. Em troca, cada coluna
     * responde sozinha.
     */
    await abrir()
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'notebook' } })
    // Na coluna padrão (Colaborador), "notebook" não é nome de ninguém.
    expect(screen.getByText(/Nada encontrado em colaborador/i)).toBeInTheDocument()

    fireEvent.change(screen.getByRole('combobox', { name: 'Coluna onde pesquisar' }), {
      target: { value: 'equipamento' },
    })
    expect(screen.getByText('Notebook Dell')).toBeInTheDocument()
  })

  it('abre o termo de entrega pela URL assinada', async () => {
    const abrirJanela = vi.spyOn(window, 'open').mockReturnValue(null)
    await abrir()
    fireEvent.click(screen.getByRole('button', { name: 'Baixar termo de Notebook Dell' }))
    await waitFor(() =>
      expect(abrirJanela).toHaveBeenCalledWith('https://assinada.example/termo', '_blank', 'noopener'),
    )
    expect(apiFetch).toHaveBeenCalledWith('/api/equipamentos/e1/termo')
  })
})

describe('a entrega', () => {
  it('registra o item com o termo, em multipart', async () => {
    await abrir()
    fireEvent.click(screen.getByRole('button', { name: /Registrar entrega/ }))
    const modal = within(await screen.findByRole('dialog'))

    fireEvent.change(modal.getByLabelText(/Pessoa/), { target: { value: 'ana' } })
    fireEvent.change(modal.getByLabelText(/Equipamento/), { target: { value: 'Mouse Logitech' } })
    fireEvent.change(modal.getByLabelText(/Nº de série/), { target: { value: 'M-9' } })
    fireEvent.change(modal.getByLabelText(/Valor unitário/), { target: { value: '120,00' } })
    fireEvent.change(modal.getByLabelText(/Estado na entrega/), { target: { value: 'novo' } })
    const termo = new File(['%PDF'], 'termo-ana.pdf', { type: 'application/pdf' })
    fireEvent.change(modal.getByLabelText(/Termo de entrega/), { target: { files: [termo] } })
    fireEvent.click(modal.getByRole('button', { name: 'Salvar entrega' }))

    await waitFor(() => expect(escritas()).toHaveLength(1))
    const [path, opts] = escritas()[0] as [string, RequestInit]
    expect(path).toBe('/api/equipamentos')
    expect(opts.method).toBe('POST')
    const form = opts.body as FormData
    expect(form.get('user_id')).toBe('ana')
    expect(form.get('descricao')).toBe('Mouse Logitech')
    expect(form.get('numero_serie')).toBe('M-9')
    expect(form.get('valor')).toBe('120.00')
    expect(form.get('quantidade')).toBe('1')
    expect(form.get('entregue_em')).toBe(hojeLocal())
    expect(form.get('estado_entrega')).toBe('novo')
    expect((form.get('termo') as File).name).toBe('termo-ana.pdf')
  })

  it('não envia sem a pessoa e sem o equipamento', async () => {
    await abrir()
    fireEvent.click(screen.getByRole('button', { name: /Registrar entrega/ }))
    const modal = within(await screen.findByRole('dialog'))
    fireEvent.click(modal.getByRole('button', { name: 'Salvar entrega' }))
    expect(await modal.findByText('Escolha a pessoa que recebeu o equipamento.')).toBeInTheDocument()
    expect(escritas()).toHaveLength(0)
  })

  it('edita os dados de um item sem trocar a pessoa', async () => {
    await abrir()
    fireEvent.click(screen.getByRole('button', { name: 'Editar Notebook Dell' }))
    const modal = within(await screen.findByRole('dialog'))
    expect(modal.queryByLabelText(/Pessoa/)).toBeNull()
    fireEvent.change(modal.getByLabelText(/Nº de série/), { target: { value: 'SN-2' } })
    fireEvent.click(modal.getByRole('button', { name: 'Salvar entrega' }))

    await waitFor(() => expect(escritas()).toHaveLength(1))
    const [path, opts] = escritas()[0] as [string, RequestInit]
    expect(path).toBe('/api/equipamentos/e1')
    expect(opts.method).toBe('PATCH')
    expect(JSON.parse(opts.body as string)).toMatchObject({
      descricao: 'Notebook Dell',
      numero_serie: 'SN-2',
      valor: '4500.00',
      entregue_em: '2026-01-10',
    })
  })
})

describe('a devolução', () => {
  it('registra a data e o estado em que o item voltou', async () => {
    await abrir()
    fireEvent.click(screen.getByRole('button', { name: 'Registrar devolução de Notebook Dell' }))
    const modal = within(await screen.findByRole('dialog'))
    expect((modal.getByLabelText(/Data da devolução/) as HTMLInputElement).value).toBe(hojeLocal())
    fireEvent.change(modal.getByLabelText(/Data da devolução/), { target: { value: '2026-10-03' } })
    fireEvent.change(modal.getByLabelText(/Estado na devolução/), { target: { value: 'avariado' } })
    fireEvent.click(modal.getByRole('button', { name: 'Salvar devolução' }))

    await waitFor(() => expect(escritas()).toHaveLength(1))
    const [path, opts] = escritas()[0] as [string, RequestInit]
    expect(path).toBe('/api/equipamentos/e1')
    expect(opts.method).toBe('PATCH')
    expect(JSON.parse(opts.body as string)).toEqual({
      status: 'devolvido',
      devolvido_em: '2026-10-03',
      estado_devolucao: 'avariado',
    })
  })

  it('não devolvido não leva data nem estado', async () => {
    await abrir()
    fireEvent.click(screen.getByRole('button', { name: 'Registrar devolução de Crachá' }))
    const modal = within(await screen.findByRole('dialog'))
    fireEvent.change(modal.getByLabelText('Situação do item'), { target: { value: 'nao_devolvido' } })
    expect(modal.queryByLabelText(/Data da devolução/)).toBeNull()
    fireEvent.click(modal.getByRole('button', { name: 'Salvar devolução' }))

    await waitFor(() => expect(escritas()).toHaveLength(1))
    const [path, opts] = escritas()[0] as [string, RequestInit]
    expect(path).toBe('/api/equipamentos/e3')
    expect(JSON.parse(opts.body as string)).toEqual({ status: 'nao_devolvido' })
  })
})

describe('a exclusão', () => {
  it('apaga o item digitado errado, depois de confirmar', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    await abrir()
    fireEvent.click(screen.getByRole('button', { name: 'Excluir Crachá' }))
    await waitFor(() => expect(escritas()).toHaveLength(1))
    expect(escritas()[0]).toEqual(['/api/equipamentos/e3', { method: 'DELETE' }])
  })

  it('não apaga sem confirmar', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(false)
    await abrir()
    fireEvent.click(screen.getByRole('button', { name: 'Excluir Crachá' }))
    expect(escritas()).toHaveLength(0)
  })
})
