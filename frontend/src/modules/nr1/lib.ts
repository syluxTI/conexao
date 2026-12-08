/**
 * Conteúdo e helpers do módulo NR-1 · Saúde & riscos psicossociais.
 * Dimensões, perguntas e escala portados fielmente do protótipo Conexão RH.
 *
 * ⚠️ ANONIMATO: a resposta é enviada ao backend SEM identidade (o token só
 * atua como porteiro) e `nr1_respostas` não tem user_id nem policy de select.
 * O RH/C-Level/líder enxerga apenas agregados com k-anonimato (n < 5 suprimido).
 */

export type DimKey =
  | 'demanda'
  | 'controle'
  | 'apoio'
  | 'reconhecimento'
  | 'assedio'
  | 'equilibrio'

export interface Dimensao {
  k: DimKey
  titulo: string
  descricao: string
  /** Sinais de alerta que o líder e o RH devem acompanhar. */
  sinais: string
  /** Dimensão sensível (assédio/violência) — destaque visual e alerta dedicado. */
  sensivel?: boolean
}

/** As 6 dimensões de risco psicossocial avaliadas pela BRL. */
export const DIMS: Dimensao[] = [
  {
    k: 'demanda',
    titulo: 'Demandas e ritmo',
    descricao: 'Volume de trabalho, pressão de tempo, prazos e sobrecarga.',
    sinais:
      'Horas extras recorrentes, entregas sempre no limite, pausas puladas, sensação constante de correria.',
  },
  {
    k: 'controle',
    titulo: 'Autonomia e clareza',
    descricao: 'Influência sobre o próprio trabalho e clareza de papéis e metas.',
    sinais: 'Retrabalho, ordens contraditórias, dúvida sobre prioridades, microgestão.',
  },
  {
    k: 'apoio',
    titulo: 'Apoio e liderança',
    descricao: 'Suporte da liderança e dos colegas e segurança para falar.',
    sinais: 'Isolamento, medo de expor erros, conflitos não resolvidos, baixa confiança no gestor.',
  },
  {
    k: 'reconhecimento',
    titulo: 'Reconhecimento e justiça',
    descricao: 'Valorização, justiça nas decisões e segurança sobre o contrato.',
    sinais: 'Sensação de injustiça, desmotivação, rotatividade, insegurança com o vínculo.',
  },
  {
    k: 'assedio',
    titulo: 'Assédio e violência',
    descricao: 'Humilhação, ofensa, discriminação e assédio moral ou sexual.',
    sinais:
      'Piadas ofensivas, exposição, constrangimento, condutas sem providência. Tolerância zero.',
    sensivel: true,
  },
  {
    k: 'equilibrio',
    titulo: 'Equilíbrio e bem-estar',
    descricao: 'Relação entre trabalho, descanso e vida pessoal e nível de exaustão.',
    sinais: 'Esgotamento, dificuldade de desconectar, sono prejudicado, presenteísmo.',
  },
]

export const DIM_BY: Record<DimKey, Dimensao> = Object.fromEntries(
  DIMS.map((d) => [d.k, d]),
) as Record<DimKey, Dimensao>

export interface Pergunta {
  d: DimKey
  t: string
  /** Pergunta sensível (assédio) — destaque visual no formulário. */
  sens?: boolean
}

