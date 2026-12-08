/* ─────────────────────────────── Tipos base ────────────────────────────── */

export type TesteId = 'perfil' | 'disc' | 'mbti' | 'ie'

export const TESTE_IDS: TesteId[] = ['perfil', 'disc', 'mbti', 'ie']

export type MbtiLetra = 'E' | 'I' | 'S' | 'N' | 'T' | 'F' | 'J' | 'P'

export type DimPerfil = 'Executor' | 'Comunicador' | 'Planejador' | 'Analista'

export type DimDisc = 'Dominância' | 'Influência' | 'Estabilidade' | 'Conformidade'

export const LIKERT_LABELS = [
  'Discordo total',
  'Discordo',
  'Neutro',
  'Concordo',
  'Concordo total',
] as const

interface TesteBase {
  name: string
  tag: string
  color: string
  desc: string
}

export type OpcaoForced<D extends string = string> = readonly [texto: string, dim: D]

export interface QuestaoForced<D extends string = string> {
  enunciado: string
  opcoes: OpcaoForced<D>[]
}

export interface TesteForced<D extends string = string> extends TesteBase {
  fmt: 'forced'
  dims: D[]
  q: QuestaoForced<D>[]
}

export interface TesteMbti extends TesteBase {
  fmt: 'forced'
  chart: 'bipolar'
  pairs: [MbtiLetra, MbtiLetra][]
  labels: Record<MbtiLetra, string>
  q: QuestaoForced<MbtiLetra>[]
}

export type ItemIe = readonly [texto: string, dim: string, invertida?: boolean]

export interface TesteIe extends TesteBase {
  fmt: 'likert'
  dims: string[]
  shorts: Record<string, string>
  q: ItemIe[]
}

export interface Tests {
  perfil: TesteForced<DimPerfil>
  disc: TesteForced<DimDisc>
  mbti: TesteMbti
  ie: TesteIe
}

