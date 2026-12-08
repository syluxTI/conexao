import { describe, expect, it } from 'vitest'
import { alvosPermitidos } from '../lib'
import type { PerfilResumo } from '../lib'
import type { Role } from '../../../shared/lib/roles'

/**
 * Para quem cada papel pode registrar feedback, PDI e meta.
 *
 * O cenário dos testes é o da Dulce, que motivou a mudança: RH com UM liderado
 * direto. Se a regra escorregar para o recorte de líder, ela some — e o sintoma
 * é exatamente "só aparece uma pessoa na lista".
 */

function p(id: string, nome: string, papel: Role, gestor_id: string | null = null): PerfilResumo {
  return { id, nome, setor: 'Comercial', papel, gestor_id }
}

const DULCE = 'dulce'
const EQUIPE: Record<string, PerfilResumo> = {
  dulce: p('dulce', 'Dulce Ribeiro', 'rh'),
  victoria: p('victoria', 'Victoria Menezes', 'colaborador', 'dulce'),
  bia: p('bia', 'Bia Lima', 'lider'),
  ana: p('ana', 'Ana Souza', 'colaborador', 'bia'),
  caio: p('caio', 'Caio Reis', 'colaborador', null),
}

describe('alvosPermitidos · o RH alcança a empresa inteira', () => {
  it('o RH vê todos, e não só o liderado direto', () => {
    const ids = alvosPermitidos(EQUIPE, 'rh', DULCE, {}).map((a) => a.id)
    expect(ids.sort()).toEqual(['ana', 'bia', 'caio', 'victoria'])
  })

  it('o C-Level também', () => {
    expect(alvosPermitidos(EQUIPE, 'cfo', DULCE, {})).toHaveLength(4)
  })

  it('ninguém registra para si mesmo', () => {
    expect(alvosPermitidos(EQUIPE, 'rh', DULCE, {}).map((a) => a.id)).not.toContain(DULCE)
  })
})

describe('alvosPermitidos · o líder segue no gestor direto', () => {
  it('vê só quem tem ele como gestor', () => {
    expect(alvosPermitidos(EQUIPE, 'lider', 'bia', {}).map((a) => a.id)).toEqual(['ana'])
  })

  it('não vê quem está sem gestor nenhum', () => {
    expect(alvosPermitidos(EQUIPE, 'lider', 'bia', {}).map((a) => a.id)).not.toContain('caio')
  })

  it('colaborador não registra para ninguém', () => {
    expect(alvosPermitidos(EQUIPE, 'colaborador', 'ana', {})).toEqual([])
  })

  it('sem papel carregado, lista vazia — a tela não promete o que não pode', () => {
    expect(alvosPermitidos(EQUIPE, null, 'ana', {})).toEqual([])
  })
})

describe('alvosPermitidos · o líder alcança o time da squad que lidera (0098)', () => {
  // O Caio está sem gestor na ficha — o caso do novato. É da squad da Bia.
  const DA_SQUAD = new Set(['caio'])

  it('vê quem é da squad dele, mesmo sem gestor na ficha', () => {
    const ids = alvosPermitidos(EQUIPE, 'lider', 'bia', {}, DA_SQUAD).map((a) => a.id)
    expect(ids.sort()).toEqual(['ana', 'caio'])
  })

  it('a squad SOMA ao gestor direto, não troca: o liderado direto continua', () => {
    expect(alvosPermitidos(EQUIPE, 'lider', 'bia', {}, DA_SQUAD).map((a) => a.id)).toContain('ana')
  })

  it('desligado da squad não é alvo', () => {
    expect(alvosPermitidos(EQUIPE, 'lider', 'bia', { caio: true }, DA_SQUAD).map((a) => a.id)).toEqual(['ana'])
  })

  it('o time só vale para quem lidera: o colaborador segue sem alvo', () => {
    expect(alvosPermitidos(EQUIPE, 'colaborador', 'ana', {}, DA_SQUAD)).toEqual([])
  })
})

describe('alvosPermitidos · desligado não é alvo', () => {
  it('some da lista do RH', () => {
    const ids = alvosPermitidos(EQUIPE, 'rh', DULCE, { victoria: true }).map((a) => a.id)
    expect(ids).not.toContain('victoria')
    expect(ids).toContain('ana')
  })

  it('some também da lista do líder', () => {
    expect(alvosPermitidos(EQUIPE, 'lider', 'bia', { ana: true })).toEqual([])
  })
})

describe('alvosPermitidos · ordem', () => {
  it('sai por nome, para dar para achar alguém na lista', () => {
    const nomes = alvosPermitidos(EQUIPE, 'rh', DULCE, {}).map((a) => a.nome)
    expect(nomes).toEqual([...nomes].sort((a, b) => (a ?? '').localeCompare(b ?? '', 'pt-BR')))
  })
})