/** As 18 afirmações da autoavaliação (3 por dimensão), na ordem do protótipo. */
export const PERGUNTAS: Pergunta[] = [
  { d: 'demanda', t: 'Preciso trabalhar muito rápido ou sob forte pressão de tempo para dar conta das entregas.' },
  { d: 'demanda', t: 'O volume de trabalho ultrapassa o que consigo realizar dentro da minha jornada.' },
  { d: 'demanda', t: 'Sou acionado(a) ou preciso resolver demandas fora do meu horário de trabalho.' },
  { d: 'controle', t: 'Tenho pouca influência sobre como e quando realizo minhas tarefas.' },
  { d: 'controle', t: 'Recebo orientações contraditórias sobre o que devo fazer.' },
  { d: 'controle', t: 'Falta clareza sobre o que se espera do meu papel e das minhas metas.' },
  { d: 'apoio', t: 'Sinto falta de apoio ou orientação da liderança quando preciso.' },
  { d: 'apoio', t: 'Sinto falta de colaboração ou apoio dos colegas.' },
  { d: 'apoio', t: 'Não me sinto à vontade para falar de dificuldades ou erros sem receio.' },
  { d: 'reconhecimento', t: 'Sinto que meu esforço e minhas entregas não são reconhecidos.' },
  { d: 'reconhecimento', t: 'Percebo decisões ou tratamentos injustos no meu ambiente de trabalho.' },
  { d: 'reconhecimento', t: 'A insegurança sobre a continuidade do meu contrato me preocupa.' },
  { d: 'assedio', sens: true, t: 'Sofri ou presenciei humilhação, ofensa ou constrangimento no trabalho.' },
  { d: 'assedio', sens: true, t: 'Sofri ou presenciei piadas ou condutas de cunho sexual, discriminatório ou preconceituoso.' },
  { d: 'assedio', sens: true, t: 'Vi situações de assédio ou desrespeito sem que houvesse providência.' },
  { d: 'equilibrio', t: 'As demandas de trabalho atrapalham meu descanso, meu sono ou minha vida pessoal.' },
  { d: 'equilibrio', t: 'Termino o dia emocionalmente esgotado(a) por causa do trabalho.' },
  { d: 'equilibrio', t: 'Tenho dificuldade de me desconectar do trabalho no tempo livre.' },
]

/** Escala Likert de frequência (valor 1–5, na ordem). */
export const SCALE = ['Nunca', 'Raramente', 'Às vezes', 'Frequentemente', 'Sempre'] as const

/**
 * Um rótulo da escala. É EXATAMENTE o que vai ao banco: a coluna `valor` de
 * `nr1_respostas_itens` é o enum `nr1_frequencia` (migration 0091), com estes
 * mesmos cinco rótulos. Mudar um texto aqui sem mudar o enum quebra o envio.
 */
export type Frequencia = (typeof SCALE)[number]

/** Setores para o campo "Sua área / setor" (o último vira `null` no envio). */
export const SETORES = [
  'Comercial',
  'Marketing',
  'Sucesso do Cliente',
  'Consultoria',
  'Eventos',
  'Tecnologia',
  'Financeiro',
  'Recursos Humanos',
  'Operacional',
  'C-Level',
  'Prefiro não informar',
] as const

export type Vinculo = 'pj' | 'clt' | 'estagio' | 'nao_informar'

export const VINCULO_LABEL: Record<Vinculo, string> = {
  pj: 'Prestador PJ',
  clt: 'Prestador CLT',
  estagio: 'Estágio / Jovem aprendiz',
  nao_informar: 'Prefiro não informar',
}

/**
 * Os vínculos oferecidos na autoavaliação — só os dois que a BRL contrata.
 * O `Vinculo` continua com quatro valores porque o check da 0018 aceita os
 * quatro, e uma resposta antiga com 'estagio' precisa continuar legível.
 */
export const VINCULOS_AUTOAVALIACAO: Vinculo[] = ['pj', 'clt']

export type FaixaRisco = 'baixo' | 'moderado' | 'alto' | 'sem'

export interface Faixa {
  k: FaixaRisco
  t: string
  /** Cor da faixa (usada em barras, dots e tags). */
  c: string
}

/** Classifica uma média 1–5: <2.34 Baixo · <3.67 Moderado · ≥3.67 Alto. */
export function classify(avg: number | null | undefined): Faixa {
  if (avg == null) return { k: 'sem', t: 'Sem dados', c: '#8A91A6' }
  if (avg < 2.34) return { k: 'baixo', t: 'Baixo', c: '#7aa53c' }
  if (avg < 3.67) return { k: 'moderado', t: 'Moderado', c: '#E0B400' }
  return { k: 'alto', t: 'Alto', c: '#E63534' }
}

