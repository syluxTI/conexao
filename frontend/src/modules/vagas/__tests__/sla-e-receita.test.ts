import { describe, expect, it } from 'vitest'
import {
  construirRelatorioVagasHtml,
  diasEmAberto,
  mediaEmAberto,
  receitaDaCarteira,
  situacaoDoSla,
  textoDoSla,
} from '../lib'
import type { Vaga } from '../lib'

/**
 * AS DUAS REGRAS QUE VIERAM DO PORTAL ANTIGO.
 *
 * O SLA e a receita da BRL Talentos existiam lá como JavaScript de tela
 * (`slaCell` e o bloco de `finTotal`). Aqui elas viram função pura e testada,
 * porque as duas dizem coisa que alguém cobra: "esta vaga está atrasada?" e
 * "quanto o cliente rendeu?".
 *
 * A data de HOJE entra por parâmetro — é o que torna o SLA testável sem
 * depender do relógio da máquina, o mesmo arranjo do painel Início.
 */

const HOJE = '2026-08-17'

function vaga(over: Partial<Vaga> = {}): Vaga {
  return {
    id: 'v1',
    cargo: 'Analista',
    setor: 'Tecnologia',
    descricao: null,
    requisitos: null,
    responsabilidades: null,
    tipo_contrato: null,
    modelo_trabalho: null,
    faixa_salarial: null,
    lider_responsavel: null,
    sla_dias: 30,
    etapa: 'divulgacao',
    status: 'aberta',
    visibilidade: 'visivel',
    abertura: '2026-08-01',
    preenchimento: null,
    preenchido_por: null,
    criado_por: null,
    created_at: '2026-08-01T00:00:00.000Z',
    tipo: 'interna',
    cliente: null,
    valor_abertura: null,
    valor_fechamento: null,
    prioridade: false,
    ...over,
  }
}

describe('SLA de uma vaga aberta', () => {
  it('conta os dias que ainda restam', () => {
    // Aberta em 01/08, SLA 30, hoje 17/08 → 16 dias corridos, restam 14.
    expect(textoDoSla(vaga(), HOJE)).toBe('14d restantes')
    expect(situacaoDoSla(vaga(), HOJE)).toBe('ok')
  })

  it('avisa quando o prazo está acabando', () => {
    // Aberta em 20/07: 28 dias corridos, restam 2.
    expect(textoDoSla(vaga({ abertura: '2026-07-20' }), HOJE)).toBe('2d restantes')
    expect(situacaoDoSla(vaga({ abertura: '2026-07-20' }), HOJE)).toBe('atencao')
  })

  it('trata 5 dias restantes como atenção, e 6 como tranquilo', () => {
    // A fronteira pertence ao aviso: com 5 dias ainda dá para agir.
    expect(situacaoDoSla(vaga({ abertura: '2026-07-23' }), HOJE)).toBe('atencao')
    expect(situacaoDoSla(vaga({ abertura: '2026-07-24' }), HOJE)).toBe('ok')
  })

  it('acusa o atraso em dias, quando o prazo já passou', () => {
    // Aberta em 01/07: 47 dias corridos até hoje, SLA 30 → 17 de atraso.
    expect(textoDoSla(vaga({ abertura: '2026-07-01' }), HOJE)).toBe('Atrasada 17d')
    expect(situacaoDoSla(vaga({ abertura: '2026-07-01' }), HOJE)).toBe('atrasada')
  })

  it('pede a data de abertura em vez de inventar um prazo', () => {
    // É o estado em que as nove vagas importadas nascem. Mostrar "30d
    // restantes" ali seria afirmar uma abertura que ninguém registrou.
    expect(textoDoSla(vaga({ abertura: null }), HOJE)).toBe('Definir abertura')
    expect(situacaoDoSla(vaga({ abertura: null }), HOJE)).toBe('atencao')
  })

  it('não quebra quando a vaga não tem SLA definido', () => {
    expect(textoDoSla(vaga({ sla_dias: null }), HOJE)).toBe('Sem SLA')
    expect(situacaoDoSla(vaga({ sla_dias: null }), HOJE)).toBe('neutro')
  })
})

describe('SLA de uma vaga fechada', () => {
  const fechada = (over: Partial<Vaga> = {}) =>
    vaga({ status: 'fechada', abertura: '2026-07-01', preenchimento: '2026-07-20', ...over })

  it('diz que foi cumprido, com os dias que levou', () => {
    // 01/07 → 20/07 = 19 dias, dentro dos 30.
    expect(textoDoSla(fechada(), HOJE)).toBe('Cumprido (19d)')
    expect(situacaoDoSla(fechada(), HOJE)).toBe('ok')
  })

  it('diz que estourou quando passou do SLA', () => {
    expect(textoDoSla(fechada({ preenchimento: '2026-08-15' }), HOJE)).toBe('Estourado (45d)')
    expect(situacaoDoSla(fechada({ preenchimento: '2026-08-15' }), HOJE)).toBe('atrasada')
  })

  it('conta exatamente o SLA como cumprido, não como estouro', () => {
    // 30 dias num SLA de 30 é entrega no prazo.
    expect(textoDoSla(fechada({ preenchimento: '2026-07-31' }), HOJE)).toBe('Cumprido (30d)')
  })

  it('não mede o que não tem as duas datas', () => {
    expect(textoDoSla(fechada({ preenchimento: null }), HOJE)).toBe('—')
    expect(situacaoDoSla(fechada({ preenchimento: null }), HOJE)).toBe('neutro')
  })

  it('ignora o relógio: vaga fechada não fica mais atrasada com o tempo', () => {
    // O prazo de quem já foi preenchido é história, não contagem regressiva.
    expect(textoDoSla(fechada(), '2030-01-01')).toBe('Cumprido (19d)')
  })
})

