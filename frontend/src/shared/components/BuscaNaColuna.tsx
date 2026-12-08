import { ArrowDownUp, ArrowDownWideNarrow, ArrowUpNarrowWide, Search } from 'lucide-react'
import type { ReactNode } from 'react'

import { Select } from './Select'
import type { Direcao } from '../lib/ordenacaoDeTabela'
import { MESES_DO_PERIODO, diasDoMes } from '../lib/buscaNaColuna'
import type { OpcaoDeFiltro, PartesDeData } from '../lib/buscaNaColuna'

/**
 * A PÍLULA DE BUSCA que fica acima de uma tabela: escolha a coluna, digite.
 *
 * Substitui o acoplamento que havia antes, em que a coluna da busca era a que o
 * clique no cabeçalho tinha ordenado. "Ordenar por valor" e "procurar em valor"
 * são duas perguntas, e quem queria a segunda pagava a primeira: reordenava a
 * tabela debaixo dos olhos só para poder digitar. Pior, a busca só existia nas
 * duas tabelas que tinham cabeçalho clicável — estava presa a um mecanismo que
 * oito outras não usavam.
 *
 * ⚠️ O DROPDOWN VEM ANTES DO CAMPO, e não depois. Lido da esquerda para a
 *    direita, a pílula é uma frase: "procurar em [Colaborador] por [ana]". Na
 *    ordem inversa o campo pediria um texto antes de dizer onde ele vai ser
 *    procurado, e o placeholder — que nomeia a coluna — chegaria tarde.
 *
 * ⚠️ O PLACEHOLDER NOMEIA A COLUNA ESCOLHIDA ("Pesquisar por colaborador…"), e
 *    é a mesma informação do dropdown ao lado, de propósito: é ele que confirma,
 *    no lugar onde o olho está, que a troca de coluna pegou. Sem isso, trocar a
 *    coluna com o campo já preenchido não dá sinal nenhum na tela.
 *
 * SEM COR. A pílula não pinta a coluna escolhida, e é a diferença mais visível
 * em relação ao campo de busca que ela substituiu: aquele tingia o cabeçalho, a
 * coluna inteira e a própria borda do campo com um tom por coluna. A cor
 * codificava a escolha num segundo lugar; o dropdown já a diz por escrito.
 *
 * Genérica de propósito: o `label` de cada coluna tem que ser o MESMO texto do
 * `<th>` correspondente, e quem monta o catálogo é a tabela. Duas grafias para
 * a mesma coluna fariam quem procura duvidar se está no lugar certo.
 */
export interface ColunaDaBusca {
  chave: string
  label: string
}

/**
 * UM FILTRO DE DROPDOWN DA PÍLULA — o de data, o de área, o de status.
 *
 * Os três têm a mesma forma de propósito: desenhados diferentes, eles leriam
 * como três controles sem parentesco, e quem aprendeu um não saberia usar os
 * outros. O que varia entre eles é só o vocabulário, e vocabulário vem de fora.
 *
 * ⚠️ AS OPÇÕES VÊM DE QUEM MONTA A TABELA. Área e status variam por tabela e
 *    por papel de quem olha — a lista de áreas do pedido ("marketing,
 *    financeiro…") é exemplo, não catálogo. Setor cravado aqui dentro
 *    apareceria em tabela que não o tem, e faltaria no setor novo que o RH
 *    criar amanhã. Quem pré-monta isto é o `useBuscaNaColuna`.
 */
export interface FiltroEmPilula {
  /** O nome do filtro, para o `aria-label`. É o `label` do `<th>` da coluna. */
  label: string
  /** A opção em vigor; `''` = nenhuma, que é o estado de abertura. */
  valor: string
  aoTrocar: (valor: string) => void
  opcoes: readonly OpcaoDeFiltro[]
  /** A primeira linha da lista, que volta ao "qualquer" — ver `Select`. */
  todos: string
  /**
   * As duas pontas do período (29/10/2026). Só existe com "Período (de – até)"
   * escolhido no dropdown de data; `undefined` é a pílula sem os seis
   * dropdowns. Só o filtro de data o tem.
   */
  periodo?: PeriodoEmPilula
}

/**
 * O PERÍODO (DE – ATÉ) ABERTO: duas pontas, cada uma em dia, mês e ano.
 *
 * Três dropdowns por ponta, e não um `<input type="date">`: o pedido foi
 * explícito em querer os seletores, e eles saem do mesmo `Select` dos outros
 * filtros — mesma pastilha, mesmo hover, mesma lista flutuante.
 */
export interface PeriodoEmPilula {
  de: PartesDeData
  ate: PartesDeData
  aoTrocar: (ponta: 'de' | 'ate', parte: keyof PartesDeData, valor: string) => void
  /** Os anos oferecidos, do mais recente para o mais antigo — quem decide é o hook. */
  anos: readonly OpcaoDeFiltro[]
}