/** Limiar de alerta da dimensão sensível (assédio ≥ 3.67 = risco alto). */
export const LIMIAR_ALTO = 3.67

export interface ResultadoPessoal {
  dims: Record<DimKey, number>
  overall: number
}

/**
 * Calcula a média por dimensão (2 casas) e o índice geral a partir das 18
 * respostas (índice da pergunta → valor 1–5). Exige todas respondidas.
 */
export function computeDims(respostas: Record<number, number>): ResultadoPessoal {
  const soma: Record<DimKey, number> = {
    demanda: 0, controle: 0, apoio: 0, reconhecimento: 0, assedio: 0, equilibrio: 0,
  }
  const cont: Record<DimKey, number> = { ...soma }
  PERGUNTAS.forEach((q, i) => {
    const v = respostas[i]
    if (v != null) {
      soma[q.d] += v
      cont[q.d] += 1
    }
  })
  const dims = {} as Record<DimKey, number>
  for (const dim of DIMS) {
    dims[dim.k] = cont[dim.k] > 0 ? Math.round((soma[dim.k] / cont[dim.k]) * 100) / 100 : 0
  }
  const overall =
    Math.round((DIMS.reduce((acc, dim) => acc + dims[dim.k], 0) / DIMS.length) * 100) / 100
  return { dims, overall }
}

/* ────────────── Tipos das tabelas lidas direto do Supabase ─────────────── */

export type StatusCiclo = 'aberto' | 'encerrado'

export interface Ciclo {
  id: string
  titulo: string
  status: StatusCiclo
  data_abertura: string
  data_fechamento: string | null
  created_at: string
}

export type StatusPlano = 'pendente' | 'em_andamento' | 'concluido'

export interface PlanoAcao {
  id: string
  ciclo_id: string
  dimensao: DimKey
  medida: string | null
  responsavel: string | null
  prazo: string | null
  status: StatusPlano
  created_at: string
  updated_at: string
}

export const STATUS_PLANO_LABEL: Record<StatusPlano, string> = {
  pendente: 'Pendente',
  em_andamento: 'Em andamento',
  concluido: 'Concluído',
}

/** Mapeia o status do plano para a variante visual do <Pill>. */
export const STATUS_PLANO_PILL: Record<StatusPlano, 'draft' | 'rev' | 'info' | 'ok' | 'bad'> = {
  pendente: 'draft',
  em_andamento: 'rev',
  concluido: 'ok',
}

/* ─────────────── Retorno de GET /api/nr1/agregado?ciclo= ───────────────── */

export interface AgregadoDimensao {
  dimensao: DimKey
  media: number
  n: number
}

export interface AgregadoSetor {
  setor: string
  dimensao: DimKey
  media: number
  n: number
}

export interface Kpis {
  total: number
  indice_medio: number
  n_alto: number
  n_moderado: number
  n_baixo: number
  n_assedio: number
  total_participacao: number
}

/**
 * Uma linha de `nr1_agregado_pergunta` (migration 0094): a contagem de
 * respostas positivas, neutras e negativas de UMA das 18 afirmações.
 *
 * O corte de polaridade é do banco, não da tela — ver o cabeçalho da 0094.
 * `pergunta` é 1-based (a posição na tela), enquanto `PERGUNTAS` é indexado do
 * zero: a conversão está no `textoDaPergunta` no fim deste arquivo.
 */
export interface AgregadoPergunta {
  pergunta: number
  dimensao: DimKey
  positivas: number
  neutras: number
  negativas: number
  n: number
}

/**
 * Uma linha de `nr1_agregado_pergunta_setor` (migration 0097): a mesma
 * contagem da `AgregadoPergunta`, quebrada por setor.
 *
 * `setor` nunca é nulo aqui — quem respondeu "Prefiro não informar" entra como
 * 'Não informado', igual ao que a `nr1_agregado_setor` da 0018 já fazia.
 */
