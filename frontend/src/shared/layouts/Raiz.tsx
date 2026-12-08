import { Outlet } from 'react-router-dom'
import { ChaveDeTemaFlutuante } from '../components/ChaveDeTemaFlutuante'

/**
 * A RAIZ DE TODA ROTA — o que existe em qualquer tela do sistema, com lateral
 * ou sem.
 *
 * Hoje é só a chave do tema, e já é motivo suficiente: ela precisa estar em
 * TODA tela, e as telas sem lateral são sete, espalhadas por cinco módulos.
 * Pendurar a chave uma vez aqui, em vez de sete vezes lá, é o que faz a oitava
 * tela nascer com ela — o jeito de uma regra dessas se perder é depender de
 * alguém lembrar dela.
 *
 * É uma rota, e não um componente em volta do `RouterProvider`, porque a chave
 * consulta `useMatches()` para saber se a tela de agora já tem a sua na
 * lateral — e isso só existe DENTRO do roteador.
 *
 * O `<Outlet />` vem primeiro e a chave depois: na ordem do DOM ela é o último
 * elemento da página, que é onde o leitor de tela e o Tab a encontram sem
 * atravessar o conteúdo. Quem a põe no alto da tela é o CSS.
 */
export function Raiz() {
  return (
    <>
      <Outlet />
      <ChaveDeTemaFlutuante />
    </>
  )
}
