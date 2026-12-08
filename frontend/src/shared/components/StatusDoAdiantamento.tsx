import { Pill } from './Pill'
import { MenuDoStatus } from './MenuDoStatus'
import { STATUS_LABEL, STATUS_PILL } from '../lib/etapasDoAdiantamento'
import type { AcaoDeStatus, StatusAdiantamento } from '../lib/etapasDoAdiantamento'

/**
 * O RÓTULO DE CADA OPÇÃO DO MENU — "Aprovar" e "Reprovar", as palavras do
 * pedido de 28/10/2026.
 *
 * As duas `marcar_*` TAMBÉM SE CHAMAM ASSIM: são o Financeiro mexendo no fim
 * (a paga volta a reprovada, a reprovada volta a paga), e para quem clica é a
 * mesma decisão da etapa dele. O que muda é a rota (`PATCH /status` em vez de
 * `/aprovar` e `/recusar`), e isso quem decide é o código, não o menu. Um
 * "Marcar como pago" ao lado de um "Aprovar" seriam dois nomes para um gesto só.
 */
const ROTULO_DA_ACAO: Record<AcaoDeStatus, string> = {
  aprovar: 'Aprovar',
  recusar: 'Reprovar',
  marcar_paga: 'Aprovar',
  marcar_recusado: 'Reprovar',
  voltar_cfo: 'Aguardando CFO',
  voltar_pagar: 'Pagar',
}

/**
 * O destino de cada ação nomeada pelo destino — para rotular o menu do RH pelo
 * NOME DO ESTADO. "Aprovar"/"Reprovar" servem a quem decide uma etapa; quem
 * escolhe entre todos os estados de uma vez (`acoesDoRh`, 06/11/2026) precisa
 * ler para onde cada um leva.
 */
const ALVO_DA_ACAO: Partial<Record<AcaoDeStatus, StatusAdiantamento>> = {
  voltar_cfo: 'aguardando_cfo',
  voltar_pagar: 'aprovado_para_pagamento',
  marcar_paga: 'paga',
  marcar_recusado: 'recusado',
}

/**
 * O CHIP DE STATUS QUE DECIDE A ETAPA (26/10/2026) — pedido do dono do sistema.
 *
 * A coluna "Ação" saiu, e com ela os botões Aprovar/Recusar/Retroceder. A
 * decisão passou a morar no próprio status: quem decide a etapa clica no chip
 * da linha e recebe as opções DELE, e só elas. Quem calcula isso é o
 * `opcoesDeStatus` do módulo puro, espelhado nos dois services; lista vazia
 * devolve o chip solto, sem botão (ver `MenuDoStatus`).
 *
 * RECEBE O STATUS, E NÃO A LINHA (30/10/2026): a aba Rescisão ganhou o mesmo
 * fluxo e o mesmo chip, e a linha dela não é um `Adiantamento`. Tudo de que o
 * chip precisa é o status — o rótulo, a cor e o item "atual" do menu saem dele.
 * O nome ficou, porque o vocabulário é o do adiantamento e é dele que a
 * rescisão, o reembolso, a nota e a premiação passaram a falar.
 *
 * MORA NO SHARED desde 04/11/2026: a aba Premiações (módulo `destaques`) usa o
 * mesmo chip, e módulo irmão não importa de módulo irmão. No mesmo dia o
 * arranjo do menu (portal, teclado, "sem opção, sem botão") saiu daqui para o
 * `MenuDoStatus`, genérico: a tabela de compras fala outro vocabulário e
 * precisava do mesmo gesto. Este componente é só a tradução da máquina de
 * etapas para aquele menu.
 */
export function StatusDoAdiantamento({
  status,
  nome,
  opcoes,
  rotulos,
  rotulosDasAcoes,
  rotularPeloAlvo = false,
  disabled = false,
  aoEscolher,
  aoExcluir,
}: {
  status: StatusAdiantamento
  /** De quem é o pedido — entra no rótulo acessível do gatilho e do menu. */
  nome: string
  /** O que ESTA pessoa pode fazer com ESTA linha. Vazio = chip de leitura. */
  opcoes: AcaoDeStatus[]
  /**
   * NOMES PRÓPRIOS PARA ALGUM STATUS, por cima de `STATUS_LABEL` (04/11/2026).
   *
   * A premiação lê "Aguardando pagamento" onde o adiantamento lê "Pagar": o
   * pedido nomeou a etapa assim, e é a mesma máquina — só o rótulo muda. O
   * que não vier aqui continua com o nome de sempre.
   */
  rotulos?: Partial<Record<StatusAdiantamento, string>>
  /**
   * NOMES PRÓPRIOS PARA AS AÇÕES DO MENU, por cima de `ROTULO_DA_ACAO`
   * (05/11/2026).
   *
   * A nota fiscal não tem etapa sendo decidida — tem o estado em que vai
   * ficar —, e o menu dela diz "Pago" e "Reprovado" em vez de "Aprovar" e
   * "Reprovar" (`etapasDaNota`). O que não vier aqui continua com o verbo.
   */
  rotulosDasAcoes?: Partial<Record<AcaoDeStatus, string>>
  /**
   * ROTULA CADA OPÇÃO PELO NOME DO ESTADO de destino (com os `rotulos` da
   * tabela), em vez do verbo. É o menu do RH, que vê todos os destinos de uma
   * vez (`acoesDoRh`, 06/11/2026): "Aprovar" ao lado de "Pagar" e "Pago" não
   * diria para onde leva. `rotulosDasAcoes` continua ganhando, quando vier.
   */
  rotularPeloAlvo?: boolean
  disabled?: boolean
  aoEscolher: (acao: AcaoDeStatus) => void
  /**
   * EXCLUIR, abaixo de um traço (30/10/2026) — só a nota fiscal o pede.
   *
   * A exclusão da nota morava no menu da `CelulaDeStatus`, e quando a coluna
   * passou ao fluxo em etapas ela precisava de um lugar: é o mesmo gesto
   * ("resolver esta linha"), e a lixeira em coluna própria já saiu da tabela
   * por pedido. Com ele o menu abre MESMO sem opção de etapa — o RH e o CRO
   * excluem a nota sem decidir nada nela. O clique não exclui: pede a
   * confirmação, que é da tabela.
   */
  aoExcluir?: () => void
}) {
  const rotulo = rotulos?.[status] ?? STATUS_LABEL[status]
  return (
    <MenuDoStatus
      chip={<Pill variant={STATUS_PILL[status]}>{rotulo}</Pill>}
      rotulo={rotulo}
      nome={nome}
      opcoes={opcoes.map((acao) => {
        const alvo = rotularPeloAlvo ? ALVO_DA_ACAO[acao] : undefined
        const peloAlvo = alvo != null ? (rotulos?.[alvo] ?? STATUS_LABEL[alvo]) : undefined
        return {
          chave: acao,
          label: rotulosDasAcoes?.[acao] ?? peloAlvo ?? ROTULO_DA_ACAO[acao],
        }
      })}
      disabled={disabled}
      aoEscolher={(chave) => aoEscolher(chave as AcaoDeStatus)}
      aoExcluir={aoExcluir}
    />
  )
}