export interface AgregadoPerguntaSetor extends AgregadoPergunta {
  setor: string
}

export interface Agregado {
  dimensao: AgregadoDimensao[]
  setor: AgregadoSetor[]
  /** Contagem por afirmação da empresa inteira — o recorte "Todos os setores". */
  pergunta: AgregadoPergunta[]
  /** A mesma contagem, quebrada por setor (0097). */
  perguntaSetor: AgregadoPerguntaSetor[]
  /** null = ciclo com menos de 5 respostas (suprimido pelo k-anonimato). */
  kpis: Kpis | null
}

/** '2026-07-24' → '24/07/2026' (sem passar por Date, evita fuso). */
export function formatarData(iso: string | null | undefined): string {
  if (!iso) return '—'
  const [y, m, d] = iso.split('-')
  return `${d}/${m}/${y}`
}

/** 3.67 → '3,67' (números de médias exibidos no padrão brasileiro). */
export function formatarMedia(valor: number | null | undefined): string {
  if (valor == null) return '—'
  return valor.toFixed(2).replace('.', ',')
}

/* ───────────────── Análise estatística pessoal (autoavaliação) ──────────── */

/**
 * O recorte de UMA dimensão dentro da autoavaliação de uma pessoa.
 *
 * `media` é o nível ABSOLUTO (é ela que classifica a faixa, e é a mesma conta
 * que o backend grava). `desvio` é o nível RELATIVO — e os dois juntos são o
 * que torna a leitura honesta, porque sozinha nenhuma das duas serve:
 *
 *   • Quem responde 4 em tudo tem seis dimensões em risco alto, e apontar "a
 *     sua maior dor é Demanda, 4,00" esconderia que as outras cinco empatam.
 *   • Quem responde 2 em tudo e 3,33 em Apoio não está em risco alto em lugar
 *     nenhum — mas Apoio destoa, e é ali que a conversa começa.
 *
 * O `desvio` é a centragem do vetor na média da própria pessoa: tira do
 * resultado o quanto ela puxa a escala para cima ou para baixo, que é
 * temperamento de quem responde e não característica do trabalho.
 */
export interface AnaliseDimensao {
  k: DimKey
  titulo: string
  /** Média das 3 afirmações da dimensão, 1–5 (2 casas). */
  media: number
  /** `media − overall`: o quanto a dimensão destoa da média da própria pessoa. */
  desvio: number
  /** Quantas das 3 afirmações vieram 'Frequentemente' ou 'Sempre'. */
  itensAltos: number
  /** `max − min` das 3 afirmações: 0 = incômodo parelho, 4 = uma afirmação puxando sozinha. */
  amplitude: number
  faixa: Faixa
}

export interface AnaliseAutoavaliacao {
  /** Índice geral 1–5 — a média das 6 dimensões. */
  overall: number
  faixaGeral: Faixa
  /** As 6 dimensões, da maior dor para a menor. */
  dims: AnaliseDimensao[]
  /**
   * A dimensão de maior dor, ou `null` quando NENHUMA chega a risco moderado.
   *
   * O null é o ponto: alguém que respondeu "Nunca" em quase tudo tem uma
   * dimensão no topo do ranking por aritmética, e anunciá-la como "a sua dor"
   * inventaria um problema que a pessoa não relatou — num módulo de saúde
   * mental, ainda por cima.
   */
  principal: AnaliseDimensao | null
  /**
   * Alguma das 3 afirmações de assédio veio 'Frequentemente' ou 'Sempre'.
   *
   * Independente do ranking, e de propósito: assédio não concorre por posição
   * com sobrecarga. É a regra de tolerância zero que o módulo já aplica no
   * `n_assedio` do painel e no 4º passo do card "o que acontece depois".
   */
  alertaAssedio: boolean
}

