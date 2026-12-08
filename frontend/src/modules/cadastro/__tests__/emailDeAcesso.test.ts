import { describe, expect, it } from 'vitest'
import { problemaNoEmailDeAcesso } from '../lib'

/**
 * O e-mail de acesso do cadastro manual.
 *
 * O caso que motivou isto: a Victoria abriu "Novo cadastro", digitou o e-mail da
 * colaboradora e o formulário mandou o DELA. O campo era um `<input type="email">`
 * sem `autocomplete`, e o navegador enfia ali o login salvo do site. O erro que
 * voltava — "Já existe um usuário cadastrado com este e-mail" — falava do e-mail
 * dela, mas na tela estava escrito o da colaboradora, então não fazia sentido
 * nenhum para quem estava olhando.
 *
 * O `autocomplete="off"` tapa o buraco no navegador; esta função é a rede de
 * segurança para quando ele ignorar (e ele ignora, dependendo da versão).
 */

const MEU = 'viicrdm@gmail.com'

describe('problemaNoEmailDeAcesso', () => {
  it('aceita o e-mail de outra pessoa', () => {
    expect(problemaNoEmailDeAcesso('gehl.lima@gmail.com', MEU)).toBeNull()
  })

  it('cobra o preenchimento quando está vazio', () => {
    expect(problemaNoEmailDeAcesso('   ', MEU)).toBe('Informe o e-mail de acesso do prestador.')
  })

  it('recusa o que não é e-mail', () => {
    expect(problemaNoEmailDeAcesso('gehl.lima', MEU)).toMatch(/inválido/i)
  })

  it('recusa o e-mail de quem está logado — é o preenchimento automático agindo', () => {
    const problema = problemaNoEmailDeAcesso(MEU, MEU)
    expect(problema).toMatch(/seu próprio e-mail/i)
    // A mensagem precisa dizer ONDE olhar, senão o RH tenta de novo igual.
    expect(problema).toMatch(/preenchimento autom/i)
  })

  it('não se deixa enganar por maiúscula nem espaço em volta', () => {
    expect(problemaNoEmailDeAcesso('  VIICRDM@Gmail.com ', MEU)).toMatch(/seu próprio e-mail/i)
  })

  it('sem sessão carregada, só a validação de formato vale', () => {
    expect(problemaNoEmailDeAcesso('gehl.lima@gmail.com', null)).toBeNull()
    expect(problemaNoEmailDeAcesso('', null)).toBe('Informe o e-mail de acesso do prestador.')
  })
})
