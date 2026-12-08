import { describe, expect, it } from 'vitest'
import { VAZIO, filtrarNaColuna, mesesDasLinhas } from '../../../shared/lib/buscaNaColuna'
import {
  COLUNAS_DO_CONTRATO,
  COLUNAS_DO_DISTRATO,
  motivosDasLinhas,
  setoresDosPrestadores,
} from '../buscaNaTabela'
import type { LinhaDoDistrato } from '../buscaNaTabela'
import type { Prestador } from '../lib'

const prestador = (p: Partial<Prestador>): Prestador =>
  ({ id: 'x', nome: null, papel: 'colaborador', funcao_especifica: null, setor: null, cargo: null, gestor_id: null, data_contrato: null, ...p }) as Prestador

const ATIVOS = [
  prestador({ id: 'a', nome: 'Ana Souza', setor: 'Comercial', data_contrato: '2018-11-28' }),
  prestador({ id: 'b', nome: 'Bruno Alves', setor: 'Marketing', data_contrato: '2024-01-10' }),
  prestador({ id: 'c', nome: 'Carla Dias', setor: 'Comercial', data_contrato: '2025-06-01' }),
  prestador({ id: 'd', nome: 'Davi Rocha', setor: '  ', data_contrato: null }),
]

describe('as colunas de busca da aba Contrato', () => {
  it('a busca por prestador acha pelo pedaço do nome, sem acento e sem caixa', () => {
    const achados = filtrarNaColuna(ATIVOS, COLUNAS_DO_CONTRATO, 'prestador', 'SOUZA')
    expect(achados.map((p) => p.nome)).toEqual(['Ana Souza'])
  })

  it('a data de contrato sai no formato da tela, para o recorte de mês ler', () => {
    const meses = mesesDasLinhas(ATIVOS, COLUNAS_DO_CONTRATO, 'admissao')
    expect(meses.map((m) => m.valor)).toEqual(['2025-06', '2024-01', '2018-11'])
  })

  it('quem não tem data não vira mês nenhum', () => {
    const meses = mesesDasLinhas([ATIVOS[3]], COLUNAS_DO_CONTRATO, 'admissao')
    expect(meses).toEqual([])
  })
})

describe('COLUNAS_DO_DISTRATO', () => {
  const bruno = prestador({ id: 'b', nome: 'Bruno Alves', cargo: 'Analista', data_contrato: '2024-01-10' })
  const desligamento = {
    user_id: 'b', motivo: 'a_pedido_empresa' as const, data: '2026-08-15', obs: null,
    decidido_por: null, created_at: '2026-08-15T12:00:00Z',
  }
  const texto = (chave: string, linha: LinhaDoDistrato) =>
    COLUNAS_DO_DISTRATO.find((c) => c.chave === chave)?.texto(linha)

  it('a busca lê o que a célula mostra: datas formatadas e motivo por extenso', () => {
    const linha = { prestador: bruno, desligamento }
    expect(texto('saida', linha)).toBe('15/08/2026')
    expect(texto('admissao', linha)).toBe('10/01/2024')
    expect(texto('motivo', linha)).toBe('A pedido da empresa')
  })

  it('sem a linha de desligamento, saída e motivo viram travessão', () => {
    const linha = { prestador: bruno, desligamento: undefined }
    expect(texto('saida', linha)).toBe(VAZIO)
    expect(texto('motivo', linha)).toBe(VAZIO)
  })

  it('o filtro de motivo lista cada motivo uma vez, na ordem do vocabulário', () => {
    const linhas = [
      { prestador: bruno, desligamento },
      { prestador: bruno, desligamento: { ...desligamento, motivo: 'pendente' as const } },
      { prestador: bruno, desligamento: { ...desligamento, motivo: 'a_pedido_prestador' as const } },
      { prestador: bruno, desligamento },
    ]
    expect(motivosDasLinhas(linhas).map((o) => o.label)).toEqual([
      'A pedido do prestador',
      'A pedido da empresa',
      'Pendente',
    ])
  })
})

describe('setoresDosPrestadores', () => {
  it('lista cada setor uma vez, em ordem alfabética, ignorando o vazio', () => {
    expect(setoresDosPrestadores(ATIVOS)).toEqual([
      { valor: 'Comercial', label: 'Comercial' },
      { valor: 'Marketing', label: 'Marketing' },
    ])
  })
})
