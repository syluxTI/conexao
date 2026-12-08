import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'

import {
  COLUNAS_DAS_RESCISOES,
  COLUNAS_DOS_MEUS_ADIANTAMENTOS,
  colunasDaGestaoDeSolicitacoes,
  colunasDasComissoes,
  colunasDasCompras,
  colunasDosComprovantes,
  filtrarNaColuna,
} from '../buscaNaTabela'
import type { ColunaBuscavel } from '../buscaNaTabela'
import { COLUNAS_DO_HISTORICO } from '../historicoUnificado'
import type { LinhaDoHistorico } from '../historicoUnificado'

/**
 * A BUSCA POR COLUNA EM TODAS AS TABELAS DO FINANCEIRO.
 *
 * O pedido (07/10/2026): uma pílula acima de cada tabela, com um dropdown que
 * escolhe a coluna e um campo ao lado que procura nela; o clique no título
 * deixa de escolher a coluna da busca; e as tabelas que ganham a pílula perdem
 * a cor.
 *
 * O QUE MUDOU DE CONTRATO:
 *
 *   1. a coluna da busca saiu de `ordem?.coluna` e virou estado próprio. O
 *      clique no cabeçalho CONTINUA ordenando — só deixou de arrastar a busca;
 *   2. oito tabelas que não tinham busca nenhuma passaram a ter. Não tinham
 *      porque a busca dependia do cabeçalho clicável, que só duas usavam;
 *   3. saíram o acento por coluna (`data-acento`/`col-ordenada`) e a cor dos
 *      chips de status, escopados à aba por `.fin-sem-cor`.
 *
 * ⚠️ A BUSCA PROCURA O QUE A CÉLULA MOSTRA, e é o que a maior parte destes
 *    testes prende. Quem digita está lendo a tela: "15.000" olhando para a
 *    linha de apoio do valor, "aguardando" olhando para a coluna de
 *    comprovante, "por marina" olhando para quem lançou a comissão. Buscar no
 *    dado cru não acharia nenhum dos três.
 */

/* ───────────────────── O motor, sem passar pela tela ───────────────────── */

describe('filtrarNaColuna', () => {
  interface Bicho {
    nome: string
    setor: string
  }
  const COLUNAS: ColunaBuscavel<Bicho>[] = [
    { chave: 'nome', label: 'Nome', texto: (b) => b.nome },
    { chave: 'setor', label: 'Setor', texto: (b) => b.setor },
  ]
  const LISTA: Bicho[] = [
    { nome: 'Ana Souza', setor: 'Comercial' },
    { nome: 'Bruno Lima', setor: 'Almoxarifado' },
  ]

  it('busca vazia não filtra nada', () => {
    // Campo em branco não é filtro. Só espaço também não: quem apaga o que
    // digitou costuma deixar um espaço atrás.
    expect(filtrarNaColuna(LISTA, COLUNAS, 'nome', '')).toHaveLength(2)
    expect(filtrarNaColuna(LISTA, COLUNAS, 'nome', '   ')).toHaveLength(2)
  })

  it('procura por pedaço, e não pelo começo', () => {
    // "almox" tem que achar "Almoxarifado": ninguém digita o nome inteiro de
    // um setor, e quem procura "souza" está pensando no sobrenome.
    expect(filtrarNaColuna(LISTA, COLUNAS, 'setor', 'almox').map((b) => b.nome)).toEqual([
      'Bruno Lima',
    ])
    expect(filtrarNaColuna(LISTA, COLUNAS, 'nome', 'souza').map((b) => b.nome)).toEqual([
      'Ana Souza',
    ])
  })

  it('ignora acento e caixa dos dois lados', () => {
    const comAcento = [{ nome: 'Ângela Reis', setor: 'TI' }]
    expect(filtrarNaColuna(comAcento, COLUNAS, 'nome', 'angela')).toHaveLength(1)
    expect(filtrarNaColuna(comAcento, COLUNAS, 'nome', 'ÂNGELA')).toHaveLength(1)
  })

  it('procura SÓ na coluna escolhida', () => {
    // O ponto do mecanismo: "comercial" é setor de Ana, e procurar em Nome não
    // pode achá-la. Sem isto a pílula seria uma busca global com um dropdown
    // decorativo ao lado.
    expect(filtrarNaColuna(LISTA, COLUNAS, 'nome', 'comercial')).toEqual([])
    expect(filtrarNaColuna(LISTA, COLUNAS, 'setor', 'comercial')).toHaveLength(1)
  })

  it('chave desconhecida devolve tudo, e não lista vazia', () => {
    /*
     * ESCONDER É O ERRO CARO. Várias dessas tabelas mudam de colunas conforme o
     * papel de quem olha, e uma chave que sobrou de antes da troca esconderia a
     * tabela inteira sem nada na tela explicando por quê. Não filtrar é o erro
     * barato: a pessoa vê as linhas e tenta de novo.
     */
    expect(filtrarNaColuna(LISTA, COLUNAS, 'coluna_que_nao_existe', 'ana')).toHaveLength(2)
  })
})

