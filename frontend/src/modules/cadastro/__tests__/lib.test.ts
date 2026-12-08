import { describe, expect, it } from 'vitest'
import {
  BLOCOS_FICHA,
  CAMPOS_FICHA,
  TAMANHOS_BLUSA,
  TIPOS_ANEXO,
  formatarData,
  formatarTamanho,
  ordenarPorSaida,
} from '../lib'
import type { Desligamento, Prestador } from '../lib'

describe('esquema da ficha', () => {
  it('cada campo aparece uma única vez em todos os blocos', () => {
    // `CampoInput` usa a chave como `id` do input e como chave do estado; repetida,
    // dois campos escreveriam um no outro e o `htmlFor` apontaria para o errado.
    const chaves = CAMPOS_FICHA.map((c) => c.key)
    expect(new Set(chaves).size).toBe(chaves.length)
  })

  it('só nome, cargo, setor e data de contratação vêm de `profiles`', () => {
    // Este é o contrato com o backend: `cadastro.service.ts` lê essas quatro
    // chaves do topo do body para montar o perfil, e trata todo o resto como
    // coluna de `fichas`. Marcar um campo de ficha como `origem: 'perfil'` (ou o
    // inverso) faz o valor ser lido da fonte errada ao abrir a ficha e gravado na
    // tabela errada ao salvar — sem erro nenhum, o campo só volta vazio.
    const doPerfil = CAMPOS_FICHA.filter((c) => c.origem === 'perfil').map((c) => c.key)
    expect(doPerfil.sort()).toEqual(['cargo', 'data_contrato', 'nome', 'setor'])
  })

  it('os campos obrigatórios são os que o backend exige', () => {
    const obrigatorios = CAMPOS_FICHA.filter((c) => c.required === true).map((c) => c.key)
    expect(obrigatorios).toContain('nome')
  })

  it('são 10 blocos, todos com título e subtítulo', () => {
    // A numeração exibida (`01`…`10`) é o índice + 1; um bloco a mais ou a menos
    // desalinha os números em relação aos prints do original.
    expect(BLOCOS_FICHA).toHaveLength(10)
    for (const bloco of BLOCOS_FICHA) {
      expect(bloco.titulo.trim()).not.toBe('')
      expect(bloco.subtitulo.trim()).not.toBe('')
      expect(bloco.campos.length).toBeGreaterThan(0)
    }
  })

  it('o tamanho de blusa é segmentado e inclui XXG', () => {
    const blusa = CAMPOS_FICHA.find((c) => c.key === 'tam_blusa')
    expect(blusa?.type).toBe('seg')
    expect(blusa?.options?.map((o) => o.value)).toEqual([...TAMANHOS_BLUSA])
    expect(TAMANHOS_BLUSA).toContain('XXG')
  })

  it('todo campo de seleção ou segmentado traz opções', () => {
    for (const campo of CAMPOS_FICHA) {
      if (campo.type === 'select' || campo.type === 'seg') {
        expect(campo.options?.length, `campo ${campo.key}`).toBeGreaterThan(0)
      }
    }
  })
})

describe('formatarTamanho', () => {
  it('mostra bytes abaixo de 1 KB', () => {
    expect(formatarTamanho(600)).toBe('600 B')
  })

  it('arredonda KB sem casa decimal', () => {
    expect(formatarTamanho(1536)).toBe('2 KB')
  })

  it('usa vírgula decimal nos MB, não ponto', () => {
    // '1.5 MB' num portal em pt-BR passa por erro de tradução.
    expect(formatarTamanho(1_572_864)).toBe('1,5 MB')
  })

  it('tamanho ausente não vira "0 B"', () => {
    // A coluna `tamanho` é opcional; exibir 0 diria que o arquivo é vazio.
    expect(formatarTamanho(null)).toBe('')
  })
})

describe('TIPOS_ANEXO', () => {
  it('só a foto aceita mais de um arquivo', () => {
    // É o que o índice único parcial da migration 0028 impõe no banco; se as
    // duas listas divergirem, a tela oferece "Anexar" e o banco recusa.
    expect(TIPOS_ANEXO.filter((t) => t.varios).map((t) => t.tipo)).toEqual(['foto'])
  })

  it('cobre os três slots do bloco 10', () => {
    expect(TIPOS_ANEXO.map((t) => t.tipo)).toEqual(['residencia', 'identidade', 'foto'])
  })
})

describe('formatarData', () => {
  it('vira o dia na frente', () => {
    expect(formatarData('2026-07-24')).toBe('24/07/2026')
  })

  it('aguenta timestamp, e não só data', () => {
    // `solides_perfil.atualizado_em` é timestamptz. Sem cortar a hora antes de
    // partir no '-', o dia saía como "05T00:00:00+00:00" na ficha — foi o que
    // apareceu no slot do relatório do Sólides.
    expect(formatarData('2026-05-05T00:00:00+00:00')).toBe('05/05/2026')
  })

  it('vazio e nulo viram travessão', () => {
    expect(formatarData(null)).toBe('—')
    expect(formatarData('')).toBe('—')
  })
})

describe('ordenarPorSaida', () => {
  const pessoa = (id: string, nome: string): Prestador =>
    ({ id, nome, papel: 'colaborador', funcao_especifica: null, setor: null,
      cargo: null, gestor_id: null, data_contrato: null }) as Prestador
  const saida = (user_id: string, data: string, created_at = '2026-01-01T00:00:00Z'): Desligamento =>
    ({ user_id, motivo: 'a_pedido_prestador', data, obs: null, decidido_por: null, created_at })

  it('põe a saída mais recente no topo e a mais antiga no fim', () => {
    const lista = [pessoa('a', 'Antiga'), pessoa('r', 'Recente'), pessoa('m', 'Meio')]
    const deslig = {
      a: saida('a', '2024-02-10'),
      r: saida('r', '2026-09-30'),
      m: saida('m', '2025-06-15'),
    }
    expect(ordenarPorSaida(lista, deslig).map((p) => p.nome)).toEqual(['Recente', 'Meio', 'Antiga'])
  })

  it('no mesmo dia, quem foi registrado por último vem antes; empate total sai por nome', () => {
    const lista = [pessoa('z', 'Zélia'), pessoa('b', 'Bia'), pessoa('c', 'Caio')]
    const deslig = {
      z: saida('z', '2026-03-10', '2026-03-10T09:00:00Z'),
      b: saida('b', '2026-03-10', '2026-03-10T09:00:00Z'),
      c: saida('c', '2026-03-10', '2026-03-10T15:00:00Z'),
    }
    expect(ordenarPorSaida(lista, deslig).map((p) => p.nome)).toEqual(['Caio', 'Bia', 'Zélia'])
  })

  it('quem está sem data de saída vai para o fim, e a lista original não é mexida', () => {
    const lista = [pessoa('s', 'Sem data'), pessoa('r', 'Recente')]
    const deslig: Record<string, Desligamento> = { r: saida('r', '2026-01-05') }
    const ordenada = ordenarPorSaida(lista, deslig)
    expect(ordenada.map((p) => p.nome)).toEqual(['Recente', 'Sem data'])
    expect(lista.map((p) => p.nome)).toEqual(['Sem data', 'Recente'])
  })
})
