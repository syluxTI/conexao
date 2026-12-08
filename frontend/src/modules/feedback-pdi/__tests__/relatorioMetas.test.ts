import { describe, expect, it } from 'vitest'
import type { Meta, PerfilResumo } from '../lib'
import { montarModeloDeMetas, resumoPorSetor, construirRelatorioMetasHtml } from '../relatorioMetas'

/**
 * O relatório existe para ser apresentado à diretoria — o que se testa aqui é
 * a contagem e o recorte, não a aparência.
 */

/**
 * ⚠️ DATA EM HORA LOCAL, e não `toISOString()`.
 *
 * `statusDaMeta` compara `data_venc` com `hojeIso()`, que monta a data a partir
 * de `getFullYear/getMonth/getDate` — ou seja, no fuso de quem roda. Derivar as
 * datas deste teste de `toISOString()` (UTC) alinhava os dois só até as 21h de
 * Brasília: das 21h à meia-noite o UTC já virou o dia, então o `ONTEM` do teste
 * era IGUAL ao hoje do código, a meta vencida contava como em andamento, e três
 * testes ficavam vermelhos.
 *
 * Isso fazia o CI passar no runner do GitHub (UTC) e falhar no runner próprio
 * (Brasília) só em execução noturna — o tipo de vermelho que todo mundo aprende
 * a ignorar porque "de manhã passa".
 */
