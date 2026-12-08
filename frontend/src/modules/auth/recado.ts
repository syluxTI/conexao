/**
 * Chave do sessionStorage onde fica um recado a exibir na tela de login.
 *
 * Não usamos o `state` da navegação porque, ao sair, o ProtectedRoute
 * redireciona para /login por conta própria — e o state do nosso `navigate`
 * se perde nessa corrida.
 */
export const RECADO_LOGIN = 'conexao-rh:recado-login'