/**
 * A PASTILHA DE VALOR: um ícone que diz o sentido, e um clique inverte.
 *
 * ⚠️ ELA NÃO TEM ESTADO PRÓPRIO, e é a decisão mais importante deste arquivo.
 *    `sentido` e `aoAlternar` vêm da MESMA `ordem` do hook que o
 *    `CabecalhoOrdenavel` usa. Com um segundo estado aqui dentro, a tabela
 *    ordenaria por um e mostraria a seta do `aria-sort` do outro — e quem olha
 *    não teria como saber qual dos dois está valendo.
 *
 *    É também por isso que `sentido` pode ser `null`: ordenar por outra coluna
 *    (pelo cabeçalho) tira a ordem desta, e a pastilha volta a "sem ordem". Uma
 *    seta que continuasse apontando seria uma seta mentindo.
 */
export interface FiltroDeValorEmPilula {
  label: string
  /** `null` = a tabela não está ordenada por esta coluna. */
  sentido: Direcao | null
  aoAlternar: () => void
}

/** O sentido por extenso — o que o leitor de tela tem de ouvir. */
function sentidoPorExtenso(sentido: Direcao | null): string {
  if (sentido === 'asc') return 'crescente'
  if (sentido === 'desc') return 'decrescente'
  return 'sem ordem'
}

/**
 * Um dropdown de filtro, vestido de pastilha pelo `.busca-filtro`.
 *
 * `placeholder` do `Select` é o que devolve a lista ao "qualquer": sem ele não
 * haveria como DESLIGAR o filtro, e quem escolhesse uma área ficaria preso
 * nela até recarregar a tela.
 */
function DropdownDeFiltro({ filtro }: { filtro: FiltroEmPilula }) {
  return (
    <Select
      className="busca-filtro"
      value={filtro.valor}
      onChange={filtro.aoTrocar}
      placeholder={filtro.todos}
      aria-label={`Filtrar por ${filtro.label.toLowerCase()}`}
      opcoes={filtro.opcoes}
    />
  )
}

/**
 * A PASTILHA DE VALOR — o ícone diz o sentido, UM clique inverte.
 *
 * Nasceu com duplo clique (26/10/2026) e passou ao clique simples em
 * 30/10/2026, a pedido do dono do sistema: o duplo clique é gesto que ninguém
 * descobre sozinho numa pastilha, e quem clicava uma vez via a seta parada e
 * achava o controle quebrado.
 *
 * ⚠️ `<button>`, E NÃO UM `<div onClick>`. O botão entra na ordem de tabulação
 *    de graça, e o navegador converte Enter e Espaço em `click` sozinho — é
 *    por isso que NÃO há `onKeyDown` aqui: um handler de tecla somado ao
 *    `click` nativo alternaria duas vezes por tecla, e a pastilha voltaria ao
 *    sentido de origem como se não tivesse funcionado.
 *
 * ⚠️ E NÃO HÁ `onDoubleClick`, pela razão simétrica: o navegador manda os dois
 *    `click` antes do `dblclick`. Com os dois handlers, quem clicasse depressa
 *    alternaria três vezes e o sentido pararia no lugar errado. Um gesto, um
 *    handler.
 *
 * ⚠️ O SENTIDO ESTÁ NO `aria-label`, não só no ícone. Uma seta não tem texto
 *    alternativo: para quem usa leitor de tela, uma pastilha que troca de
 *    desenho não trocou de nada.
 */
function PastilhaDeValor({ filtro }: { filtro: FiltroDeValorEmPilula }) {
  const sentido = sentidoPorExtenso(filtro.sentido)
  const Icone =
    filtro.sentido === 'asc'
      ? ArrowUpNarrowWide
      : filtro.sentido === 'desc'
        ? ArrowDownWideNarrow
        : ArrowDownUp
  const nome = `Ordenar por ${filtro.label.toLowerCase()} — ${sentido}. Clique para alternar.`
  return (
    <button
      type="button"
      className={`busca-filtro-valor${filtro.sentido != null ? ' ativa' : ''}`}
      aria-label={nome}
      title={nome}
      onClick={filtro.aoAlternar}
    >
      <Icone size={15} aria-hidden="true" />
      <span>{filtro.label}</span>
    </button>
  )
}

/**
 * UMA PONTA DO PERÍODO: o rótulo ("de" ou "até") e os três dropdowns.
 *
 * ⚠️ O DIA OFERECE SÓ OS DIAS QUE O MÊS TEM. Com fevereiro escolhido o 30 e o
 *    31 saem da lista — e o hook já apagou o dia que ficou fora. Oferecer 31
 *    para fevereiro seria oferecer uma data que `dataDasPartes` recusa, e a
 *    ponta ficaria "preenchida" sem recortar nada.
 *
 * Os nomes acessíveis dizem a ponta ("Dia de início", "Ano de fim"): seis
 * dropdowns chamados só "Dia", "Mês" e "Ano" seriam três pares de gêmeos para
 * quem navega por leitor de tela.
 */
