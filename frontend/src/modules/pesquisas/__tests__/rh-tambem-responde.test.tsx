import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

/**
 * O RH TAMBÉM RESPONDE as pesquisas da empresa.
 *
 * Ele não estava bloqueado por permissão — o backend sempre aceitou a resposta
 * dele. O que acontecia era pior de achar: a 0137 passou a devolver ao RH TODAS
 * as linhas de `pesquisa_respostas`, e esta tela lia "existe resposta para esta
 * pesquisa" como "eu já respondi". Com uma resposta de qualquer colega no
 * banco, o RH caía direto na tela de agradecimento e nunca via as perguntas.
 *
 * O teste prende a consulta: ela filtra pelo PRÓPRIO id. Sem o filtro, o
 * primeiro caso abaixo volta a falhar.
 */

const { estado, filtros } = vi.hoisted(() => ({
  estado: {
    papel: 'rh' as string,
    meuId: 'u-luis',
    respostasNoBanco: [] as { id: string; user_id: string }[],
  },
  filtros: { ultimo: {} as Record<string, unknown> },
}))

function consulta(tabela: string) {
  const onde: Record<string, unknown> = {}
  const passo: Record<string, unknown> = {
    select: () => passo,
    order: () => passo,
    eq: (coluna: string, valor: unknown) => {
      onde[coluna] = valor
      return passo
    },
    maybeSingle: () => {
      if (tabela === 'pesquisas') {
        return Promise.resolve({
          data: {
            id: 'p-1',
            nome: 'Clima 2026',
            descricao: null,
            alvo: 'empresa',
            setor: null,
            data_expiracao: null,
            status: 'ativa',
            mensagem_inicial: null,
            mensagem_final: null,
            criado_por: 'u-rh',
            created_at: '2026-12-01T00:00:00Z',
          },
          error: null,
        })
      }
      return Promise.resolve({ data: null, error: null })
    },
    then: (ok: (r: { data: unknown[]; error: null }) => unknown) => {
      if (tabela === 'pesquisa_respostas') {
        filtros.ultimo = { ...onde }
        const todas = estado.respostasNoBanco
        const data =
          onde.user_id === undefined ? todas : todas.filter((r) => r.user_id === onde.user_id)
        return Promise.resolve({ data, error: null }).then(ok)
      }
      if (tabela === 'pesquisa_perguntas') {
        return Promise.resolve({
          data: [
            {
              id: 'q-1',
              pesquisa_id: 'p-1',
              ordem: 1,
              texto: 'O quanto você recomendaria a BRL?',
              tipo: 'escala',
              obrigatoria: true,
              opcoes: null,
              escala_min: 0,
              escala_max: 10,
              respostas: 0,
            },
          ],
          error: null,
        }).then(ok)
      }
      return Promise.resolve({ data: [], error: null }).then(ok)
    },
  }
  return passo
}

vi.mock('../../../shared/services/supabaseClient', () => ({
  supabase: { from: (tabela: string) => consulta(tabela) },
}))

vi.mock('../../../shared/services/api', () => ({ apiFetch: vi.fn().mockResolvedValue({}) }))

vi.mock('../../auth/useAuth', () => ({
  useAuth: () => ({
    role: estado.papel,
    realRole: estado.papel,
    profile: { nome: 'Luis Henrique', setor: 'Tecnologia' },
    session: { user: { id: estado.meuId } },
  }),
}))

const { default: ResponderFormularioPage } = await import('../pages/ResponderFormularioPage')

function abrir() {
  render(
    <MemoryRouter initialEntries={['/formulario/p-1']}>
      <Routes>
        <Route path="/formulario/:id" element={<ResponderFormularioPage />} />
      </Routes>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  estado.papel = 'rh'
  estado.meuId = 'u-luis'
  estado.respostasNoBanco = []
  filtros.ultimo = {}
})

describe('o RH respondendo uma pesquisa da empresa', () => {
  it('a resposta de um COLEGA não conta como a dele — ele vê o questionário', async () => {
    estado.respostasNoBanco = [{ id: 'r-1', user_id: 'u-outra-pessoa' }]
    abrir()
    expect(
      await screen.findByText('O quanto você recomendaria a BRL?'),
    ).toBeInTheDocument()
  })

  it('a consulta das respostas filtra pelo próprio id, e não pela pesquisa só', async () => {
    abrir()
    await waitFor(() => expect(filtros.ultimo.user_id).toBe('u-luis'))
    expect(filtros.ultimo.pesquisa_id).toBe('p-1')
  })

  it('quando ele mesmo já respondeu, aí sim cai no agradecimento', async () => {
    estado.respostasNoBanco = [{ id: 'r-1', user_id: 'u-luis' }]
    abrir()
    expect(await screen.findByText(/Obrigado, Luis/)).toBeInTheDocument()
  })

  it('vale para o colaborador do mesmo jeito — a regra não é do papel', async () => {
    estado.papel = 'colaborador'
    estado.respostasNoBanco = [{ id: 'r-1', user_id: 'u-outra-pessoa' }]
    abrir()
    expect(
      await screen.findByText('O quanto você recomendaria a BRL?'),
    ).toBeInTheDocument()
  })
})