/** As 3 afirmações de uma dimensão, na ordem da tela (valores 1–5). */
function itensDaDimensao(respostas: Record<number, number>, d: DimKey): number[] {
  const valores: number[] = []
  PERGUNTAS.forEach((q, i) => {
    if (q.d === d && respostas[i] != null) valores.push(respostas[i])
  })
  return valores
}

/**
 * Pondera as 18 respostas contra as 6 dimensões e diz com qual delas a pessoa
 * tem mais afinidade de "dor".
 *
 * O CRITÉRIO DE DESEMPATE, e por que ele precisa existir: 3 afirmações numa
 * escala de 5 degraus produzem só 13 médias possíveis, então empate no topo é
 * comum, não exceção. Sem uma ordem declarada, a "maior dor" passaria a
 * depender da ordem em que o `sort` do navegador estabilizou os empates.
 *
 *   1. maior média              — o nível absoluto manda;
 *   2. mais itens em 4–5        — entre médias iguais, ganha quem tem o
 *                                 incômodo virado rotina em mais afirmações;
 *   3. maior amplitude          — um pico de 5 no meio de notas baixas é
 *                                 problema concreto e localizado; empate sem
 *                                 pico é desconforto difuso;
 *   4. a ordem fixa de `DIMS`   — último critério, só para o resultado ser o
 *                                 mesmo em toda execução.
 */
export function analisarAutoavaliacao(
  respostas: Record<number, number>,
): AnaliseAutoavaliacao {
  const { dims: medias, overall } = computeDims(respostas)

  const dims: AnaliseDimensao[] = DIMS.map((dim) => {
    const itens = itensDaDimensao(respostas, dim.k)
    const media = medias[dim.k]
    return {
      k: dim.k,
      titulo: dim.titulo,
      media,
      // Arredondado como as médias, senão o binário vaza como 0,3299999999.
      desvio: Math.round((media - overall) * 100) / 100,
      itensAltos: itens.filter((v) => v >= 4).length,
      amplitude: itens.length > 0 ? Math.max(...itens) - Math.min(...itens) : 0,
      faixa: classify(media),
    }
  })

  const ordemFixa = new Map(DIMS.map((d, i) => [d.k, i]))
  const ordenadas = [...dims].sort(
    (a, b) =>
      b.media - a.media ||
      b.itensAltos - a.itensAltos ||
      b.amplitude - a.amplitude ||
      (ordemFixa.get(a.k) ?? 0) - (ordemFixa.get(b.k) ?? 0),
  )

  const topo = ordenadas[0]
  return {
    overall,
    faixaGeral: classify(overall),
    dims: ordenadas,
    // Abaixo de 2,34 a dimensão é "Baixo" pela régua do módulo — e o que é
    // baixo não é dor, por mais alto que esteja no ranking.
    principal: topo != null && topo.media >= 2.34 ? topo : null,
    alertaAssedio: itensDaDimensao(respostas, 'assedio').some((v) => v >= 4),
  }
}

/* ──────────────── Pizza de polaridade (Painel & plano de ação) ──────────── */

export type Polaridade = 'positiva' | 'neutra' | 'negativa'

export interface Polo {
  k: Polaridade
  rotulo: string
  /** Quais degraus da escala caem neste polo — a legenda mostra isto. */
  degraus: string
  cor: string
}

/**
 * Os três polos, com as MESMAS cores das faixas de `classify()`.
 *
 * Reuso deliberado: a pizza fica na mesma tela que a matriz de risco e as
 * barras por dimensão. Uma paleta própria aqui faria "verde" significar duas
 * coisas diferentes a dois blocos de distância.
 *
 * ⚠️ VERDE E VERMELHO NÃO SE SEPARAM EM DEUTERANOPIA (ΔE ≈ 4,9 no espaço OKLab,
 * medido e não estimado; o piso aceitável é 8). É por isso que a fatia negativa
 * leva HACHURA no SVG, que toda fatia carrega rótulo e porcentagem escritos, e
 * que a tabela ao lado repete os números: nenhuma informação da pizza existe só
 * na cor. Trocar o vermelho ou o verde resolveria na origem, mas quebraria a
 * régua que `classify()` aplica no módulo inteiro — é decisão de outra tarefa.
 */
