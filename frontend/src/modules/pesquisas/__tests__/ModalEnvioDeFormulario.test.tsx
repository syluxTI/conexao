import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { Pesquisa } from '../lib'

/**
 * O LINK DO FORMULÁRIO — o RH marca quem recebe e o portal manda por e-mail.
 *
 * O PEDIDO: toda pesquisa da empresa tinha o botão "Link de saída", e ele só
 * serve à Entrevista de Desligamento — abre a lista de DESLIGADOS e mostra a
 * credencial de uso único de cada um. Nas demais o RH precisa do oposto: marcar
 * os COLABORADORES ATIVOS, com um "selecionar todos", e disparar o link do
 * questionário para o e-mail de cada um.
 *
 * O QUE ESTE ARQUIVO GUARDA, e por que cada coisa:
 *
 *   • A LISTA É DE QUEM PODE RESPONDER. Desligado não entra (ele já saiu), a
 *     conta protegida da 0074 não entra (não é uma pessoa) e, numa pesquisa
 *     `alvo: 'setor'`, quem é de outro setor não entra — oferecê-lo seria
 *     oferecer um convite que o backend recusa, e a pessoa só descobriria isso
 *     ao clicar no link.
 *   • "SELECIONAR TODOS" NÃO ALCANÇA QUEM JÁ RESPONDEU. É a diferença entre
 *     convidar e cobrar: o segundo e-mail chegaria para quem já fez a parte
 *     dele. O backend recusa de qualquer jeito (`ja_respondeu`), mas o RH
 *     precisa VER a diferença antes de clicar.
 *   • COM BUSCA ATIVA, ELE VALE O QUE ESTÁ NA TELA. Marcar a empresa inteira
 *     por trás de um filtro é o jeito mais rápido de mandar e-mail para quem
 *     não se pretendia.
 *   • O RELATÓRIO DIZ QUEM FICOU DE FORA, nominalmente. O envio nunca falha por
 *     causa de uma pessoa — cada destinatário vira uma linha —, e "enviei para
 *     2 de 3" sem dizer qual é o terceiro deixa o RH sem saber a quem avisar.
 */

const PERFIS = [
  { id: 'u-ana', nome: 'Ana Lima', cargo: 'Analista', setor: 'RH', protegido: false },
  { id: 'u-bruno', nome: 'Bruno Costa', cargo: 'Vendedor', setor: 'Comercial', protegido: false },
  { id: 'u-carla', nome: 'Carla Dias', cargo: 'Gerente', setor: 'Comercial', protegido: false },
  { id: 'u-dora', nome: 'Dora Éboli', cargo: 'Assistente', setor: 'Comercial', protegido: false },
  { id: 'u-root', nome: 'Conta Protegida', cargo: 'TI', setor: 'TI', protegido: true },
]

/** Dora já saiu da empresa; os demais estão no quadro. */
const DESLIGAMENTOS = [{ user_id: 'u-dora' }]

/** Carla já respondeu esta pesquisa. */
const RESPOSTAS = [{ user_id: 'u-carla' }]

const PESQUISA_EMPRESA: Pesquisa = {
  id: 'p-clima',
  nome: 'Clima 2026',
  descricao: null,
  alvo: 'empresa' as const,
  setor: null,
  data_expiracao: null,
  status: 'ativa' as const,
  mensagem_inicial: null,
  mensagem_final: null,
  criado_por: null,
  created_at: '2026-01-01T00:00:00Z',
}

const PESQUISA_DO_SETOR: Pesquisa = {
  ...PESQUISA_EMPRESA,
  alvo: 'setor',
  setor: 'Comercial',
}

const { apiFetch, copiarTexto } = vi.hoisted(() => ({
  apiFetch: vi.fn(),
  copiarTexto: vi.fn((_valor: string) => Promise.resolve(true)),
}))

function consulta(tabela: string) {
  const dados =
    tabela === 'profiles'
      ? PERFIS
      : tabela === 'desligamentos'
        ? DESLIGAMENTOS
        : tabela === 'pesquisa_respostas'
          ? RESPOSTAS
          : []
  const passo: Record<string, unknown> = {
    select: () => passo,
    eq: () => passo,
    order: () => passo,
    then: (ok: (r: { data: unknown[]; error: null }) => unknown) =>
      Promise.resolve({ data: dados, error: null }).then(ok),
  }
  return passo
}

vi.mock('../../../shared/services/supabaseClient', () => ({
  supabase: { from: (t: string) => consulta(t) },
}))
vi.mock('../../../shared/services/api', () => ({ apiFetch }))
vi.mock('../../../shared/lib/areaDeTransferencia', () => ({ copiarTexto }))

import { ModalEnvioDeFormulario } from '../ModalEnvioDeFormulario'

async function abrir(pesquisa: Pesquisa = PESQUISA_EMPRESA) {
  apiFetch.mockReset()
  apiFetch.mockResolvedValue({
    total: 0,
    enviados: 0,
    link: 'http://localhost:3000/formulario/p-clima',
    resultados: [],
  })
  copiarTexto.mockClear()
  render(<ModalEnvioDeFormulario pesquisa={pesquisa} avisar={() => {}} aoFechar={() => {}} />)
  await screen.findByText('Bruno Costa')
}

