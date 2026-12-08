import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'

/**
 * AS COLUNAS DERIVADAS DA FOLHA (§14).
 *
 * Diária e comissão aprovadas entram na folha sem ninguém lançar. Isso cria
 * três riscos que estes testes seguram:
 *
 * 1. DINHEIRO CONTADO DUAS VEZES. `beneficios` continua sendo só o que o RH
 *    digitou; os derivados são colunas próprias. Se alguém voltar a somá-los
 *    dentro de benefícios, a linha para de fechar e aqui fica vermelho.
 * 2. TELA BRANCA NA JANELA DE DEPLOY. O frontend sai pela Netlify e a Edge
 *    Function pelo workflow do Supabase — deploys independentes. Entre um e
 *    outro, a tela nova recebe a folha ANTIGA, sem os campos novos.
 * 3. O REEMBOLSO VOLTANDO PARA A FOLHA. Ele é pago POR FORA, pelo Comprovante
 *    de pagamento, e saiu da folha inteira — da conta, da coluna e do PDF.
 *    Antes ele ficava ali "para conferência", sem somar no líquido; uma coluna
 *    de folha que ninguém paga pela folha é o convite a pagar duas vezes.
 *
 * ⚠️ O 2 E O 3 SE CRUZAM, e é o que o fixture desenha: a API ANTIGA ainda manda
 * `reembolsos`, e durante a janela de deploy a tela nova vai receber o campo.
 * Por isso ele CONTINUA no fixture — a tela tem de IGNORÁ-LO, e não de exigir
 * que ele não venha. Tirar o campo daqui faria o teste parar de medir
 * exatamente o caso que acontece em produção.
 */

const { visao, apiFetch, folha } = vi.hoisted(() => ({
  visao: { atual: 'rh' as string },
  apiFetch: vi.fn(),
  folha: { atual: null as unknown },
}))

function consulta() {
  const passo: Record<string, unknown> = {
    select: () => passo,
    eq: () => passo,
    in: () => passo,
    order: () => passo,
    then: (ok: (r: { data: unknown[]; error: null }) => unknown) =>
      Promise.resolve({ data: [], error: null }).then(ok),
  }
  return passo
}

vi.mock('../../../shared/services/supabaseClient', () => ({
  supabase: { from: () => consulta(), rpc: () => consulta() },
}))

vi.mock('../../../shared/services/api', () => ({ apiFetch }))

vi.mock('../../auth/useAuth', () => ({
  useAuth: () => ({
    role: visao.atual,
    realRole: visao.atual,
    funcao: null,
    session: { user: { id: 'u-rh' } },
  }),
}))

const { default: FinanceiroPage } = await import('../pages/FinanceiroPage')

/** Uma linha de folha com os campos derivados preenchidos. */
function comDerivados() {
  return {
    competencia: '2026-08-01',
    status: 'aberta',
    linhas: [
      {
        user_id: 'u1',
        nome: 'Bruno Silva',
        setor: 'Comercial',
        cargo: 'Analista',
        base: 5000,
        minimo: null,
        adiantamentos: 0,
        beneficios: 100,
        descontos: 0,
        faltas: { dias: 0, valor: 0, periodos: [] },
        /*
         * ⚠️ DE PROPÓSITO, E NÃO SOBRA DE REFATORAÇÃO. É o campo que a API
         * ANTIGA ainda devolve na janela entre os dois deploys. A folha não o
         * usa mais, e o teste `ignora o reembolso…` existe para provar que ele
         * não reaparece na tela só porque chegou na resposta.
         */
        reembolsos: {
          valor: 48.9,
          itens: [{ id: 'r1', valor: 48.9, motivo: 'uber', descricao: 'Corrida.' }],
        },
        diarias: {
          valor: 300,
          itens: [
            { id: 'd1', valor: 150, motivo: 'turbo', descricao: null },
            { id: 'd2', valor: 150, motivo: 'focus', descricao: null },
          ],
        },
        comissoes: {
          valor: 50,
          itens: [{ id: 'c1', valor: 50, motivo: 'Planilha de agosto', descricao: null }],
        },
        // 5000 + 100 de benefícios + 300 de diárias + 50 de comissão. O
        // reembolso NÃO entra: é a conta do service depois da mudança.
        liquido: 5450,
        ajuste: null,
      },
    ],
    totais: {
      base: 5000,
      adiantamentos: 0,
      beneficios: 100,
      descontos: 0,
      faltas: 0,
      reembolsos: 48.9,
      diarias: 300,
      comissoes: 50,
      liquido: 5450,
    },
  }
}

