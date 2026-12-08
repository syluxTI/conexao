import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { escolherPeriodo } from '../../../test/calendario'

/**
 * ONDE MORA O "REGISTRAR AUSÊNCIAS".
 *
 * Ele estava na aba Aprovações, no meio de uma tela sobre deferir e recusar
 * pedidos dos outros. Lançar uma ausência retroativa não é decidir nada — é o
 * RH registrando algo que já aconteceu, pelo mesmo gesto de quem pede.
 *
 * Desde 11/11/2026 ele é uma CHAVE dentro do próprio card "Solicitar ausência":
 * ligada, o formulário de pedir para si dá lugar ao de lançar por outra
 * pessoa. Só o RH vê a chave.
 *
 * O teste fixa as duas metades da regra: aparece lá E não aparece mais em
 * Aprovações. Só a primeira deixaria passar uma duplicata.
 */

const { visao, apiFetch } = vi.hoisted(() => ({
  visao: { atual: 'rh' as string },
  apiFetch: vi.fn(),
}))

const PERFIS = [{ id: 'u1', nome: 'Ana Colaboradora', setor: 'Comercial', papel: 'colaborador', gestor_id: null }]

function consulta(tabela: string) {
  const passo: Record<string, unknown> = {
    select: () => passo,
    eq: () => passo,
    in: () => passo,
    order: () => passo,
    gte: () => passo,
    lte: () => passo,
    then: (ok: (r: { data: unknown[]; error: null }) => unknown) =>
      Promise.resolve({ data: tabela === 'profiles' ? PERFIS : [], error: null }).then(ok),
  }
  return passo
}

vi.mock('../../../shared/services/supabaseClient', () => ({
  supabase: { from: (tabela: string) => consulta(tabela), rpc: () => consulta('') },
}))

vi.mock('../../../shared/services/api', () => ({ apiFetch }))

vi.mock('../../auth/useAuth', () => ({
  useAuth: () => ({
    role: visao.atual,
    realRole: visao.atual,
    funcao: null,
    session: { user: { id: 'u-rh' } },
  }),
}))

const { default: FolgasPage } = await import('../pages/FolgasPage')

const CHAVE = 'Registrar ausências'

async function abrirSanfona() {
  render(<FolgasPage />)
  fireEvent.click(await screen.findByRole('button', { name: /Solicitar ausência/ }))
}

async function abrirAba(nome: string) {
  render(<FolgasPage />)
  fireEvent.click(await screen.findByRole('button', { name: nome }))
}

describe('o lançamento retroativo atrás da chave', () => {
  beforeEach(() => {
    visao.atual = 'rh'
    apiFetch.mockReset()
    apiFetch.mockImplementation((rota: string) =>
      Promise.resolve(
        rota.includes('/recessos') ? { recessos: [] } : { saldo: 0, usados: 0, total: 0 },
      ),
    )
  })

  it('a chave vive dentro de "Solicitar ausência" e nasce desligada', async () => {
    await abrirSanfona()
    const chave = await screen.findByRole('switch', { name: CHAVE })
    expect(chave).toHaveAttribute('aria-checked', 'false')
    expect(screen.getByRole('button', { name: /Enviar solicitação/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Registrar ausência' })).toBeNull()
  })

  it('ligada, troca o formulário de pedir para si pelo de lançar por outra pessoa', async () => {
    await abrirSanfona()
    fireEvent.click(await screen.findByRole('switch', { name: CHAVE }))
    expect(screen.getByRole('switch', { name: CHAVE })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByRole('button', { name: /^Registrar ausências/ })).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('button', { name: 'Registrar ausência' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Enviar solicitação/ })).toBeNull()
    expect(screen.queryAllByRole('radio')).toHaveLength(0)
    expect(screen.getAllByText('Tipo de ausência')).toHaveLength(1)
    expect(screen.getByLabelText(/Colaborador/)).toBeInTheDocument()
  })

  it('o período do registro sai do calendário, do primeiro ao último dia', async () => {
    apiFetch.mockImplementation((rota: string) =>
      Promise.resolve(
        rota.includes('/retroativo')
          ? { ausencias: [] }
          : rota.includes('/recessos')
            ? { recessos: [] }
            : { saldo: 0, usados: 0, total: 0 },
      ),
    )
    await abrirSanfona()
    fireEvent.click(await screen.findByRole('switch', { name: CHAVE }))
    fireEvent.change(screen.getByLabelText(/Colaborador/), { target: { value: 'u1' } })
    await escolherPeriodo(/Data da ausência/, '2026-09-07', '2026-09-11')
    fireEvent.click(screen.getByRole('button', { name: 'Registrar ausência' }))

    await waitFor(() => expect(apiFetch).toHaveBeenCalledWith('/api/folgas/retroativo', expect.anything()))
    const chamada = apiFetch.mock.calls.find(([rota]) => rota === '/api/folgas/retroativo')
    if (chamada == null) throw new Error('o registro não foi enviado')
    const corpo = JSON.parse((chamada[1] as { body: string }).body)
    expect(corpo.data_inicio).toBe('2026-09-07')
    expect(corpo.data_fim).toBe('2026-09-11')
    expect(corpo.user_ids).toEqual(['u1'])
  })

  it('a tabela dos registros fica fora da chave, sempre visível para o RH', async () => {
    render(<FolgasPage />)
    expect(await screen.findByText('Ausências registradas')).toBeInTheDocument()
    expect(screen.getByText('Nenhuma ausência registrada ainda.')).toBeInTheDocument()
  })

  it('saiu da aba de aprovações', async () => {
    await abrirAba('Aprovações')
    await waitFor(() => expect(screen.getByText(/Visão do RH|Visão do líder/)).toBeInTheDocument())
    expect(screen.queryByText(CHAVE)).not.toBeInTheDocument()
    expect(screen.queryByText('Ausências registradas')).not.toBeInTheDocument()
  })

  it('continua sendo só do RH — o líder não lança ausência de ninguém', async () => {
    visao.atual = 'lider'
    await abrirSanfona()
    await screen.findByRole('button', { name: /Enviar solicitação/ })
    expect(screen.queryByRole('switch', { name: CHAVE })).toBeNull()
    expect(screen.queryByText('Ausências registradas')).toBeNull()
  })

  it('o colaborador comum também não vê a chave', async () => {
    visao.atual = 'colaborador'
    await abrirSanfona()
    await screen.findByRole('button', { name: /Enviar solicitação/ })
    expect(screen.queryByRole('switch', { name: CHAVE })).toBeNull()
  })
})