/* ───────────────────────── Baterias de perguntas ───────────────────────── */
export const TESTS: Tests = {
  perfil: {
    name: 'Perfil Comportamental',
    tag: 'IBC · perfil e animal',
    color: '#314898',
    fmt: 'forced',
    dims: ['Executor', 'Comunicador', 'Planejador', 'Analista'],
    desc: 'Identifica seu perfil dominante e o animal correspondente do IBC: Executor (Tubarão 🦈), Comunicador (Gato 🐱), Planejador (Lobo 🐺) e Analista (Águia 🦅). A mesma linguagem do Sólides.',
    q: [
      {
        enunciado: 'Eu sou...',
        opcoes: [
          ['Idealista, criativo e visionário', 'Analista'],
          ['Divertido, espiritual e benéfico', 'Comunicador'],
          ['Confiável, meticuloso e previsível', 'Planejador'],
          ['Focado, determinado e persistente', 'Executor'],
        ],
      },
      {
        enunciado: 'Eu gosto de...',
        opcoes: [
          ['Ser piloto', 'Executor'],
          ['Conversar com os passageiros', 'Comunicador'],
          ['Planejar a viagem', 'Planejador'],
          ['Explorar novas rotas', 'Analista'],
        ],
      },
      {
        enunciado: 'Se você quiser se dar bem comigo...',
        opcoes: [
          ['Me dê liberdade', 'Analista'],
          ['Me deixe saber sua expectativa', 'Planejador'],
          ['Lidere, siga ou saia do caminho', 'Executor'],
          ['Seja amigável, carinhoso e compreensivo', 'Comunicador'],
        ],
      },
      {
        enunciado: 'Para conseguir obter bons resultados é preciso...',
        opcoes: [
          ['Ter incertezas', 'Analista'],
          ['Controlar o essencial', 'Planejador'],
          ['Diversão e celebração', 'Comunicador'],
          ['Planejar e obter recursos', 'Executor'],
        ],
      },
      {
        enunciado: 'Eu me divirto quando...',
        opcoes: [
          ['Estou me exercitando', 'Executor'],
          ['Tenho novidades', 'Analista'],
          ['Estou com os outros', 'Comunicador'],
          ['Determino as regras', 'Planejador'],
        ],
      },
      {
        enunciado: 'Eu penso que...',
        opcoes: [
          ['Unidos venceremos, divididos perderemos', 'Comunicador'],
          ['O ataque é melhor que a defesa', 'Executor'],
          ['É bom ser manso, mas andar com um porrete', 'Analista'],
          ['Um homem prevenido vale por dois', 'Planejador'],
        ],
      },
      {
        enunciado: 'Minha preocupação é...',
        opcoes: [
          ['Gerar a ideia global', 'Analista'],
          ['Fazer com que as pessoas gostem', 'Comunicador'],
          ['Fazer com que funcione', 'Planejador'],
          ['Fazer com que aconteça', 'Executor'],
        ],
      },
      {
        enunciado: 'Eu prefiro...',
        opcoes: [
          ['Perguntas a respostas', 'Analista'],
          ['Ter todos os detalhes', 'Planejador'],
          ['Vantagens a meu favor', 'Executor'],
          ['Que todos tenham a chance de ser ouvido', 'Comunicador'],
        ],
      },
      {
        enunciado: 'Eu gosto de...',
        opcoes: [
          ['Fazer progresso', 'Executor'],
          ['Construir memórias', 'Comunicador'],
          ['Fazer sentido', 'Planejador'],
          ['Tornar as pessoas confortáveis', 'Analista'],
        ],
      },
      {
        enunciado: 'Eu gosto de chegar...',
        opcoes: [
          ['Na frente', 'Executor'],
          ['Junto', 'Comunicador'],
          ['Na hora', 'Planejador'],
          ['Em outro lugar', 'Analista'],
        ],
      },
      {
        enunciado: 'Um ótimo dia para mim é quando...',
        opcoes: [
          ['Consigo fazer muitas coisas', 'Executor'],
          ['Me divirto com meus amigos', 'Comunicador'],
          ['Tudo segue conforme planejado', 'Planejador'],
          ['Desfruto de coisas novas e estimulantes', 'Analista'],
        ],
      },
      {
        enunciado: 'Eu vejo a morte como...',
        opcoes: [
          ['Uma grande aventura misteriosa', 'Analista'],
          ['Oportunidade para rever os falecidos', 'Comunicador'],
          ['Um modo de receber recompensas', 'Planejador'],
          ['Algo que sempre chega muito cedo', 'Executor'],
        ],
      },
      {
        enunciado: 'Minha filosofia de vida é...',
        opcoes: [
          ['Há ganhadores e perdedores, e eu acredito ser um ganhador', 'Executor'],
          ['Para eu ganhar, ninguém precisa perder', 'Comunicador'],
          ['Para ganhar é preciso seguir as regras', 'Planejador'],
          ['Para ganhar, é necessário inventar novas regras', 'Analista'],
        ],
      },
      {
        enunciado: 'Eu sempre gostei de...',
        opcoes: [
          ['Explorar', 'Analista'],
          ['Evitar surpresas', 'Planejador'],
          ['Focalizar a meta', 'Executor'],
          ['Realizar uma abordagem natural', 'Comunicador'],
        ],
      },
      {
        enunciado: 'Eu gosto de mudanças se...',
        opcoes: [
          ['Me der uma vantagem competitiva', 'Executor'],
          ['For divertido e puder ser compartilhado', 'Comunicador'],
          ['Me der mais liberdade e variedade', 'Analista'],
          ['Melhorar ou me der mais controle', 'Planejador'],
        ],
      },
      {
        enunciado: 'Não existe nada de errado em...',
        opcoes: [
          ['Se colocar na frente', 'Executor'],
          ['Colocar os outros na frente', 'Comunicador'],
          ['Mudar de ideia', 'Analista'],
          ['Ser consistente', 'Planejador'],
        ],
      },
      {
        enunciado: 'Eu gosto de buscar conselhos de...',
        opcoes: [
          ['Pessoas bem-sucedidas', 'Executor'],
          ['Anciões e conselheiros', 'Comunicador'],
          ['Autoridades no assunto', 'Planejador'],
          ['Lugares, os mais estranhos', 'Analista'],
        ],
      },
      {
        enunciado: 'Meu lema é...',
        opcoes: [
          ['Fazer o que precisa ser feito', 'Analista'],
          ['Fazer bem feito', 'Planejador'],
          ['Fazer junto com o grupo', 'Executor'],
          ['Simplesmente fazer', 'Comunicador'],
        ],
      },
      {
        enunciado: 'Eu gosto de...',
        opcoes: [
          ['Complexidade, mesmo se confuso', 'Analista'],
          ['Ordem e sistematização', 'Planejador'],
          ['Calor humano e animação', 'Comunicador'],
          ['Coisas claras e simples', 'Executor'],
        ],
      },
      {
        enunciado: 'Tempo para mim é...',
        opcoes: [
          ['Algo que detesto desperdiçar', 'Executor'],
          ['Um grande ciclo', 'Comunicador'],
          ['Uma flecha que leva ao inevitável', 'Planejador'],
          ['Irrelevante', 'Analista'],
        ],
      },
      {
        enunciado: 'Se eu fosse bilionário...',
        opcoes: [
          ['Faria doações para muitas entidades', 'Comunicador'],
          ['Criaria uma poupança avantajada', 'Planejador'],
          ['Faria o que desse na cabeça', 'Analista'],
          ['Exibiria bastante com algumas pessoas', 'Executor'],
        ],
      },
      {
        enunciado: 'Eu acredito que...',
        opcoes: [
          ['O destino é mais importante que a jornada', 'Executor'],
          ['A jornada é mais importante que o destino', 'Comunicador'],
          ['Um centavo economizado é um centavo ganho', 'Planejador'],
          ['Bastam um navio e uma estrela para navegar', 'Analista'],
        ],
      },
      {
        enunciado: 'Eu acredito também que...',
        opcoes: [
          ['Aquele que hesita está perdido', 'Executor'],
          ['De grão em grão a galinha enche o papo', 'Planejador'],
          ['O que vai, volta', 'Comunicador'],
          ['Um sorriso ou uma careta é o mesmo para quem é cego', 'Analista'],
        ],
      },
      {
        enunciado: 'Eu acredito ainda que...',
        opcoes: [
          ['É melhor prudência do que arrependimento', 'Planejador'],
          ['A autoridade deve ser desafiada', 'Analista'],
          ['Ganhar é fundamental', 'Executor'],
          ['O coletivo é mais importante do que o individual', 'Comunicador'],
        ],
      },
      {
        enunciado: 'Eu penso que...',
        opcoes: [
          ['Não é fácil ficar encurralado', 'Analista'],
          ['É preferível olhar, antes de pular', 'Planejador'],
          ['Duas cabeças pensam melhor do que uma', 'Comunicador'],
          ['Se você não tem condições de competir, não compita', 'Executor'],
        ],
      },
    ],
  },
  disc: {
    name: 'DISC',
    tag: 'D · I · S · C',
    color: '#8BBF4A',
    fmt: 'forced',
    dims: ['Dominância', 'Influência', 'Estabilidade', 'Conformidade'],
    desc: 'Mede as quatro dimensões DISC: Dominância, Influência, Estabilidade e Conformidade.',
    q: [
      {
        enunciado: 'Qual palavra melhor te descreve?',
        opcoes: [
          ['Preciso', 'Conformidade'],
          ['Decidido', 'Dominância'],
          ['Paciente', 'Estabilidade'],
          ['Entusiasta', 'Influência'],
        ],
      },
      {
        enunciado: 'Qual palavra melhor te descreve?',
        opcoes: [
          ['Receptivo', 'Estabilidade'],
          ['Lógico', 'Conformidade'],
          ['Persuasivo', 'Influência'],
          ['Competitivo', 'Dominância'],
        ],
      },
      {
        enunciado: 'Qual palavra melhor te descreve?',
        opcoes: [
          ['Disciplinado', 'Conformidade'],
          ['Otimista', 'Influência'],
          ['Previsível', 'Estabilidade'],
          ['Direto', 'Dominância'],
        ],
      },
      {
        enunciado: 'Qual palavra melhor te descreve?',
        opcoes: [
          ['Comunicativo', 'Influência'],
          ['Ousado', 'Dominância'],
          ['Cooperativo', 'Estabilidade'],
          ['Cuidadoso', 'Conformidade'],
        ],
      },
      {
        enunciado: 'Qual palavra melhor te descreve?',
        opcoes: [
          ['Analítico', 'Conformidade'],
          ['Sociável', 'Influência'],
          ['Independente', 'Dominância'],
          ['Amigável', 'Estabilidade'],
        ],
      },
      {
        enunciado: 'Qual palavra melhor te descreve?',
        opcoes: [
          ['Expressivo', 'Influência'],
          ['Autoconfiante', 'Dominância'],
          ['Moderado', 'Estabilidade'],
          ['Perfeccionista', 'Conformidade'],
        ],
      },
      {
        enunciado: 'Qual palavra melhor te descreve?',
        opcoes: [
          ['Inspirador', 'Influência'],
          ['Resultadista', 'Dominância'],
          ['Sistemático', 'Conformidade'],
          ['Apoiador', 'Estabilidade'],
        ],
      },
      {
        enunciado: 'Qual palavra melhor te descreve?',
        opcoes: [
          ['Constante', 'Estabilidade'],
          ['Energético', 'Dominância'],
          ['Detalhista', 'Conformidade'],
          ['Convincente', 'Influência'],
        ],
      },
      {
        enunciado: 'Qual palavra melhor te descreve?',
        opcoes: [
          ['Leal', 'Estabilidade'],
          ['Metódico', 'Conformidade'],
          ['Popular', 'Influência'],
          ['Corajoso', 'Dominância'],
        ],
      },
      {
        enunciado: 'Qual palavra melhor te descreve?',
        opcoes: [
          ['Organizado', 'Conformidade'],
          ['Assertivo', 'Dominância'],
          ['Diplomático', 'Estabilidade'],
          ['Animado', 'Influência'],
        ],
      },
      {
        enunciado: 'Qual palavra melhor te descreve?',
        opcoes: [
          ['Estimulante', 'Influência'],
          ['Investigativo', 'Conformidade'],
          ['Tranquilo', 'Estabilidade'],
          ['Persistente', 'Dominância'],
        ],
      },
      {
        enunciado: 'Qual palavra melhor te descreve?',
        opcoes: [
          ['Conciliador', 'Estabilidade'],
          ['Rigoroso', 'Conformidade'],
          ['Influente', 'Influência'],
          ['Pioneiro', 'Dominância'],
        ],
      },
      {
        enunciado: 'Qual palavra melhor te descreve?',
        opcoes: [
          ['Cativante', 'Influência'],
          ['Objetivo', 'Conformidade'],
          ['Pragmático', 'Dominância'],
          ['Tolerante', 'Estabilidade'],
        ],
      },
      {
        enunciado: 'Qual palavra melhor te descreve?',
        opcoes: [
          ['Estruturado', 'Conformidade'],
          ['Atencioso', 'Estabilidade'],
          ['Eloquente', 'Influência'],
          ['Firme', 'Dominância'],
        ],
      },
      {
        enunciado: 'Qual palavra melhor te descreve?',
        opcoes: [
          ['Estável', 'Estabilidade'],
          ['Criterioso', 'Conformidade'],
          ['Magnético', 'Influência'],
          ['Impetuoso', 'Dominância'],
        ],
      },
      {
        enunciado: 'Qual palavra melhor te descreve?',
        opcoes: [
          ['Resoluto', 'Dominância'],
          ['Descontraído', 'Influência'],
          ['Racional', 'Conformidade'],
          ['Confiável', 'Estabilidade'],
        ],
      },
      {
        enunciado: 'Qual palavra melhor te descreve?',
        opcoes: [
          ['Impulsionador', 'Dominância'],
          ['Ouvinte', 'Estabilidade'],
          ['Exato', 'Conformidade'],
          ['Relacional', 'Influência'],
        ],
      },
      {
        enunciado: 'Qual palavra melhor te descreve?',
        opcoes: [
          ['Criativo', 'Influência'],
          ['Pacifista', 'Estabilidade'],
          ['Empreendedor', 'Dominância'],
          ['Prudente', 'Conformidade'],
        ],
      },
      {
        enunciado: 'Qual palavra melhor te descreve?',
        opcoes: [
          ['Perceptivo', 'Conformidade'],
          ['Proativo', 'Dominância'],
          ['Caloroso', 'Influência'],
          ['Equilibrado', 'Estabilidade'],
        ],
      },
      {
        enunciado: 'Qual palavra melhor te descreve?',
        opcoes: [
          ['Técnico', 'Conformidade'],
          ['Gentil', 'Estabilidade'],
          ['Extrovertido', 'Influência'],
          ['Destemido', 'Dominância'],
        ],
      },
      {
        enunciado: 'Qual palavra melhor te descreve?',
        opcoes: [
          ['Eficiente', 'Dominância'],
          ['Charmoso', 'Influência'],
          ['Factual', 'Conformidade'],
          ['Harmônico', 'Estabilidade'],
        ],
      },
      {
        enunciado: 'Qual palavra melhor te descreve?',
        opcoes: [
          ['Rápido', 'Dominância'],
          ['Vibrante', 'Influência'],
          ['Seguro', 'Estabilidade'],
          ['Perspicaz', 'Conformidade'],
        ],
      },
      {
        enunciado: 'Qual palavra melhor te descreve?',
        opcoes: [
          ['Motivador', 'Dominância'],
          ['Formal', 'Conformidade'],
          ['Amigável', 'Influência'],
          ['Sereno', 'Estabilidade'],
        ],
      },
      {
        enunciado: 'Qual palavra melhor te descreve?',
        opcoes: [
          ['Coerente', 'Conformidade'],
          ['Ambicioso', 'Dominância'],
          ['Compreensivo', 'Estabilidade'],
          ['Espontâneo', 'Influência'],
        ],
      },
      {
        enunciado: 'Qual palavra melhor te descreve?',
        opcoes: [
          ['Vigoroso', 'Dominância'],
          ['Observador', 'Conformidade'],
          ['Zeloso', 'Estabilidade'],
          ['Participativo', 'Influência'],
        ],
      },
      {
        enunciado: 'Qual palavra melhor te descreve?',
        opcoes: [
          ['Incisivo', 'Dominância'],
          ['Aglutinador', 'Influência'],
          ['Vigilante', 'Conformidade'],
          ['Discreto', 'Estabilidade'],
        ],
      },
      {
        enunciado: 'Qual palavra melhor te descreve?',
        opcoes: [
          ['Focado', 'Dominância'],
          ['Afável', 'Influência'],
          ['Sério', 'Conformidade'],
          ['Dedicado', 'Estabilidade'],
        ],
      },
      {
        enunciado: 'Qual palavra melhor te descreve?',
        opcoes: [
          ['Analista', 'Conformidade'],
          ['Resiliente', 'Estabilidade'],
          ['Envolvente', 'Influência'],
          ['Autônomo', 'Dominância'],
        ],
      },
      {
        enunciado: 'Qual palavra melhor te descreve?',
        opcoes: [
          ['Radiante', 'Influência'],
          ['Direcionado', 'Dominância'],
          ['Minucioso', 'Conformidade'],
          ['Estacionário', 'Estabilidade'],
        ],
      },
      {
        enunciado: 'Qual palavra melhor te descreve?',
        opcoes: [
          ['Bondoso', 'Estabilidade'],
          ['Comunicador', 'Influência'],
          ['Estrategista', 'Dominância'],
          ['Cumpridor', 'Conformidade'],
        ],
      },
      {
        enunciado: 'Qual palavra melhor te descreve?',
        opcoes: [
          ['Prestativo', 'Estabilidade'],
          ['Calculista', 'Conformidade'],
          ['Arrojado', 'Dominância'],
          ['Brilhante', 'Influência'],
        ],
      },
      {
        enunciado: 'Qual palavra melhor te descreve?',
        opcoes: [
          ['Versátil', 'Influência'],
          ['Acolhedor', 'Estabilidade'],
          ['Fundamentado', 'Conformidade'],
          ['Prático', 'Dominância'],
        ],
      },
      {
        enunciado: 'Qual palavra melhor te descreve?',
        opcoes: [
          ['Mediador', 'Estabilidade'],
          ['Líder', 'Dominância'],
          ['Agradável', 'Influência'],
          ['Imparcial', 'Conformidade'],
        ],
      },
      {
        enunciado: 'Qual palavra melhor te descreve?',
        opcoes: [
          ['Perito', 'Conformidade'],
          ['Ativo', 'Dominância'],
          ['Espirituoso', 'Influência'],
          ['Solidário', 'Estabilidade'],
        ],
      },
      {
        enunciado: 'Qual palavra melhor te descreve?',
        opcoes: [
          ['Escrupuloso', 'Conformidade'],
          ['Deslumbrante', 'Influência'],
          ['Perseverante', 'Estabilidade'],
          ['Impetuoso', 'Dominância'],
        ],
      },
      {
        enunciado: 'Qual palavra melhor te descreve?',
        opcoes: [
          ['Afetuoso', 'Influência'],
          ['Fiel', 'Estabilidade'],
          ['Compenetrado', 'Dominância'],
          ['Sistemático', 'Conformidade'],
        ],
      },
      {
        enunciado: 'Qual palavra melhor te descreve?',
        opcoes: [
          ['Resolvedor', 'Dominância'],
          ['Articulado', 'Influência'],
          ['Tolerante', 'Estabilidade'],
          ['Pontual', 'Conformidade'],
        ],
      },
      {
        enunciado: 'Qual palavra melhor te descreve?',
        opcoes: [
          ['Sociável', 'Influência'],
          ['Cauteloso', 'Conformidade'],
          ['Amável', 'Estabilidade'],
          ['Audaz', 'Dominância'],
        ],
      },
      {
        enunciado: 'Qual palavra melhor te descreve?',
        opcoes: [
          ['Estável', 'Estabilidade'],
          ['Crítico', 'Conformidade'],
          ['Executor', 'Dominância'],
          ['Alegre', 'Influência'],
        ],
      },
      {
        enunciado: 'Qual palavra melhor te descreve?',
        opcoes: [
          ['Organizado', 'Conformidade'],
          ['Bondoso', 'Estabilidade'],
          ['Vencedor', 'Dominância'],
          ['Influente', 'Influência'],
        ],
      },
    ],
  },
  mbti: {
    name: '16 Tipos',
    tag: 'MBTI · 4 dicotomias',
    color: '#EF8219',
    fmt: 'forced',
    chart: 'bipolar',
    pairs: [
      ['E', 'I'],
      ['S', 'N'],
      ['T', 'F'],
      ['J', 'P'],
    ],
    labels: {
      E: 'Extroversão',
      I: 'Introversão',
      S: 'Sensação',
      N: 'Intuição',
      T: 'Pensamento',
      F: 'Sentimento',
      J: 'Julgamento',
      P: 'Percepção',
    },
    desc: 'Mapeia as quatro dicotomias e resulta em um dos 16 tipos.',
    q: [
      {
        enunciado: 'Você gosta de:',
        opcoes: [
          ['Manter as coisas do jeito que são/estão.', 'S'],
          ['Mudar, só por mudar mesmo.', 'N'],
        ],
      },
      {
        enunciado: 'Como você se sente quando conhece novas pessoas?',
        opcoes: [
          ['Eu fico muito animado quando conheço novas pessoas. Posso falar sobre diferentes assuntos com qualquer uma delas.', 'E'],
          ['Se eu estou com alguém que não estou familiarizado, me sinto um pouco desconfortável. Algumas pessoas me consideram tímido e reservado.', 'I'],
        ],
      },
      {
        enunciado: 'Você faz listas de tarefas do dia?',
        opcoes: [
          ['Sim, gosto de fazer essas listas. Quando eu termino uma das tarefas, me sinto satisfeito e realizado. Eu começo a próxima tarefa só depois de terminar a qual estou fazendo.', 'J'],
          ['Não, não gosto de fazer. Mesmo que eu fizesse, eu nunca concluiria os itens um a um conforme estão escritos. Essas listas são só um tipo de lembrete.', 'P'],
        ],
      },
      {
        enunciado: 'As outras pessoas acham que é fácil lhe conhecer e entender?',
        opcoes: [
          ['É fácil para as outras pessoas me conhecerem. A maioria acha que sou simpático e animado.', 'E'],
          ['Não é fácil para as outras pessoas compreenderem como eu sou. Eu prefiro esperar até que elas se demonstrem gentis ou se proponham primeiro a fazer algo junto comigo.', 'I'],
        ],
      },
      {
        enunciado: 'Como você se sente quando é notado por outras pessoas?',
        opcoes: [
          ['Prefiro me tornar o centro das atenções. Gosto de estar em evidência.', 'E'],
          ['Na maior parte do tempo, eu tento evitar de ser o centro das atenções.', 'I'],
        ],
      },
      {
        enunciado: 'Quando você está falando, você prefere falar enquanto está pensando ou pensar antes e falar depois?',
        opcoes: [
          ['Prefiro falar enquanto estou pensando.', 'E'],
          ['Prefiro pensar primeiro e falar depois.', 'I'],
        ],
      },
      {
        enunciado: 'Você é bom de conversa?',
        opcoes: [
          ['Sou sim. Às vezes eu nem mesmo consigo parar até que alguém me interrompa.', 'E'],
          ['Não gosto de conversar por um longo período com ninguém. Supondo que eu tivesse que fazer uma ligação, provavelmente optaria por enviar um SMS ou usaria algum bate-papo.', 'I'],
        ],
      },
      {
        enunciado: 'Você consegue conversar facilmente com qualquer pessoa?',
        opcoes: [
          ['Consigo ter uma conversa agradável com qualquer um, a qualquer hora e lugar.', 'E'],
          ['Prefiro ter uma conversa mais reservada, ou então discussões em um grupo pequeno.', 'I'],
        ],
      },
      {
        enunciado: 'Você tem um grande círculo social?',
        opcoes: [
          ['Meu círculo social é muito grande. Eu tenho vários amigos e conhecidos.', 'E'],
          ['Eu só mantenho relações mais próximas com poucas pessoas. Sou bem sério e cauteloso quando a questão é a escolha das minhas amizades.', 'I'],
        ],
      },
      {
        enunciado: 'Onde você foca mais sua atenção?',
        opcoes: [
          ['Foco no mundo exterior.', 'E'],
          ['Foco minha atenção no mundo interior. Gasto muito tempo sendo introspectivo.', 'I'],
        ],
      },
      {
        enunciado: 'Não importa se no trabalho ou na vida pessoal, eu prefiro:',
        opcoes: [
          ['Trabalho em equipe: é mais confortável discutir ou fazer alguma coisa com todo mundo junto.', 'E'],
          ['Se eu puder, tento fazer as coisas por mim mesmo. Prefiro aproveitar o espaço e a liberdade de estar sozinho.', 'I'],
        ],
      },
      {
        enunciado: 'Seus interesses são:',
        opcoes: [
          ['Amplos: eu tenho um pouco de interesse em tudo.', 'E'],
          ['Limitados: gosto de escolher algumas áreas específicas e pesquisar a fundo.', 'I'],
        ],
      },
      {
        enunciado: 'Com o que você se identifica e acredita mais?',
        opcoes: [
          ['Fatos e informações reais.', 'S'],
          ['Instinto, inspiração, imaginação e conhecimento.', 'N'],
        ],
      },
      {
        enunciado: 'Que tipo de pessoa é você?',
        opcoes: [
          ['Eu vivo com a minha imaginação. Eu sempre me aprofundo em todos os tipos de pensamentos, porém não me interesso por detalhes, tampouco por fatos.', 'N'],
          ['Eu sou muito prático. Não gasto muito tempo fantasiando coisas.', 'S'],
        ],
      },
      {
        enunciado: 'Se a realidade não impedisse a sua escolha, que tipo de trabalho você preferiria?',
        opcoes: [
          ['Preferiria cumprir uma tarefa específica a pesquisar teorias complexas e abstratas.', 'S'],
          ['Preferiria procurar e analisar a possibilidade, acessibilidade e tendências das coisas a fazer a mesma tarefa todos os dias.', 'N'],
        ],
      },
      {
        enunciado: 'Como você entende e descreve algo?',
        opcoes: [
          ['Prefiro compreender e recuperar cada detalhe do que vou descrever, visando o modo como se está de fato. Eu me preocupo com o "como é".', 'S'],
          ['Prefiro utilizar metáforas e analogias para descrever as coisas. Eu enfatizo o "como deve ser".', 'N'],
        ],
      },
      {
        enunciado: 'Que tipo de pessoa é você?',
        opcoes: [
          ['Sou um ótimo observador que presta atenção nos detalhes. Eu conseguiria observar e me lembrar de qualquer evidência do ambiente em minha volta.', 'S'],
          ['Prefiro pensar de forma livre sobre o futuro. Eu sempre tento achar padrões e regras por trás das coisas. Detesto detalhes desnecessários.', 'N'],
        ],
      },
      {
        enunciado: 'O que você gosta de fazer?',
        opcoes: [
          ['Gosto de utilizar e desenvolver as habilidades que sei que possuo. Gosto de trabalhos práticos, como por exemplo instalação de móveis, fabricação de peças e trabalhos manuais em geral.', 'S'],
          ['Gosto de tentar novas ideias e métodos criativos. Os métodos ou técnicas já provados bem-sucedidos já não me satisfazem.', 'N'],
        ],
      },
      {
        enunciado: 'Eu levo mais em conta:',
        opcoes: [
          ['Experiência – eu a tomo como minha referência.', 'S'],
          ['Dedução – eu me concentro profundamente na lógica que eu compreendo das coisas.', 'N'],
        ],
      },
      {
        enunciado: 'Quando você escuta outras pessoas:',
        opcoes: [
          ['Pode ser difícil para eu entender suas implicações, deduções e metáforas.', 'S'],
          ['Eu posso entender o sentido implícito das palavras.', 'N'],
        ],
      },
      {
        enunciado: 'Em relação à sua atitude para com a sua vida:',
        opcoes: [
          ['Eu aproveito o momento.', 'S'],
          ['Eu penso mais sobre o futuro.', 'N'],
        ],
      },
      {
        enunciado: 'Quando você está aprendendo uma ideia ou teoria:',
        opcoes: [
          ['Prefiro que outras pessoas me deem um exemplo específico ou uma aplicação prática.', 'S'],
          ['Prefiro entender do meu jeito, mesmo que seja uma teoria abstrata. Acho entediante e também uma perda de tempo escutar as pessoas descrevendo detalhes e fatos de forma redundante.', 'N'],
        ],
      },
      {
        enunciado: 'Você se parece mais com quem:',
        opcoes: [
          ['Vê somente os detalhes sem a situação geral.', 'S'],
          ['Vê somente a situação geral sem os detalhes.', 'N'],
        ],
      },
      {
        enunciado: 'Geralmente você:',
        opcoes: [
          ['Gosta de pensar e fazer decisões de forma lógica e objetiva.', 'T'],
          ['Sempre pensa nos efeitos em outras pessoas de cada frase dita e ação tomada.', 'F'],
        ],
      },
      {
        enunciado: 'Você gosta de discutir?',
        opcoes: [
          ['Não. Eu fico preocupado com o conflito gerado e também com as palavras que podem ferir outras pessoas.', 'F'],
          ['Gosto de discutir e defender meus pontos de vista.', 'T'],
        ],
      },
      {
        enunciado: 'Que tipo de pessoa é você?',
        opcoes: [
          ['Sou muito compreensivo, atencioso e entusiasmado. Às vezes as pessoas falam que eu sou um pouco emotivo.', 'F'],
          ['Eu sou muito calmo e moderado. É difícil para eu entender as emoções e necessidades das pessoas.', 'T'],
        ],
      },
      {
        enunciado: 'Às vezes eu posso:',
        opcoes: [
          ['Enfatizar fatos objetivos em vez de emoção.', 'T'],
          ['Ter consideração excessiva com outras pessoas. Mesmo que elas se aproveitem disso ou não joguem justo comigo.', 'F'],
        ],
      },
      {
        enunciado: 'Quando você expressa seus pensamentos:',
        opcoes: [
          ['É importante para mim que os outros gostem ou elogiem meus pensamentos. Por isso eu escondo meus verdadeiros pensamentos, pois ficaria preocupado se não fosse aprovado por eles.', 'F'],
          ['Não me importo se outras pessoas não têm os mesmos pensamentos que eu. Eu gosto de me expressar de maneira franca e honesta.', 'T'],
        ],
      },
      {
        enunciado: 'Quando eu me dou bem com outras pessoas:',
        opcoes: [
          ['Fico mais interessado em seus pensamentos e ideias. Não noto facilmente suas emoções e sentimentos.', 'T'],
          ['Compreendo que elas buscam algum conforto e entusiasmo em outras pessoas. Sendo assim, posso lhes oferecer uma mão amiga.', 'F'],
        ],
      },
      {
        enunciado: 'Quando eu me expresso:',
        opcoes: [
          ['Não gosto de expor minhas emoções de forma exagerada.', 'T'],
          ['Às vezes é difícil para eu expressar minhas próprias necessidades, especialmente quando minhas necessidades entram em conflito com as de outras pessoas; eu posso me sacrificar.', 'F'],
        ],
      },
      {
        enunciado: 'Como você define imparcialidade?',
        opcoes: [
          ['Imparcialidade é agradar a todos. Eu trato todo mundo da mesma maneira e com o mesmo princípio.', 'T'],
          ['Imparcialidade é tratar pessoas diferentes de jeitos diferentes, à medida que cada indivíduo é especial e também porque cada situação é diferente.', 'F'],
        ],
      },
      {
        enunciado: 'Quando você se expressa, qual elemento é o mais importante para você?',
        opcoes: [
          ['Ser honesto – é mais importante do que ser flexível.', 'T'],
          ['Ser flexível é mais importante do que ser honesto. Não vejo motivos para ser alvo de críticas só por causa de um ponto de vista.', 'F'],
        ],
      },
      {
        enunciado: 'O que você pensa sobre críticas?',
        opcoes: [
          ['Eu nunca hesito quando preciso criticar outras pessoas. Acredito que meus conselhos são construtivos, sendo assim bons para o desenvolvimento pessoal delas.', 'T'],
          ['Uma crítica feriria o sentimento de alguém. Portanto, se eu tiver que criticar, escolho um jeito indireto e inofensivo para fazer minha crítica.', 'F'],
        ],
      },
      {
        enunciado: 'Na opinião de outras pessoas, eu sou:',
        opcoes: [
          ['Inflexível: eu não me importo como as outras pessoas pensam.', 'T'],
          ['Gentil e amigável: eu me importo como elas pensam.', 'F'],
        ],
      },
      {
        enunciado: 'Eu obedeço:',
        opcoes: [
          ['A ordem do meu cérebro.', 'T'],
          ['As necessidades das minhas emoções.', 'F'],
        ],
      },
      {
        enunciado: 'Eu prefiro:',
        opcoes: [
          ['Tomar uma decisão depois de absorver informação suficiente sobre o que está em jogo, assim levando em conta possíveis situações imprevistas. Eu me sentiria bem em fazer isso.', 'P'],
          ['Tomar uma decisão rápida e pronto. Não gosto de ter coisas pendentes. Eu me sentiria confortável após a minha escolha.', 'J'],
        ],
      },
      {
        enunciado: 'Sobre atenção:',
        opcoes: [
          ['Eu me concentro somente nas coisas que estou fazendo. Não consigo me focar ou relaxar se o ambiente está barulhento e caótico.', 'J'],
          ['Consigo conciliar diferentes tarefas do meu próprio jeito.', 'P'],
        ],
      },
      {
        enunciado: 'Sobre prazos:',
        opcoes: [
          ['Eu gerencio as coisas do meu jeito. Não gosto que outras pessoas venham mudar ou interromper subitamente meu planejamento no último segundo.', 'J'],
          ['Entendo que prazos são datas que podem ser mudadas. Para mim seria aceitável se alguém mudasse meu planejamento no último segundo.', 'P'],
        ],
      },
      {
        enunciado: 'Eu acho:',
        opcoes: [
          ['Que eu não gosto de sempre precisar organizar minhas coisas, já que é mais confortável para mim se eu posso colocá-las em algum lugar qualquer.', 'P'],
          ['Que tudo deveria ter seu próprio lugar adequado.', 'J'],
        ],
      },
      {
        enunciado: 'Quando estou fazendo algo:',
        opcoes: [
          ['Eu gosto de deixar tudo pronto mais cedo, mesmo terminando antes do prazo.', 'J'],
          ['Geralmente eu começo a fazer as coisas quando o prazo está para terminar; às vezes eu não consigo terminar.', 'P'],
        ],
      },
      {
        enunciado: 'A pontualidade realmente importa?',
        opcoes: [
          ['Nem tanto. O tempo não é somente uma escala exata. Não há uma grande diferença entre 1:45 e 1:30 - é só uma simples variação.', 'P'],
          ['É muito importante. O tempo é uma escala muito precisa, 1:30 não pode significar mais ou menos que 1:30. Eu fico nervoso quando outras pessoas veem pontualidade como algo sem importância.', 'J'],
        ],
      },
      {
        enunciado: 'Onde você obtém sua energia?',
        opcoes: [
          ['Obtenho energia conversando e me encontrando com pessoas. Por isso gosto muito de participar de grandes eventos ou fazer novas amizades.', 'E'],
          ['Obtenho energia quando estou sozinho. Por isso, aproveito mais a solidão – para tanto, eu preciso ter de sobra um espaço particular e um tempo para mim.', 'I'],
        ],
      },
      {
        enunciado: 'Você gosta de fazer planos?',
        opcoes: [
          ['Sim, e eu faria as coisas de acordo com o meu plano. Eu me sinto ansioso se não tenho ao menos algum.', 'J'],
          ['Não exatamente. Eu gosto do sentimento de me deparar com alguma coisa inesperadamente.', 'P'],
        ],
      },
      {
        enunciado: 'Sobre a vida particular:',
        opcoes: [
          ['Eu gosto de uma vida bem equilibrada. Algumas pessoas devem pensar que eu sou organizado demais.', 'J'],
          ['Sou descuidado. Outras pessoas devem pensar que minha casa e escritório são uma bagunça.', 'P'],
        ],
      },
      {
        enunciado: 'A respeito de trabalho e diversão:',
        opcoes: [
          ['Eu gosto de terminar meu trabalho primeiro e depois me divertir.', 'J'],
          ['Eu poderia relaxar e me divertir enquanto trabalho. Às vezes eu posso até mesmo ter algum entretenimento antes de trabalhar.', 'P'],
        ],
      },
    ],
  },
  ie: {
    name: 'Inteligência Emocional',
    tag: 'QE · 15 facetas',
    color: '#5EC3E6',
    fmt: 'likert',
    dims: [
      'Adaptação',
      'Assertividade',
      'Percepção emocional',
      'Expressão emocional',
      'Gestão do outro',
      'Autorregulação',
      'Controle de impulsos',
      'Relacionamentos',
      'Autoestima',
      'Automotivação',
      'Consciência social',
      'Gestão de estresse',
      'Empatia',
      'Felicidade',
      'Otimismo',
    ],
    shorts: {
      Adaptação: 'Adaptação',
      Assertividade: 'Assert.',
      'Percepção emocional': 'Percepção',
      'Expressão emocional': 'Expressão',
      'Gestão do outro': 'Gest. outro',
      Autorregulação: 'Autorregul.',
      'Controle de impulsos': 'Impulsos',
      Relacionamentos: 'Relações',
      Autoestima: 'Autoest.',
      Automotivação: 'Automotiv.',
      'Consciência social': 'Consc. social',
      'Gestão de estresse': 'Estresse',
      Empatia: 'Empatia',
      Felicidade: 'Felicidade',
      Otimismo: 'Otimismo',
    },
    desc: 'Avalia 15 facetas da inteligência emocional, da autorregulação à empatia, e resulta num QE geral.',
    q: [
      ['Acho fácil regular minhas próprias emoções.', 'Autorregulação'],
      ['Eu me adapto facilmente a novas condições.', 'Adaptação'],
      ['Eu comunico facilmente meus sentimentos aos outros, com pouca timidez ou vergonha.', 'Expressão emocional'],
      ['Às vezes, tenho alterações de humor difíceis de controlar.', 'Autorregulação', true],
      ['Expresso prontamente minhas emoções através de expressões faciais, gestos e palavras.', 'Expressão emocional'],
      ['Considero a maioria dos meus relacionamentos pessoais satisfatória e gratificante.', 'Relacionamentos'],
      ['Eu capto facilmente os sinais emocionais dos outros.', 'Percepção emocional'],
      ['Eu costumo lidar bem com estressores e pressão.', 'Gestão de estresse'],
      ['Costumo tomar decisões com base no instinto.', 'Controle de impulsos', true],
      ['Posso me sentir estressado(a) e ansioso(a) demais com facilidade.', 'Gestão de estresse', true],
      ['Posso mudar minha abordagem para adaptá-la a situações diferentes.', 'Adaptação'],
      ['Perco facilmente minha motivação no trabalho se não houver recompensas claras à vista.', 'Automotivação', true],
      ['Eu tenho um bom entendimento dos meus sentimentos pessoais.', 'Percepção emocional'],
      ['Às vezes, tenho explosões emocionais difíceis de controlar.', 'Autorregulação', true],
      ['Sou bom em espelhar os sentimentos dos outros.', 'Gestão do outro'],
      ['Costumo me sentir confortável na maioria das situações sociais.', 'Consciência social'],
      ['Eu tenho uma visão positiva de mim mesmo, com poucos momentos de culpa ao longo do dia.', 'Autoestima'],
      ['Eu penso sobre as coisas antes de agir.', 'Controle de impulsos'],
      ['Não costumo desistir diante das adversidades.', 'Automotivação'],
      ['Costumo sentir fortes desejos aos quais é difícil resistir.', 'Controle de impulsos', true],
      ['Não sou capaz de sintonizar intuitivamente os sentimentos de outras pessoas.', 'Empatia', true],
      ['Fico inseguro(a) com frequência depois de socializar com pessoas novas.', 'Consciência social', true],
      ['Mesmo quando algo me incomoda pessoalmente, costumo parar e considerar a situação emocional dos outros antes de reagir a algo que eles fizeram.', 'Empatia'],
      ['Mesmo em situações estressantes, raramente perco o meu senso de direção.', 'Gestão de estresse'],
      ['Expresso meus sentimentos aberta e honestamente.', 'Assertividade'],
      ['Acho fácil inspirar entusiasmo nos outros.', 'Gestão do outro'],
      ['Eu tenho uma boa conexão com a minha própria vida emocional.', 'Percepção emocional'],
      ['Acho fácil fazer empatia com a perspectiva de outra pessoa.', 'Empatia'],
      ['Fico ansioso(a) quando penso no meu futuro.', 'Otimismo', true],
      ['Consigo motivar as pessoas a agir de maneiras que alcancem objetivos em comum.', 'Gestão do outro'],
      ['Eu preciso de supervisão para não perder o pique ao trabalhar em projetos tediosos.', 'Automotivação', true],
      ['Eu sou inseguro(a) quanto às minhas habilidades sociais.', 'Consciência social', true],
      ['Eu acredito que existe uma maneira correta de lidar com a maioria dos problemas.', 'Empatia', true],
      ['Sou bom em influenciar as emoções dos outros.', 'Gestão do outro'],
      ['É raro eu me sentir muito feliz ou alegre.', 'Felicidade', true],
      ['Costumo evitar conflitos, mesmo quando sei que estou certo(a).', 'Assertividade', true],
      ['Eu evito produzir um trabalho abaixo da média só porque estou entediado(a) ou quero concluir algo rapidamente.', 'Automotivação'],
      ['Costumo ser alegre e contente.', 'Felicidade'],
      ['Às vezes, acho difícil defender meus direitos.', 'Assertividade', true],
      ['Relacionamentos mais profundos acabam me decepcionando de alguma forma.', 'Relacionamentos', true],
      ['Eu tenho dificuldade em construir relacionamentos.', 'Relacionamentos', true],
      ['Preciso fazer muitas mudanças na minha vida antes de me sentir realizado(a).', 'Felicidade', true],
      ['Estou feliz com minha personalidade, inteligência e aparência.', 'Autoestima'],
      ['Estou satisfeito(a) com o estado atual da minha vida em geral.', 'Felicidade'],
      ['Passo muito tempo pensando em coisas ruins que aconteceram comigo.', 'Otimismo', true],
      ['O que as outras pessoas estão sentindo não me atinge profundamente.', 'Percepção emocional', true],
      ['Escondo minhas emoções dos outros.', 'Expressão emocional', true],
      ['Eu tenho pouca noção do meu próprio nível de estresse.', 'Gestão de estresse', true],
      ['Tenho uma perspectiva positiva do meu futuro.', 'Otimismo'],
      ['Me considero flexível e acho fácil pensar “fora da caixa”.', 'Adaptação'],
      ['Eu mantenho outras pessoas à distância emocionalmente.', 'Expressão emocional', true],
      ['Não confio nos meus próprios julgamentos e decisões.', 'Autoestima', true],
      ['Posso adaptar meu comportamento para atender a diferentes situações e contextos sociais.', 'Consciência social'],
      ['Para mim, é fácil pedir o que eu quero.', 'Assertividade'],
      ['Os outros me veem como uma pessoa do tipo “copo meio cheio”.', 'Otimismo'],
      ['Eu raramente ajo no calor do momento.', 'Controle de impulsos'],
      ['Eu gosto de experiências inesperadas.', 'Adaptação'],
      ['Eu trabalho bem como parte de uma equipe.', 'Relacionamentos'],
      ['Estou feliz com a pessoa que sou.', 'Autoestima'],
      ['Sou melhor do que a maioria quando se trata de manter a calma em situações desafiadoras.', 'Autorregulação'],
    ],
  },
}

