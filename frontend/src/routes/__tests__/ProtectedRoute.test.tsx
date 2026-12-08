import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { ProtectedRoute } from '../ProtectedRoute'

/**
 * O PORTÃO DE QUEM ESTÁ DESLIGADO.
 *
 * Quem tem linha em `desligamentos` e uma pesquisa de desligamento em aberto
 * entra no portal, mas só vê a pesquisa — nenhuma outra tela abre até ela ser
 * respondida e encerrada. É o mesmo desenho da senha provisória, e o teste
 * protege a ORDEM: a pesquisa vale antes da senha, porque quem está saindo não
 * tem por que criar uma senha nova.
 */

const { auth } = vi.hoisted(() => ({
  auth: {
    session: { user: { id: 'u1' } } as unknown,
    loading: false,
    profile: {
      id: 'u1',
      nome: 'Ana Souza',
      papel: 'colaborador',
      funcao_especifica: null,
      setor: null,
      senha_provisoria: false,
      saida_pendente: false,
      clt: false,
    },
  },
}))

vi.mock('../../modules/auth/useAuth', () => ({ useAuth: () => auth }))

function montar(rota: string) {
  return render(
    <MemoryRouter initialEntries={[rota]}>
      <Routes>
        <Route path="/login" element={<p>Login</p>} />
        <Route element={<ProtectedRoute />}>
          <Route index element={<p>Início do portal</p>} />
          <Route path="primeiro-acesso" element={<p>Crie a sua senha</p>} />
          <Route path="pesquisa-de-desligamento" element={<p>Pesquisa de desligamento</p>} />
          <Route path="cadastro" element={<p>Cadastro</p>} />
        </Route>
      </Routes>
    </MemoryRouter>,
  )
}

describe('quem está desligado com pesquisa pendente', () => {
  it('só abre a pesquisa de desligamento, de qualquer rota que tente', () => {
    auth.profile = { ...auth.profile, saida_pendente: true }
    montar('/cadastro')
    expect(screen.getByText('Pesquisa de desligamento')).toBeInTheDocument()
    expect(screen.queryByText('Cadastro')).not.toBeInTheDocument()
  })

  it('a pesquisa vale antes da senha provisória — quem sai não cria senha nova', () => {
    auth.profile = { ...auth.profile, saida_pendente: true, senha_provisoria: true }
    montar('/')
    expect(screen.getByText('Pesquisa de desligamento')).toBeInTheDocument()
    expect(screen.queryByText('Crie a sua senha')).not.toBeInTheDocument()
  })

  /*
   * O ESTADO QUE O LINK DA 0118 PRODUZ, e que travava tudo.
   *
   * `reabrirAcessoParaResponder` reabre a conta já desligada COM senha
   * provisória, então os dois sinalizadores chegam juntos — e esta pessoa entra
   * direto na tela da pesquisa. Enquanto os dois portões eram `if` no mesmo
   * nível, esta combinação redirecionava /pesquisa-de-desligamento →
   * /primeiro-acesso → /pesquisa-de-desligamento sem parar: o teste acima
   * TRAVAVA o worker em vez de falhar, e o CI acusava só "Worker exited
   * unexpectedly", sem dizer onde.
   *
   * Por isso este teste parte da tela da pesquisa: é o passo do loop que não
   * tinha quem o afirmasse.
   */
  it('fica na pesquisa quando já está nela, mesmo com a senha reaberta pelo link', () => {
    auth.profile = { ...auth.profile, saida_pendente: true, senha_provisoria: true }
    montar('/pesquisa-de-desligamento')
    expect(screen.getByText('Pesquisa de desligamento')).toBeInTheDocument()
    expect(screen.queryByText('Crie a sua senha')).not.toBeInTheDocument()
  })
})

describe('quem não tem pesquisa pendente', () => {
  it('não tem o que fazer na tela da pesquisa e volta ao início', () => {
    auth.profile = { ...auth.profile, saida_pendente: false, senha_provisoria: false }
    montar('/pesquisa-de-desligamento')
    expect(screen.getByText('Início do portal')).toBeInTheDocument()
  })

  it('continua caindo na tela de criar senha quando a senha é provisória', () => {
    auth.profile = { ...auth.profile, saida_pendente: false, senha_provisoria: true }
    montar('/')
    expect(screen.getByText('Crie a sua senha')).toBeInTheDocument()
  })
})
