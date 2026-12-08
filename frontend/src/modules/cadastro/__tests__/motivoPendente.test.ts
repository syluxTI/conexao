import { describe, expect, it } from 'vitest'
import { MOTIVO_LABEL, MOTIVOS_DESLIGAVEIS, type MotivoDesligamento } from '../lib'

describe('motivo do desligamento', () => {
  it('tem rótulo para "pendente", senão a aba Desligados mostra célula vazia', () => {
    // `AbaDesligados` renderiza `MOTIVO_LABEL[d.motivo]` direto. Sem a entrada,
    // as 34 linhas importadas mostram vazio — e vazio na coluna Motivo é
    // indistinguível de "não carregou".
    expect(MOTIVO_LABEL.pendente).toBe('Pendente')
  })

  it('cobre os três valores que o check da 0060 aceita', () => {
    // O `Record` é indexado pelo tipo: um valor que o banco aceita e o tipo não
    // faz a leitura da linha vir `undefined` na tela, sem erro de compilação.
    const doBanco: MotivoDesligamento[] = ['a_pedido_prestador', 'a_pedido_empresa', 'pendente']
    for (const m of doBanco) expect(MOTIVO_LABEL[m]).toBeTruthy()
    expect(Object.keys(MOTIVO_LABEL).sort()).toEqual(doBanco.slice().sort())
  })

  it('não oferece "pendente" no seletor de desligar', () => {
    // Desligamento feito à mão sabe o motivo: quem aperta o botão está
    // desligando alguém naquele instante. "pendente" é só para o histórico
    // importado, e oferecê-lo na tela viraria o caminho preguiçoso de sempre.
    expect(MOTIVOS_DESLIGAVEIS).toEqual(['a_pedido_prestador', 'a_pedido_empresa'])
    expect(MOTIVOS_DESLIGAVEIS).not.toContain('pendente')
  })
})
