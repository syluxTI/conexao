import { useCallback, useMemo, useState } from 'react'

import {
  OPCAO_DE_PERIODO,
  PARTES_VAZIAS,
  PERIODO,
  RECORTES_DE_DATA,
  dataDasPartes,
  diasDoMes,
  ehMesDoRecorte,
  filtrarNaColuna,
  filtrarPorOpcao,
  filtrarPorPeriodo,
  filtrarPorRecorteDeData,
} from '../lib/buscaNaColuna'
import type {
  ColunaBuscavel,
  MesDoRecorte,
  OpcaoDeFiltro,
  PartesDeData,
  PeriodoDoRecorte,
  RecorteDeData,
} from '../lib/buscaNaColuna'
import { proximaOrdem } from '../lib/ordenacaoDeTabela'
import type { OrdemDe } from '../lib/ordenacaoDeTabela'
import { ordenarPorCatalogo } from '../lib/ordenarPorCatalogo'

/**
 * O ESTADO DE UMA TABELA FILTRÁVEL E ORDENÁVEL: que coluna, que texto, que ordem.
 *
 * Existe porque são 53 tabelas, e as 53 precisam das mesmas três peças de
 * estado mais as mesmas duas chamadas. Repetido, o conjunto divergiria no
 * primeiro ajuste — uma tabela ganharia o reset da busca ao trocar de coluna,
 * outra não, e quem usa as duas levaria a diferença como defeito.
 *
 * UM CATÁLOGO, DOIS USOS: a mesma lista de colunas alimenta a pílula de busca e
 * o cabeçalho ordenável. É isso que impede o cabeçalho de oferecer ordenar por
 * uma coluna que a busca não conhece, e vice-versa.
 *
 * ⚠️ TROCAR DE COLUNA NÃO LIMPA A BUSCA, e isso é escolha. "ana" em Colaborador
 *    e depois a mesma "ana" em Solicitante é justamente a pergunta seguinte de
 *    quem está procurando — limpar obrigaria a redigitar para refazê-la. O
 *    preço é que a troca pode esvaziar a tabela, e é por isso que a mensagem de
 *    "nada encontrado" de cada tabela nomeia a coluna onde procurou.
 *
 * ⚠️ A ORDEM COMEÇA NULA, e a tabela abre na ordem do servidor — quase sempre o
 *    mais recente primeiro. Em fila de trabalho é a resposta certa, e ordenar
 *    na abertura trocaria a pergunta de 45 telas sem ninguém pedir.
 *
 * ⚠️ A COLUNA PADRÃO DA BUSCA É A PRIMEIRA DO CATÁLOGO, que é a primeira da
 *    tabela. É a coluna que identifica a linha (Colaborador, Prestador,
 *    Beneficiário, Solicitante) em quase todas, e é por nome que se procura
 *    primeiro.
 */

/** O que um dropdown de filtro precisa saber: a coluna e o vocabulário dela. */
interface FiltroDeOpcoes {
  /** A chave, NO CATÁLOGO, da coluna onde o filtro procura. */
  coluna: string
  /**
   * As opções oferecidas. Vêm de quem monta a tabela porque área e status
   * variam por tabela e por papel de quem olha — a lista de áreas do pedido
   * ("marketing, financeiro…") é exemplo, não catálogo.
   */
  opcoes: readonly OpcaoDeFiltro[]
  /** O nome do filtro. Omitido, é o `label` daquela coluna no catálogo. */
  label?: string
  /** A linha que desliga o filtro. Omitida, é `Qualquer <label>`. */
  todos?: string
}

/**
 * OS QUATRO FILTROS DA PÍLULA, TODOS OPT-IN.
 *
 * ⚠️ AUSENTE É AUSENTE. Omitir `area` não é "área vazia": é a pílula sem o
 *    dropdown de área, igual à de antes de ele existir. A maioria das doze
 *    tabelas que usam este hook não tem área nem status, e nenhuma pediu
 *    recorte de data — ligar os quatro em todas poria nove tabelas a oferecer
 *    perguntas que elas não sabem responder.
 *
 * ⚠️ QUEM APLICA O RECORTE É O `aplicar()`, junto com a busca e a ordem. Devolver
 *    ao chamador a obrigação de filtrar poria o mesmo `filter` em dez tabelas, e
 *    elas divergiriam no primeiro ajuste — foi exatamente por isso que este hook
 *    existe.
 */