/** Card do Profile (Sólides Profiler) — aplicado pelo RH, não autorrespondido. */
export const PROFILE_INFO = {
  name: 'Profile',
  tag: 'Sólides Profiler · oficial',
  color: '#7C5CBF',
  desc: 'Perfil comportamental oficial gerado pelo Sólides Profiler, com a intensidade dos 4 perfis. Aplicado pelo RH, não é autorrespondido.',
  dims: ['Executor', 'Comunicador', 'Planejador', 'Analista'],
} as const

/* ─────────────────────────── Textos de apoio ───────────────────────────── */

/** Animal do IBC por perfil dominante. */
export const ANIMAL: Record<string, { n: string; e: string }> = {
  Executor: { n: 'Tubarão', e: '🦈' },
  Comunicador: { n: 'Gato', e: '🐱' },
  Planejador: { n: 'Lobo', e: '🐺' },
  Analista: { n: 'Águia', e: '🦅' },
}

export const PERFIL_DESC: Record<string, string> = {
  Executor:
    'Direto, orientado a resultado e movido por desafios. Decide rápido, assume a frente e cobra ritmo. Brilha em metas e urgência; desenvolve-se cuidando da escuta e da paciência com processos e pessoas.',
  Comunicador:
    'Sociável, entusiasta e persuasivo. Conecta pessoas, gera engajamento e vende ideias com facilidade. Cresce ganhando foco na execução e atenção a prazos e detalhes.',
  Planejador:
    'Estável, paciente e cooperativo. Traz constância, confiança e sustenta o time no dia a dia. Evolui apoiando-se diante de mudanças bruscas e ganhando firmeza para se posicionar em conflitos.',
  Analista:
    'Preciso, criterioso e orientado por dados. Preza qualidade, regras e o bem feito. Desenvolve-se ganhando agilidade para decidir e tolerância ao risco e ao improviso.',
}