/** A caixa de seleção daquela pessoa, pelo rótulo que o <label> amarra. */
function caixaDe(nome: string): HTMLInputElement {
  const item = screen.getByText(nome).closest('li')
  if (item == null) throw new Error(`não achei a linha de ${nome}`)
  const caixa = item.querySelector('input[type="checkbox"]')
  if (caixa == null) throw new Error(`a linha de ${nome} não tem caixa de seleção`)
  return caixa as HTMLInputElement
}

/** Os `user_ids` do último POST de convites. */
function enviados(): string[] {
  const chamada = apiFetch.mock.calls.at(-1)
  if (chamada == null) throw new Error('nenhum POST de convites foi feito')
  const { body } = chamada[1] as { body: string }
  return (JSON.parse(body) as { user_ids: string[] }).user_ids
}

describe('o modal do link de formulário', () => {
  it('lista quem está no quadro e deixa de fora o desligado e a conta protegida', async () => {
    await abrir()

    expect(screen.getByText('Ana Lima')).toBeInTheDocument()
    expect(screen.getByText('Bruno Costa')).toBeInTheDocument()
    expect(screen.getByText('Carla Dias')).toBeInTheDocument()
    expect(screen.queryByText('Dora Éboli')).not.toBeInTheDocument()
    expect(screen.queryByText('Conta Protegida')).not.toBeInTheDocument()
  })

  it('mostra quem já respondeu marcado e travado, para não ser convidado de novo', async () => {
    await abrir()

    const carla = caixaDe('Carla Dias')
    expect(carla.checked).toBe(true)
    expect(carla.disabled).toBe(true)
    expect(caixaDe('Ana Lima').disabled).toBe(false)
  })

  it('“Selecionar todos” marca só quem ainda não respondeu', async () => {
    await abrir()

    fireEvent.click(screen.getByLabelText(/Selecionar todos/))
    fireEvent.click(screen.getByRole('button', { name: /Enviar para/ }))

    await waitFor(() => expect(apiFetch).toHaveBeenCalled())
    expect(enviados().sort()).toEqual(['u-ana', 'u-bruno'])
  })

  it('manda o que foi marcado para a rota de convites daquela pesquisa', async () => {
    await abrir()

    fireEvent.click(caixaDe('Bruno Costa'))
    fireEvent.click(screen.getByRole('button', { name: 'Enviar para 1 pessoa' }))

    await waitFor(() => expect(apiFetch).toHaveBeenCalled())
    const [rota, opcoes] = apiFetch.mock.calls[0] as [string, { method: string }]
    expect(rota).toBe('/api/pesquisas/p-clima/convites')
    expect(opcoes.method).toBe('POST')
    expect(enviados()).toEqual(['u-bruno'])
  })

  it('com busca ativa, “Selecionar todos” alcança só quem está na tela', async () => {
    await abrir()

    fireEvent.change(screen.getByLabelText('Buscar colaborador ativo'), {
      target: { value: 'bruno' },
    })
    fireEvent.click(screen.getByLabelText(/Selecionar todos/))
    fireEvent.click(screen.getByRole('button', { name: 'Enviar para 1 pessoa' }))

    await waitFor(() => expect(apiFetch).toHaveBeenCalled())
    expect(enviados()).toEqual(['u-bruno'])
  })

  it('numa pesquisa por setor, oferece só quem é do setor dela', async () => {
    await abrir(PESQUISA_DO_SETOR)

    expect(screen.getByText('Bruno Costa')).toBeInTheDocument()
    expect(screen.getByText('Carla Dias')).toBeInTheDocument()
    expect(screen.queryByText('Ana Lima')).not.toBeInTheDocument()
  })

  it('não deixa enviar sem ninguém marcado', async () => {
    await abrir()

    expect(screen.getByRole('button', { name: 'Enviar formulário' })).toBeDisabled()
  })

  it('diz nominalmente quem ficou de fora e por quê', async () => {
    await abrir()
    apiFetch.mockResolvedValue({
      total: 2,
      enviados: 1,
      link: 'http://localhost:3000/formulario/p-clima',
      resultados: [
        { user_id: 'u-bruno', nome: 'Bruno Costa', destino: 'bruno@brl.com.br', status: 'sent', error: null },
        { user_id: 'u-ana', nome: 'Ana Lima', destino: null, status: 'skipped', error: 'sem_email' },
      ],
    })

    fireEvent.click(screen.getByLabelText(/Selecionar todos/))
    fireEvent.click(screen.getByRole('button', { name: /Enviar para/ }))

    expect(await screen.findByText(/1 de 2 convites/)).toBeInTheDocument()
    expect(screen.getByText(/sem e-mail cadastrado/)).toBeInTheDocument()
    expect(screen.getByText('Ana Lima', { selector: 'b' })).toBeInTheDocument()
  })

  it('copia o link do formulário para quem precisar mandar por fora', async () => {
    await abrir()

    fireEvent.click(screen.getByRole('button', { name: /Copiar link/ }))

    await waitFor(() => expect(copiarTexto).toHaveBeenCalled())
    expect(copiarTexto.mock.calls[0][0]).toMatch(/\/formulario\/p-clima$/)
  })
})
