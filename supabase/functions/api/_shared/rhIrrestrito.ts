import type { AuthUser } from './types.ts'
/**
 * RH IRRESTRITO — a exceção de papel que atravessa o portal inteiro.
 *
 * Decisão explícita do dono do sistema: o papel `rh` não recebe 403 de nenhuma
 * guarda de autorização. Está AQUI, numa função só, por dois motivos: é o único
 * lugar para revogar (basta devolver `false` e tudo volta a valer), e código
 * novo que use `requireRole`/`requireAcesso` ou os guardas de service herda a
 * concessão sem ninguém precisar lembrar dela.
 *
 * ESTA FUNÇÃO É METADE DA CONCESSÃO. A outra metade é `public.rh_irrestrito()`,
 * no banco (migration 0112), e as duas existem porque o portal fala com o banco
 * por dois caminhos: as rotas, onde quem autoriza é esta função, e o frontend
 * com a anon key, onde quem autoriza é a RLS — que não conhece guarda de rota.
 * Revogar de verdade é desligar as duas; desligar só esta deixa a escrita
 * direta do RH de pé.
 *
 * O QUE A CONCESSÃO NÃO ALCANÇA, e é o que segura o estrago:
 *
 *   1. `aceites_conduta` e `politica_versoes` são IMUTÁVEIS no banco — a
 *      trigger `impede_alteracao()` (0020) explode em qualquer UPDATE/DELETE,
 *      inclusive do service_role, e a 0112 as deixou de fora da policy e do
 *      grant. Nenhuma guarda de código alcança isso, e é de propósito: o §15
 *      exige que o histórico não se apague, e prova editável não é prova.
 *      As trilhas OPERACIONAIS (`solicitacoes_eventos`, `requisicao_eventos`,
 *      `documentos_gerados`, `rescisoes_pagas`) são o caso oposto desde a 0112:
 *      seguem imutáveis para o service_role, e admitem o RH autenticado.
 *   2. As quatro tabelas do NR-1 (`nr1_respostas`, `nr1_respostas_itens`,
 *      `nr1_participacao`, `nr1_meu_resultado`). Não há rota de API que leia
 *      linha crua — a única saída são as funções agregadas com k-anonimato
 *      (n>=5) —, e a 0112 também as excluiu da policy e do grant, então nem a
 *      escrita direta chega lá. É requisito de arquitetura (§4), e concessão de
 *      papel não revoga requisito.
 *   3. `denuncias` não tem rota de DELETE, e a tabela não tem coluna de
 *      identidade: o anonimato é estrutural, não permissivo. A 0112 dá ao RH
 *      escrita direta nela — para responder, reclassificar e concluir —, e isso
 *      não muda o anonimato, porque não há identidade gravada para alcançar.
 *   4. `recusarSeProtegida` (cadastro) NÃO passa por aqui. Ela não é guarda de
 *      papel — protege a conta de administração do portal, e furá-la deixaria
 *      o RH apagar a própria conta que lhe dá acesso. Como a 0112 abriu a
 *      escrita direta, a mesma recusa virou trigger no banco:
 *      `profiles_trava_administrativa()` e `desligamentos_respeita_protegido()`.
 *
 * Qualquer tabela ou rota nova ESTÁ incluída por padrão — aqui porque a guarda
 * consulta esta função, e no banco porque o laço da 0112 varre o catálogo. Para
 * excluir alguma, a guarda dela precisa não consultar esta função e o nome
 * precisa entrar em `public.rh_irrestrito_excecoes()` — e o motivo tem de estar
 * escrito nos dois lugares, como os quatro acima.
 */
export function rhIrrestrito(user: AuthUser | undefined | null): boolean {
  return user?.papel === 'rh'
}
