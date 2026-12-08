import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'

/**
 * O BLOCO DO MURAL NA TELA DE INÍCIO.
 *
 * Duas coisas que só se veem montando o componente:
 *
 * 1. MÊS VAZIO NÃO VIRA CARTÃO VAZIO. Em janeiro sem aniversariante e sem
 *    contratação o bloco some inteiro, em vez de anunciar que não tem nada.
 * 2. A FOTO SÓ É PEDIDA DE QUEM TEM. `tem_foto` vem do banco justamente para a
 *    tela não disparar uma requisição por pessoa para receber 404.
 */

const { linhas, apiFetch } = vi.hoisted(() => ({
  linhas: { atual: [] as unknown[] },
  apiFetch: vi.fn(),
}))

vi.mock('../../../shared/services/supabaseClient', () => ({
  supabase: { rpc: () => Promise.resolve({ data: linhas.atual, error: null }) },
}))
vi.mock('../../../shared/services/api', () => ({ apiFetch }))

const { DashMural } = await import('../DashMural')

function pessoa(over: Record<string, unknown>) {
  return {
    tipo: 'aniversario',
    user_id: 'u1',
    nome: 'Ana Souza',
    cargo: 'Analista',
    dia: 12,
    mes: 8,
    tem_foto: false,
    ...over,
  }
}

describe('mural na tela de Início', () => {
  beforeEach(() => {
    linhas.atual = []
    apiFetch.mockReset()
    apiFetch.mockResolvedValue({ url: 'https://exemplo/foto.jpg' })
  })

  it('some inteiro no mês sem aniversariante e sem contratação', async () => {
    const { container } = render(<DashMural />)
    await waitFor(() => expect(container.querySelector('.mural-cols')).toBeNull())
    expect(screen.queryByText(/Aniversariantes/)).toBeNull()
  })

  it('mostra quem faz aniversário, com o dia', async () => {
    linhas.atual = [pessoa({})]
    render(<DashMural />)
    expect(await screen.findByText('Ana Souza')).toBeInTheDocument()
    expect(screen.getByText('dia 12')).toBeInTheDocument()
  })

  it('não desenha o cartão de boas-vindas quando ninguém entrou no mês', async () => {
    linhas.atual = [pessoa({})]
    render(<DashMural />)
    expect(await screen.findByText(/Aniversariantes do mês/)).toBeInTheDocument()
    expect(screen.queryByText('Boas-vindas')).toBeNull()
  })

  it('não pede foto de quem não tem — 404 por pessoa não é jeito de descobrir isso', async () => {
    linhas.atual = [pessoa({ tem_foto: false })]
    render(<DashMural />)
    await screen.findByText('Ana Souza')
    expect(apiFetch).not.toHaveBeenCalled()
  })

  it('pede a foto pelo backend, que é quem assina o bucket privado', async () => {
    linhas.atual = [pessoa({ tem_foto: true })]
    render(<DashMural />)
    await screen.findByText('Ana Souza')
    await waitFor(() => expect(apiFetch).toHaveBeenCalledWith('/api/mural/u1/foto'))
  })

  /*
   * `user_id` PRÓPRIO, e não o 'u1' dos outros casos: o cache de fotos é de
   * MÓDULO e sobrevive entre os testes, então 'u1' já viria resolvido com
   * sucesso do caso anterior e este passaria sem medir nada. O cache ser de
   * módulo é de propósito — o mesmo rosto aparece nas duas listas e a cada
   * re-render —, e a consequência vale também em produção: uma falha de rede
   * fica valendo até a página recarregar.
   */
  it('cai nas iniciais quando a foto falha, em vez de deixar buraco', async () => {
    apiFetch.mockRejectedValue(new Error('403'))
    linhas.atual = [pessoa({ user_id: 'u-falha', tem_foto: true })]
    const { container } = render(<DashMural />)
    await screen.findByText('Ana Souza')
    await waitFor(() => expect(container.querySelector('.mural-iniciais')).not.toBeNull())
    expect(container.querySelector('.mural-iniciais')?.textContent).toBe('AS')
  })
})
