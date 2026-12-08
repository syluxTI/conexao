import type { LucideIcon } from 'lucide-react'
import {
  BadgeCheck,
  CalendarDays,
  CalendarOff,
  Dices,
  Gift,
  HeartHandshake,
  History,
  Image,
  Mail,
  MapPin,
  Package,
  PartyPopper,
  Rocket,
  ScrollText,
  Sparkles,
  Target,
  TrendingUp,
  Trophy,
  Users,
} from 'lucide-react'
import ano1 from '../../assets/tempo-de-casa/ano1.jpg'
import ano2 from '../../assets/tempo-de-casa/ano2.jpg'
import ano3 from '../../assets/tempo-de-casa/ano3.jpg'
import ano4 from '../../assets/tempo-de-casa/ano4.jpg'
import ano5 from '../../assets/tempo-de-casa/ano5.jpg'

export interface Marco {
  ano: number
  nome: string
  entrega: string
}

export const MARCOS: Marco[] = [
  { ano: 1, nome: 'Iniciar', entrega: 'Camiseta, boné, meia e shorts' },
  { ano: 2, nome: 'Aprofundar', entrega: 'Moletom, meia e garrafa' },
  { ano: 3, nome: 'Conquistar', entrega: 'Jaqueta bomber e relógio' },
  { ano: 4, nome: 'Servir', entrega: 'Alfaiataria, pin, caneta e caderno' },
  { ano: 5, nome: 'Legar', entrega: 'Jaqueta de couro, calça e calçado' },
  { ano: 6, nome: 'Reconectar', entrega: 'Pirenópolis · 2 noites, 1 passeio' },
  { ano: 7, nome: 'Celebrar', entrega: 'Rio de Janeiro · 3 noites, city tour' },
  { ano: 8, nome: 'Renovar', entrega: 'Florianópolis · 4 noites frente-mar' },
  { ano: 9, nome: 'Encantar', entrega: 'Gramado · 5 noites premium' },
  { ano: 10, nome: 'Realizar', entrega: 'Prêmio dos Sonhos · Disney ou R$ 20.000' },
]

export const ANOS_DO_TOPO = 10

export const NIVEL_ZERO = 'Chegando'

export interface Pilar {
  icone: LucideIcon
  titulo: string
  texto: string
}

export const PILARES: Pilar[] = [
  {
    icone: TrendingUp,
    titulo: 'Retenção',
    texto:
      'Celebrar marcos reduz a rotatividade e o custo de reposição, que envolve recrutamento e treinamento.',
  },
  {
    icone: HeartHandshake,
    titulo: 'Pertencimento',
    texto:
      'O reconhecimento frequente reforça o vínculo emocional e a identidade com a empresa.',
  },
  {
    icone: Sparkles,
    titulo: 'Cultura e marca',
    texto:
      'Trajetórias celebradas publicamente inspiram os demais e projetam uma imagem positiva da BRL.',
  },
]

export const OBJETIVO_GERAL =
  'Reconhecer e celebrar o tempo de casa por meio de um programa estruturado, contínuo e com identidade própria, fortalecendo o vínculo, o pertencimento e o orgulho de fazer parte da BRL.'

export const OBJETIVOS: string[] = [
  'Reduzir o turnover, com atenção ao primeiro ano de casa',
  'Aumentar engajamento e pertencimento em toda a jornada',
  'Dar visibilidade pública às trajetórias dos colaboradores',
  'Criar um símbolo tangível de senioridade e legado',
  'Fortalecer a marca empregadora da BRL',
]

export interface Premiacao {
  numero: number
  icone: LucideIcon
  titulo: string
  texto: string
}

export const PREMIACOES: Premiacao[] = [
  {
    numero: 1,
    icone: CalendarOff,
    titulo: 'Day off',
    texto: 'Um dia de folga no mês do aniversário de casa.',
  },
  {
    numero: 2,
    icone: BadgeCheck,
    titulo: 'Botton exclusivo',
    texto: 'Pin BRL do ano alcançado, para o crachá ou uniforme.',
  },
  {
    numero: 3,
    icone: Mail,
    titulo: 'Carta personalizada',
    texto: 'Mensagem da liderança citando entregas reais.',
  },
  {
    numero: 4,
    icone: History,
    titulo: 'História da pessoa',
    texto: 'Linha do tempo da trajetória, com marcos e conquistas.',
  },
  {
    numero: 5,
    icone: Package,
    titulo: 'Prêmio colecionável',
    texto: 'A caixa com os itens da coleção do ano.',
  },
  {
    numero: 6,
    icone: Image,
    titulo: 'Card de destaque',
    texto: 'Card digital no perfil e no Mural do Sistema RH.',
  },
  {
    numero: 7,
    icone: Dices,
    titulo: 'Roleta de prêmios',
    texto: 'Giro na roleta com brindes e vantagens surpresa.',
  },
]