export const POLOS: Polo[] = [
  { k: 'positiva', rotulo: 'Positiva', degraus: 'Nunca · Raramente', cor: '#7aa53c' },
  { k: 'neutra', rotulo: 'Neutra', degraus: 'Às vezes', cor: '#E0B400' },
  { k: 'negativa', rotulo: 'Negativa', degraus: 'Frequentemente · Sempre', cor: '#E63534' },
]

export interface ContagemPolaridade {
  positivas: number
  neutras: number
  negativas: number
  n: number
}

/** Soma as contagens das afirmações recebidas (todas as 18, ou só uma). */
export function somarPolaridade(linhas: AgregadoPergunta[]): ContagemPolaridade {
  return linhas.reduce<ContagemPolaridade>(
    (acc, l) => ({
      positivas: acc.positivas + Number(l.positivas),
      neutras: acc.neutras + Number(l.neutras),
      negativas: acc.negativas + Number(l.negativas),
      n: acc.n + Number(l.n),
    }),
    { positivas: 0, neutras: 0, negativas: 0, n: 0 },
  )
}

/** Uma fatia já com tudo que o `<circle>` e o rótulo direto precisam. */
export interface FatiaPizza {
  k: Polaridade
  rotulo: string
  degraus: string
  cor: string
  valor: number
  /** Porcentagem inteira (0–100), já arredondada para exibição. */
  pct: number
  /** `stroke-dasharray`: comprimento do arco e o resto da circunferência. */
  dash: string
  /** `stroke-dashoffset`: onde esta fatia começa. */
  offset: number
  /** Centro da fatia no viewBox 0 0 100 100 — onde o rótulo direto pousa. */
  x: number
  y: number
  /**
   * Onde a fatia COMEÇA, na borda do disco (viewBox 0 0 100 100).
   *
   * Serve para o vão de 2px entre fatias vizinhas, que num gráfico de pizza
   * precisa convergir no centro — encurtar o arco deixaria a fresta só na
   * borda, e as fatias continuariam coladas no miolo.
   */
  inicioX: number
  inicioY: number
  /** Fatia grande o bastante para comportar o rótulo direto sem colidir. */
  cabeRotulo: boolean
}

/**
 * A pizza é um `<circle>` com `stroke-dasharray`, e não `<path>` com arcos —
 * a mesma técnica da rosca do módulo Pesquisas, e pelo mesmo motivo: um traço
 * grosso de raio fixo resolve o desenho inteiro com uma conta só, sem
 * trigonometria de arco nem o caso especial da fatia de 100% (que em `<path>`
 * degenera, porque o ponto inicial e o final coincidem).
 *
 * Para virar PIZZA em vez de rosca, o traço tem a espessura do próprio diâmetro
 * do círculo de guia: raio 25 com traço 50 preenche um disco de raio 50, sem
 * miolo.
 */
const RAIO_PIZZA = 25
const CIRCUNFERENCIA_PIZZA = 2 * Math.PI * RAIO_PIZZA

/** Abaixo disto o rótulo direto não cabe na fatia e fica só na legenda. */
const PCT_MINIMA_ROTULO = 8