export const DISC_DESC: Record<string, string> = {
  Dominância:
    'Assertivo e competitivo, foca em resultado e controle, com ritmo rápido e postura de comando.',
  Influência:
    'Comunicativo e otimista, foca em pessoas e reconhecimento, com ritmo animado e persuasivo.',
  Estabilidade:
    'Paciente e leal, foca em segurança e cooperação, com ritmo constante e conciliador.',
  Conformidade:
    'Cauteloso e preciso, foca em regras e qualidade, com ritmo metódico e analítico.',
}

/** Apelidos dos 16 tipos MBTI. */
export const MBTI_NICK: Record<string, string> = {
  ENTJ: 'Comandante',
  INTJ: 'Arquiteto',
  ENTP: 'Inovador',
  INTP: 'Lógico',
  ENFJ: 'Protagonista',
  INFJ: 'Conselheiro',
  ENFP: 'Ativista',
  INFP: 'Idealista',
  ESTJ: 'Executivo',
  ISTJ: 'Inspetor',
  ESFJ: 'Cônsul',
  ISFJ: 'Defensor',
  ESTP: 'Empreendedor',
  ISTP: 'Virtuoso',
  ESFP: 'Animador',
  ISFP: 'Aventureiro',
}

/** Leitura de cada letra do tipo MBTI (usada na interpretação). */
export const MBTI_LET: Record<string, string> = {
  E: 'energia voltada para fora, no contato com pessoas',
  I: 'energia voltada para dentro, na reflexão',
  S: 'foco no concreto e na experiência',
  N: 'foco em ideias, padrões e possibilidades',
  T: 'decisões pela lógica e por critérios',
  F: 'decisões pelos valores e pelo impacto nas pessoas',
  J: 'organização planejada, com prazos e estrutura',
  P: 'postura flexível e adaptável',
}

