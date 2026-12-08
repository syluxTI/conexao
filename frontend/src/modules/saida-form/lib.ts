/**
 * O FORMULÁRIO DE SAÍDA — tipos e as contas que a tela faz.
 *
 * A tela mostra UMA pergunta por vez, em cartões, e anda sozinha quando a
 * pessoa escolhe. Este arquivo é o que sobra quando se tira a animação: o que
 * vira cartão, o que conta como respondido e o que sai no envio.
 *
 * Fica fora do componente porque é aqui que um erro passa despercebido. Item
 * montado no campo errado — `valor_num` onde a apuração espera `valor_opcao` —
 * é gravado sem erro nenhum e só aparece meses depois, quando o RH conta as
 * respostas e falta gente.
 */

/** Os nove tipos de `pesquisa_perguntas` (mesma lista do módulo Pesquisas). */
export type TipoPerguntaSaida =
  | 'texto'
  | 'numero'
  | 'resposta_curta'
  | 'resposta_longa'
  | 'multipla_escolha'
  | 'selecao'
  | 'escala'
  | 'lista_opcao'
  | 'data'
  /** Marca quantas opções quiser (0113) — "pode marcar mais de uma". */
  | 'selecao_multipla'
  /** Escolhe um colaborador ativo (0142); o ID vai em `valor_opcao`. */
  | 'colaborador'

export interface PerguntaSaida {
  id: string
  ordem: number
  texto: string
  tipo: TipoPerguntaSaida
  escala_min: number | null
  escala_max: number | null
  opcoes: string[] | null
  /**
   * A marca do editor do RH (0113). NÃO é lida na entrevista de saída — lá
   * toda pergunta é obrigatória, marcada ou não (ver `respondivel`) —, e sim
   * nas PESQUISAS DA EMPRESA, que reaproveitam estas telas pelo link do
   * formulário e respeitam a marca como o backend a respeita.
   *
   * Opcional no tipo porque as duas pontas da saída nunca a mandam, e um campo
   * obrigatório aqui transformaria essa ausência em erro de tipo em três
   * arquivos que não têm nada com isso.
   */
  obrigatoria?: boolean
}

/**
 * Quais perguntas o formulário COBRA.
 *
 * `todas` é a entrevista de saída: ela é respondida uma vez só e o acesso cai
 * logo depois, então não se pula pergunta nenhuma. `marcadas` é a pesquisa da
 * empresa, onde o RH decide pergunta a pergunta no editor — e onde cobrar o
 * que ele marcou como opcional faria a marca do editor não significar nada.
 */
export type Obrigatoriedade = 'todas' | 'marcadas'

/** Esta pergunta precisa de resposta para o formulário avançar? */
export function ehCobrada(p: PerguntaSaida, modo: Obrigatoriedade): boolean {
  return modo === 'todas' || p.obrigatoria === true
}

/** O que o formulário guarda de uma pergunta enquanto a pessoa responde. */
export interface RespostaEmAndamento {
  /** Tipos de escolha. */
  opcao: string | null
  /** Múltipla seleção: as opções marcadas, na ordem em que foram marcadas. */
  opcoes: string[]
  /** Escala e número. `0` é resposta — por isso null, e não zero, é o vazio. */
  valor: number | null
  /** Texto livre e data. */
  texto: string
  /** Sempre opcional, em qualquer tipo: acompanha a resposta, não a substitui. */
  comentario: string
}

export function respostaVazia(): RespostaEmAndamento {
  return { opcao: null, opcoes: [], valor: null, texto: '', comentario: '' }
}

const TIPOS_DE_ESCOLHA: TipoPerguntaSaida[] = ['multipla_escolha', 'selecao', 'lista_opcao']

export function ehEscolha(tipo: TipoPerguntaSaida): boolean {
  return TIPOS_DE_ESCOLHA.includes(tipo)
}

/**
 * Múltipla seleção: o cartão LIGA E DESLIGA em vez de avançar, e quem termina
 * é o "Continuar" — não há gesto de escolha que diga "acabei de marcar".
 */
