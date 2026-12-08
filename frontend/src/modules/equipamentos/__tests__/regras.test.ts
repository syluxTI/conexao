import { describe, expect, it } from 'vitest'
import {
  lerAtualizacao,
  lerEntrega,
  validarTermo,
} from '../../../../../backend/src/modules/equipamentos/equipamentos.regras'

/**
 * AS REGRAS DO CONTROLE DE EQUIPAMENTOS (0109), do lado do servidor.
 *
 * Moram num arquivo sem import nenhum, idêntico nas duas cópias do backend —
 * `copias-gemeas.test.ts` do módulo prova a igualdade. O teste fica no
 * frontend porque é aqui que a suíte roda, como `agregacaoMensal.test.ts`.
 */

const HOJE = '2026-10-05'
const PESSOA = '6156e4b7-c88d-4420-ba88-3f592124b117'

function valor<T>(r: { ok: true; valor: T } | { ok: false; erro: string }): T {
  if (!r.ok) throw new Error(`esperava sucesso, veio: ${r.erro}`)
  return r.valor
}

function erro(r: { ok: true } | { ok: false; erro: string }): string {
  if (r.ok) throw new Error('esperava erro, veio sucesso')
  return r.erro
}

describe('a entrega', () => {
  it('registra o item com o que veio do formulário', () => {
    expect(
      valor(
        lerEntrega({
          user_id: PESSOA,
          descricao: '  Notebook Dell Latitude  ',
          quantidade: '1',
          numero_serie: 'BR-12345',
          valor: '4500.90',
          entregue_em: '2026-10-01',
          estado_entrega: 'novo',
          observacao: 'Com carregador',
        }),
      ),
    ).toEqual({
      user_id: PESSOA,
      descricao: 'Notebook Dell Latitude',
      quantidade: 1,
      numero_serie: 'BR-12345',
      valor: 4500.9,
      entregue_em: '2026-10-01',
      estado_entrega: 'novo',
      observacao: 'Com carregador',
    })
  })

  it('sem data, o item fica como não registrado na entrada', () => {
    const campos = valor(lerEntrega({ user_id: PESSOA, descricao: 'Crachá' }))
    expect(campos.entregue_em).toBeNull()
    expect(campos.quantidade).toBe(1)
  })

  it('exige a pessoa e a descrição', () => {
    expect(erro(lerEntrega({ descricao: 'Crachá' }))).toMatch(/pessoa/i)
    expect(erro(lerEntrega({ user_id: PESSOA, descricao: '   ' }))).toMatch(/Descreva/)
  })

  it('recusa quantidade que não é inteiro positivo', () => {
    for (const quantidade of ['0', '-1', '1.5', 'dois']) {
      expect(erro(lerEntrega({ user_id: PESSOA, descricao: 'Chip', quantidade }))).toMatch(
        /quantidade/i,
      )
    }
  })

  it('recusa valor negativo ou com mais de dois decimais', () => {
    expect(erro(lerEntrega({ user_id: PESSOA, descricao: 'Mouse', valor: '-10' }))).toMatch(
      /valor/i,
    )
    expect(erro(lerEntrega({ user_id: PESSOA, descricao: 'Mouse', valor: '10.555' }))).toMatch(
      /valor/i,
    )
  })

  it('valor vazio é "não informado", e não zero', () => {
    expect(valor(lerEntrega({ user_id: PESSOA, descricao: 'Mouse', valor: '' })).valor).toBeNull()
  })

  it('recusa data que não existe no calendário', () => {
    expect(
      erro(lerEntrega({ user_id: PESSOA, descricao: 'Mouse', entregue_em: '2026-02-30' })),
    ).toMatch(/data/i)
  })

  it('recusa estado fora da lista', () => {
    expect(
      erro(lerEntrega({ user_id: PESSOA, descricao: 'Mouse', estado_entrega: 'quebrado' })),
    ).toMatch(/novo, bom, regular, avariado/)
  })
})

describe('a devolução e a edição', () => {
  const EM_USO = { status: 'em_uso' }
  const DEVOLVIDO = { status: 'devolvido' }

  it('devolvido sem data informada vale hoje', () => {
    expect(valor(lerAtualizacao({ status: 'devolvido' }, EM_USO, HOJE))).toEqual({
      status: 'devolvido',
      devolvido_em: HOJE,
      estado_devolucao: null,
    })
  })

  it('devolvido guarda a data e o estado em que voltou', () => {
    expect(
      valor(
        lerAtualizacao(
          { status: 'devolvido', devolvido_em: '2026-10-02', estado_devolucao: 'avariado' },
          EM_USO,
          HOJE,
        ),
      ),
    ).toEqual({ status: 'devolvido', devolvido_em: '2026-10-02', estado_devolucao: 'avariado' })
  })

  it('não devolvido e de volta a em uso apagam data e estado da devolução', () => {
    for (const status of ['nao_devolvido', 'em_uso']) {
      expect(valor(lerAtualizacao({ status, devolvido_em: '2026-10-02' }, DEVOLVIDO, HOJE))).toEqual(
        { status, devolvido_em: null, estado_devolucao: null },
      )
    }
  })

  it('data de devolução sozinha só vale em item já devolvido', () => {
    expect(erro(lerAtualizacao({ devolvido_em: '2026-10-02' }, EM_USO, HOJE))).toMatch(
      /devolvido/i,
    )
    expect(valor(lerAtualizacao({ devolvido_em: '2026-10-02' }, DEVOLVIDO, HOJE))).toEqual({
      devolvido_em: '2026-10-02',
    })
  })

  it('edita os dados da entrega sem tocar no status', () => {
    expect(
      valor(lerAtualizacao({ numero_serie: '  ', valor: '99.9', entregue_em: '' }, EM_USO, HOJE)),
    ).toEqual({ numero_serie: null, valor: 99.9, entregue_em: null })
  })

  it('recusa status fora da lista', () => {
    expect(erro(lerAtualizacao({ status: 'perdido' }, EM_USO, HOJE))).toMatch(
      /em_uso, devolvido, nao_devolvido/,
    )
  })

  it('recusa atualização sem campo nenhum', () => {
    expect(erro(lerAtualizacao({}, EM_USO, HOJE))).toMatch(/ao menos um campo/)
  })
})

describe('o termo de entrega', () => {
  const pdf = { originalname: 'termo.pdf', mimetype: 'application/pdf', size: 2048 }

  it('aceita PDF e imagem', () => {
    expect(validarTermo(pdf)).toBeNull()
    expect(validarTermo({ originalname: 'termo.jpg', mimetype: 'image/jpeg', size: 10 })).toBeNull()
  })

  it('recusa outro formato, arquivo vazio e acima de 10 MB', () => {
    expect(validarTermo({ originalname: 'termo.docx', mimetype: 'application/msword', size: 9 })).toMatch(
      /PDF ou imagem/,
    )
    expect(validarTermo({ ...pdf, size: 0 })).toMatch(/vazio/)
    expect(validarTermo({ ...pdf, size: 10 * 1024 * 1024 + 1 })).toMatch(/10 MB/)
  })
})
