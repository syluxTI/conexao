import { useMatches } from 'react-router-dom'
import { ChaveDeTema } from './ChaveDeTema'

/**
 * A marca de quem JÁ TEM a chave do tema no próprio layout.
 *
 * Vai no `handle` da rota do `AppLayout` (ver `routes/index.tsx`), e é o único
 * lugar do portal que a declara — a lateral é o único layout com a chave
 * dentro. Marcar a exceção, e não cada uma das telas sem lateral, é o que faz
 * a regra valer sozinha: página nova entra na tabela de rotas e já nasce com a
 * chave, sem ninguém lembrar de acrescentá-la.
 */
export const CHAVE_NA_LATERAL = { chaveNaLateral: true } as const

/**
 * A CHAVE DO TEMA DAS TELAS SEM LATERAL — uma pílula flutuante no alto, à
 * direita.
 *
 * Metade do portal é vista por quem não está logado (login, convite,
 * candidatura, banco de talentos, formulário de saída) ou por quem está mas
 * ainda não tem menu (primeiro acesso, pesquisa de desligamento). Nenhuma
 * dessas telas tem lateral, e portanto nenhuma tinha como trocar o tema: quem
 * prefere o escuro tomava a tela de login na cara, clara, sem nada para
 * clicar.
 *
 * O BOTÃO É O MESMO da lateral, de propósito — o `ChaveDeTema` inteiro, não
 * uma cópia. São um controle só em dois lugares: mesmo nome acessível, mesma
 * semântica de `switch`, mesmo store. O que muda é só o pouso, e isso é CSS
 * (`.chave-tema-flutuante`, no `index.css`).
 *
 * QUEM DECIDE SE ELA APARECE É A ROTA, e não a página. `useMatches()` entrega
 * a cadeia de rotas casada, e basta uma delas trazer `CHAVE_NA_LATERAL` para
 * esta aqui sumir — é o caso de tudo que roda dentro do `AppLayout`. Duas
 * chaves na mesma tela seriam dois controles com o mesmo nome acessível, e
 * quem navega por voz não teria como pedir um deles.
 */
export function ChaveDeTemaFlutuante() {
  const naLateral = useMatches().some(
    (casada) => (casada.handle as { chaveNaLateral?: boolean } | undefined)?.chaveNaLateral === true,
  )
  if (naLateral) return null
  return (
    <div className="chave-tema-flutuante">
      <ChaveDeTema />
    </div>
  )
}