export interface FiltrosDaBusca {
  /**
   * O recorte por dia, semana e mês. Só a COLUNA vem de fora: os três recortes
   * são do calendário, iguais em qualquer tabela (ver `RECORTES_DE_DATA`).
   *
   * `meses` são os meses POR EXTENSO que entram DEPOIS dos três, cada um
   * recortando aquele mês civil inteiro ("Setembro de 2026"). Vêm de fora
   * como a área e o status, porque saem das linhas — `mesesDasLinhas` os
   * monta a partir do mesmo catálogo. Omitido, o dropdown fica com os três
   * recortes de antes.
   */
  data?: { coluna: string; label?: string; todos?: string; meses?: readonly OpcaoDeFiltro[] }
  area?: FiltroDeOpcoes
  status?: FiltroDeOpcoes
  /**
   * A pastilha que inverte a ordem do valor.
   *
   * ⚠️ SÓ A COLUNA, e nenhum estado: a pastilha dirige a MESMA `ordem` que o
   *    `CabecalhoOrdenavel` usa, pelo mesmo `proximaOrdem`. Um segundo estado
   *    de ordenação faria a tabela ordenar por um e mostrar a seta do outro.
   */
  valor?: { coluna: string; label?: string }
  /**
   * O RELÓGIO, injetável.
   *
   * ⚠️ Existe para os testes, e não é luxo: "hoje / últimos 7 dias / este mês"
   *    medidos contra `new Date()` real dão teste que passa hoje e falha dia
   *    1º, no CI, sem ninguém ter mexido em nada. Em produção ninguém passa
   *    nada e o default é o relógio de verdade.
   */
  agora?: () => Date
}