describe('receita da BRL Talentos', () => {
  const externa = (over: Partial<Vaga> = {}) =>
    vaga({
      tipo: 'externa',
      cliente: 'Cliente A',
      status: 'fechada',
      valor_abertura: 3000,
      valor_fechamento: 7000,
      ...over,
    })

  it('soma abertura e fechamento das externas já preenchidas', () => {
    const r = receitaDaCarteira([externa()])
    expect(r.abertura).toBe(3000)
    expect(r.fechamento).toBe(7000)
    expect(r.total).toBe(10000)
    expect(r.quantidade).toBe(1)
  })

  it('não conta vaga externa ainda aberta', () => {
    // A receita entra quando a vaga fecha; antes disso é previsão.
    expect(receitaDaCarteira([externa({ status: 'aberta' })]).total).toBe(0)
  })

  it('não conta vaga interna, mesmo fechada', () => {
    // A BRL não fatura de si mesma — e o banco nem deixa gravar valor ali.
    expect(receitaDaCarteira([vaga({ status: 'fechada' })]).total).toBe(0)
  })

  it('soma várias externas do mesmo e de clientes diferentes', () => {
    const r = receitaDaCarteira([
      externa(),
      externa({ id: 'v2', cliente: 'Cliente B', valor_abertura: 1000, valor_fechamento: 2000 }),
    ])
    expect(r.total).toBe(13000)
    expect(r.quantidade).toBe(2)
  })

  it('trata valor ausente como zero, sem virar NaN', () => {
    const r = receitaDaCarteira([externa({ valor_fechamento: null })])
    expect(r.total).toBe(3000)
  })

  it('devolve zero para carteira vazia, e não travessão', () => {
    // Os cartões mostram "R$ 0" no original; zero é um número, não ausência.
    expect(receitaDaCarteira([])).toEqual({
      quantidade: 0,
      abertura: 0,
      fechamento: 0,
      total: 0,
    })
  })
})

describe('relatório de vagas abertas', () => {
  const aberta = (over: Partial<Vaga> = {}) => vaga({ abertura: '2026-08-01', ...over })

  it('conta os dias em aberto a partir da data de abertura', () => {
    expect(diasEmAberto(aberta(), HOJE)).toBe(16)
  })

  it('não conta dias de quem não tem abertura registrada', () => {
    expect(diasEmAberto(aberta({ abertura: null }), HOJE)).toBeNull()
  })

  it('tira a média ignorando quem não tem abertura', () => {
    // Sem ignorar, a vaga sem data entraria como zero e puxaria a média
    // para baixo, sugerindo uma agilidade que não existe.
    const media = mediaEmAberto(
      [aberta(), aberta({ abertura: '2026-08-11' }), aberta({ abertura: null })],
      HOJE,
    )
    expect(media).toBe(11) // (16 + 6) / 2
  })

  it('devolve null quando ninguém tem abertura', () => {
    expect(mediaEmAberto([aberta({ abertura: null })], HOJE)).toBeNull()
  })

  it('só entra vaga ABERTA — o relatório é de cobrança', () => {
    const html = construirRelatorioVagasHtml(
      [aberta({ cargo: 'Em andamento' }), vaga({ cargo: 'Já fechada', status: 'fechada' })],
      'todas',
      HOJE,
    )
    expect(html).toContain('Em andamento')
    expect(html).not.toContain('Já fechada')
  })

  it('o filtro de internas deixa a externa de fora, e esconde a coluna de receita', () => {
    const html = construirRelatorioVagasHtml(
      [aberta({ cargo: 'Da casa' }), aberta({ cargo: 'De cliente', tipo: 'externa', cliente: 'X' })],
      'interna',
      HOJE,
    )
    expect(html).toContain('Da casa')
    expect(html).not.toContain('De cliente')
    expect(html).not.toContain('Receita')
  })

  it('agrupa por setor, com a contagem do grupo', () => {
    const html = construirRelatorioVagasHtml(
      [aberta({ setor: 'Marketing' }), aberta({ id: 'v2', setor: 'Marketing' })],
      'todas',
      HOJE,
    )
    expect(html).toContain('<b>Marketing</b> · 2 vagas')
  })

  it('chama de "Sem setor" quem não tem setor, em vez de agrupar no vazio', () => {
    const html = construirRelatorioVagasHtml([aberta({ setor: null })], 'todas', HOJE)
    expect(html).toContain('Sem setor')
  })

  it('escapa o que veio do usuário — o cargo entra em HTML', () => {
    const html = construirRelatorioVagasHtml([aberta({ cargo: '<script>x</script>' })], 'todas', HOJE)
    expect(html).not.toContain('<script>x</script>')
    expect(html).toContain('&lt;script&gt;')
  })

  it('não quebra com a lista vazia', () => {
    expect(construirRelatorioVagasHtml([], 'todas', HOJE)).toContain('Nenhuma vaga aberta')
  })

  it('oferece o botão de baixar em PDF, que não sai na folha impressa', () => {
    // O PDF sai pelo diálogo de impressão ("Salvar como PDF"); o botão fica
    // na tela para quem fechou o diálogo — mas não pode aparecer no papel.
    const html = construirRelatorioVagasHtml([aberta()], 'todas', HOJE)
    expect(html).toContain('Baixar em PDF')
    expect(html).toContain('window.print()')
    expect(html).toMatch(/@media print\{[^}]*\}[^@]*\.no-print\{display:none\}/)
  })
})