/* ───────────────────────── Os catálogos, um a um ───────────────────────── */

/** O texto que aquele catálogo extrai da linha, na coluna de chave `chave`. */
function textoDe<L>(colunas: readonly ColunaBuscavel<L>[], chave: string, linha: L): string {
  const c = colunas.find((x) => x.chave === chave)
  if (c == null) throw new Error(`a coluna "${chave}" não está no catálogo`)
  return c.texto(linha)
}

describe('o catálogo de "Meus adiantamentos"', () => {
  const LINHA = {
    valor: 1500,
    motivo: 'saude' as const,
    recebimento_desejado: '2026-09-20',
    status: 'recusado',
    data_pagamento: null,
    justificativa_rh: 'Fora da política.',
  }

  it('procura o valor como a tela o escreve, com R$ e milhar', () => {
    expect(textoDe(COLUNAS_DOS_MEUS_ADIANTAMENTOS, 'valor', LINHA)).toMatch(/R\$\s1\.500,00/)
  })

  it('procura o motivo pelo rótulo, não pela chave do banco', () => {
    // Quem procura está lendo "Saúde", e 'saude' não está na tela.
    expect(textoDe(COLUNAS_DOS_MEUS_ADIANTAMENTOS, 'motivo', LINHA)).not.toBe('saude')
  })

  it('a data sai em dd/mm/aaaa, que é como a célula a mostra', () => {
    expect(textoDe(COLUNAS_DOS_MEUS_ADIANTAMENTOS, 'recebimento', LINHA)).toBe('20/09/2026')
  })

  it('a resposta do RH só é buscável na linha recusada', () => {
    /*
     * A CÉLULA SÓ A MOSTRA NA RECUSADA — nas outras ela escreve '—'. Procurar
     * nela acharia a justificativa de um adiantamento agendado, cujo texto não
     * está em lugar nenhum da tabela: a linha apareceria sem o motivo visível
     * do casamento, e quem procura leria como defeito.
     */
    expect(textoDe(COLUNAS_DOS_MEUS_ADIANTAMENTOS, 'resposta', LINHA)).toBe('Fora da política.')
    const agendado = { ...LINHA, status: 'agendado', justificativa_rh: 'texto escondido' }
    expect(textoDe(COLUNAS_DOS_MEUS_ADIANTAMENTOS, 'resposta', agendado)).toBe('—')
  })
})