function PontaDoPeriodo({
  rotulo,
  nome,
  partes,
  anos,
  aoTrocar,
}: {
  rotulo: string
  /** "início" ou "fim" — o complemento dos nomes acessíveis. */
  nome: string
  partes: PartesDeData
  anos: readonly OpcaoDeFiltro[]
  aoTrocar: (parte: keyof PartesDeData, valor: string) => void
}) {
  const dias = Array.from({ length: diasDoMes(partes.mes, partes.ano) }, (_, i) => ({
    valor: String(i + 1),
    label: String(i + 1).padStart(2, '0'),
  }))
  return (
    <span className="busca-periodo-ponta">
      <span className="busca-periodo-rotulo">{rotulo}</span>
      <Select
        className="busca-filtro busca-periodo-dia"
        value={partes.dia}
        onChange={(v) => aoTrocar('dia', v)}
        placeholder="Dia"
        aria-label={`Dia de ${nome}`}
        opcoes={dias}
      />
      <Select
        className="busca-filtro busca-periodo-mes"
        value={partes.mes}
        onChange={(v) => aoTrocar('mes', v)}
        placeholder="Mês"
        aria-label={`Mês de ${nome}`}
        opcoes={MESES_DO_PERIODO}
      />
      <Select
        className="busca-filtro busca-periodo-ano"
        value={partes.ano}
        onChange={(v) => aoTrocar('ano', v)}
        placeholder="Ano"
        aria-label={`Ano de ${nome}`}
        opcoes={anos}
      />
    </span>
  )
}

/** As duas pontas, lado a lado, logo depois do dropdown de data. */
function PeriodoDeDatas({ periodo }: { periodo: PeriodoEmPilula }) {
  return (
    <div className="busca-periodo" role="group" aria-label="Período">
      <PontaDoPeriodo
        rotulo="de"
        nome="início"
        partes={periodo.de}
        anos={periodo.anos}
        aoTrocar={(parte, valor) => periodo.aoTrocar('de', parte, valor)}
      />
      <PontaDoPeriodo
        rotulo="até"
        nome="fim"
        partes={periodo.ate}
        anos={periodo.anos}
        aoTrocar={(parte, valor) => periodo.aoTrocar('ate', parte, valor)}
      />
    </div>
  )
}

interface BuscaNaColunaProps {
  colunas: readonly ColunaDaBusca[]
  /** A chave em vigor. Quem a guarda é a tabela — ver `useBuscaNaColuna`. */
  coluna: string
  aoTrocarColuna: (chave: string) => void
  busca: string
  aoBuscar: (texto: string) => void
  /*
   * OS QUATRO FILTROS SÃO OPT-IN, UM A UM. Ausente é ausente: a pílula fica
   * com o dropdown de coluna e o campo, exatamente como antes de eles
   * existirem. Não é economia de pixel — a maioria das doze tabelas que usam
   * esta pílula não tem área nem status, e um dropdown de status vazio é uma
   * pergunta que a tabela não sabe responder. `filtros-na-pilula-de-busca` e
   * `busca-nas-tabelas` prendem essa fronteira dos dois lados.
   */
  filtroDeData?: FiltroEmPilula
  filtroDeArea?: FiltroEmPilula
  filtroDeStatus?: FiltroEmPilula
  filtroDeValor?: FiltroDeValorEmPilula
  /**
   * SEM O DROPDOWN: a pílula procura só na coluna em vigor, que é a primeira do
   * catálogo (ver `useBuscaNaColuna`) — na prática a que identifica a linha.
   *
   * Existe para a fila de adiantamentos da gestão, onde o catálogo tem seis
   * colunas mas a pergunta é uma só ("cadê o pedido do Matheus"): oferecer
   * procurar texto em Solicitado em, Valor ou Status é oferecer a pergunta que
   * ninguém faz ali. A aba Rescisão a usa pela mesma razão (30/10/2026): ali se
   * procura pelo nome do prestador. O catálogo continua inteiro — é ele que o
   * `CabecalhoOrdenavel` usa, e ordenar por valor segue valendo.
   *
   * ⚠️ NÃO É O PADRÃO. Nas outras oito tabelas o dropdown é o que substituiu o
   *    acoplamento com o cabeçalho (ver o cabeçalho deste arquivo); ligar isto
   *    sem necessidade devolve a busca a uma coluna só e tira da tela o único
   *    lugar que diz que existem outras.
   */
  colunaFixa?: boolean
  /**
   * O que mais entra na pílula, à direita — hoje só o seletor de mês do
   * histórico. Fica como `children` porque é filtro DAQUELA tabela: embutir um
   * `mes?` aqui poria na pílula de todas as dez uma prop que nove ignoram.
   */
  children?: ReactNode
}

