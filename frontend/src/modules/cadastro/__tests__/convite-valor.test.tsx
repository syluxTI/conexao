import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'

/**
 * O VALOR DO CONTRATO NO LINK DE CADASTRO.
 *
 * O campo era texto livre com `inputMode="decimal"`, e o backend fazia
 * `Number(valor)` no que chegasse. Três das cinco formas naturais de escrever
 * dinheiro em português davam errado:
 *
 *   "3500"      → 3500    ✓
 *   "3.500"     → 3.5     ← MIL VEZES MENOS, e sem erro nenhum
 *   "3500,50"   → NaN     ← 400 "Valor mensal inválido"
 *   "3.500,50"  → NaN     ← idem
 *
 * A primeira é a perigosa: o RH digita o milhar como se escreve, o convite grava
 * R$ 3,50 e a pessoa contratada vê esse valor na ficha dela. Agora o campo é o
 * mesmo `InputMoeda` da ficha — uma máscara só de dinheiro no módulo inteiro.
 */

const { apiFetch } = vi.hoisted(() => ({ apiFetch: vi.fn() }))

function resultado(dados: unknown[]) {
  const passo: Record<string, unknown> = {
    select: () => passo,
    eq: () => passo,
    order: () => passo,
    maybeSingle: () => Promise.resolve({ data: null, error: null }),
    then: (ok: (r: { data: unknown[]; error: null }) => unknown) =>
      Promise.resolve({ data: dados, error: null }).then(ok),
  }
  return passo
}

vi.mock('../../../shared/services/supabaseClient', () => ({
  supabase: { from: () => resultado([]), rpc: () => resultado([]) },
}))
vi.mock('../../../shared/services/api', () => ({ apiFetch }))
vi.mock('../../auth/useAuth', () => ({
  useAuth: () => ({
    role: 'rh', realRole: 'rh', funcao: null,
    session: { user: { id: 'u1', email: 'ana@brleducacao.com.br' } },
  }),
}))

const { default: CadastroPage } = await import('../pages/CadastroPage')

async function abrirFormulario() {
  render(<CadastroPage />)
  fireEvent.click(await screen.findByRole('button', { name: /Gerar link/i }))
  // Pelo id, e não pelo rótulo: a aba "Novo cadastro" ao lado tem um campo com
  // o MESMO rótulo — os dois são o valor mensal do contrato, e agora com a
  // mesma máscara. É exatamente a coincidência que este arquivo prende.
  const el = document.getElementById('cv-valor')
  expect(el, 'o campo de valor do convite').not.toBeNull()
  return el as HTMLInputElement
}

/** Digita tecla a tecla, como o RH digita. */
function digitar(el: HTMLInputElement, teclas: string) {
  for (const tecla of teclas) {
    fireEvent.change(el, { target: { value: el.value + tecla } })
  }
}

async function valorEnviado() {
  // O nome é obrigatório para o link sair; sem ele o envio nem acontece.
  const nome = document.getElementById('cv-nome') as HTMLInputElement
  fireEvent.change(nome, { target: { value: 'Ana Souza' } })
  fireEvent.click(screen.getAllByRole('button', { name: /^Gerar link$/i }).at(-1) as HTMLElement)
  await waitFor(() => expect(apiFetch).toHaveBeenCalled())
  const corpo = JSON.parse(apiFetch.mock.calls.at(-1)?.[1]?.body as string) as Record<string, unknown>
  return corpo.valor_mensal
}

describe('o valor mensal no link de cadastro', () => {
  beforeEach(() => {
    apiFetch.mockReset()
    apiFetch.mockResolvedValue({ token: 't', url: 'https://exemplo' })
  })

  it('os centavos são digitáveis, como na ficha', async () => {
    const el = await abrirFormulario()
    digitar(el, '350050')
    expect(el.value).toBe('3.500,50')
  })

  it('sobe o decimal que o banco entende, e não o texto que o RH viu', async () => {
    const el = await abrirFormulario()
    digitar(el, '350050')
    expect(await valorEnviado()).toBe('3500.50')
  })

  it('o milhar digitado não vira mil vezes menos', async () => {
    /*
     * O BUG. Antes, "3.500" chegava ao backend como texto e `Number('3.500')`
     * devolvia 3.5 — sem erro, sem log, e a pessoa contratada via R$ 3,50 na
     * própria ficha.
     */
    const el = await abrirFormulario()
    digitar(el, '350000')
    expect(el.value).toBe('3.500,00')
    expect(Number(await valorEnviado())).toBe(3500)
  })

  it('campo em branco vai como null, e não como zero', async () => {
    // Zero é um acordo de R$ 0,00; ausência é "ainda não combinamos".
    await abrirFormulario()
    expect(await valorEnviado()).toBeNull()
  })
})
