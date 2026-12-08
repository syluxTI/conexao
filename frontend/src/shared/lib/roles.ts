/** Papéis de acesso do portal. A fonte da verdade é a tabela `profiles` no Supabase (protegida por RLS). */
export const ROLES = ['colaborador', 'lider', 'rh', 'cfo'] as const

export type Role = (typeof ROLES)[number]

/**
 * O NOME EXIBIDO de cada papel.
 *
 * `cfo` é a chave interna — o valor gravado em `profiles.papel`, o que as
 * policies de RLS comparam e o que o `requireRole` recebe. O nome na tela é
 * outra coisa, e é só aqui: a empresa chama esse papel de C-Level.
 */
export const ROLE_LABEL: Record<Role, string> = {
  colaborador: 'Colaborador',
  lider: 'Líder',
  rh: 'RH',
  cfo: 'C-Level',
}

export function isRole(value: unknown): value is Role {
  return typeof value === 'string' && (ROLES as readonly string[]).includes(value)
}

/**
 * FUNÇÕES ESPECÍFICAS — acesso ADICIONAL ao papel, não substituto.
 *
 * Quem trabalha no financeiro continua sendo colaborador: pede folga, responde
 * NR-1, tem PDI. O que ganha é um acesso a mais para trabalhar com pagamento
 * e tira depois. Por isso a função mora em `profiles.funcao_especifica`, coluna
 * própria, e não em `papel`.
 *
 * A disjunção entre os dois vocabulários é deliberada e vale como barreira: o
 * `check` do banco não aceita 'financeiro' em `papel` nem 'rh' em
 * `funcao_especifica`. Sem ela, o `<select>` de "Perfil de liberação" ofereceria
 * a função como papel, e o `requireAcesso` do backend teria só o banco como
 * freio contra uma função chamada 'rh'.
 *
 * `aprovador_financeiro` é o CFO. O nome interno é feio de propósito: 'cfo' já
 * é um PAPEL — o do C-Level, que a `ROLE_LABEL` acima batiza — e o C-Level
 * inteiro tem visão financeira sem decidir pagamento. A distinção entre "vê" e
 * "assina" é exatamente o que esta função existe para marcar. Na tela ela se
 * chama "CFO", e isso é assunto do `FUNCAO_LABEL`.
 *
 * `financeiro` tem os MESMOS acessos do CFO (0101) — assina, decide
 * adiantamento, entra em Destaques — e ainda o que é só dele: a folha, a
 * triagem da compra e a entrega. Onde o CFO entra, o Financeiro entra junto.
 *
 * `aprovador_cro` é o CRO (0099): aprova a PRIMEIRA etapa da diária de evento,
 * antes da mesa do CFO. É acesso a uma etapa só — não decide folga nem assina
 * pagamento —, e o módulo dele é o Financeiro, na aba Diárias.
 */
export const FUNCOES = ['financeiro', 'aprovador_financeiro', 'aprovador_cro'] as const

export type Funcao = (typeof FUNCOES)[number]

export function isFuncao(value: unknown): value is Funcao {
  return typeof value === 'string' && (FUNCOES as readonly string[]).includes(value)
}

/** O que DESENHA a tela: um papel ou uma função específica. */
export type Visao = Role | Funcao

export const FUNCAO_LABEL: Record<Funcao, string> = {
  financeiro: 'Financeiro',
  aprovador_financeiro: 'CFO',
  aprovador_cro: 'CRO',
}

/**
 * Rótulo de qualquer visão. Existe porque `ROLE_LABEL` é `Record<Role, …>` e
 * indexá-lo com uma função devolveria `undefined` — que a tela mostraria como
 * texto vazio no lugar do nome do acesso.
 */
export const VISAO_LABEL: Record<Visao, string> = { ...ROLE_LABEL, ...FUNCAO_LABEL }

