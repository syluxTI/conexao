import { ChevronDown } from 'lucide-react'
import type { ReactNode } from 'react'

interface BlockProps {
  /** Número exibido no quadrado azul do header (ex.: "1"). */
  number?: ReactNode
  /**
   * Cor do quadrado, quando o card carrega um desfecho — verde para metas
   * alcançadas, vermelho para as não alcançadas, como no protótipo. Ausente
   * mantém o azul padrão.
   */
  numberColor?: string
  title: string
  subtitle?: string
  /** Conteúdo extra no canto direito do header (ex.: <Tag>, <RestrictedBadge>). */
  headerRight?: ReactNode
  /**
   * SANFONA: o header vira o botão que abre e fecha o corpo.
   *
   * Opt-in, e nada muda para quem não passa — o card continua sendo uma seção
   * com corpo sempre visível, que é o que a maioria das telas quer.
   *
   * ⚠️ Com `recolhivel`, o `headerRight` NÃO pode ter controle interativo
   * dentro: o header inteiro é um `<button>`, e botão dentro de botão é HTML
   * inválido — o navegador desfaz o aninhamento e o clique de dentro se perde.
   * `<Tag>` e `<Pill>` são `<span>` e cabem; um `<Button>` não. Se o header
   * precisar de ação própria, o card não é sanfona.
   *
   * Controlado de fora de propósito: quem desenha a tela é que sabe quais cards
   * nascem abertos, e o estado precisa sobreviver a uma troca de aba ou de
   * filtro que remonte este componente.
   */
  recolhivel?: boolean
  /** Só com `recolhivel`: se o corpo está aberto. */
  aberto?: boolean
  /** Só com `recolhivel`: chamado no clique do header. */
  aoAlternar?: () => void
  children: ReactNode
  className?: string
}

/** Card padrão do portal (`.block`): header numerado + corpo com padding 22px. */
export function Block({
  number,
  numberColor,
  title,
  subtitle,
  headerRight,
  recolhivel = false,
  aberto = true,
  aoAlternar,
  children,
  className = '',
}: BlockProps) {
  const cabecalho = (
    <>
      {number != null && (
        <div className="bn" style={numberColor ? { background: numberColor } : undefined}>
          {number}
        </div>
      )}
      {/* A classe existe para o modo sanfona: é ela que cresce e empurra o
          `headerRight` e a seta para a direita, sem depender da posição de cada
          um no flex. Nos cards comuns ela não muda nada. */}
      <div className="bh-titulo">
        <h2>{title}</h2>
        {subtitle && <p>{subtitle}</p>}
      </div>
      {headerRight}
    </>
  )

  // Sem `recolhivel`, `aberto` não é olhado: o card é o de sempre, com o corpo
  // sempre no documento. Ler a flag aqui faria um `aberto={false}` esquecido
  // sumir com o conteúdo de um card que nunca foi sanfona.
  if (!recolhivel) {
    return (
      <section className={`block ${className}`.trim()}>
        <div className="bh">{cabecalho}</div>
        <div className="bb">{children}</div>
      </section>
    )
  }

  // `id` derivado do título: é o que `aria-controls` precisa apontar, e o
  // componente não recebe id nenhum de fora. Dois cards com o mesmo título na
  // mesma tela seriam um problema — e aí o título é que está errado.
  const corpoId = `bloco-${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`

  return (
    <section className={`block ${className}`.trim()}>
      <button
        type="button"
        className={`bh bh-sanfona${aberto ? ' aberta' : ''}`}
        aria-expanded={aberto}
        aria-controls={aberto ? corpoId : undefined}
        onClick={aoAlternar}
      >
        {cabecalho}
        <ChevronDown size={17} className={`bh-seta${aberto ? ' aberta' : ''}`} aria-hidden="true" />
      </button>
      {/*
        O corpo FECHADO não é renderizado, em vez de ficar escondido por CSS.

        Importa aqui: o corpo de um card deste portal costuma ter formulário,
        textarea e botão de gravar. Escondido com `display: none`, tudo isso
        continua no documento — tabulável por teclado em alguns casos, lido
        pelo leitor de tela e contado por `getByRole`. Fechado tem de ser
        fechado.
      */}
      {aberto && (
        <div className="bb" id={corpoId}>
          {children}
        </div>
      )}
    </section>
  )
}

/** Tag pílula azul do header de card (`.bh .tag`). */
export function Tag({ children }: { children: ReactNode }) {
  return <span className="tag">{children}</span>
}