describe('o catálogo da gestão de solicitações', () => {
  const COLUNAS = colunasDaGestaoDeSolicitacoes({
    decide: true,
    nomeDe: (id) => (id === 'u1' ? 'Ana Souza' : '—'),
    setorDe: (id) => (id === 'u1' ? 'Comercial' : '—'),
  })
  /* A LINHA É O PRÓPRIO ADIANTAMENTO desde 25/10/2026: a lista deixou de juntar
     reembolso e diária, e com ela saiu a camada `LinhaSolicitacao` que embrulhava
     os três tipos num punhado de campos comuns. */
  const LINHA = {
    user_id: 'u1',
    created_at: '2026-09-12T10:00:00.000Z',
    valor: 3000,
    motivo: 'saude',
    status: 'agendado',
    salario_base: 15000,
    percentual: 20,
    data_pagamento: '2026-10-05',
  }

  it('o valor carrega o salário e o percentual da linha de apoio', () => {
    // A célula mostra "R$ 3.000,00" e, embaixo, "20% de R$ 15.000,00". Quem
    // procura "15.000" está lendo a segunda linha, e ela é parte da célula.
    const texto = textoDe(COLUNAS, 'valor', LINHA)
    expect(texto).toMatch(/3\.000,00/)
    expect(texto).toMatch(/15\.000,00/)
  })

  it('o status carrega a data de pagamento, que a célula mostra junto', () => {
    const texto = textoDe(COLUNAS, 'status', LINHA)
    expect(texto).toMatch(/Pagar/i)
    expect(texto).toMatch(/05\/10\/2026/)
  })

  it('não há coluna Tipo — a lista toda é de um tipo só', () => {
    /*
     * Ela dizia qual dos três tipos era a linha. Sem a união, repetiria
     * "Adiantamento" em toda linha, e no dropdown ofereceria procurar numa
     * palavra que é a mesma em todas elas.
     */
    expect(COLUNAS.map((c) => c.chave)).not.toContain('tipo')
  })

  it('Colaborador é a PRIMEIRA, que é onde a pílula abre', () => {
    // A pílula abre na primeira coluna do catálogo, e a pergunta desta fila é
    // "cadê o pedido do Matheus".
    expect(COLUNAS[0].chave).toBe('colaborador')
  })

  it('sem `decide` a coluna Motivo não entra no catálogo', () => {
    /*
     * O CATÁLOGO ACOMPANHA O `<thead>`. Sem `decide` não há coluna Motivo na
     * tabela, e oferecê-la no dropdown deixaria procurar num texto invisível —
     * a tabela filtraria por algo que quem olha não tem como ler.
     */
    const semDecidir = colunasDaGestaoDeSolicitacoes({
      decide: false,
      nomeDe: () => '—',
      setorDe: () => '—',
    })
    expect(semDecidir.map((c) => c.chave)).not.toContain('motivo')
    expect(COLUNAS.map((c) => c.chave)).toContain('motivo')
  })

  it('a coluna Status é sempre a última, com ou sem Motivo', () => {
    // É a ordem do cabeçalho, e o dropdown tem que ler na mesma sequência.
    const semDecidir = colunasDaGestaoDeSolicitacoes({
      decide: false,
      nomeDe: () => '—',
      setorDe: () => '—',
    })
    expect(COLUNAS[COLUNAS.length - 1].chave).toBe('status')
    expect(semDecidir[semDecidir.length - 1].chave).toBe('status')
  })
})

describe('o catálogo das rescisões', () => {
  const LINHA = {
    nome: 'Carlos Dias',
    cargo: 'Montador',
    data_contrato: '2025-02-01',
    data_saida: '2026-09-30',
    total: 3150,
    dias_trabalhados: 21,
    valor_dia: 150,
    status: 'aguardando_cfo',
    data_pagamento: null,
  }

  it('o total carrega as parcelas que a célula abre embaixo dele', () => {
    // "21 dias × R$ 150,00" está na tela, e um total de rescisão que não se
    // abre é número que ninguém assina — quem confere procura pelo pedaço.
    const texto = textoDe(COLUNAS_DAS_RESCISOES, 'total', LINHA)
    expect(texto).toMatch(/3\.150,00/)
    expect(texto).toMatch(/21 dias/)
    expect(texto).toMatch(/150,00/)
  })

  it('o status é o rótulo do fluxo do adiantamento, com a data de pagamento quando houver', () => {
    // O MESMO vocabulário da fila de adiantamentos (30/10/2026): quem procura
    // "aguardando" acha a que espera o CFO; quem procura "03/10" acha a paga
    // naquele dia, porque a célula mostra a data sob o chip.
    expect(textoDe(COLUNAS_DAS_RESCISOES, 'status', LINHA)).toBe('Aguardando CFO')
    const paga = { ...LINHA, status: 'paga', data_pagamento: '2026-10-03T12:00:00.000Z' }
    expect(textoDe(COLUNAS_DAS_RESCISOES, 'status', paga)).toBe('Pago 03/10/2026')
  })

  it('a ordem do status é só pelo rótulo — a data não entra', () => {
    const status = COLUNAS_DAS_RESCISOES.find((c) => c.chave === 'status')
    const paga = { ...LINHA, status: 'paga', data_pagamento: '2026-10-03' }
    expect(status?.ordenarPor?.(paga)).toBe('Pago')
  })

  it('a coluna se chama "Status", e "Situação" não existe mais', () => {
    expect(COLUNAS_DAS_RESCISOES.map((c) => c.label)).toContain('Status')
    expect(COLUNAS_DAS_RESCISOES.map((c) => c.chave)).not.toContain('situacao')
  })
})