export function ehMultipla(tipo: TipoPerguntaSaida): boolean {
  return tipo === 'selecao_multipla'
}

/** Um cartão clicável: o valor que vai para o envio e o rótulo que se lê. */
export interface Cartao {
  valor: string
  rotulo: string
}

/**
 * Os cartões de uma pergunta — e quais perguntas NÃO têm cartão.
 *
 * A escala também vira cartão (0, 1, 2… 10), e não um slider: são as mesmas
 * onze escolhas exclusivas de uma múltipla escolha, e desenhar as duas do mesmo
 * jeito é o que deixa o formulário inteiro responder a um toque só.
 *
 * Pergunta de escolha sem opções cadastradas devolve lista vazia em vez de
 * inventar alternativas — a tela avisa que ela não está respondível, como já faz
 * o cartão do RH (`faltamOpcoes`).
 */
export function cartoesDaPergunta(p: PerguntaSaida): Cartao[] {
  if (ehEscolha(p.tipo) || ehMultipla(p.tipo)) {
    return (p.opcoes ?? []).map((o) => ({ valor: o, rotulo: o }))
  }
  if (p.tipo === 'escala' && p.escala_min != null && p.escala_max != null) {
    const cartoes: Cartao[] = []
    // `<=` e não `<`: a ponta de cima da escala é uma nota possível. Com `<`, o
    // 10 de "de 0 a 10" simplesmente não existiria na tela.
    for (let v = p.escala_min; v <= p.escala_max; v++) {
      cartoes.push({ valor: String(v), rotulo: String(v) })
    }
    return cartoes
  }
  return []
}

/** A pergunta já pode passar? (o comentário é opcional e não conta) */
export function respondida(p: PerguntaSaida, r: RespostaEmAndamento): boolean {
  if (ehEscolha(p.tipo) || p.tipo === 'colaborador') return r.opcao != null
  if (ehMultipla(p.tipo)) return r.opcoes.length > 0
  if (p.tipo === 'escala' || p.tipo === 'numero') return r.valor != null
  return r.texto.trim() !== ''
}

/**
 * A pergunta tem COM O QUE ser respondida?
 *
 * No formulário de saída não se pula pergunta: toda pergunta é obrigatória,
 * marcada ou não como tal no editor do RH — a entrevista de desligamento é
 * respondida uma vez só, e o acesso cai logo depois. Mas a exigência não pode
 * virar armadilha, e é por isso que esta função existe.
 *
 * Pergunta de escolha SEM opções cadastradas não tem o que marcar. Três
 * perguntas importadas do portal anterior estão nesse estado (as opções não
 * existiam na fonte, e inventá-las mudaria o que se está perguntando). Cobrar
 * resposta delas prenderia na tela alguém que já está desligado, sem RH do
 * outro lado e sem botão de sair: a tela avisa e deixa seguir, e o backend
 * concorda — ver `montarItensDaResposta`.
 */
export function respondivel(p: PerguntaSaida, temColaboradores = false): boolean {
  if (ehEscolha(p.tipo) || ehMultipla(p.tipo)) return (p.opcoes ?? []).length > 0
  // "Colaboradores" (0142) só tem com o que responder quando a tela recebeu a
  // lista — a pesquisa da empresa recebe; a entrevista de saída, respondida por
  // quem já saiu, não. Lá a pergunta é pulada com aviso, e o servidor concorda.
  if (p.tipo === 'colaborador') return temColaboradores
  return true
}

/** Que campo a pergunta sem cartões abre para quem responde. */
export type CampoLivre = 'numero' | 'data' | 'texto'

/**
 * O campo de uma pergunta que não virou cartão.
 *
 * `numero` NÃO é texto livre, e tratá-lo como tal era uma porta trancada:
 * `respondida` cobra `valor`, que só o campo numérico escreve — com a caixa de
 * texto no lugar, o botão de avançar ficava desabilitado para sempre. A
 * `escala` cai aqui só quando chegou sem min/max (dado legado): sem as pontas
 * não há cartões para montar, e ela vale como número.
 */