export function fatiasDaPizza(contagem: ContagemPolaridade): FatiaPizza[] {
  const valores: Record<Polaridade, number> = {
    positiva: contagem.positivas,
    neutra: contagem.neutras,
    negativa: contagem.negativas,
  }
  const total = POLOS.reduce((s, p) => s + valores[p.k], 0)
  if (total <= 0) return []

  let percorrido = 0
  const fatias: FatiaPizza[] = []
  for (const polo of POLOS) {
    const valor = valores[polo.k]
    // Fatia zerada é DESCARTADA, não desenhada com comprimento zero: um arco de
    // comprimento zero ainda pinta a ponta do traço e deixa um respingo de cor
    // na borda. Mesmo cuidado da rosca do Pesquisas.
    if (valor <= 0) continue
    const fracao = valor / total
    const comprimento = fracao * CIRCUNFERENCIA_PIZZA
    // Ângulos medidos das 12h, no sentido horário — é o que o `rotate(-90)` do
    // SVG faz com o traço. O do MEIO centra o rótulo direto; o do INÍCIO marca
    // a divisa com a fatia anterior.
    const anguloInicio = (percorrido / CIRCUNFERENCIA_PIZZA) * 2 * Math.PI
    const anguloMeio = (percorrido / CIRCUNFERENCIA_PIZZA + fracao / 2) * 2 * Math.PI
    // 0,55 do raio externo: dentro da fatia, longe da borda e longe do centro,
    // onde três rótulos se encontrariam.
    const r = 50 * 0.55
    fatias.push({
      k: polo.k,
      rotulo: polo.rotulo,
      degraus: polo.degraus,
      cor: polo.cor,
      valor,
      pct: Math.round(fracao * 100),
      dash: `${comprimento.toFixed(2)} ${(CIRCUNFERENCIA_PIZZA - comprimento).toFixed(2)}`,
      // `|| 0` normaliza o `-0` da primeira fatia: negar zero em JS dá `-0`,
      // que vira a string "-0" no atributo do SVG.
      offset: -percorrido || 0,
      x: Math.round((50 + r * Math.sin(anguloMeio)) * 100) / 100,
      y: Math.round((50 - r * Math.cos(anguloMeio)) * 100) / 100,
      inicioX: Math.round((50 + 50 * Math.sin(anguloInicio)) * 100) / 100,
      inicioY: Math.round((50 - 50 * Math.cos(anguloInicio)) * 100) / 100,
      cabeRotulo: fracao * 100 >= PCT_MINIMA_ROTULO,
    })
    percorrido += comprimento
  }
  return fatias
}

/** O texto real da afirmação de número `numero` (1–18, como o banco numera). */
export function textoDaPergunta(numero: number): string {
  return PERGUNTAS[numero - 1]?.t ?? `Afirmação ${numero}`
}

/** Porcentagem inteira de `parte` sobre `total` — 0 quando não há total. */
export function pct(parte: number, total: number): number {
  return total > 0 ? Math.round((parte / total) * 100) : 0
}

/* ───────────── O resultado guardado da própria pessoa (0096) ────────────── */

/**
 * Uma linha de `nr1_meu_resultado`: a cópia identificada das 18 respostas,
 * legível SÓ pelo dono (a RLS da 0096 tem uma policy só, `user_id = auth.uid()`).
 *
 * É o que permite a pessoa reler o resultado dela depois de sair da tela. O
 * cabeçalho da 0096 explica o que essa tabela passou a expor e o que continua
 * fechado — em resumo: ela não tem FK para `nr1_respostas`, então o caminho
 * resposta anônima → pessoa continua impossível.
 */
export interface MeuResultado {
  ciclo_id: string
  /** As 18 respostas (1–5), na ordem das afirmações na tela. */
  itens: number[]
  created_at: string
}

/**
 * `[3, 5, 1, …]` → `{ 0: 3, 1: 5, 2: 1, … }`.
 *
 * O array é como o banco guarda (posicional, 1-based na leitura humana); o
 * `Record` indexado do zero é o que o formulário produz e o que
 * `analisarAutoavaliacao` consome. A conversão fica aqui, e não na tela, para
 * que o resultado relido e o resultado recém-enviado passem exatamente pela
 * mesma função — senão viram dois cálculos que podem divergir em silêncio.
 */
export function respostasDosItens(itens: number[]): Record<number, number> {
  const respostas: Record<number, number> = {}
  itens.forEach((valor, i) => {
    respostas[i] = valor
  })
  return respostas
}
