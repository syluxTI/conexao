import { describe, expect, it } from 'vitest'
import { pagamentosParaComprovar } from '../comprovantesDePagamento'
import type { Premiacao } from '../../../shared/lib/premiacoes'

/**
 * O QUE ENTRA NA ABA "COMPROVANTES DE PAGAMENTO".
 *
 * A regra do pedido é por REFERÊNCIA a outra tela: "somente os pagamentos
 * gerais que constam na tabela 'Aguardando pagamento' da aba Aprovações que
 * forem validados como aprovar". Ou seja, a lista daqui é a MESMA da mesa do
 * CFO, com um filtro a mais — o veredicto.
 *
 * Os dois recortes da mesa valem inteiros, e é isso que estes testes travam:
 *
 *   · a NOTA FISCAL não passa pela mesa (nunca foi decisão do CFO, e a aba
 *     Aprovações a exclui na origem). Se ela entrasse aqui, o Financeiro
 *     anexaria comprovante de pagamento a uma cobrança que o fluxo dela já
 *     registra na própria aba;
 *   · o que PAROU ANTES da mesa (compra recusada na triagem, diária de evento
 *     reprovada pelo CRO) não foi aprovado por ninguém — `chegouAMesa` é quem
 *     sabe disso, e a dupla checagem existe porque uma compra reprovada na
 *     triagem e uma aprovada na mesa se distinguem só por `aceita_em`.
 *
 * E O VEREDICTO É 'aprovada', SÓ ELE — a aba é uma FILA DE TRABALHO, não um
 * arquivo. Depois de aprovada a linha ainda anda para 'recebida' (a entrega) e
 * 'paga' (a baixa), e nesses dois o trabalho acabou: a linha sai da fila, como
 * sai da fila do CFO quando ele assina. Quem precisa conferir o comprovante de
 * um pagamento já baixado olha a coluna "Comprovante" do Histórico de decisões,
 * na aba Aprovações — ali está TUDO o que foi decidido, com "Anexado" ou "Sem
 * comprovante" em cada linha.
 *
 * O SERVIDOR É MAIS LARGO QUE ESTA LISTA, de propósito: `exigirPagamentoAprovado`
 * aceita os três estados. Fechar a porta lá faria uma mudança de status virar
 * perda de capacidade — quem marcasse 'paga' antes de anexar o recibo não teria
 * mais como anexá-lo por rota nenhuma, e o recibo existe de todo jeito.
 */

/** Uma premiação aprovada, o caso simples. Cada teste muda só o que importa. */
function solicitacao(campos: Partial<Premiacao>): Premiacao {
  return {
    id: 's1',
    tipo: 'premiacao',
    solicitante_id: 'u2',
    beneficiario_id: 'u1',
    equipe: null,
    setor: 'Comercial',
    valor: 250,
    motivo: 'pix_250',
    motivo_outro: null,
    observacao: null,
    status: 'aprovada',
    prazo_em: new Date().toISOString(),
    decidido_por: 'ucfo',
    decidido_em: new Date().toISOString(),
    justificativa_decisao: null,
    recebida_por: null,
    recebida_em: null,
    created_at: new Date().toISOString(),
    data_ocorrencia: null,
    vencimento_dias: null,
    vencimento_em: null,
    categoria: null,
    contexto: null,
    comprovante_path: null,
    comprovante_nome: null,
    competencia_folha: '2026-10',
    excluida_em: null,
    excluida_por: null,
    ...campos,
  }
}

function ids(lista: Premiacao[]): string[] {
  return lista.map((s) => s.id)
}

describe('o que a aba Comprovantes de pagamento lista', () => {
  it('lista o que a mesa aprovou', () => {
    const aprovada = solicitacao({ id: 'aprovada' })
    expect(ids(pagamentosParaComprovar([aprovada]))).toEqual(['aprovada'])
  })

  it('não lista o que ainda espera decisão', () => {
    const naFila = solicitacao({ id: 'na-fila', status: 'aguardando_aprovacao' })
    expect(pagamentosParaComprovar([naFila])).toEqual([])
  })

  it('não lista o que a mesa reprovou', () => {
    const reprovada = solicitacao({ id: 'reprovada', status: 'reprovada' })
    expect(pagamentosParaComprovar([reprovada])).toEqual([])
  })

  /*
   * A FILA É DE TRABALHO: quem avançou saiu dela.
   *
   * 'recebida' e 'paga' são os dois estados em que o pagamento já se encerrou —
   * mantê-los aqui faria a aba crescer para sempre e a pergunta dela ("o que
   * falta comprovar?") deixar de ter resposta de relance.
   */
  it('não lista o que já foi marcado como recebido ou pago', () => {
    const recebida = solicitacao({ id: 'recebida', status: 'recebida' })
    const paga = solicitacao({ id: 'paga', tipo: 'distrato', status: 'paga' })
    expect(pagamentosParaComprovar([recebida, paga])).toEqual([])
  })

  it('não lista nota fiscal, que não passa pela mesa', () => {
    const nota = solicitacao({ id: 'nf', tipo: 'nota_fiscal', status: 'aprovada' })
    expect(pagamentosParaComprovar([nota])).toEqual([])
  })

  it('não lista a compra que parou na triagem do Financeiro', () => {
    const naTriagem = solicitacao({
      id: 'triagem',
      tipo: 'compra',
      status: 'reprovada',
      aceita_em: null,
    })
    expect(pagamentosParaComprovar([naTriagem])).toEqual([])
  })

  it('lista a compra que a triagem aceitou e a mesa aprovou', () => {
    const aceita = solicitacao({
      id: 'compra',
      tipo: 'compra',
      status: 'aprovada',
      aceita_em: new Date().toISOString(),
    })
    expect(ids(pagamentosParaComprovar([aceita]))).toEqual(['compra'])
  })

  it('não lista a diária de evento que o CRO reprovou', () => {
    const semCro = solicitacao({
      id: 'cro',
      tipo: 'diaria',
      status: 'reprovada',
      evento: true,
      aprovada_cro_em: null,
    })
    expect(pagamentosParaComprovar([semCro])).toEqual([])
  })

  it('preserva a ordem em que a lista chegou', () => {
    const primeira = solicitacao({ id: 'a' })
    const segunda = solicitacao({ id: 'b' })
    const terceira = solicitacao({ id: 'c' })
    expect(ids(pagamentosParaComprovar([primeira, segunda, terceira]))).toEqual(['a', 'b', 'c'])
  })
})
