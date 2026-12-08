import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

/**
 * O LINK ANTIGO, COM `?chapeu=`, CONTINUA ABRINDO.
 *
 * O portal chamava isto de "chapéu", e a sidebar escrevia
 * `/financeiro?chapeu=financeiro`. Quem do Financeiro salvou esse atalho nos
 * favoritos — ou deixou a aba aberta — tem o link antigo.
 *
 * O módulo `/financeiro` é o único em que o parâmetro DECIDE: sem ele vence o
 * papel (o contracheque da pessoa), com ele vence a função (a folha da
 * empresa). Testar em `/cadastro` não provaria nada — lá o colaborador com a
 * função chega pela função de qualquer jeito, com parâmetro ou sem.
 *
 * É por isso que a quebra seria silenciosa: o link antigo não daria erro,
 * daria a TELA ERRADA. A pessoa abriria o próprio contracheque achando que
 * abriu a folha da empresa.
 */

vi.mock('../useAuth', () => ({
  useAuth: () => ({
    realRole: 'colaborador',
    funcao: 'financeiro',
    viewAsRole: null,
    role: 'colaborador',
  }),
}))

const { useVisaoDaRota } = await import('../useVisaoDaRota')

function Sonda() {
  const { visao, acesso } = useVisaoDaRota()
  return (
    <>
      <span data-testid="visao">{visao ?? '—'}</span>
      <span data-testid="acesso">{acesso ?? '—'}</span>
    </>
  )
}

function abrir(url: string) {
  render(
    <MemoryRouter initialEntries={[url]}>
      <Sonda />
    </MemoryRouter>,
  )
  return {
    visao: screen.getByTestId('visao').textContent,
    acesso: screen.getByTestId('acesso').textContent,
  }
}

describe('o parâmetro da URL', () => {
  it('o nome novo abre a folha da empresa', () => {
    expect(abrir('/financeiro?acesso=financeiro')).toEqual({
      visao: 'financeiro',
      acesso: 'financeiro',
    })
  })

  it('o nome antigo, de favorito salvo, abre a mesma tela', () => {
    expect(abrir('/financeiro?chapeu=financeiro')).toEqual({
      visao: 'financeiro',
      acesso: 'financeiro',
    })
  })

  it('sem parâmetro nenhum, quem manda é o papel — o contracheque', () => {
    // A prova de que os dois testes acima medem o parâmetro, e não a rota.
    expect(abrir('/financeiro')).toEqual({ visao: 'colaborador', acesso: '—' })
  })

  it('com os dois na URL, vence o nome novo', () => {
    // Só acontece se alguém montar o link à mão, mas a regra tem que ser uma.
    expect(abrir('/financeiro?acesso=financeiro&chapeu=rh').visao).toBe('financeiro')
  })

  it('o nome antigo não vira uma porta lateral: ?chapeu=rh não promove ninguém', () => {
    // A compatibilidade aceita o NOME velho, não uma regra velha mais frouxa.
    expect(abrir('/financeiro?chapeu=rh')).toEqual({ visao: 'colaborador', acesso: '—' })
  })
})
