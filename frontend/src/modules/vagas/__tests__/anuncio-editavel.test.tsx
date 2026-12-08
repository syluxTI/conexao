import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { JobDescription } from '../../jd/lib'

/**
 * O anúncio continua DERIVADO do Job Description, e o texto escrito à mão é uma
 * sobreposição dele (coluna `anuncio`, 0144). Estes testes prendem as duas
 * pontas dessa regra: enquanto a coluna está vazia vale o texto montado, e o
 * "Voltar ao texto padrão" é o que esvazia a coluna de novo.
 */

const { apiFetch, catalogo } = vi.hoisted(() => ({
  apiFetch: vi.fn(),
  catalogo: { linhas: [] as unknown[] },
}))

vi.mock('../../../shared/services/api', () => ({ apiFetch }))

vi.mock('../../../shared/services/supabaseClient', () => {
  const passo: Record<string, unknown> = {
    select: () => passo,
    order: () => Promise.resolve({ data: catalogo.linhas, error: null }),
  }
  return { supabase: { from: () => passo } }
})

import { AbaAnuncios } from '../components/AbaAnuncios'
import { anuncioVigente } from '../anuncio'

function jd(over: Partial<JobDescription> = {}): JobDescription {
  return {
    id: 'jd-1',
    dept: 'COMERCIAL',
    cargo: 'SDR',
    missao: 'Gerar oportunidades qualificadas.',
    perfil_comp: null,
    perfil_tec: null,
    metas: [],
    escolaridade: [{ item: 'Pleno', desc: 'Superior completo' }],
    conhecimentos: ['Prospecção ativa'],
    dia_a_dia: ['Prospectar leads'],
    anuncio: null,
    ordem: 0,
    criado_por: null,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    ...over,
  }
}

const avisar = vi.fn()

async function abrir() {
  render(<AbaAnuncios avisar={avisar} />)
  await screen.findByRole('button', { name: 'SDR' })
}

beforeEach(() => {
  apiFetch.mockReset()
  apiFetch.mockResolvedValue({})
  avisar.mockReset()
  catalogo.linhas = [jd()]
})

describe('anuncioVigente', () => {
  it('sem texto gravado, o anúncio é o montado do Job Description', () => {
    const v = anuncioVigente(jd())
    expect(v.personalizado).toBe(false)
    expect(v.texto).toContain('Vaga: SDR')
  })

  it('com texto gravado, é ele que vale — e nada do gerado sobra', () => {
    const v = anuncioVigente(jd({ anuncio: 'Vaga nossa, escrita à mão.' }))
    expect(v.personalizado).toBe(true)
    expect(v.texto).toBe('Vaga nossa, escrita à mão.')
  })

  it('texto gravado só com espaço conta como vazio, e não apaga o anúncio da tela', () => {
    const v = anuncioVigente(jd({ anuncio: '   \n  ' }))
    expect(v.personalizado).toBe(false)
    expect(v.texto).toContain('Vaga: SDR')
  })
})

describe('Anúncios de vaga · editar', () => {
  it('a aba abre em leitura, com o botão de editar ao lado do de copiar', async () => {
    await abrir()
    expect(screen.getByRole('button', { name: /Editar anúncio/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Copiar anúncio/ })).toBeInTheDocument()
    expect(screen.queryByRole('textbox')).toBeNull()
  })

  it('editar abre o texto atual numa caixa, já preenchida com o anúncio montado', async () => {
    await abrir()
    fireEvent.click(screen.getByRole('button', { name: /Editar anúncio/ }))

    const caixa = screen.getByRole('textbox') as HTMLTextAreaElement
    expect(caixa.value).toContain('Vaga: SDR')
  })

  it('salvar manda o texto para o backend e marca o cargo como editado', async () => {
    await abrir()
    fireEvent.click(screen.getByRole('button', { name: /Editar anúncio/ }))
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Anúncio novo do RH.' } })
    fireEvent.click(screen.getByRole('button', { name: /Salvar anúncio/ }))

    await waitFor(() => expect(apiFetch).toHaveBeenCalledTimes(1))
    const [rota, opcoes] = apiFetch.mock.calls[0] as [string, { method: string; body: string }]
    expect(rota).toBe('/api/jd/jd-1')
    expect(opcoes.method).toBe('PUT')
    expect(JSON.parse(opcoes.body)).toEqual({ anuncio: 'Anúncio novo do RH.' })
    expect(await screen.findByText('Texto editado')).toBeInTheDocument()
  })

  it('o texto salvo é o que a tela mostra depois, e não o gerado', async () => {
    catalogo.linhas = [jd({ anuncio: 'Só este texto, por favor.' })]
    await abrir()
    expect(screen.getByText('Só este texto, por favor.')).toBeInTheDocument()
    expect(screen.queryByText(/Sobre a empresa/)).toBeNull()
  })

  it('voltar ao texto padrão esvazia a coluna, em vez de gravar o texto gerado', async () => {
    catalogo.linhas = [jd({ anuncio: 'Só este texto, por favor.' })]
    await abrir()
    fireEvent.click(screen.getByRole('button', { name: /Editar anúncio/ }))
    fireEvent.click(screen.getByRole('button', { name: /Voltar ao texto padrão/ }))

    await waitFor(() => expect(apiFetch).toHaveBeenCalledTimes(1))
    const [, opcoes] = apiFetch.mock.calls[0] as [string, { body: string }]
    expect(JSON.parse(opcoes.body)).toEqual({ anuncio: '' })
    await waitFor(() => expect(screen.queryByText('Texto editado')).toBeNull())
  })

  it('cargo sem texto próprio não oferece "Voltar ao texto padrão"', async () => {
    await abrir()
    fireEvent.click(screen.getByRole('button', { name: /Editar anúncio/ }))
    expect(screen.queryByRole('button', { name: /Voltar ao texto padrão/ })).toBeNull()
  })

  it('cancelar descarta o digitado e não chama o backend', async () => {
    await abrir()
    fireEvent.click(screen.getByRole('button', { name: /Editar anúncio/ }))
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'rascunho perdido' } })
    fireEvent.click(screen.getByRole('button', { name: /Cancelar/ }))

    expect(apiFetch).not.toHaveBeenCalled()
    expect(screen.queryByRole('textbox')).toBeNull()
    expect(screen.queryByText('rascunho perdido')).toBeNull()
  })

  it('a lista de cargos trava durante a edição, para o digitado não sumir', async () => {
    await abrir()
    const item = screen.getByRole('button', { name: 'SDR' })
    expect(item).not.toBeDisabled()

    fireEvent.click(screen.getByRole('button', { name: /Editar anúncio/ }))
    expect(screen.getByRole('button', { name: 'SDR' })).toBeDisabled()
  })

  it('falha ao salvar vira aviso na tela, e a edição continua aberta', async () => {
    apiFetch.mockRejectedValue(new Error('Erro 403 ao falar com o servidor.'))
    await abrir()
    fireEvent.click(screen.getByRole('button', { name: /Editar anúncio/ }))
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'tentativa' } })
    fireEvent.click(screen.getByRole('button', { name: /Salvar anúncio/ }))

    await waitFor(() => expect(avisar).toHaveBeenCalledWith('Erro 403 ao falar com o servidor.'))
    expect(screen.getByRole('textbox')).toBeInTheDocument()
  })
})
