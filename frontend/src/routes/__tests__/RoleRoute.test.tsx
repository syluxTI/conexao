import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'

/**
 * A TELA DE ACESSO NEGADO.
 *
 * A frase dela dizia "O seu papel atual não tem permissão" — e era falsa
 * justamente para quem mais a via: quem tinha permissão PELO PAPEL e estava de
 * acesso, e batia nela ao clicar num atalho do Início. Hoje quem chega aqui foi
 * recusado pelo papel E pela função, mas a atribuição de culpa a um mecanismo
 * específico continua sendo o que confunde. Sai.
 */

const { visao } = vi.hoisted(() => ({ visao: { role: 'colaborador' as string | null } }))

vi.mock('../../modules/auth/useAuth', () => ({ useAuth: () => ({ role: visao.role }) }))

const { RoleRoute } = await import('../RoleRoute')
const { MODULES } = await import('../../shared/lib/modules')

const people = MODULES.find((m) => m.id === 'people')!
const cadastro = MODULES.find((m) => m.id === 'cadastro')!
const folgas = MODULES.find((m) => m.id === 'folgas')!

describe('acesso negado', () => {
  it('não culpa o papel de quem foi barrado', () => {
    visao.role = 'colaborador'
    render(
      <RoleRoute modulo={people}>
        <p>conteúdo</p>
      </RoleRoute>,
    )
    expect(screen.getByText('Acesso restrito')).toBeInTheDocument()
    expect(screen.queryByText(/seu papel atual/i)).toBeNull()
    expect(screen.getByText(/Você não tem permissão/)).toBeInTheDocument()
  })

  it('deixa passar quem alcança o módulo', () => {
    visao.role = 'rh'
    render(
      <RoleRoute modulo={people}>
        <p>conteúdo</p>
      </RoleRoute>,
    )
    expect(screen.getByText('conteúdo')).toBeInTheDocument()
  })

  /*
   * O acesso chega aqui já resolvido pelo AcessoProvider: para o RoleRoute ele
   * é só mais uma visão. Este caso fixa que a função atravessa o portão.
   */
  it('a função atravessa o portão como qualquer outra visão', () => {
    visao.role = 'financeiro'
    render(
      <RoleRoute modulo={cadastro}>
        <p>conteúdo</p>
      </RoleRoute>,
    )
    expect(screen.getByText('conteúdo')).toBeInTheDocument()
  })

  /*
   * O BUG RELATADO, no ponto exato em que ele acontecia.
   *
   * `folgas` tem `roles: ALL` — o papel de todo mundo alcança o módulo. Não
   * bastou: sob a visão de uma FUNÇÃO, `moduloVisivel` olha SÓ `funcoes`, e
   * `folgas` não declarava nenhuma. O financeiro caía aqui, na tela de "Acesso
   * restrito", e nunca chegava à tabela de aprovações — mesmo com a regra de
   * decisão e o RLS da 0078 já do lado dele.
   *
   * Vale para as duas funções: a do financeiro e a do CFO.
   */
  for (const visaoDaFuncao of ['financeiro', 'aprovador_financeiro']) {
    it(`a visão ${visaoDaFuncao} entra em Folgas, e não em "Acesso restrito"`, () => {
      visao.role = visaoDaFuncao
      render(
        <RoleRoute modulo={folgas}>
          <p>conteúdo</p>
        </RoleRoute>,
      )
      expect(screen.getByText('conteúdo')).toBeInTheDocument()
      expect(screen.queryByText('Acesso restrito')).toBeNull()
    })
  }
})