export function campoLivreDaPergunta(p: PerguntaSaida): CampoLivre {
  if (p.tipo === 'numero' || p.tipo === 'escala') return 'numero'
  if (p.tipo === 'data') return 'data'
  return 'texto'
}

/**
 * O que a tela diz embaixo do enunciado — a obrigação, em palavras.
 *
 * Botão desabilitado sozinho não informa nada: quem responde fica procurando o
 * que falta. A frase diz o gesto que libera o avanço.
 */
export function dicaDaPergunta(p: PerguntaSaida): string {
  if (ehMultipla(p.tipo)) return 'Marque ao menos uma opção — a pergunta é obrigatória.'
  if (p.tipo === 'colaborador') return 'Escolha um colaborador — a pergunta é obrigatória.'
  if (cartoesDaPergunta(p).length > 0) {
    return p.tipo === 'escala'
      ? 'Escolha uma nota — a pergunta é obrigatória.'
      : 'Escolha uma opção — a pergunta é obrigatória.'
  }
  return 'Responda para continuar — a pergunta é obrigatória.'
}

/**
 * As perguntas que ainda faltam responder.
 *
 * A tela já não deixa avançar sem resposta, uma a uma; esta é a conferência do
 * conjunto, feita antes do envio. Ela não deveria achar nada — e é exatamente
 * por isso que vale: se um dia um caminho novo (um "pular", um atalho de
 * teclado, um bug de animação) deixar uma pergunta para trás, o envio para aqui
 * em vez de gravar uma entrevista pela metade que ninguém vai poder refazer.
 */
export function perguntasEmFalta(
  perguntas: PerguntaSaida[],
  respostas: Record<string, RespostaEmAndamento>,
  temColaboradores = false,
): PerguntaSaida[] {
  return perguntas.filter((p) => {
    if (!respondivel(p, temColaboradores)) return false
    const r = respostas[p.id]
    return r == null || !respondida(p, r)
  })
}

/** Guarda a escolha de um cartão no campo certo do tipo da pergunta. */
export function marcarCartao(
  p: PerguntaSaida,
  r: RespostaEmAndamento,
  valor: string,
): RespostaEmAndamento {
  if (ehEscolha(p.tipo)) return { ...r, opcao: valor }
  if (ehMultipla(p.tipo)) {
    return {
      ...r,
      opcoes: r.opcoes.includes(valor) ? r.opcoes.filter((o) => o !== valor) : [...r.opcoes, valor],
    }
  }
  return { ...r, valor: Number(valor) }
}

/** Os cartões marcados desta pergunta — um ou nenhum, salvo na múltipla seleção. */
export function cartoesMarcados(p: PerguntaSaida, r: RespostaEmAndamento): string[] {
  if (ehMultipla(p.tipo)) return r.opcoes
  const um = cartaoMarcado(p, r)
  return um == null ? [] : [um]
}

/** O cartão marcado desta pergunta, ou null. */
export function cartaoMarcado(p: PerguntaSaida, r: RespostaEmAndamento): string | null {
  if (ehEscolha(p.tipo)) return r.opcao
  return r.valor == null ? null : String(r.valor)
}

/** Um item do corpo de POST /api/saida-form/:token/responder. */
export interface ItemDoEnvio {
  pergunta_id: string
  valor_num?: number
  valor_texto?: string
  valor_opcao?: string
  /** Múltipla seleção (0113). */
  valor_opcoes?: string[]
  comentario?: string
}

/**
 * Monta o corpo do envio a partir do que está na tela.
 *
 * Pergunta não respondida fica DE FORA em vez de ir vazia: o backend recusa
 * item sem valor no formato do tipo, e mandar um vazio faria o formulário
 * inteiro ser rejeitado por causa de uma pergunta sem resposta.
 *
 * Quem chega aqui, hoje, já respondeu tudo — a tela não deixa avançar sem
 * resposta e `perguntasEmFalta` confere o conjunto antes do envio. A única que
 * fica de fora é a que não tem como ser respondida (`respondivel`).
 */