export function BuscaNaColuna({
  colunas,
  coluna,
  aoTrocarColuna,
  busca,
  aoBuscar,
  colunaFixa = false,
  filtroDeData,
  filtroDeArea,
  filtroDeStatus,
  filtroDeValor,
  children,
}: BuscaNaColunaProps) {
  /* Coluna desconhecida cai na primeira: a tabela pode perder colunas quando o
     papel de quem olha muda, e um rótulo vazio no dropdown não diria onde a
     busca está procurando. Ver a mesma regra em `filtrarNaColuna`. */
  const escolhida = colunas.find((c) => c.chave === coluna) ?? colunas[0]
  const rotulo = (escolhida?.label ?? '').toLowerCase()

  return (
    /*
     * UM GRUPO, E NÃO UM FRAGMENTO com o rótulo solto antes da pílula.
     *
     * Solto, ele é irmão da tabela: herda o espaçamento de qualquer coisa que
     * esteja em volta, e num `<div style={{display:'flex'}}>` — que é o que
     * envolve a pílula na folha de Pagamentos — entraria na MESMA linha da
     * pílula em vez de ficar acima dela. O grupo é quem garante que "acima"
     * seja acima nas dez tabelas, e não só nas que têm um pai empilhado.
     *
     * `<label>` seria o certo se o rótulo mandasse num campo só. Ele nomeia os
     * DOIS (escolher a coluna e digitar nela), e um `htmlFor` apontando para um
     * deles faria o leitor de tela anunciar "Pesquisar em" no dropdown e nada
     * no campo. Cada controle já tem o seu `aria-label`; este texto é a legenda
     * do conjunto, e `<span>` é o que ele é.
     */
    <div className="busca-grupo">
      {/*
       * A LEGENDA COMPLETA A FRASE, e por isso muda com `colunaFixa`: sem o
       * dropdown, "Pesquisar em" ficaria pedindo um complemento que não vem
       * mais — quem lê procuraria na tela o controle que diz a coluna. Com a
       * coluna no texto, a legenda volta a ser uma frase inteira, e é ela que
       * assume o papel que o dropdown tinha de dizer onde a busca procura.
       */}
      <span className="busca-pilula-label">
        {colunaFixa ? `Pesquisar em ${escolhida?.label ?? ''}` : 'Pesquisar em'}
      </span>
      <div className="busca-pilula">
        {!colunaFixa && (
          <Select
            className="busca-pilula-coluna"
            value={escolhida?.chave ?? ''}
            onChange={aoTrocarColuna}
            aria-label="Coluna onde pesquisar"
            opcoes={colunas.map((c) => ({ valor: c.chave, label: c.label }))}
          />
        )}
        <div className="busca-pilula-campo">
          <Search size={15} />
          <input
            type="search"
            value={busca}
            onChange={(e) => aoBuscar(e.target.value)}
            placeholder={`Pesquisar por ${rotulo}…`}
            aria-label={`Pesquisar por ${rotulo}`}
          />
        </div>
        {/*
         * OS FILTROS VÊM DEPOIS DO CAMPO E ANTES DO `children`.
         *
         * A pílula continua sendo uma frase lida da esquerda para a direita:
         * "procurar em [Colaborador] por [ana], recortando por [data] [área]
         * [valor] [status]". Pôr um recorte ANTES do campo quebraria a frase na
         * metade — o recorte só faz sentido depois de dito onde se procura.
         *
         * A sequência interna é a do pedido (data, área, valor, status) e não a
         * alfabética: data e área restringem O CONJUNTO, valor só reordena, e
         * status é a pergunta que mais muda de tabela para tabela.
         *
         * O `children` fica no fim porque é onde ele sempre esteve: o seletor
         * de mês do histórico é filtro DAQUELA tabela, e promovê-lo para o meio
         * dos genéricos faria ele parecer um deles.
         */}
        {filtroDeData != null && <DropdownDeFiltro filtro={filtroDeData} />}
        {/* As pontas do período vêm COLADAS ao dropdown de data, antes dos
            outros filtros: são a continuação da escolha "Período", e longe
            dele ninguém saberia a que pergunta os seis dropdowns respondem. */}
        {filtroDeData?.periodo != null && <PeriodoDeDatas periodo={filtroDeData.periodo} />}
        {filtroDeArea != null && <DropdownDeFiltro filtro={filtroDeArea} />}
        {filtroDeValor != null && <PastilhaDeValor filtro={filtroDeValor} />}
        {filtroDeStatus != null && <DropdownDeFiltro filtro={filtroDeStatus} />}
        {children}
      </div>
    </div>
  )
}