function isoLocal(d: Date): string {
  const mes = String(d.getMonth() + 1).padStart(2, '0')
  const dia = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${mes}-${dia}`
}

const HOJE = isoLocal(new Date())
const ONTEM = isoLocal(new Date(Date.now() - 86_400_000))
const DEPOIS = isoLocal(new Date(Date.now() + 30 * 86_400_000))

function meta(parcial: Partial<Meta> & Pick<Meta, 'id' | 'user_id'>): Meta {
  return {
    setor: null,
    autor_id: 'autor',
    titulo: 'Meta',
    descricao: 'Descrição da meta',
    data_venc: DEPOIS,
    status: 'andamento',
    observacao: null,
    concluida_em: null,
    created_at: '2026-01-01T12:00:00Z',
    ...parcial,
  } as Meta
}

const PERFIS: Record<string, PerfilResumo> = {
  ana: { id: 'ana', nome: 'Ana Souza', setor: 'Comercial', papel: 'colaborador', gestor_id: 'bia' },
  bia: { id: 'bia', nome: 'Bia Lima', setor: 'Comercial', papel: 'lider', gestor_id: null },
  caio: { id: 'caio', nome: 'Caio Reis', setor: 'Marketing', papel: 'colaborador', gestor_id: null },
}

describe('montarModeloDeMetas · contagem', () => {
  it('separa cumpridas, vencidas e em andamento', () => {
    const m = montarModeloDeMetas({
      metas: [
        meta({ id: '1', user_id: 'ana', status: 'cumprida', concluida_em: '2026-03-01T12:00:00Z' }),
        meta({ id: '2', user_id: 'ana', data_venc: ONTEM }),
        meta({ id: '3', user_id: 'caio' }),
      ],
      perfis: PERFIS,
      escopo: 'Toda a empresa',
      analise: null,
    })
    expect(m.cumpridas).toBe(1)
    expect(m.vencidas).toBe(1)
    expect(m.andamento).toBe(1)
    expect(m.total).toBe(3)
  })

  it('meta que vence hoje ainda está em andamento — o prazo é até o fim do dia', () => {
    const m = montarModeloDeMetas({
      metas: [meta({ id: '1', user_id: 'ana', data_venc: HOJE })],
      perfis: PERFIS,
      escopo: 'Toda a empresa',
      analise: null,
    })
    expect(m.andamento).toBe(1)
    expect(m.vencidas).toBe(0)
  })

  it('meta cumprida depois do prazo conta como cumprida, não como vencida', () => {
    const m = montarModeloDeMetas({
      metas: [
        meta({ id: '1', user_id: 'ana', data_venc: ONTEM, status: 'cumprida', concluida_em: '2026-04-01T12:00:00Z' }),
      ],
      perfis: PERFIS,
      escopo: 'Toda a empresa',
      analise: null,
    })
    expect(m.cumpridas).toBe(1)
    expect(m.vencidas).toBe(0)
  })

  it('o percentual cumprido é sobre o total, e é zero quando não há meta nenhuma', () => {
    const cheio = montarModeloDeMetas({
      metas: [
        meta({ id: '1', user_id: 'ana', status: 'cumprida' }),
        meta({ id: '2', user_id: 'ana' }),
      ],
      perfis: PERFIS,
      escopo: 'Toda a empresa',
      analise: null,
    })
    expect(cheio.percentualCumprido).toBe(50)

    const vazio = montarModeloDeMetas({
      metas: [],
      perfis: PERFIS,
      escopo: 'Toda a empresa',
      analise: null,
    })
    expect(vazio.percentualCumprido).toBe(0)
  })
})

describe('montarModeloDeMetas · linhas', () => {
  it('usa o nome e o setor do perfil, e cai num rótulo neutro quando não há perfil', () => {
    const m = montarModeloDeMetas({
      metas: [meta({ id: '1', user_id: 'fantasma' })],
      perfis: PERFIS,
      escopo: 'Toda a empresa',
      analise: null,
    })
    expect(m.linhas[0].nome).toBe('Sem nome')
    expect(m.linhas[0].setor).toBe('Sem setor')
  })

  it('cai na descrição quando a meta antiga não tem título — as de 2026 não tinham', () => {
    const m = montarModeloDeMetas({
      metas: [meta({ id: '1', user_id: 'ana', titulo: null, descricao: 'Fechar 10 contratos' })],
      perfis: PERFIS,
      escopo: 'Toda a empresa',
      analise: null,
    })
    expect(m.linhas[0].titulo).toBe('Fechar 10 contratos')
  })

  it('ordena por pessoa e, dentro dela, com as vencidas na frente', () => {
    const m = montarModeloDeMetas({
      metas: [
        meta({ id: '1', user_id: 'ana', titulo: 'Em andamento' }),
        meta({ id: '2', user_id: 'ana', titulo: 'Vencida', data_venc: ONTEM }),
        meta({ id: '3', user_id: 'caio', titulo: 'Do Caio' }),
      ],
      perfis: PERFIS,
      escopo: 'Toda a empresa',
      analise: null,
    })
    expect(m.linhas.map((l) => l.titulo)).toEqual(['Vencida', 'Em andamento', 'Do Caio'])
  })
})

describe('resumoPorSetor', () => {
  it('agrupa por setor e ordena pelo que tem mais vencidas', () => {
    const linhas = montarModeloDeMetas({
      metas: [
        meta({ id: '1', user_id: 'ana', data_venc: ONTEM }),
        meta({ id: '2', user_id: 'bia', data_venc: ONTEM }),
        meta({ id: '3', user_id: 'caio', status: 'cumprida' }),
      ],
      perfis: PERFIS,
      escopo: 'Toda a empresa',
      analise: null,
    }).porSetor
    expect(linhas[0].setor).toBe('Comercial')
    expect(linhas[0].vencidas).toBe(2)
    expect(linhas[1].setor).toBe('Marketing')
    expect(linhas[1].cumpridas).toBe(1)
  })

  it('não inventa setor: quem não tem perfil cai num grupo único', () => {
    const resumo = resumoPorSetor([
      { nome: 'X', setor: 'Sem setor', titulo: 't', status: 'cumprida', vencimento: '—', dono: 'a' },
      { nome: 'Y', setor: 'Sem setor', titulo: 't', status: 'vencida', vencimento: '—', dono: 'b' },
    ])
    expect(resumo).toHaveLength(1)
    expect(resumo[0].total).toBe(2)
  })
})

describe('construirRelatorioMetasHtml', () => {
  const modelo = montarModeloDeMetas({
    metas: [meta({ id: '1', user_id: 'ana', titulo: 'Fechar 10 contratos' })],
    perfis: PERFIS,
    escopo: 'Toda a empresa',
    analise: null,
  })

  it('escapa o que veio do usuário — título de meta com HTML não vira marcação', () => {
    const comHtml = montarModeloDeMetas({
      metas: [meta({ id: '1', user_id: 'ana', titulo: '<img src=x onerror=alert(1)>' })],
      perfis: PERFIS,
      escopo: 'Toda a empresa',
      analise: null,
    })
    const html = construirRelatorioMetasHtml(comHtml)
    expect(html).not.toContain('<img src=x')
    expect(html).toContain('&lt;img src=x')
  })

  it('diz que a análise não saiu, em vez de mostrar um vazio sem explicação', () => {
    expect(construirRelatorioMetasHtml(modelo)).toMatch(/análise/i)
  })

  it('inclui a análise da IA quando ela veio, marcada como gerada por IA', () => {
    const comAnalise = { ...modelo, analise: {
      resumo: 'O time cumpriu metade das metas.',
      destaques: ['Comercial fechou o trimestre'],
      riscos: ['Marketing com duas metas vencidas'],
      recomendacoes: ['Revisar prazos do Marketing'],
    } }
    const html = construirRelatorioMetasHtml(comAnalise)
    expect(html).toContain('O time cumpriu metade das metas.')
    expect(html).toMatch(/gerada por (inteligência artificial|IA)/i)
  })
})