describe('o catálogo das compras', () => {
  const COLUNAS = colunasDasCompras({ nomeDe: (id) => (id === 'u1' ? 'Ana Souza' : '—') })
  const LINHA = {
    solicitante_id: 'u1',
    created_at: '2026-09-12T10:00:00.000Z',
    observacao: 'Cadeira ergonômica',
    quantidade: 2,
    valor: null,
    modalidade: 'solicitacao',
    status: 'reprovada',
    justificativa_decisao: 'Sem orçamento no trimestre.',
  }

  it('o item é a observação — a coluna em que a busca mais vale', () => {
    // É a única maneira de achar "cadeira" numa lista de duzentos pedidos.
    expect(textoDe(COLUNAS, 'item', LINHA)).toBe('Cadeira ergonômica')
  })

  /*
   * MODALIDADE E VALOR entraram com a 0122. Procurar por "pagamento" nessa
   * coluna é a pergunta de quem confere — "o que já foi comprado e está
   * esperando conferência?" —, e é por isso que ela é uma coluna e não um ícone.
   */
  it('a modalidade diz se é pedido ou compra já paga', () => {
    expect(textoDe(COLUNAS, 'modalidade', LINHA)).toBe('Solicitação')
    expect(textoDe(COLUNAS, 'modalidade', { ...LINHA, modalidade: 'pagamento' })).toBe(
      'Pagamento com NF',
    )
  })

  it('compra anterior à 0122 (modalidade NULL) se lê como solicitação', () => {
    // Lê-la como pagamento prometeria uma nota fiscal que a linha não tem.
    expect(textoDe(COLUNAS, 'modalidade', { ...LINHA, modalidade: null })).toBe('Solicitação')
  })

  it('o valor do pedido é travessão, e não R$ 0,00', () => {
    // Zero afirmaria que o item não custa nada; a solicitação não traz preço.
    expect(textoDe(COLUNAS, 'valor', LINHA)).toBe('—')
    expect(textoDe(COLUNAS, 'valor', { ...LINHA, valor: 1250.5 })).toMatch(/1\.250,50/)
  })

  it('o status carrega a justificativa da decisão, que a célula mostra abaixo', () => {
    const texto = textoDe(COLUNAS, 'status', LINHA)
    // "Reprovado", no vocabulário das etapas (04/11/2026) — o que o chip mostra.
    expect(texto).toMatch(/Reprovado/i)
    expect(texto).toMatch(/Sem orçamento/)
  })

  it('quantidade ausente vira travessão, não "undefined"', () => {
    expect(textoDe(COLUNAS, 'quantidade', { ...LINHA, quantidade: null })).toBe('—')
  })
})

describe('o catálogo do Histórico', () => {
  /* Desde 29/10/2026 o catálogo é sobre a LINHA UNIFICADA (`montarHistorico`):
     título, detalhe e comprovante já chegam resolvidos pela página. */
  const BASE: LinhaDoHistorico = {
    id: 'solicitacao:d1',
    origem: 'solicitacao',
    quem: 'Ana Souza',
    titulo: 'Rescisão',
    detalhe: 'A pedido do prestador',
    valor: 500,
    decididoEm: null,
    responsavel: '—',
    status: 'Aguardando aprovação',
    classe: 'liberacao',
    justificativa: null,
    comprovante: 'Sem comprovante',
    quando: '2026-08-16T10:00:00.000Z',
  }

  const COLUNAS = COLUNAS_DO_HISTORICO

  it('não oferece as colunas da fila que saiu — Prazo, Motivo e Solicitante', () => {
    const chaves = COLUNAS.map((c) => c.chave)
    expect(chaves).not.toContain('prazo')
    expect(chaves).not.toContain('motivo')
    expect(chaves).not.toContain('solicitante')
    expect(chaves).toContain('responsavel')
  })

  it('o nome do pagamento é o da tela: o distrato se chama "Rescisão"', () => {
    // `rotuloDaSolicitacao` é quem decide isso, e vem da página de propósito —
    // é regra de tela, não do catálogo. Aqui se prende que o catálogo lê o
    // título E a linha de apoio, para a busca achar pelos dois.
    expect(textoDe(COLUNAS, 'premio', BASE)).toBe('Rescisão A pedido do prestador')
  })

  it('"sem comprovante" é buscável — é a pergunta de auditoria da coluna', () => {
    expect(textoDe(COLUNAS, 'comprovante', BASE)).toBe('Sem comprovante')
  })

  it('o responsável é quem decidiu, e travessão quando ninguém decidiu', () => {
    expect(textoDe(COLUNAS, 'responsavel', BASE)).toBe('—')
    expect(textoDe(COLUNAS, 'responsavel', { ...BASE, responsavel: 'Paulo CFO' })).toBe('Paulo CFO')
  })

  it('o status ordena pelo veredicto, não pela justificativa escrita', () => {
    const status = COLUNAS.find((c) => c.chave === 'status')!
    const linha = { ...BASE, status: 'Reprovada', justificativa: 'Fora da política.' }
    expect(status.texto(linha)).toBe('Reprovada Fora da política.')
    expect(status.ordenarPor?.(linha)).toBe('Reprovada')
  })
})