/** Nível textual da IE geral. */
export function ieLevel(overall: number): string {
  return overall >= 80 ? 'muito alta' : overall >= 65 ? 'boa' : overall >= 50 ? 'moderada' : 'em desenvolvimento'
}

/* ───────────────────────────── Resultados ──────────────────────────────── */

/** Resultado dos testes de radar (perfil, disc, ie e Profile/Sólides). */
export interface ResultadoRadar {
  chart: 'radar'
  dims: string[]
  vals: Record<string, number>
  top: string
  /** Só na IE: média geral 0–100. */
  overall?: number
  shorts?: Record<string, string>
}

/** Resultado do MBTI: tipo + percentuais por letra. */
export interface ResultadoBipolar {
  chart: 'bipolar'
  type: string
  scores: Record<MbtiLetra, number>
}

export type Resultado = ResultadoRadar | ResultadoBipolar

/** De onde veio o resultado (0090): respondido no portal ou lançado pelo RH. */
export type OrigemResultado = 'autorrespondido' | 'rh'

/** Linha da tabela `teste_resultados` (RLS: dono, gestor do dono, RH/C-Level). */
export interface TesteResultadoRow {
  id: string
  user_id: string
  teste: TesteId
  respostas: Record<string, number> | null
  resultado: Resultado | null
  /** Ausente só com o banco anterior à 0090 — e aí o resultado é autorrespondido. */
  origem?: OrigemResultado
  anexo_nome?: string | null
  created_at: string
  updated_at: string
}

