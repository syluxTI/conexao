import { describe, expect, it } from 'vitest'
import { construirRelatorioFolhaHtml } from '../relatorioFolha'
import type { FolhaResposta } from '../lib'

/**
 * O RELATÓRIO DA FOLHA, para o RH imprimir ou salvar em PDF.
 *
 * A montagem é uma função pura (HTML em string) pelo mesmo arranjo dos
 * relatórios de vagas e de metas: o que é testável mora aqui; a página só
 * abre a janela e chama a impressão.
 */

const HOJE = '2026-09-03'

function folha(over: Partial<FolhaResposta> = {}): FolhaResposta {
  return {
    competencia: '2026-08-01',
    status: 'fechada',
    linhas: [
      {
        user_id: 'u1',
        nome: 'Ana Beatriz',
        setor: 'Arte',
        cargo: 'Coordenadora de Arte',
        base: 4000,
        minimo: null,
        origem: 'salario',
        adiantamentos: { valor: 500, itens: [] },
        beneficios: 200,
        descontos: 100,
        faltas: { dias: 0, valor: 0, periodos: [] },
        diarias: { valor: 250, itens: [] },
        comissoes: { valor: 0, itens: [] },
        liquido: 3850,
        ajuste: null,
      },
    ],
    totais: {
      base: 4000,
      adiantamentos: 500,
      beneficios: 200,
      descontos: 100,
      faltas: 0,
      diarias: 250,
      comissoes: 0,
      liquido: 3850,
    },
    ...over,
  }
}

describe('relatório da folha de pagamentos', () => {
  it('diz a competência e o estado da folha no título', () => {
    const html = construirRelatorioFolhaHtml(folha(), HOJE)
    expect(html).toContain('Folha de pagamentos — Agosto de 2026')
    expect(html).toContain('Fechada')
  })

  it('avisa quando a folha ainda está aberta — os números podem mudar', () => {
    const html = construirRelatorioFolhaHtml(folha({ status: 'aberta' }), HOJE)
    expect(html).toContain('Aberta')
    expect(html).toContain('ainda pode mudar')
  })

  it('traz a linha de cada pessoa, com o líquido da tela', () => {
    const html = construirRelatorioFolhaHtml(folha(), HOJE)
    expect(html).toContain('Ana Beatriz')
    expect(html).toContain('Coordenadora de Arte')
    expect(html).toContain('3.850,00')
  })

  it('fecha com a linha de totais', () => {
    const html = construirRelatorioFolhaHtml(folha(), HOJE)
    expect(html).toContain('Totais')
    expect(html).toContain('4.000,00')
  })

  it('não traz coluna de reembolso: ele é pago fora da folha', () => {
    // O PDF tinha a coluna "Reembolsos*" com a nota de rodapé dizendo que ela
    // não somava no líquido. Coluna que ninguém paga pela folha é o convite a
    // pagar duas vezes: agora o reembolso não aparece no relatório.
    const html = construirRelatorioFolhaHtml(folha(), HOJE)
    expect(html).not.toMatch(/<th[^>]*>Reembolsos\*?<\/th>/)
    // A nota continua EXPLICANDO por que ele não está ali — quem fecha a folha
    // precisa saber onde o reembolso é pago, e não só que ele falta.
    expect(html).toMatch(/reembolso NÃO entra na folha/)
  })

  it('mantém as colunas de diária e comissão, que continuam na folha', () => {
    // A mudança era de UM tipo só. O PDF é a cópia que vai para o arquivo
    // contábil: uma coluna a menos aqui vira uma conferência que não fecha.
    const html = construirRelatorioFolhaHtml(folha(), HOJE)
    expect(html).toMatch(/<th[^>]*>Diárias<\/th>/)
    expect(html).toMatch(/<th[^>]*>Comissão<\/th>/)
    expect(html).toContain('250,00')
  })

  it('avisa quem está sem salário cadastrado, em vez de mostrar R$ 0,00 seco', () => {
    const f = folha()
    f.linhas[0].origem = 'sem_salario'
    f.linhas[0].base = 0
    const html = construirRelatorioFolhaHtml(f, HOJE)
    expect(html).toContain('sem salário')
  })

  it('tolera o adiantamento como número seco, do formato antigo da API', () => {
    const f = folha()
    f.linhas[0].adiantamentos = 500 as never
    expect(construirRelatorioFolhaHtml(f, HOJE)).toContain('500,00')
  })

  it('escapa o que veio do usuário — nome entra em HTML', () => {
    const f = folha()
    f.linhas[0].nome = '<script>x</script>'
    const html = construirRelatorioFolhaHtml(f, HOJE)
    expect(html).not.toContain('<script>x</script>')
    expect(html).toContain('&lt;script&gt;')
  })

  it('marca a base proporcional do novato, com a conta de dias', () => {
    const f = folha()
    f.linhas[0].novato = { desde: '2026-08-24', dias: 8, fracao: 8 / 30 }
    const html = construirRelatorioFolhaHtml(f, HOJE)
    expect(html).toContain('proporcional desde 24/08')
    expect(html).toContain('8/30')
    expect(html).not.toContain('avos')
  })

  it('oferece o botão de baixar em PDF, que não sai na folha impressa', () => {
    const html = construirRelatorioFolhaHtml(folha(), HOJE)
    expect(html).toContain('Baixar em PDF')
    expect(html).toContain('window.print()')
    expect(html).toMatch(/@media print\{[^}]*\}[^@]*\.no-print\{display:none\}/)
  })
})