export function useBuscaNaColuna<L>(
  colunas: readonly ColunaBuscavel<L>[],
  filtros: FiltrosDaBusca = {},
) {
  const [coluna, setColuna] = useState<string>(() => colunas[0]?.chave ?? '')
  const [busca, setBusca] = useState('')
  const [ordem, setOrdem] = useState<OrdemDe<string> | null>(null)
  /*
   * TRÊS ESTADOS NOVOS, E SÓ TRÊS. O filtro de valor não tem estado próprio —
   * ele mexe no `ordem` que já estava aqui. Cada um abre VAZIO, que é "não
   * filtra": a tabela tem de abrir mostrando tudo, como sempre abriu.
   */
  const [recorteDeData, setRecorteDeData] = useState<
    RecorteDeData | MesDoRecorte | PeriodoDoRecorte | ''
  >('')
  /*
   * AS DUAS PONTAS DO PERÍODO (29/10/2026), cada uma em três partes — dia, mês
   * e ano — porque é assim que os seis dropdowns as guardam. Só valem alguma
   * coisa com `recorteDeData === PERIODO`; fora dele ficam vazias (ver
   * `trocarRecorteDeData`), para o período reaberto não herdar datas velhas.
   */
  const [periodoDe, setPeriodoDe] = useState<PartesDeData>(PARTES_VAZIAS)
  const [periodoAte, setPeriodoAte] = useState<PartesDeData>(PARTES_VAZIAS)
  const [area, setArea] = useState('')
  const [status, setStatus] = useState('')

  /* O relógio, lido a cada `aplicar()` e não guardado em estado: a tabela pode
     ficar aberta a noite inteira, e um "hoje" congelado na montagem passaria a
     apontar para ontem depois da meia-noite. */
  const relogio = filtros.agora ?? (() => new Date())

  /*
   * A coluna EM VIGOR não é cegamente a do estado: a tabela pode perder colunas
   * quando o papel de quem olha muda (a Motivo da gestão só existe para quem
   * decide), e uma chave que sobrou de antes filtraria por um texto que não
   * está mais na tela. Cair na primeira é o que a pílula também faz ao desenhar.
   */
  const emVigor = useMemo(
    () => (colunas.some((c) => c.chave === coluna) ? coluna : (colunas[0]?.chave ?? '')),
    [colunas, coluna],
  )

  /**
   * O clique no cabeçalho. A ordem é UMA na tabela inteira: clicar noutra
   * coluna substitui a anterior, não a acrescenta — ordem composta ("por setor
   * e, dentro dele, por valor") ficaria invisível no cabeçalho, e dois cliques
   * depois ninguém sabe mais por que a lista está naquela sequência.
   */
  const ordenarPor = useCallback(
    (c: string) => setOrdem((atual) => proximaOrdem(atual, c)),
    [],
  )

  /*
   * `aplicar` NÃO é memoizado, e é de propósito: ele recebe as linhas, que cada
   * tabela deriva do próprio estado. Memoizar aqui exigiria a lista como
   * dependência e devolveria um `useMemo` dentro de outro, sem economizar nada
   * — o trabalho real é o `filter` mais o `sort`, que rodam igual nos dois
   * arranjos. Quem precisa de memo (a folha, o histórico) envolve a chamada.
   *
   * A ORDEM DAS DUAS ETAPAS é filtrar e depois ordenar, e não o contrário: a
   * busca encolhe a lista, então ordenar antes seria ordenar linhas que vão
   * sair. É só custo, não muda o resultado — o `sort` é estável e a ordem
   * relativa do que sobra é a mesma.
   *
   * GENÉRICO EM `T extends L` porque os catálogos declaram FORMAS estruturais
   * (só os campos que a busca lê) e as tabelas trabalham com os tipos
   * completos. Sem isto, aplicar a `Adiantamento[]` devolveria a forma estreita
   * e a célula seguinte perderia o `id`.
   */
  function aplicar<T extends L>(linhas: readonly T[]): T[] {
    /*
     * OS RECORTES VÊM ANTES DA BUSCA POR TEXTO, e isso não muda o resultado —
     * muda o custo. Eles são comparações de string curta (um ISO, um nome de
     * área); a busca canoniza o texto da célula (NFD, acento, espaço) a cada
     * linha. Encolher a lista antes é deixar a etapa cara com menos linhas.
     *
     * Cada etapa só roda se a tabela DECLAROU aquele filtro. Rodar as três
     * sempre funcionaria igual (estado vazio não filtra), mas custaria três
     * cópias do array por render em dez tabelas que não usam filtro nenhum.
     */
    let restam: readonly T[] = linhas
    if (filtros.data != null) {
      /* O período tem regra própria: duas pontas que podem estar abertas, em
         vez de um intervalo pronto do calendário. Os outros quatro recortes
         seguem por `intervaloDoRecorte`, como antes. */
      restam =
        recorteDeData === PERIODO
          ? filtrarPorPeriodo<T>(
              restam,
              colunas,
              filtros.data.coluna,
              dataDasPartes(periodoDe),
              dataDasPartes(periodoAte),
            )
          : filtrarPorRecorteDeData<T>(
              restam,
              colunas,
              filtros.data.coluna,
              recorteDeData,
              relogio(),
            )
    }
    if (filtros.area != null) {
      restam = filtrarPorOpcao<T>(restam, colunas, filtros.area.coluna, area)
    }
    if (filtros.status != null) {
      restam = filtrarPorOpcao<T>(restam, colunas, filtros.status.coluna, status)
    }
    const achadas = filtrarNaColuna<T>(restam, colunas, emVigor, busca)
    return ordenarPorCatalogo(achadas, colunas, ordem)
  }

  /** O rótulo da coluna em vigor, para a frase de "nada encontrado". */
  const rotuloDaColuna = (colunas.find((c) => c.chave === emVigor)?.label ?? '').toLowerCase()

  /**
   * O nome de um filtro: o que a tabela deu, ou o `label` da coluna no catálogo.
   *
   * O default vindo do catálogo é o que mantém a promessa de `ColunaBuscavel`:
   * o rótulo é o MESMO texto do `<th>`. Uma tabela cuja coluna se chama
   * "Setor" ganha "Filtrar por setor" sem escrever nada — e não "Filtrar por
   * área", que seria uma segunda grafia para a mesma coluna.
   */
  function nomeDoFiltro(chave: string, dado: string | undefined): string {
    return dado ?? colunas.find((c) => c.chave === chave)?.label ?? ''
  }

  /** `Qualquer área`, `Qualquer status`, `Qualquer data` — a linha que desliga. */
  function linhaDeTodos(nome: string, dado: string | undefined): string {
    return dado ?? `Qualquer ${nome.toLowerCase()}`
  }

  /**
   * A troca do dropdown de data. O dropdown devolve `string`, e o estado é uma
   * união de recortes, mês, período e vazio. A GUARDA, e não um `as`: qualquer
   * coisa fora da lista (a linha de "qualquer data", inclusive) desliga o
   * filtro em vez de virar um recorte que `intervaloDoRecorte` não conhece.
   *
   * Sair do período APAGA as pontas: voltar a ele depois começa do zero, em
   * vez de recortar na hora por uma data que a pessoa já não vê.
   */
  function trocarRecorteDeData(v: string) {
    const novo = RECORTES_DE_DATA.some((r) => r.valor === v)
      ? (v as RecorteDeData)
      : v === PERIODO
        ? PERIODO
        : ehMesDoRecorte(v)
          ? v
          : ''
    setRecorteDeData(novo)
    if (novo !== PERIODO) {
      setPeriodoDe(PARTES_VAZIAS)
      setPeriodoAte(PARTES_VAZIAS)
    }
  }

  /**
   * Uma parte de uma ponta. O dia que o mês novo não tem sai junto: 31 com
   * fevereiro escolhido depois viraria `null` em `dataDasPartes` e a ponta
   * ficaria "preenchida" sem recortar, sem nada na tela dizendo por quê.
   */
  function trocarParteDoPeriodo(ponta: 'de' | 'ate', parte: keyof PartesDeData, valor: string) {
    const trocar = ponta === 'de' ? setPeriodoDe : setPeriodoAte
    trocar((atual) => {
      const proxima = { ...atual, [parte]: valor }
      if (proxima.dia !== '' && Number(proxima.dia) > diasDoMes(proxima.mes, proxima.ano)) {
        proxima.dia = ''
      }
      return proxima
    })
  }

  /**
   * Os anos que o dropdown de ano oferece, do mais recente para o mais antigo.
   *
   * Do ano que vem (há dinheiro AGENDADO nestas tabelas) até cinco atrás, e
   * esticado para cobrir qualquer mês que a tabela declarou em `meses` — eles
   * saem das linhas, e um ano que está nas linhas tem de estar aqui.
   */
  function anosDoPeriodo(): OpcaoDeFiltro[] {
    const atual = relogio().getFullYear()
    const dosMeses = (filtros.data?.meses ?? [])
      .map((m) => Number(m.valor.slice(0, 4)))
      .filter((a) => Number.isInteger(a))
    const maior = Math.max(atual + 1, ...dosMeses)
    const menor = Math.min(atual - 5, ...dosMeses)
    const anos: OpcaoDeFiltro[] = []
    for (let a = maior; a >= menor; a -= 1) anos.push({ valor: String(a), label: String(a) })
    return anos
  }

  const nomeDaData = nomeDoFiltro(filtros.data?.coluna ?? '', filtros.data?.label)
  const nomeDaArea = nomeDoFiltro(filtros.area?.coluna ?? '', filtros.area?.label)
  const nomeDoStatus = nomeDoFiltro(filtros.status?.coluna ?? '', filtros.status?.label)
  const colunaDoValor = filtros.valor?.coluna ?? ''

  return {
    coluna: emVigor,
    setColuna,
    busca,
    setBusca,
    aplicar,
    rotuloDaColuna,
    /** `true` quando há texto digitado — o que separa "lista vazia" de "nada encontrado". */
    buscando: busca.trim() !== '',
    /**
     * `true` quando QUALQUER recorte está ligado, com ou sem texto digitado.
     *
     * `buscando` não serve para a mensagem de vazio quando há filtros: um
     * dropdown de status ligado esvazia a tabela sem uma letra no campo, e a
     * frase "a tabela está vazia" mandaria a pessoa procurar o dado no banco.
     * A ORDEM NÃO CONTA — ordenar não esconde linha nenhuma.
     */
    filtrando:
      busca.trim() !== '' || recorteDeData !== '' || area !== '' || status !== '',
    recorteDeData,
    setRecorteDeData,
    area,
    setArea,
    status,
    setStatus,
    /** Desliga os três recortes e apaga a busca — o "limpar" da tela vazia. */
    limparFiltros: () => {
      setRecorteDeData('')
      setPeriodoDe(PARTES_VAZIAS)
      setPeriodoAte(PARTES_VAZIAS)
      setArea('')
      setStatus('')
      setBusca('')
    },
    /**
     * O que a `BuscaNaColuna` precisa, sem repetir as props em cada tabela.
     *
     * ⚠️ FILTRO NÃO DECLARADO SAI `undefined`, e a pílula não desenha nada —
     *    é o que faz as dez tabelas que não pediram filtro continuarem com a
     *    pílula de antes, sem um pixel de diferença.
     */
    props: {
      colunas,
      coluna: emVigor,
      aoTrocarColuna: setColuna,
      busca,
      aoBuscar: setBusca,
      filtroDeData:
        filtros.data == null
          ? undefined
          : {
              label: nomeDaData,
              valor: recorteDeData,
              aoTrocar: trocarRecorteDeData,
              /* Os três do calendário primeiro, do mais estreito para o mais
                 largo; depois o período, que é a pergunta livre; os meses por
                 extenso continuam a lista para trás no tempo. */
              opcoes: [...RECORTES_DE_DATA, OPCAO_DE_PERIODO, ...(filtros.data.meses ?? [])],
              todos: linhaDeTodos(nomeDaData, filtros.data.todos),
              /*
               * ⚠️ SÓ COM O PERÍODO ESCOLHIDO. `undefined` é a pílula de antes,
               *    sem os seis dropdowns — e é o que onze tabelas veem até
               *    alguém pedir "Período" no dropdown de data.
               */
              periodo:
                recorteDeData === PERIODO
                  ? {
                      de: periodoDe,
                      ate: periodoAte,
                      aoTrocar: trocarParteDoPeriodo,
                      anos: anosDoPeriodo(),
                    }
                  : undefined,
            },
      filtroDeArea:
        filtros.area == null
          ? undefined
          : {
              label: nomeDaArea,
              valor: area,
              aoTrocar: setArea,
              opcoes: filtros.area.opcoes,
              todos: linhaDeTodos(nomeDaArea, filtros.area.todos),
            },
      filtroDeStatus:
        filtros.status == null
          ? undefined
          : {
              label: nomeDoStatus,
              valor: status,
              aoTrocar: setStatus,
              opcoes: filtros.status.opcoes,
              todos: linhaDeTodos(nomeDoStatus, filtros.status.todos),
            },
      /*
       * ⚠️ SEM ESTADO PRÓPRIO. `sentido` é lido do `ordem` deste hook e
       *    `aoAlternar` chama o MESMO `ordenarPor` do cabeçalho: a pastilha e o
       *    clique no `<th>` são dois gatilhos de uma coisa só. Com um segundo
       *    estado, a tabela ordenaria por um e mostraria a seta do `aria-sort`
       *    do outro, e ninguém descobriria qual dos dois está valendo.
       *
       *    `null` quando a ordem é de OUTRA coluna — a ordem é uma só na tabela
       *    inteira, e uma seta que continuasse apontando seria uma seta mentindo.
       */
      filtroDeValor:
        filtros.valor == null
          ? undefined
          : {
              label: nomeDoFiltro(colunaDoValor, filtros.valor.label),
              sentido:
                ordem != null && ordem.coluna === colunaDoValor ? ordem.direcao : null,
              aoAlternar: () => ordenarPor(colunaDoValor),
            },
    },
    /** O que a `CabecalhoOrdenavel` precisa — o mesmo catálogo, a mesma ordem. */
    cabecalho: { colunas, ordem, aoOrdenar: ordenarPor },
  }
}