/** Os testes que o RH anexa (0110): os que têm versão fora do portal. O QE entrou na 0124. */
export const TESTES_ANEXAVEIS = ['perfil', 'disc', 'mbti', 'ie'] as const
export type TesteAnexavel = (typeof TESTES_ANEXAVEIS)[number]

export const ROTULO_ANEXAVEL: Record<TesteAnexavel, string> = {
  perfil: 'Perfil Comportamental (IBC)',
  disc: 'DISC',
  mbti: '16 Tipos (MBTI)',
  ie: 'Inteligência Emocional (QE)',
}

/**
 * Um relatório de teste feito fora do portal, anexado pelo RH, como
 * `GET /api/testes/anexos/:userId` o entrega. Não é resultado: não entra no
 * compilado, e é a base da análise comportamental no PDI.
 */
export interface TesteAnexado {
  id: string
  user_id: string
  teste: TesteAnexavel
  arquivo_nome: string
  /** NULL só em lançamento antigo (0090) cuja extensão não deu para ler. */
  mimetype: string | null
  created_at: string
  /** Signed URL de 300 s; null quando o arquivo sumiu do bucket. */
  url: string | null
  /** Recorte de 480px (só imagem): é o que a grade mostra, no lugar do arquivo cheio. */
  miniatura?: string | null
}