describe('o catálogo dos comprovantes de pagamento', () => {
  const COLUNAS = colunasDosComprovantes({
    quem: () => 'Ana Souza',
    pagamento: () => 'PIX R$ 500',
    anexos: (s) => (s.justificativa_decisao === 'tem' ? 1 : 0),
  })
  const BASE = {
    setor: 'Comercial',
    valor: 500,
    observacao: null,
    status: 'aprovada',
    solicitante_id: 'ulider',
    decidido_em: '2026-09-28T12:00:00.000Z',
    decidido_por: 'ucfo',
    justificativa_decisao: null,
  }

  it('procurar "aguardando" separa o que falta do que já veio', () => {
    // É a fila de trabalho desta aba: sem a busca, separar as duas metades
    // exige ler a coluna linha por linha.
    expect(textoDe(COLUNAS, 'comprovante', BASE)).toBe('Aguardando comprovante')
    expect(textoDe(COLUNAS, 'comprovante', { ...BASE, justificativa_decisao: 'tem' })).toBe(
      'Anexado',
    )
  })

  it('"aprovado em" sai como data, e não como timestamp do banco', () => {
    expect(textoDe(COLUNAS, 'aprovado', BASE)).toBe('28/09/2026')
  })
})

describe('o catálogo das comissões', () => {
  const COLUNAS = colunasDasComissoes({
    nomeDe: (id) => (id === 'u1' ? 'Ana Souza' : 'Marina Lima'),
  })
  const LINHA = {
    beneficiario_id: 'u1',
    solicitante_id: 'ulider',
    valor: 1200,
    data_ocorrencia: '2026-09-10',
    created_at: '2026-09-12T10:00:00.000Z',
    competencia_folha: null,
    status: 'aguardando_aprovacao',
    justificativa_decisao: null,
  }

  it('colaborador carrega quem lançou, que a célula mostra em "por …"', () => {
    // É o que quem aprova lê antes de decidir, e o que `recusarAutoDecisao` usa
    // para barrar a própria assinatura.
    const texto = textoDe(COLUNAS, 'colaborador', LINHA)
    expect(texto).toMatch(/Ana Souza/)
    expect(texto).toMatch(/por Marina Lima/)
  })

  it('a data é a da OCORRÊNCIA quando há uma, não a do lançamento', () => {
    expect(textoDe(COLUNAS, 'data', LINHA)).toBe('10/09/2026')
    const semOcorrencia = { ...LINHA, data_ocorrencia: null }
    expect(textoDe(COLUNAS, 'data', semOcorrencia)).toBe('12/09/2026')
  })

  it('a folha é travessão até a aprovação carimbar a competência', () => {
    // Prometer um mês para o que ninguém aprovou seria dizer que o dinheiro já
    // está lá.
    expect(textoDe(COLUNAS, 'folha', LINHA)).toBe('—')
    expect(textoDe(COLUNAS, 'folha', { ...LINHA, competencia_folha: '2026-09-01' })).toMatch(
      /Setembro/i,
    )
  })

  it('a coluna se chama "Aprovação", o mesmo texto do cabeçalho', () => {
    // Nas outras tabelas ela é "Status"; aqui a coluna É a decisão, e o
    // dropdown tem que dizer o que o `<th>` diz.
    expect(COLUNAS.find((c) => c.chave === 'aprovacao')?.label).toBe('Aprovação')
  })
})

/* ──────────────────────── A pílula, nas dez tabelas ───────────────────── */

