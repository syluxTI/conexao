import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'

/**
 * DESLIGAR MANDA O ACESSO DA SAÍDA POR E-MAIL (0123) — o que a tela faz com a
 * resposta.
 *
 * O PEDIDO (21/10/2026): ao desligar alguém em "Prestadores cadastrados", o
 * link de saída — link, senha e e-mail — vai pronto para a pessoa, cortando o
 * processo de gerar isso um a um pela pesquisa da empresa.
 *
 * ⚠️ O QUE ESTE ARQUIVO PROTEGE É O CASO RUIM. O caminho felizes é uma linha:
 * foi, a tela fecha e avisa para quem foi. O que não pode regredir é o outro:
 * quando o desligamento VALE e o e-mail NÃO SAI, a senha do último acesso já
 * está gravada no Auth e existe em UM lugar no mundo — a resposta que está na
 * tela. Fechar o modal ali a perde para sempre, inclusive para o RH, e o único
 * conserto passa a ser redefinir a senha de novo pela ficha.
 *
 * Por isso se cobra aqui, nesta ordem de importância: o modal NÃO fecha, os
 * três campos aparecem copiáveis, e o diagnóstico está em português — e, no caso
 * em que nenhuma senha foi criada, que a tela diga isso em vez de insinuar que
 * algo foi perdido.
 */

const { apiFetch } = vi.hoisted(() => ({ apiFetch: vi.fn() }))

const PERFIS = [
  { id: 'u-rh', nome: 'Ravell Nava', papel: 'rh', funcao_especifica: null,
    setor: 'Diretoria', cargo: 'Diretor', gestor_id: null, data_contrato: '2023-01-02' },
  { id: 'p2', nome: 'Bruno Silva', papel: 'colaborador', funcao_especifica: null,
    setor: 'Comercial', cargo: 'Analista', gestor_id: null, data_contrato: '2025-02-10' },
]

function resultado(dados: unknown[]) {
  const passo: Record<string, unknown> = {
    select: () => passo,
    eq: () => passo,
    is: () => passo,
    order: () => passo,
    maybeSingle: () => Promise.resolve({ data: null, error: null }),
    then: (ok: (r: { data: unknown[]; error: null }) => unknown) =>
      Promise.resolve({ data: dados, error: null }).then(ok),
  }
  return passo
}

vi.mock('../../../shared/services/supabaseClient', () => ({
  supabase: {
    from: (tabela: string) => resultado(tabela === 'profiles' ? PERFIS : []),
    rpc: () => resultado([]),
  },
}))
vi.mock('../../../shared/services/api', () => ({ apiFetch }))
vi.mock('../../auth/useAuth', () => ({
  useAuth: () => ({
    role: 'rh', realRole: 'rh', funcao: null,
    session: { user: { id: 'u-rh', email: 'ana@brleducacao.com.br' } },
  }),
}))

const { default: CadastroPage } = await import('../pages/CadastroPage')

const ACESSO_COMPLETO = {
  link: 'https://conexaorh.brleducacao.com.br/saida/tok3n/bruno-silva',
  login: 'bruno@empresa.com.br',
  senha: 'Xk7pQ2w9Lm4Zt',
}

/** Abre a ficha pelo link direto e clica em Desligar e em Confirmar. */
async function desligar(acesso: unknown) {
  apiFetch.mockResolvedValue({ desligamento: { user_id: 'p2', acesso } })
  window.history.replaceState({}, '', '/cadastro?ficha=p2')
  render(<CadastroPage />)

  await screen.findByRole('dialog', { name: /Bruno Silva/i })
  fireEvent.click(screen.getByRole('button', { name: 'Desligar' }))
  fireEvent.click(await screen.findByRole('button', { name: /Confirmar desligamento/i }))
}

describe('o e-mail do acesso da saída, visto da tela do RH', () => {
  beforeEach(() => {
    apiFetch.mockReset()
    window.history.replaceState({}, '', '/cadastro')
  })

  it('quando sai, diz para qual caixa foi', async () => {
    // Para QUAL caixa importa: o destino preferido é o e-mail pessoal da ficha,
    // e o RH precisa ver que não foi para o corporativo que o TI vai cortar.
    await desligar({
      status: 'sent',
      destino: 'bruno.pessoal@gmail.com',
      error: null,
      ...ACESSO_COMPLETO,
    })
    expect(await screen.findByText(/enviado para bruno\.pessoal@gmail\.com/i)).toBeInTheDocument()
  })

  it('quando não sai, NÃO fecha e mostra os três campos para copiar', async () => {
    await desligar({
      status: 'failed',
      destino: 'bruno.pessoal@gmail.com',
      error: 'domain is not verified',
      ...ACESSO_COMPLETO,
    })

    expect(
      await screen.findByRole('dialog', { name: /o e-mail não saiu/i }),
    ).toBeInTheDocument()
    // Os três, pelo VALOR: é o que o RH vai colar no WhatsApp.
    expect(screen.getByDisplayValue(ACESSO_COMPLETO.link)).toBeInTheDocument()
    expect(screen.getByDisplayValue(ACESSO_COMPLETO.login)).toBeInTheDocument()
    expect(screen.getByDisplayValue(ACESSO_COMPLETO.senha)).toBeInTheDocument()
  })

  it('e avisa, em letras, que a senha não será exibida de novo', async () => {
    await desligar({
      status: 'skipped',
      destino: 'bruno.pessoal@gmail.com',
      error: 'no_resend_key',
      ...ACESSO_COMPLETO,
    })
    expect(await screen.findByText(/não serão exibidos de novo/i)).toBeInTheDocument()
    // O código do erro é do backend e não serve a ninguém nesta tela.
    expect(screen.queryByText(/no_resend_key/)).toBeNull()
    expect(screen.getByText(/não tem o envio de e-mail configurado/i)).toBeInTheDocument()
  })

  it('sem e-mail na ficha, diz que nada foi perdido e aponta o caminho', async () => {
    /*
     * Aqui NENHUMA senha foi criada — o backend resolve o destino antes de
     * sortear, de propósito. A tela não pode dar a entender que algo se perdeu:
     * a pessoa entra com o login dela e cai direto na pesquisa (0117).
     */
    await desligar({
      status: 'skipped',
      destino: null,
      error: 'sem_email',
      link: null,
      login: null,
      senha: null,
    })

    expect(await screen.findByText(/não havia para onde mandar/i)).toBeInTheDocument()
    expect(screen.getByText(/Nada foi perdido/i)).toBeInTheDocument()
    expect(screen.getByText(/aba Pesquisas/i)).toBeInTheDocument()
    expect(screen.queryByDisplayValue(ACESSO_COMPLETO.senha)).toBeNull()
  })

  it('corrigir um registro não mexe em acesso nenhum', async () => {
    // `acesso: null` é a resposta do backend quando não houve o que enviar — e a
    // tela se comporta exatamente como antes da 0123.
    await desligar(null)
    expect(await screen.findByText('Prestador desligado.')).toBeInTheDocument()
    expect(screen.queryByRole('dialog', { name: /o e-mail não saiu/i })).toBeNull()
  })
})