/** Linha 1:1 da tabela `solides_perfil` (importada, aplicada via Sólides). */
export interface SolidesPerfil {
  user_id: string
  perfil: string | null
  fator_executor: number | null
  fator_comunicador: number | null
  fator_planejador: number | null
  fator_analista: number | null
  talento: string | null
  aderentes: string | null
  atualizado_em: string | null
  /** Key do PDF original no Storage; nulo em diagnóstico sem laudo anexado. */
  arquivo_path: string | null
}

/** Respostas do runner: índice da opção (forced, 0–3) ou valor Likert (1–5). */
export type Respostas = (number | null)[]

/* ─────────────────────────────── Cálculo ───────────────────────────────── */

function dimDaEscolha<D extends string>(q: QuestaoForced<D>[], qi: number, r: number | null): D | null {
  if (r == null) return null
  return q[qi]?.opcoes[r]?.[1] ?? null
}

export function calcularForced(teste: 'perfil' | 'disc', respostas: Respostas): ResultadoRadar {
  const t: TesteForced = TESTS[teste]
  const cnt: Record<string, number> = {}
  t.dims.forEach((d) => {
    cnt[d] = 0
  })
  let ans = 0
  respostas.forEach((r, qi) => {
    const dim = dimDaEscolha(t.q, qi, r)
    if (dim != null && cnt[dim] != null) {
      ans++
      cnt[dim]++
    }
  })
  const tot = ans || 1
  const vals: Record<string, number> = {}
  t.dims.forEach((d) => {
    vals[d] = Math.round((cnt[d] / tot) * 100)
  })
  let top = t.dims[0]
  t.dims.forEach((d) => {
    if (vals[d] > vals[top]) top = d
  })
  return { chart: 'radar', dims: t.dims, vals, top }
}

export function calcularMbti(respostas: Respostas): ResultadoBipolar {
  const t = TESTS.mbti
  const sc: Record<MbtiLetra, number> = { E: 0, I: 0, S: 0, N: 0, T: 0, F: 0, J: 0, P: 0 }
  respostas.forEach((r, qi) => {
    const letra = dimDaEscolha(t.q, qi, r)
    if (letra != null) sc[letra]++
  })
  let type = ''
  const pct: Record<MbtiLetra, number> = { E: 0, I: 0, S: 0, N: 0, T: 0, F: 0, J: 0, P: 0 }
  t.pairs.forEach(([a, b]) => {
    const tt = sc[a] + sc[b] || 1
    pct[a] = Math.round((sc[a] / tt) * 100)
    pct[b] = 100 - pct[a]
    type += pct[a] >= 50 ? a : b
  })
  return { chart: 'bipolar', type, scores: pct }
}

export function calcularIe(respostas: Respostas): ResultadoRadar {
  const t = TESTS.ie
  const teto = LIKERT_LABELS.length
  const sum: Record<string, number> = {}
  const num: Record<string, number> = {}
  t.dims.forEach((d) => {
    sum[d] = 0
    num[d] = 0
  })
  t.q.forEach(([, dim, invertida], qi) => {
    const v = respostas[qi]
    if (v != null) {
      sum[dim] += invertida ? teto + 1 - v : v
      num[dim]++
    }
  })
  const vals: Record<string, number> = {}
  t.dims.forEach((d) => {
    vals[d] = num[d] ? Math.round((sum[d] / (num[d] * 5)) * 100) : 0
  })
  let overall = 0
  t.dims.forEach((d) => {
    overall += vals[d]
  })
  overall = Math.round(overall / t.dims.length)
  let top = t.dims[0]
  t.dims.forEach((d) => {
    if (vals[d] > vals[top]) top = d
  })
  return { chart: 'radar', dims: t.dims, vals, shorts: t.shorts, top, overall }
}

/** Despacha o cálculo pelo id do teste. */
export function calcular(teste: TesteId, respostas: Respostas): Resultado {
  if (teste === 'perfil' || teste === 'disc') return calcularForced(teste, respostas)
  if (teste === 'mbti') return calcularMbti(respostas)
  return calcularIe(respostas)
}

/* ────────────────────────── Interpretação/exibição ─────────────────────── */

/** Manchete curta do resultado (usada nos cards do compilado). */
export function headline(teste: TesteId | 'profile', res: Resultado): string {
  if (res.chart === 'bipolar') return `Tipo ${res.type}`
  if (teste === 'ie') return `IE geral ${res.overall}%, destaque em ${res.top}`
  if (teste === 'perfil' || teste === 'profile') {
    const a = ANIMAL[res.top]
    return `Perfil ${res.top} ${a ? `${a.e} ${a.n}` : ''} (${res.vals[res.top]}%)`.replace('  ', ' ')
  }
  return `Perfil dominante ${res.top} (${res.vals[res.top]}%)`
}

/** Texto de interpretação do resultado (portado do protótipo, sem HTML). */
export function interpretar(teste: TesteId | 'profile', res: Resultado): string {
  if (teste === 'perfil' || teste === 'profile') {
    if (res.chart !== 'radar') return ''
    const a = ANIMAL[res.top]
    return `${a ? `${a.e} ${a.n}. ` : ''}${PERFIL_DESC[res.top] ?? ''}`
  }
  if (teste === 'disc') {
    return res.chart === 'radar' ? (DISC_DESC[res.top] ?? '') : ''
  }
  if (teste === 'mbti') {
    if (res.chart !== 'bipolar') return ''
    const t = res.type
    return `${t} (${MBTI_NICK[t] ?? ''}): ${MBTI_LET[t[0]]}, ${MBTI_LET[t[1]]}, ${MBTI_LET[t[2]]} e ${MBTI_LET[t[3]]}.`
  }
  // ie
  if (res.chart !== 'radar' || res.overall == null) return ''
  let lo = res.dims[0]
  res.dims.forEach((d) => {
    if ((res.vals[d] ?? 0) < (res.vals[lo] ?? 0)) lo = d
  })
  return `Inteligência emocional ${res.overall}% (${ieLevel(res.overall)}). Ponto mais forte: ${res.top}. A desenvolver: ${lo}.`
}