const { visao, apiFetch } = vi.hoisted(() => ({
  visao: { atual: 'rh' as string },
  apiFetch: vi.fn(),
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

vi.mock('../../../shared/services/api', () => ({
  apiFetch: (caminho: string, opcoes?: RequestInit) => {
    apiFetch(caminho, opcoes)
    if (caminho.startsWith('/api/financeiro/rescisoes')) return Promise.resolve({ rescisoes: [] })
    return Promise.resolve({})
  },
}))

vi.mock('../../auth/useAuth', () => ({
  useAuth: () => ({
    role: visao.atual,
    realRole: ['financeiro', 'aprovador_financeiro'].includes(visao.atual)
      ? 'colaborador'
      : visao.atual,
    funcao: ['financeiro', 'aprovador_financeiro'].includes(visao.atual) ? visao.atual : null,
    viewAsRole: null,
    session: { user: { id: 'ueu' } },
  }),
}))

const { default: FinanceiroPage } = await import('../pages/FinanceiroPage')

/** Abre a aba cujo botão tem este nome. */
async function abrirAba(nome: string) {
  render(<FinanceiroPage />)
  fireEvent.click(await screen.findByRole('button', { name: nome }))
  // Diárias abre no calendário (29/10/2026); a pílula de busca é da lista.
  if (nome === 'Diárias') fireEvent.click(await screen.findByRole('button', { name: 'Lista' }))
}

/** Quantas pílulas de busca a tela tem agora. */
function pilulas(): HTMLElement[] {
  return [...document.querySelectorAll('.busca-pilula')] as HTMLElement[]
}

describe('a pílula aparece em todas as abas do Financeiro', () => {
  beforeEach(() => {
    visao.atual = 'rh'
    apiFetch.mockReset()
  })

  /*
   * O RH alcança as nove abas, e é por isso que a visão destes testes é dele:
   * com um papel mais estreito, metade das abas não abriria e o teste daria
   * verde por não ter encontrado tabela nenhuma para conferir.
   */
  /*
   * ADIANTAMENTO E RESCISÃO FICAM DE FORA DESTA LISTA: a pílula da fila da
   * gestão perdeu o dropdown de propósito em 26/10/2026 (`colunaFixa`), e a
   * das rescisões em 30/10/2026, pelo mesmo pedido. As duas estão medidas logo
   * abaixo, nos testes que exigem a ausência — deixá-las aqui faria o loop
   * cobrar de volta o seletor que se acabou de tirar.
   */
  const UMA_PILULA = [
    'Folha de Pagamentos',
    'Comissões',
    'Nota Fiscal',
    'Solicitações',
    'Comprovantes de pagamento',
  ]

  for (const nome of UMA_PILULA) {
    it(`a aba ${nome} tem pílula de busca com dropdown e campo`, async () => {
      await abrirAba(nome)
      const todas = pilulas()
      expect(todas.length).toBeGreaterThanOrEqual(1)
      // Cada pílula tem as duas peças: o dropdown escolhe, o campo procura.
      for (const p of todas) {
        expect(within(p).getByRole('combobox', { name: 'Coluna onde pesquisar' })).toBeDefined()
        expect(within(p).getByRole('searchbox')).toBeDefined()
      }
    })
  }

  it('a pílula da fila de adiantamentos tem campo e NÃO tem dropdown', async () => {
    /*
     * A exceção da tela, e por pedido do dono do sistema: aquela fila responde
     * "cadê o pedido do Matheus" e nada mais, então a coluna é fixa no
     * Colaborador. O campo continua lá — tirar os dois deixaria a tabela sem
     * busca nenhuma, que é outra mudança.
     */
    await abrirAba('Adiantamento')
    const p = pilulas()[0]
    expect(within(p).getByRole('searchbox')).toBeDefined()
    expect(within(p).queryByRole('combobox', { name: 'Coluna onde pesquisar' })).toBeNull()
  })

  it('a pílula das rescisões tem campo e NÃO tem dropdown: procura só pelo nome', async () => {
    /*
     * A segunda exceção, pelo mesmo pedido (30/10/2026): quem abre a aba
     * Rescisão procura "a rescisão da Ana", e o dropdown oferecia cargo, datas
     * e status a quem só queria digitar um nome. A coluna fixa é a primeira do
     * catálogo — Prestador — e o rótulo do campo diz isso.
     */
    await abrirAba('Rescisão')
    const p = pilulas()[0]
    expect(within(p).getByRole('searchbox', { name: /pesquisar por prestador/i })).toBeDefined()
    expect(within(p).queryByRole('combobox', { name: 'Coluna onde pesquisar' })).toBeNull()
  })

  it('a pílula de Reembolsos tem campo e NÃO tem dropdown: procura só pelo nome', async () => {
    // A terceira exceção, pelo mesmo pedido (30/10/2026): a coluna fixa é a
    // primeira do catálogo, Colaborador.
    await abrirAba('Reembolso')
    const p = pilulas()[0]
    expect(within(p).getByRole('searchbox', { name: /pesquisar por colaborador/i })).toBeDefined()
    expect(within(p).queryByRole('combobox', { name: 'Coluna onde pesquisar' })).toBeNull()
  })

  it('a pílula de Diárias tem campo e NÃO tem dropdown: procura só pelo nome', async () => {
    // A quarta exceção, pelo mesmo pedido (30/10/2026).
    await abrirAba('Diárias')
    fireEvent.click(await screen.findByRole('button', { name: 'Lista' }))
    const p = pilulas()[0]
    expect(within(p).getByRole('searchbox', { name: /pesquisar por colaborador/i })).toBeDefined()
    expect(within(p).queryByRole('combobox', { name: 'Coluna onde pesquisar' })).toBeNull()
  })

  it('a aba Adiantamento tem DUAS pílulas — uma por tabela', async () => {
    // "Meus adiantamentos" e a lista da gestão são duas tabelas, com colunas
    // diferentes. Uma pílula para as duas filtraria a errada.
    //
    // O CFO, e não o RH: o RH deixou de ver "Meus adiantamentos" (25/10/2026),
    // e com uma tabela só a aba teria uma pílula só — o teste mediria a
    // ausência do bloco, não o pareamento que ele existe para guardar.
    visao.atual = 'cfo'
    await abrirAba('Adiantamento')
    expect(pilulas()).toHaveLength(2)
  })

  it('a aba Histórico tem UMA pílula — a fila saiu com a tabela dela', async () => {
    visao.atual = 'aprovador_financeiro'
    await abrirAba('Histórico')
    expect(pilulas()).toHaveLength(1)
  })

  it('o dropdown vem ANTES do campo dentro da pílula', async () => {
    /*
     * Lida da esquerda para a direita, a pílula é uma frase: "procurar em
     * [Colaborador] por [ana]". Na ordem inversa o campo pediria um texto antes
     * de dizer onde ele vai ser procurado.
     */
    await abrirAba('Solicitações')
    const p = pilulas()[0]
    const combo = within(p).getByRole('combobox', { name: 'Coluna onde pesquisar' })
    const campo = within(p).getByRole('searchbox')
    expect(combo.compareDocumentPosition(campo) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('a dica "clique no título para pesquisar nela" não existe mais', async () => {
    // Ela explicava o acoplamento que saiu. Mantê-la ensinaria um gesto que a
    // tela não faz mais.
    await abrirAba('Diárias')
    expect(screen.queryByText(/Clique no título de uma coluna para pesquisar/i)).toBeNull()
  })
})

describe('as tabelas do Financeiro não têm mais cor', () => {
  beforeEach(() => {
    visao.atual = 'rh'
    apiFetch.mockReset()
  })

  it('a raiz da aba carrega `fin-sem-cor`, que zera o acento e os chips', async () => {
    /*
     * ESCOPADO NA RAIZ, e não removido na origem: `ThOrdenavel`, as variáveis de
     * acento e os chips `.tp` são compartilhados com Folgas e Destaques, onde a
     * cor continua valendo. Apagar lá mudaria duas telas que ninguém pediu para
     * mudar — e é esta classe que prende o recorte.
     */
    await abrirAba('Adiantamento')
    expect(document.querySelector('.wrap.fin-sem-cor')).not.toBeNull()
  })

  it('nenhuma pílula carrega `data-acento`', async () => {
    await abrirAba('Folha de Pagamentos')
    for (const p of pilulas()) expect(p).not.toHaveAttribute('data-acento')
  })

  it('a moldura antiga do campo de busca não existe mais', async () => {
    // `.busca-coluna` era a moldura que vestia a cor da coluna escolhida.
    await abrirAba('Diárias')
    expect(document.querySelector('.busca-coluna')).toBeNull()
  })
})