/** A MESMA folha como a API ANTIGA a devolveria: sem os campos derivados. */
function semDerivados() {
  const f = comDerivados()
  const linha = { ...f.linhas[0] } as Record<string, unknown>
  delete linha.diarias
  delete linha.comissoes
  const totais = { ...f.totais } as Record<string, unknown>
  delete totais.diarias
  delete totais.comissoes
  return { ...f, linhas: [linha], totais }
}

async function abrirPagamentos() {
  render(<FinanceiroPage />)
  fireEvent.click(await screen.findByRole('button', { name: 'Folha de Pagamentos' }))
  return within(await screen.findByRole('table'))
}

describe('colunas de diárias e comissão na folha', () => {
  beforeEach(() => {
    visao.atual = 'rh'
    folha.atual = comDerivados()
    apiFetch.mockReset()
    apiFetch.mockImplementation(() => Promise.resolve(folha.atual))
  })

  it('anota o novato: a base veio proporcional, com a conta de dias', async () => {
    // O RH vê um salário menor que o da ficha; sem a conta na tela, a
    // conclusão seria "o portal calculou errado" — que era o bug antigo, só
    // que ao contrário.
    const f = comDerivados() as { linhas: Record<string, unknown>[] }
    f.linhas[0].novato = { desde: '2026-08-24', dias: 8, fracao: 8 / 30 }
    folha.atual = f
    const tabela = await abrirPagamentos()
    expect(tabela.getByText(/proporcional desde 24\/08/)).toBeInTheDocument()
    expect(tabela.getByText(/8\/30/)).toBeInTheDocument()
    expect(tabela.queryByText(/avos/)).toBeNull()
  })

  it('baixa a folha em PDF: escreve o relatório e abre a impressão', async () => {
    // Mesmo arranjo dos relatórios de vagas e metas: janela + print(), onde
    // vive o "Salvar como PDF". O conteúdo é a folha da tela, sem recálculo.
    const escrever = vi.fn()
    const imprimir = vi.fn()
    const abrir = vi.spyOn(window, 'open').mockReturnValue({
      document: { write: escrever, close: vi.fn() },
      focus: vi.fn(),
      print: imprimir,
    } as unknown as Window)
    await abrirPagamentos()
    fireEvent.click(screen.getByRole('button', { name: /Baixar em PDF/ }))
    expect(escrever).toHaveBeenCalledWith(expect.stringContaining('Folha de pagamentos'))
    expect(imprimir).toHaveBeenCalled()
    abrir.mockRestore()
  })

  it('não traz coluna de Reembolsos: reembolso é pago fora da folha', async () => {
    const tabela = await abrirPagamentos()
    expect(tabela.queryByRole('columnheader', { name: 'Reembolsos' })).toBeNull()
  })

  it('mantém Diárias e Comissão, que continuam caindo na folha', async () => {
    // A mudança era de UM tipo só. Se diária ou comissão saírem junto, a folha
    // deixa de pagar o que o CFO aprovou — e ninguém reclama, porque o valor
    // simplesmente não aparece.
    const tabela = await abrirPagamentos()
    expect(tabela.getByRole('columnheader', { name: 'Diárias' })).toBeInTheDocument()
    expect(tabela.getByRole('columnheader', { name: 'Comissão' })).toBeInTheDocument()
  })

  it('ignora o reembolso que a API antiga ainda manda, em vez de exibi-lo', async () => {
    // A janela entre o deploy da Netlify e o do Supabase é real, e nela a
    // resposta ainda traz `reembolsos`. Campo que o tipo não declara a tela
    // ignora — o que não se pode fazer é EXIGIR que ele não venha.
    const tabela = await abrirPagamentos()
    await waitFor(() => expect(tabela.getByText('Bruno Silva')).toBeInTheDocument())
    expect(tabela.queryByText(/48,90/)).toBeNull()
  })

  it('mostra o valor da diária e da comissão na linha da pessoa', async () => {
    const tabela = await abrirPagamentos()
    await waitFor(() => expect(tabela.getByText('Bruno Silva')).toBeInTheDocument())
    expect(tabela.getAllByText(/300,00/).length).toBeGreaterThan(0)
    expect(tabela.getAllByText(/50,00/).length).toBeGreaterThan(0)
  })

  /*
   * ESTES QUATRO CASOS MEDEM A COLUNA COMISSÃO, e não a Diárias.
   *
   * A Diárias tem a lista de origens VISÍVEL (ver o describe do fim do
   * arquivo), e nela o sub-rótulo de contagem só aparece para o excedente além
   * de `MAX_ORIGENS_NA_CELULA`. A COMISSÃO é a que ficou no arranjo original —
   * contagem na tela, detalhe no `title` —, e é ela que estes quatro seguram.
   *
   * ⚠️ ERAM DA COLUNA REEMBOLSOS, que saiu da folha. Repontá-los para a
   * Comissão não é remendo: `CelulaDerivada` já zerou `restantes` uma vez
   * quando não recebe `motivos`, e o sub-rótulo das duas colunas sem catálogo
   * desapareceu inteiro sem que nada ficasse vermelho por outro caminho. Sem
   * estes casos, aquele bug volta sem aviso.
   */
  it('abre o número em quantos lançamentos o formaram', async () => {
    // A pergunta de quem vê um valor que não lançou é "de onde saiu isso?".
    const tabela = await abrirPagamentos()
    expect(await tabela.findByText('1 lançamento')).toBeInTheDocument()
  })

  it('escreve o singular quando o lançamento é um só', async () => {
    // Uma planilha de comissão no mês é o caso COMUM: "1 lançamentos" seria a
    // regra, não um canto raro.
    const tabela = await abrirPagamentos()
    expect(await tabela.findByText('1 lançamento')).toBeInTheDocument()
    expect(tabela.queryByText('1 lançamentos')).toBeNull()
  })

  it('leva motivo e valor de cada origem no title (o §14)', async () => {
    const tabela = await abrirPagamentos()
    const detalhe = await tabela.findByText('1 lançamento')
    expect(detalhe.getAttribute('title')).toContain('Planilha de agosto')
    expect(detalhe.getAttribute('title')).toContain('50,00')
  })

  it('não põe "+" onde não há lista acima para somar', async () => {
    // Em Comissão o sub-rótulo É a contagem inteira; um "+1 lançamento"
    // prometeria um segundo lançamento escondido que não existe.
    const tabela = await abrirPagamentos()
    const detalhe = await tabela.findByText('1 lançamento')
    expect(detalhe.textContent).not.toContain('+')
  })

  it('não mistura os derivados dentro de benefícios', async () => {
    // benefícios = 100 (só o que o RH lançou). Se alguém somar os derivados
    // ali, vira 450,00 e a linha conta o mesmo dinheiro duas vezes.
    //
    // A asserção é por CÉLULA, não por texto solto: "450,00" também aparece
    // dentro do líquido (5.450,00), e um `queryByText` casaria com ele.
    const tabela = await abrirPagamentos()
    await waitFor(() => expect(tabela.getByText('Bruno Silva')).toBeInTheDocument())

    const celulas = tabela.getAllByRole('cell')
    // Colaborador · Base · Mín. garantido · Adiantamentos · BENEFÍCIOS · …
    expect(celulas[4].textContent).toMatch(/100,00/)
    expect(celulas[4].textContent).not.toMatch(/450,00/)
  })

  it('não mostra sub-rótulo quando não há lançamento', async () => {
    const f = comDerivados()
    f.linhas[0].diarias = { valor: 0, itens: [] }
    f.linhas[0].comissoes = { valor: 0, itens: [] }
    folha.atual = f
    const tabela = await abrirPagamentos()
    await waitFor(() => expect(tabela.getByText('Bruno Silva')).toBeInTheDocument())
    expect(tabela.queryByText(/lançamento/)).not.toBeInTheDocument()
  })
})