/* ──────────────── Síntese "comportamento esperado" (modo) ──────────────── */

/** Mapa de resultados de um colaborador, incluindo o Profile (Sólides). */
export interface ResultadosMapa {
  perfil?: ResultadoRadar
  profile?: ResultadoRadar
  disc?: ResultadoRadar
  mbti?: ResultadoBipolar
  ie?: ResultadoRadar
}

/** O que o radar do Profile usa — é também o recorte que o compilado de todos recebe. */
export type SolidesCompilado = Pick<
  SolidesPerfil,
  | 'user_id'
  | 'perfil'
  | 'fator_executor'
  | 'fator_comunicador'
  | 'fator_planejador'
  | 'fator_analista'
  | 'atualizado_em'
>

/**
 * Um resultado como `GET /api/testes/compilado` o entrega: sem as respostas
 * brutas e sem o caminho do arquivo.
 */
export interface ResultadoCompilado {
  id: string
  user_id: string
  teste: TesteId
  resultado: Resultado | null
  origem: OrigemResultado
  updated_at: string
}

/** Resposta de `GET /api/testes/compilado` — o que é de todos desde 28/09/2026. */
export interface CompiladoDoTime {
  pessoas: { id: string; nome: string | null; setor: string | null }[]
  resultados: ResultadoCompilado[]
  solides: SolidesCompilado[]
}

/** Converte a linha do Sólides no radar do Profile (fatores 0–100). */
export function solidesParaResultado(s: SolidesCompilado | null): ResultadoRadar | null {
  if (!s) return null
  const dims: string[] = [...PROFILE_INFO.dims]
  const vals: Record<string, number> = {
    Executor: s.fator_executor ?? 0,
    Comunicador: s.fator_comunicador ?? 0,
    Planejador: s.fator_planejador ?? 0,
    Analista: s.fator_analista ?? 0,
  }
  let top = dims[0]
  dims.forEach((d) => {
    if (vals[d] > vals[top]) top = d
  })
  // O perfil declarado manda sobre o maior fator — mas vem COMPOSTO em 31 dos
  // 40 relatórios reais ("Comunicador Executor", quando os perfis estão
  // equalizados). Comparar a string inteira contra `dims` nunca casava, e o
  // `top` caía no maior fator: dava certo por acidente, porque o primeiro
  // termo é sempre o maior fator nos 40 medidos. Agora é por desenho.
  const declarado = (s.perfil ?? '').trim().split(' ')[0]
  if (declarado !== '' && dims.includes(declarado)) top = declarado
  return { chart: 'radar', dims, vals, top }
}

export interface Compilado {
  /** Frases do "modo operante" (portadas do modo() do protótipo). */
  frases: string[]
  /** Foco de desenvolvimento (renderizado em destaque), se houver. */
  foco: string | null
  /** Itens da síntese (Profile Executor 🦈 · ENTJ · IE 68% …), do synth(). */
  sintese: string[]
}

function mediaDasPresentes(vals: Record<string, number>, chaves: string[]): number {
  const presentes = chaves.filter((k) => vals[k] != null).map((k) => vals[k])
  if (presentes.length === 0) return 0
  return presentes.reduce((s, v) => s + v, 0) / presentes.length
}

/**
 * Triangula os resultados (perfil/Sólides + MBTI + IE) no texto de
 * "comportamento esperado" — porte fiel de modo()/synth() do protótipo.
 */
export function modo(r: ResultadosMapa): Compilado {
  const p: string[] = []
  const op: Record<string, string> = {
    Executor: 'toma a frente, decide rápido e é movido por resultado',
    Comunicador: 'engaja pelas pessoas, comunica com entusiasmo e influencia',
    Planejador: 'traz estabilidade, escuta e sustenta o time com constância',
    Analista: 'age com critério, preza qualidade e decide com base em dados',
    Dominância: 'assume o controle e busca resultado',
    Influência: 'mobiliza pessoas e contagia com otimismo',
    Estabilidade: 'mantém a constância e a cooperação',
    Conformidade: 'zela pela precisão e pelas regras',
  }
  const pr = r.perfil ?? r.profile
  const estilo = pr ? pr.top : r.disc ? r.disc.top : null
  if (estilo) p.push(`No dia a dia, ${op[estilo] ?? 'tem um estilo próprio'}.`)
  if (r.mbti) {
    const t = r.mbti.type
    p.push(
      `Decide ${
        t.indexOf('T') > -1
          ? 'pela lógica e por critérios objetivos'
          : 'considerando o impacto nas pessoas e nos valores'
      }, e organiza o trabalho de forma ${
        t.indexOf('J') > -1 ? 'planejada, com prazos e estrutura' : 'flexível, adaptando-se ao contexto'
      }.`,
    )
  }
  if (r.ie) {
    const e = r.ie.vals
    const rel = mediaDasPresentes(e, ['Empatia', 'Habilidades sociais', 'Relacionamentos', 'Consciência social'])
    const autocontrole = mediaDasPresentes(e, [
      'Autocontrole',
      'Autorregulação',
      'Controle de impulsos',
      'Gestão de estresse',
    ])
    const motivacao = mediaDasPresentes(e, ['Motivação', 'Automotivação'])
    p.push(
      `Na relação com o time, ${
        rel >= 65
          ? 'lê bem o clima e constrói vínculos com facilidade'
          : 'é mais orientado à tarefa que ao vínculo, e ganha desenvolvendo escuta e empatia'
      }.`,
    )
    p.push(
      `Sob pressão, ${
        autocontrole >= 65
          ? 'mantém o equilíbrio e se recupera rápido de frustrações'
          : 'pode reagir no impulso, e se beneficia de treinar o autocontrole'
      }.`,
    )
    p.push(
      `É movido por ${
        motivacao >= 70
          ? 'metas e superação, com alta automotivação'
          : 'reconhecimento e propósito claro'
      }.`,
    )
  }
  let foco: string | null = null
  if (pr) {
    foco =
      {
        Executor: 'escuta e paciência com processos e pessoas',
        Comunicador: 'foco na execução e nos detalhes',
        Planejador: 'agilidade e firmeza para se posicionar em conflitos',
        Analista: 'agilidade para decidir e tolerância ao risco',
      }[pr.top] ?? null
  }

  // synth(): cabeçalho da síntese (quais lentes alimentam o texto).
  const sintese: string[] = []
  if (r.profile) sintese.push(`Profile ${r.profile.top}${ANIMAL[r.profile.top] ? ` ${ANIMAL[r.profile.top].e}` : ''}`)
  if (r.perfil) sintese.push(`${r.perfil.top}${ANIMAL[r.perfil.top] ? ` ${ANIMAL[r.perfil.top].e}` : ''}`)
  if (r.disc) sintese.push(r.disc.top)
  if (r.mbti) sintese.push(r.mbti.type)
  if (r.ie) sintese.push(`IE ${r.ie.overall}%`)

  return { frases: p, foco, sintese }
}

/* ─────────────────────────────── Utilitários ───────────────────────────── */

/** Resumo de perfil usado nos seletores de colaborador. */
export interface PerfilResumo {
  id: string
  nome: string | null
  setor: string | null
  papel: string | null
  gestor_id: string | null
}

/** '2026-07-24T…' ou '2026-07-24' → '24/07/2026' (sem passar por Date, evita fuso). */
export function formatarData(iso: string | null): string {
  if (!iso) return '—'
  const [y, m, d] = iso.slice(0, 10).split('-')
  return `${d}/${m}/${y}`
}

/* ───────────────────────────── Teste público ───────────────────────────── */

export function ehTesteId(valor: unknown): valor is TesteId {
  return typeof valor === 'string' && (TESTE_IDS as string[]).includes(valor)
}

export function linkPublicoDoTeste(teste: TesteId, origem: string = window.location.origin): string {
  return `${origem.replace(/\/$/, '')}/teste/${teste}`
}

export function chaveDeRespondido(teste: TesteId): string {
  return `teste-publico-respondido:${teste}`
}

export function jaRespondeuTestePublico(teste: TesteId): boolean {
  try {
    return localStorage.getItem(chaveDeRespondido(teste)) != null
  } catch {
    return false
  }
}

export function marcarTestePublicoRespondido(teste: TesteId): void {
  try {
    localStorage.setItem(chaveDeRespondido(teste), new Date().toISOString())
  } catch {
    return
  }
}

export function totalDeQuestoes(teste: TesteId): number {
  return TESTS[teste].q.length
}