/**
 * Quem pode usar a prévia "ver como" — só o RH.
 *
 * É a regra do original: `sw.hidden = (u.acesso !== 'rh')`. O C-Level fica de
 * fora de propósito, mesmo enxergando o relatório da empresa inteira; a prévia
 * mostra QUAIS MÓDULOS cada papel tem, e isso é organização interna do portal.
 *
 * A prévia é cosmética — troca só o papel que desenha a tela. O backend valida
 * sempre pelo papel verdadeiro do token, então isto não é barreira de
 * segurança: é o desenho do produto, num lugar só para os dois pontos que a
 * aplicam (o seletor da topbar e o `setViewAs` do contexto).
 */
export function podeVerComoOutroPapel(papel: Role | null | undefined): boolean {
  return papel === 'rh'
}

/**
 * As visões que ESTA pessoa pode escolher no SELETOR da topbar.
 *
 * ATÉ AQUI ERAM DOIS CASOS NUM MECANISMO SÓ, e o argumento parecia bom: o
 * acesso do financeiro é tão cosmético quanto a prévia do RH, e dois estados
 * paralelos criariam a pergunta "e se os dois estiverem marcados?".
 *
 * O que aquele argumento não previu foi o CUSTO DE SER UM MODO. Entrar no
 * acesso apagava 18 dos 20 módulos da lateral, e os atalhos do Início —
 * montados a partir do papel — passavam a cair numa tela de "Acesso restrito"
 * cuja frase era falsa. Quem tem a função trabalha assim o dia inteiro, e o
 * pessoal do financeiro estranhou com razão.
 *
 * Então os dois casos se separaram, porque são coisas diferentes:
 *
 *   PRÉVIA (aqui)  — é do RH, é global, dura uma sessão e é usada de propósito
 *                    para conferir o que ele concedeu. Mostrar a sidebar
 *                    encolhida é o SERVIÇO que ela presta.
 *   ACESSO (rota)  — é de quem tem a função, vale UM MÓDULO e cai sozinho na
 *                    navegação seguinte. Ver `visaoDaRota.ts`.
 *
 * O RH continua pré-visualizando as funções: pedir que conceda sem poder
 * conferir o que a pessoa passa a ver é o mesmo argumento que justifica a
 * prévia existir.
 *
 * Lista de um item = sem seletor. Passou a ser o caso de quem tem função — que
 * é justamente o pedido: o botão some, e o acesso dela vive na lateral.
 */
export function opcoesDeVisao(papel: Role | null | undefined): Visao[] {
  if (papel == null) return []
  if (podeVerComoOutroPapel(papel)) return [...ROLES, ...FUNCOES]
  return [papel]
}

/**
 * Os ACESSOS ADICIONAIS que esta pessoa alcança.
 *
 * Acesso adicional é diferente de visão: a visão é global e vale a tela
 * inteira; o acesso adicional vale UM MÓDULO, e some quando a pessoa navega
 * para outro. Ele existe porque a
 * mesma pessoa pode alcançar um módulo por dois caminhos — o Financeiro abre
 * `/financeiro` como colaborador (o contracheque dele) ou como função (a folha
 * da empresa), e as duas telas são legítimas.
 *
 * O RH aparece aqui pelo mesmo argumento que justifica a prévia existir: quem
 * concede a função precisa poder conferir o que a pessoa passou a ver.
 */
export function funcoesDisponiveis(
  papel: Role | null | undefined,
  funcao: Funcao | null | undefined,
): Funcao[] {
  if (papel == null) return []
  if (podeVerComoOutroPapel(papel)) return [...FUNCOES]
  return funcao == null ? [] : [funcao]
}

/**
 * O acesso pedido pela URL, se a pessoa puder mesmo usá-lo — senão `null`.
 *
 * Recebe `unknown` porque a origem é query string: pode vir vazio, repetido,
 * em caixa alta, ou com um PAPEL no lugar da função. Nada disso concede
 * coisa alguma — `?acesso=rh` não promove ninguém, e um acesso que não é da
 * pessoa é inerte. A comparação é exata, sem normalizar caixa: aceitar
 * 'FINANCEIRO' abriria a porta para adivinhação.
 */
export function acessoValido(
  valor: unknown,
  papel: Role | null | undefined,
  funcao: Funcao | null | undefined,
): Funcao | null {
  if (!isFuncao(valor)) return null
  return funcoesDisponiveis(papel, funcao).includes(valor) ? valor : null
}