export function paraItens(
  perguntas: PerguntaSaida[],
  respostas: Record<string, RespostaEmAndamento>,
): ItemDoEnvio[] {
  const itens: ItemDoEnvio[] = []
  for (const p of perguntas) {
    const r = respostas[p.id]
    if (r == null || !respondida(p, r)) continue

    const item: ItemDoEnvio = { pergunta_id: p.id }
    if (ehEscolha(p.tipo) || p.tipo === 'colaborador') item.valor_opcao = r.opcao as string
    else if (ehMultipla(p.tipo)) item.valor_opcoes = [...r.opcoes]
    else if (p.tipo === 'escala' || p.tipo === 'numero') item.valor_num = r.valor as number
    else item.valor_texto = r.texto.trim()

    const comentario = r.comentario.trim()
    if (comentario !== '') item.comentario = comentario
    itens.push(item)
  }
  return itens
}

/**
 * O nome da pessoa no fim do endereço do link.
 *
 * Não é identificação — quem identifica é o token, e o backend confere contra o
 * usuário logado. O nome existe para o RH reconhecer, na lista de links
 * gerados, de quem é cada um antes de enviar ao WhatsApp errado.
 */
export function slugDoNome(nome: string): string {
  const limpo = nome
    .normalize('NFD')
    // Remove os diacríticos que o NFD separou das letras (é → e + ´).
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return limpo === '' ? 'colaborador' : limpo
}

/** O endereço completo do link, com o nome no fim. */
export function linkDaSaida(origem: string, token: string, nome: string): string {
  return `${origem}/saida/${token}/${slugDoNome(nome)}`
}

/* ──────────────────── As mensagens que o RH escreveu (0103) ─────────────── */

/**
 * O texto de uma mensagem do formulário, quebrado nos parágrafos que o RH criou.
 *
 * Linha em branco separa parágrafo; quebra simples não. É a convenção de
 * qualquer caixa de texto, e sem ela um recado de três parágrafos chegaria à
 * pessoa como um bloco único — ninguém digita `<p>` num campo de formulário.
 *
 * Mora aqui, e não nos componentes, por dois motivos: a abertura e a despedida
 * precisam quebrar o texto IGUAL (duas implementações viram duas aparências), e
 * o resultado é uma lista de strings — a página as renderiza como TEXTO, nunca
 * como HTML. O que o RH digita é conteúdo de formulário, não marcação.
 */
export function paragrafosDaMensagem(mensagem: string | null): string[] {
  return (mensagem ?? '')
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter((p) => p !== '')
}

/* ─────────────────── O outro lado: o RH escolhendo a pessoa ─────────────── */

/** O que a lista de colaboradores precisa saber de cada um. */
export interface PessoaAtiva {
  id: string
  nome: string | null
  cargo?: string | null
  setor?: string | null
  protegido?: boolean | null
}

/**
 * Quem pode receber um link de saída.
 *
 * Duas exclusões, e nenhuma é cosmética:
 *
 *   • QUEM JÁ TEM LINHA EM `desligamentos` já saiu. "Ativo" neste portal é
 *     exatamente isso: perfil sem linha lá (ver 0079). Deixar um desligado na
 *     lista ofereceria desligar de novo quem já está fora.
 *   • A CONTA PROTEGIDA (0074) não entra. O backend recusa de qualquer forma
 *     (`recusarSeProtegida`), mas oferecê-la na lista seria convidar o RH a um
 *     erro que só apareceria depois do clique.
 */
export function pessoasAtivasParaSaida(
  pessoas: PessoaAtiva[],
  desligados: { user_id: string }[],
): PessoaAtiva[] {
  const fora = new Set(desligados.map((d) => d.user_id))
  return pessoas
    .filter((p) => !fora.has(p.id) && p.protegido !== true)
    .sort((a, b) => (a.nome ?? '').localeCompare(b.nome ?? '', 'pt-BR'))
}

/** Como cada pessoa aparece no dropdown: nome, e o cargo quando existe. */
export function rotuloDaPessoa(p: PessoaAtiva): string {
  const nome = p.nome?.trim() || 'Sem nome'
  const cargo = p.cargo?.trim()
  return cargo ? `${nome} · ${cargo}` : nome
}