describe('folha vinda da API antiga (janela entre os dois deploys)', () => {
  beforeEach(() => {
    visao.atual = 'rh'
    folha.atual = semDerivados()
    apiFetch.mockReset()
    apiFetch.mockImplementation(() => Promise.resolve(folha.atual))
  })

  it('não derruba a aba de Pagamentos', async () => {
    // Mostrar R$ 0,00 por alguns minutos é degradação; tela branca é queda.
    const tabela = await abrirPagamentos()
    await waitFor(() => expect(tabela.getByText('Bruno Silva')).toBeInTheDocument())
  })

  it('mostra zero nas colunas derivadas, em vez de quebrar a linha', async () => {
    const tabela = await abrirPagamentos()
    await waitFor(() => expect(tabela.getByText('Bruno Silva')).toBeInTheDocument())
    expect(tabela.getAllByText(/R\$\s*0,00/).length).toBeGreaterThan(0)
  })

  it('o total continua somando sem os campos derivados', async () => {
    const tabela = await abrirPagamentos()
    expect(await tabela.findByText('Totais')).toBeInTheDocument()
  })
})

/**
 * AS DIÁRIAS ABERTAS NA PRÓPRIA CÉLULA.
 *
 * Quem fecha a folha confere a coluna Diárias contra a aba de Diárias, linha a
 * linha. Com o detalhe só no `title`, essa conferência dependia de passar o
 * mouse em cada célula — e o que estava na tela era um total que ninguém
 * lançou. Agora os valores de cada diária da pessoa ficam visíveis embaixo do
 * total, com o mesmo rótulo de motivo que a aba mostra.
 */
