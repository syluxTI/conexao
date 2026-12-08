import { acessoValido, isFuncao } from './roles'
import type { Funcao, Role, Visao } from './roles'
import { moduloVisivel } from './modules'
import type { ModuleDef } from './modules'

/**
 * QUAL VISÃO DESENHA ESTA TELA. Pura, sem React e sem router.
 *
 * O acesso da função deixou de ser um MODO global e passou a ser DERIVADO do
 * módulo que está aberto. A diferença não é de implementação, é de
 * comportamento: no modo, entrar no acesso do financeiro apagava 18 dos 20
 * módulos da sidebar e fazia os atalhos do Início — montados a partir do papel
 * — caírem numa tela de "Acesso restrito" cuja frase era falsa. O papel da
 * pessoa TINHA permissão; quem não tinha era o acesso que ela nem sabia estar
 * usando.
 *
 * Aqui o acesso vale uma tela e cai sozinho na próxima. Ninguém precisa
 * lembrar de tirá-lo.
 */

export interface PedidoDeVisao {
  /** O módulo da rota atual, ou `null` no Início, Minha conta e 404. */
  modulo: ModuleDef | null
  /** O que veio em `?acesso=` — cru, direto da query string. */
  acessoPedido: unknown
  /** A prévia do RH, se houver. */
  viewAsRole: Visao | null | undefined
  papelReal: Role | null | undefined
  funcao: Funcao | null | undefined
}

export interface VisaoDaRota {
  /** Quem desenha a tela — é o que vira `role` para as páginas. */
  visao: Visao | null
  /** O acesso sob o qual esta tela foi aberta, para a migalha e a pílula dizerem. */
  acesso: Funcao | null
}

export function resolverVisao({
  modulo,
  acessoPedido,
  viewAsRole,
  papelReal,
  funcao,
}: PedidoDeVisao): VisaoDaRota {
  if (papelReal == null) return { visao: null, acesso: null }

  /*
   * A PRÉVIA DO RH CONTINUA SENDO UM MODO, e de propósito.
   *
   * Ela existe para o RH conferir o que concedeu, então tem de mostrar o que a
   * pessoa vê DE VERDADE — sidebar encolhida inclusive. O incômodo que motivou
   * esta mudança é do uso diário de quem tem a função; a prévia é uma
   * ferramenta de conferência, usada de propósito e por poucos minutos, e a
   * pílula da topbar diz "Visualizando como" o tempo todo.
   */
  if (isFuncao(viewAsRole)) return { visao: viewAsRole, acesso: null }

  const papel: Role = (viewAsRole as Role | null | undefined) ?? papelReal

  // Início, Minha conta e 404 não são módulo — e é isso que devolve os atalhos
  // do Início a quem tem função: lá ela é sempre o papel dela.
  if (modulo == null) return { visao: papel, acesso: null }

  // Pedido explícito, e só quando a pessoa pode mesmo usá-lo.
  const pedido = acessoValido(acessoPedido, papelReal, funcao)
  if (pedido != null && moduloVisivel(modulo, pedido)) {
    return { visao: pedido, acesso: pedido }
  }

  /*
   * O PAPEL VEM ANTES DA FUNÇÃO, e a ordem é a regra inteira.
   *
   * Invertida, `/folgas?acesso=financeiro` tiraria do colaborador a tela de
   * folgas dele — o acesso FECHARIA uma porta, que é a definição do bug que
   * esta mudança conserta. Acesso só abre.
   */
  if (moduloVisivel(modulo, papel)) return { visao: papel, acesso: null }

  /*
   * Alcançado só pela função: entra sem query nenhuma. É o que faz um link
   * colado, um favorito ou o autocomplete do navegador continuarem abrindo o
   * Cadastro para quem só chega nele pelo acesso.
   */
  if (funcao != null && moduloVisivel(modulo, funcao)) {
    return { visao: funcao, acesso: funcao }
  }

  // Nem papel nem função alcançam. Devolve o papel para o `RoleRoute` negar —
  // e agora a negação é verdadeira, porque não sobrou caminho.
  return { visao: papel, acesso: null }
}
