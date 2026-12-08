import { describe, expect, it } from 'vitest'
import {
  filtrarEquipamentos,
  resumoDosEquipamentos,
  type Equipamento,
  type PessoaDoControle,
} from '../lib'

/** Molde de item; cada caso muda só o que importa. */
function item(campos: Partial<Equipamento>): Equipamento {
  return {
    id: 'e1',
    user_id: 'ana',
    descricao: 'Notebook',
    quantidade: 1,
    numero_serie: null,
    valor: null,
    entregue_em: '2026-01-10',
    estado_entrega: 'novo',
    termo_path: null,
    termo_nome: null,
    status: 'em_uso',
    devolvido_em: null,
    estado_devolucao: null,
    observacao: null,
    registrado_por: null,
    baixa_por: null,
    created_at: '2026-01-10T12:00:00Z',
    updated_at: '2026-01-10T12:00:00Z',
    ...campos,
  }
}

const PESSOAS = new Map<string, PessoaDoControle>([
  ['ana', { id: 'ana', nome: 'Ana Souza', cargo: 'Analista', setor: 'Comercial', data_contrato: null, desligado_em: null }],
  ['bia', { id: 'bia', nome: 'Beatriz Lima', cargo: 'Designer', setor: 'Marketing', data_contrato: null, desligado_em: '2026-09-01' }],
])

describe('a busca do controle', () => {
  const LISTA = [
    item({ id: '1', user_id: 'ana', descricao: 'Notebook Dell', numero_serie: 'SN-777' }),
    item({ id: '2', user_id: 'bia', descricao: 'Monitor LG', status: 'devolvido', devolvido_em: '2026-09-02' }),
    item({ id: '3', user_id: 'bia', descricao: 'Crachá', status: 'nao_devolvido' }),
  ]

  it('acha pela pessoa, sem acento e em qualquer ordem', () => {
    expect(filtrarEquipamentos(LISTA, PESSOAS, { busca: 'lima beatriz', status: 'todos' }).map((e) => e.id)).toEqual(['2', '3'])
    expect(filtrarEquipamentos(LISTA, PESSOAS, { busca: 'cracha', status: 'todos' }).map((e) => e.id)).toEqual(['3'])
  })

  it('acha pelo número de série e pelo setor', () => {
    expect(filtrarEquipamentos(LISTA, PESSOAS, { busca: 'sn-777', status: 'todos' }).map((e) => e.id)).toEqual(['1'])
    expect(filtrarEquipamentos(LISTA, PESSOAS, { busca: 'marketing', status: 'todos' }).map((e) => e.id)).toEqual(['2', '3'])
  })

  it('filtra pela situação do item', () => {
    expect(filtrarEquipamentos(LISTA, PESSOAS, { busca: '', status: 'devolvido' }).map((e) => e.id)).toEqual(['2'])
    expect(filtrarEquipamentos(LISTA, PESSOAS, { busca: '', status: 'em_uso' }).map((e) => e.id)).toEqual(['1'])
  })
})

describe('o resumo do controle', () => {
  it('conta cada situação e soma o valor do que não voltou', () => {
    const r = resumoDosEquipamentos(
      [
        item({ id: '1', user_id: 'ana' }),
        item({ id: '2', user_id: 'bia', status: 'devolvido', devolvido_em: '2026-09-02', valor: 900 }),
        item({ id: '3', user_id: 'bia', status: 'nao_devolvido', valor: 50.5, quantidade: 2 }),
        item({ id: '4', user_id: 'bia', status: 'nao_devolvido', valor: null }),
      ],
      PESSOAS,
    )
    expect(r).toEqual({
      emUso: 1,
      devolvidos: 1,
      naoDevolvidos: 2,
      valorNaoDevolvido: 101,
      comQuemSaiu: 0,
    })
  })

  it('aponta o que ainda está com quem já saiu da empresa', () => {
    const r = resumoDosEquipamentos(
      [item({ id: '1', user_id: 'bia' }), item({ id: '2', user_id: 'ana' })],
      PESSOAS,
    )
    expect(r.comQuemSaiu).toBe(1)
  })
})