export const PRATICAS: Pilar[] = [
  {
    icone: Gift,
    titulo: 'Catálogo de escolha',
    texto: 'O colaborador escolhe a própria recompensa. Autonomia importa.',
  },
  {
    icone: PartyPopper,
    titulo: 'Celebração pública',
    texto: 'O marco vira momento social, reconhecimento entre pares.',
  },
  {
    icone: MapPin,
    titulo: 'Tempo e experiências',
    texto: 'Folgas, viagens e vivências, que envolvem também a família.',
  },
  {
    icone: ScrollText,
    titulo: 'Carta da liderança',
    texto: 'Mensagem individual citando entregas reais. Alto impacto.',
  },
  {
    icone: CalendarDays,
    titulo: 'Marcos intermediários',
    texto: 'Celebrar 6 meses e 1 ano, a fase de maior risco de saída.',
  },
  {
    icone: Users,
    titulo: 'Storytelling',
    texto: 'A linha do tempo da pessoa, conversa direta com o legado.',
  },
]

export const INTEGRACOES: Pilar[] = [
  {
    icone: BadgeCheck,
    titulo: 'Card e selo digital',
    texto:
      'Card no perfil do colaborador que evolui a cada ano completado, espelhando a jornada.',
  },
  {
    icone: Trophy,
    titulo: 'Mural do Legado',
    texto:
      'Tela que exibe quem celebra aniversário de casa no mês, conectada ao módulo de Destaques.',
  },
  {
    icone: CalendarOff,
    titulo: 'Dia BRL',
    texto: 'O day off registrado no mês do aniversário, integrado ao módulo de Folgas.',
  },
]

export interface FaseDaImplantacao {
  numero: number
  titulo: string
  texto: string
  quando: string
}

export const FASES: FaseDaImplantacao[] = [
  {
    numero: 1,
    titulo: 'Aprovação e curadoria',
    texto:
      'Aprovação do projeto, orçamento, curadoria das peças e escolha da operadora de viagens.',
    quando: 'Mês 1',
  },
  {
    numero: 2,
    titulo: 'Desenvolvimento',
    texto:
      'Produção das peças e do botton, contratação dos pacotes e integração ao Sistema RH.',
    quando: 'Mês 1',
  },
  {
    numero: 3,
    titulo: 'Lançamento',
    texto: 'Comunicação e lançamento interno do programa.',
    quando: 'Mês 2',
  },
  {
    numero: 4,
    titulo: 'Primeiras entregas',
    texto: 'Primeira rodada de entregas e ativação do Mural do Legado.',
    quando: 'Mês 2',
  },
]

export const INDICADORES: Pilar[] = [
  {
    icone: TrendingUp,
    titulo: 'Turnover',
    texto: 'Geral e no primeiro ano, comparando antes e depois do programa.',
  },
  {
    icone: Target,
    titulo: 'Retenção por marco',
    texto: 'Percentual de colaboradores que alcançam cada ano de casa.',
  },
  {
    icone: HeartHandshake,
    titulo: 'Engajamento',
    texto: 'Pertencimento medido na pesquisa de clima.',
  },
  {
    icone: Rocket,
    titulo: 'Adesão e satisfação',
    texto: 'Percepção sobre o programa, as premiações e as viagens.',
  },
]

export interface AnoDaColecao {
  ano: number
  nome: string
  itens: string
  faixa: string
  foto: string
}

export const COLECAO: AnoDaColecao[] = [
  {
    ano: 1,
    nome: 'Iniciar',
    itens: 'Camiseta, boné, meia e shorts',
    faixa: 'R$ 150 a 250',
    foto: ano1,
  },
  {
    ano: 2,
    nome: 'Aprofundar',
    itens: 'Moletom, meia e garrafa',
    faixa: 'R$ 250 a 400',
    foto: ano2,
  },
  {
    ano: 3,
    nome: 'Conquistar',
    itens: 'Jaqueta bomber e relógio',
    faixa: 'R$ 400 a 700',
    foto: ano3,
  },
  {
    ano: 4,
    nome: 'Servir',
    itens: 'Alfaiataria, pin, caneta e caderno',
    faixa: 'R$ 800 a 1.800',
    foto: ano4,
  },
  {
    ano: 5,
    nome: 'Legar',
    itens: 'Jaqueta de couro, calça e calçado',
    faixa: 'R$ 1.200 a 2.500',
    foto: ano5,
  },
]

export interface AnoDeVeterano {
  ano: number
  nome: string
  destino: string
  inclui: string
  ajuda: string
  dourado?: boolean
}

export const VETERANOS: AnoDeVeterano[] = [
  {
    ano: 6,
    nome: 'Reconectar',
    destino: 'Pirenópolis',
    inclui: '2 noites, 1 passeio',
    ajuda: 'Ajuda R$ 500',
  },
  {
    ano: 7,
    nome: 'Celebrar',
    destino: 'Rio de Janeiro',
    inclui: '3 noites, city tour',
    ajuda: 'Ajuda R$ 1.000',
  },
  {
    ano: 8,
    nome: 'Renovar',
    destino: 'Florianópolis',
    inclui: '4 noites frente-mar, passeio de barco',
    ajuda: 'Ajuda R$ 1.500',
  },
  {
    ano: 9,
    nome: 'Encantar',
    destino: 'Gramado',
    inclui: '5 noites premium, serra e vinícola',
    ajuda: 'Ajuda R$ 2.000',
  },
  {
    ano: 10,
    nome: 'Realizar',
    destino: 'Prêmio dos Sonhos',
    inclui: 'Disney com acompanhante ou R$ 20.000',
    ajuda: 'À escolha',
    dourado: true,
  },
]