describe('os valores de cada diária dentro da coluna Diárias', () => {
  beforeEach(() => {
    visao.atual = 'rh'
    folha.atual = comDerivados()
    apiFetch.mockReset()
    apiFetch.mockImplementation(() => Promise.resolve(folha.atual))
  })

  /** As células da linha, na ordem de `COLUNAS_DA_FOLHA`. */
  async function celulasDaLinha() {
    const tabela = await abrirPagamentos()
    await waitFor(() => expect(tabela.getByText('Bruno Silva')).toBeInTheDocument())
    return tabela.getAllByRole('cell')
  }

  it('lista o valor de cada diária, com o rótulo do motivo', async () => {
    const tabela = await abrirPagamentos()
    await waitFor(() => expect(tabela.getByText('Bruno Silva')).toBeInTheDocument())
    // Regex, e não texto exato: `formatarBRL` devolve espaço não-quebrável.
    expect(tabela.getByText(/150,00 · Turbo/)).toBeInTheDocument()
    expect(tabela.getByText(/150,00 · Focus/)).toBeInTheDocument()
  })

  it('põe a lista na célula de Diárias, e não em outra coluna', async () => {
    // Colaborador · Base · Mín. garantido · Adiantamentos · Benefícios ·
    // DIÁRIAS · Comissão · Descontos · Líquido · Ação
    //
    // ⚠️ OS ÍNDICES ANDARAM UM PARA A ESQUERDA quando a coluna Reembolsos saiu
    // da folha. Eram 6 (Diárias) e 5 (Reembolsos); são 5 e 6 agora, e o 6 é a
    // Comissão.
    const celulas = await celulasDaLinha()
    expect(celulas[5].textContent).toMatch(/Turbo/)
    expect(celulas[5].textContent).toMatch(/Focus/)
    expect(celulas[6].textContent).not.toMatch(/Turbo|Focus/)
  })

  it('mantém o total em cima da lista: é ele que entra na conta', async () => {
    const celulas = await celulasDaLinha()
    expect(celulas[5].textContent).toMatch(/300,00/)
  })

  it('não abre a comissão: a coluna que se confere linha a linha é a Diárias', async () => {
    // A Comissão mostra o total e conta os lançamentos; o detalhe fica no
    // `title`. Abrir as duas colunas derivadas encheria a linha de texto de
    // 11px e faria a folha parar de se ler como tabela.
    const celulas = await celulasDaLinha()
    expect(celulas[6].textContent).toMatch(/50,00/)
    expect(celulas[6].textContent).not.toMatch(/Planilha de agosto/)
  })

  it('resume o excedente quando a pessoa tem muitas diárias no mês', async () => {
    // Seis diárias numa célula esticariam a linha da folha inteira.
    const f = comDerivados()
    f.linhas[0].diarias = {
      valor: 750,
      itens: Array.from({ length: 6 }, (_, i) => ({
        id: `d${i}`,
        valor: 125,
        motivo: 'turbo',
        descricao: null,
      })),
    }
    folha.atual = f
    const tabela = await abrirPagamentos()
    expect(await tabela.findByText(/^\+2 lançamentos$/)).toBeInTheDocument()
    expect(tabela.getAllByText(/125,00 · Turbo/)).toHaveLength(4)
  })
})
