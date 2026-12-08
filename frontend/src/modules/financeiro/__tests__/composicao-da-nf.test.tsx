import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'

import { composicaoDaNf, lerMinhaNf } from '../composicaoDaNf'
import type { LinhaDaFila } from '../composicaoDaNf'

/**
 * A COMPOSIÇÃO DO VALOR A EMITIR — as pílulas da aba Nota Fiscal.
 *
 * A aba já dizia QUANTO emitir: o líquido do prestador na folha mais recente
 * FECHADA. O que ela não dizia é DE QUE aquele número é feito, e era a primeira
 * pergunta de quem recebe: "os R$ 8.500 têm a diária da viagem dentro?".
 * Conferir isso exigia a aba Pagamentos, que o prestador não alcança.
 *
 * ⚠️ AS PÍLULAS TÊM DUAS FONTES, e é de propósito.
 *   SALÁRIO sai da folha fechada (`minha-nf` → `linha.base`). DIÁRIAS e
 *   COMISSÃO saem da tabela "Aguardando pagamento" da aba Aprovações — as
 *   linhas `aguardando_aprovacao` de quem está olhando.
 *
 *   Não existe tipo "salário" na fila de aprovações: salário não se pede, ele é
 *   da folha. Por isso a pílula dele não acompanhou a troca de fonte.
 *
 *   A CONSEQUÊNCIA É QUE AS PÍLULAS FALAM DE DOIS MOMENTOS: o salário é
 *   dinheiro já fechado, e as outras duas são dinheiro que ainda espera a mesa
 *   do CFO. Quem mexer aqui precisa saber disso antes de somá-las.
 *
 * ⚠️ PÍLULA PARA TODO VALOR SABIDO, ZERO INCLUÍDO — e aqui esta tela é a
 *   EXCEÇÃO da casa, não a regra. A fila do CFO escreve '—' no prêmio sem valor
 *   em dinheiro; aqui R$ 0,00 aparece.
 *
 *   O motivo é que as três pílulas respondem "de que é feito o que vou
 *   emitir?", e omitir a linha deixava duas respostas com a mesma cara: "não
 *   houve diária neste mês" e "a tela não sabe da diária". Quem confere precisa
 *   distinguir as duas, e R$ 0,00 é como se escreve a primeira.
 *
 *   `null` CONTINUA SEM PÍLULA, pelo motivo oposto: ali o valor não é sabido.
 *   Só o salário pode ser `null` (a rota `minha-nf` pode não ter respondido);
 *   diárias e comissão são sempre número, porque a fila está no cliente.
 *
 * ⚠️ AS PÍLULAS NÃO SOMAM O VALOR A EMITIR, e agora menos ainda.
 *   Já não somavam quando as três vinham da folha (VA, VT, prêmio, falta e
 *   adiantamento também entram no líquido). Com diárias e comissão vindo da
 *   fila, elas são de outro momento, que nem entrou naquele líquido. A tela
 *   continua proibida de escrever "total" ou "=" perto das pílulas.
 */

/** Uma linha da fila "Aguardando pagamento" — só o que a soma precisa ver. */
function naFila(over: Partial<LinhaDaFila> = {}): LinhaDaFila {
  return {
    tipo: 'diaria',
    status: 'aguardando_aprovacao',
    valor: 100,
    beneficiario_id: 'ueu',
    ...over,
  }
}

/** O valor da parcela daquela chave, ou `undefined` se ela não foi gerada. */
function valorDa(parcelas: ReturnType<typeof composicaoDaNf>, chave: string) {
  return parcelas.find((p) => p.chave === chave)?.valor
}

describe('composicaoDaNf', () => {
  const NF = { competencia: '2026-09-01', valor: 8500, salario: 5000 }

  it('tira o salário da folha e as diárias e a comissão da fila', () => {
    const fila = [
      naFila({ tipo: 'diaria', valor: 300 }),
      naFila({ tipo: 'diaria', valor: 200 }),
      naFila({ tipo: 'comissao', valor: 1200 }),
    ]
    const p = composicaoDaNf(NF, fila, 'ueu')
    // A ordem é a do contracheque, não a alfabética: o salário é o que a pessoa
    // procura primeiro, e o que varia menos.
    expect(p.map((x) => x.chave)).toEqual(['salario', 'diarias', 'comissao'])
    // As duas diárias somadas, e não a última vista.
    expect(p.map((x) => x.valor)).toEqual([5000, 500, 1200])
  })

  it('fila vazia escreve R$ 0,00 em vez de omitir a parcela', () => {
    /*
     * A REGRA DESTA TELA, e ela é a exceção da casa: a fila do CFO mostra '—'
     * no prêmio sem valor em dinheiro, e aqui o zero aparece escrito.
     *
     * Sem a pílula, "não houve diária neste mês" e "a tela não sabe da diária"
     * ficavam com a mesma cara — a linha simplesmente ausente. Quem confere o
     * que vai emitir precisa distinguir as duas.
     */
    const p = composicaoDaNf(NF, [], 'ueu')
    expect(p.map((x) => x.chave)).toEqual(['salario', 'diarias', 'comissao'])
    expect(p.map((x) => x.valor)).toEqual([5000, 0, 0])
    // Escrito como moeda, e não '—' nem vazio.
    expect(valorDa(p, 'diarias')).toBe(0)
    expect(p.find((x) => x.chave === 'diarias')!.texto).toMatch(/R\$\s0,00/)
  })

  it('não mostra a diária de outra pessoa na minha nota', () => {
    /*
     * A tabela da aba Aprovações é a fila do CFO INTEIRA — ela lista todo mundo,
     * porque é isso que o aprovador precisa ver. A aba Nota Fiscal é a do
     * próprio prestador, e somar a fila crua aqui faria a diária do colega
     * entrar na nota dele. O filtro é por `beneficiario_id`, que é quem RECEBE.
     */
    const fila = [naFila({ valor: 300 }), naFila({ valor: 900, beneficiario_id: 'outro' })]
    expect(valorDa(composicaoDaNf(NF, fila, 'ueu'), 'diarias')).toBe(300)
  })

  it('a linha de equipe, sem beneficiário, não cai na nota de quem pediu', () => {
    // Premiação de time não tem `beneficiario_id`. Cair no `solicitante_id` como
    // reserva creditaria o líder pelo prêmio do time inteiro.
    const fila = [naFila({ valor: 400, beneficiario_id: null })]
    expect(valorDa(composicaoDaNf(NF, fila, 'ueu'), 'diarias')).toBe(0)
  })

  it('só soma o que ainda aguarda a mesa do CFO', () => {
    /*
     * É o mesmo filtro que a tabela "Aguardando pagamento" aplica:
     * `status === 'aguardando_aprovacao'`. A aprovada já virou folha
     * (`competencia_folha` é carimbado na aprovação) e contá-la aqui cobraria
     * duas vezes; a reprovada não é dinheiro; e a de evento em 'aguardando_cro'
     * nem chegou à mesa do CFO, então também não está naquela tabela.
     */
    const fila = [
      naFila({ valor: 300 }),
      naFila({ valor: 111, status: 'aprovada' }),
      naFila({ valor: 222, status: 'paga' }),
      naFila({ valor: 333, status: 'reprovada' }),
      naFila({ valor: 444, status: 'recebida' }),
      naFila({ valor: 555, status: 'aguardando_cro' }),
      naFila({ valor: 666, status: 'aguardando_financeiro' }),
    ]
    expect(valorDa(composicaoDaNf(NF, fila, 'ueu'), 'diarias')).toBe(300)
  })

  it('reembolso, premiação e compra não são diária nem comissão', () => {
    // A fila do CFO recebe sete tipos; só dois têm pílula. Reembolso é
    // devolução de gasto, não contraprestação — não entra na nota de serviço.
    const fila = [
      naFila({ tipo: 'reembolso', valor: 400 }),
      naFila({ tipo: 'premiacao', valor: 500 }),
      naFila({ tipo: 'compra', valor: 600 }),
      naFila({ tipo: 'nota_fiscal', valor: 700 }),
      naFila({ tipo: 'distrato', valor: 800 }),
    ]
    const p = composicaoDaNf(NF, fila, 'ueu')
    expect(valorDa(p, 'diarias')).toBe(0)
    expect(valorDa(p, 'comissao')).toBe(0)
  })

  it('linha sem valor não zera a soma das outras', () => {
    // Prêmio sem valor em dinheiro grava `valor: null`. Tratá-lo como 0 está
    // certo; deixar o `null` entrar na soma daria NaN e a pílula sumiria.
    const fila = [naFila({ valor: null }), naFila({ valor: 250 })]
    expect(valorDa(composicaoDaNf(NF, fila, 'ueu'), 'diarias')).toBe(250)
  })

  it('soma centavos sem o lixo do ponto flutuante', () => {
    // 120.10 + 80.20 dá 200.29999999999998 em float. Sem arredondar, o `valor`
    // da parcela carrega a sujeira para quem quiser contá-la depois.
    const fila = [naFila({ valor: 120.1 }), naFila({ valor: 80.2 })]
    expect(valorDa(composicaoDaNf(NF, fila, 'ueu'), 'diarias')).toBe(200.3)
  })

  it('sem folha fechada, as duas da fila aparecem e o salário não', () => {
    /*
     * A MUDANÇA DE COMPORTAMENTO desta troca de fonte. Antes, sem folha fechada
     * não havia pílula nenhuma, porque as três saíam da folha. A fila de
     * aprovações não depende de fechamento: a diária que espera pagamento espera
     * desde que foi lançada, e é informação que o prestador já podia ver.
     *
     * O salário fica de fora porque ali é `null`, e não zero: sem folha fechada
     * a tela NÃO SABE o salário, e "Salário R$ 0,00" seria falso.
     */
    const p = composicaoDaNf(null, [naFila({ valor: 300 })], 'ueu')
    expect(p.map((x) => x.chave)).toEqual(['diarias', 'comissao'])
    expect(p.map((x) => x.valor)).toEqual([300, 0])
  })

  it('API antiga sem salário: a fila continua aparecendo', () => {
    /*
     * A JANELA DE DEPLOY É REAL: a Netlify publica o frontend e o workflow do
     * Supabase publica a edge function, em deploys independentes. Entre um e
     * outro esta tela conversa com a API antiga, que devolve só `competencia` e
     * `valor`. Sem `salario` a pílula dele não vem — mas a fila é do cliente, e
     * não passa por aquela rota.
     */
    const antiga = lerMinhaNf({ competencia: '2026-09-01', valor: 8500 })
    expect(antiga).not.toBeNull()
    expect(antiga!.valor).toBe(8500)
    const p = composicaoDaNf(antiga!, [naFila({ tipo: 'comissao', valor: 700 })], 'ueu')
    expect(p.map((x) => x.chave)).toEqual(['diarias', 'comissao'])
    expect(p.map((x) => x.valor)).toEqual([0, 700])
  })

  it('salário zerado e SABIDO vira pílula de R$ 0,00; salário não sabido, não', () => {
    // A distinção que a regra do zero preserva: 0 é resposta, `null` é a falta
    // dela. Quem não tem salário registrado vê a linha; quem está na janela de
    // deploy não vê, porque ali ninguém sabe o número.
    expect(valorDa(composicaoDaNf({ ...NF, salario: 0 }, [], 'ueu'), 'salario')).toBe(0)
    expect(valorDa(composicaoDaNf({ ...NF, salario: null }, [], 'ueu'), 'salario')).toBeUndefined()
  })
})

describe('lerMinhaNf', () => {
  it('aceita a resposta completa', () => {
    expect(lerMinhaNf({ competencia: '2026-09-01', valor: 8500, salario: 5000 })).toMatchObject({
      competencia: '2026-09-01',
      valor: 8500,
      salario: 5000,
    })
  })

  it('recusa folha não fechada, valor ausente e valor não positivo', () => {
    // Os três casos que a aba já tratava: sem folha fechada o servidor devolve
    // nulos, e um líquido zerado ou negativo não é número a emitir.
    expect(lerMinhaNf({ competencia: null, valor: null })).toBeNull()
    expect(lerMinhaNf({ competencia: '2026-09-01', valor: 0 })).toBeNull()
    expect(lerMinhaNf({ competencia: '2026-09-01', valor: -10 })).toBeNull()
    expect(lerMinhaNf({ valor: 8500 })).toBeNull()
    expect(lerMinhaNf(null)).toBeNull()
    expect(lerMinhaNf(undefined)).toBeNull()
  })

  it('ignora salário que não é número — nem NaN, nem texto, nem negativo', () => {
    // O valor vem de JSON: um campo que chegue como string derrubaria o
    // `formatarBRL` da pílula, e um negativo não é parcela a receber.
    const base = { competencia: '2026-09-01', valor: 8500 }
    expect(lerMinhaNf({ ...base, salario: '5000' })!.salario).toBeNull()
    expect(lerMinhaNf({ ...base, salario: -1 })!.salario).toBeNull()
    expect(lerMinhaNf({ ...base, salario: NaN })!.salario).toBeNull()
    // Zero é número a receber e passa: quem não tem salário registrado vê a
    // pílula de R$ 0,00, e isso é diferente de `null`.
    expect(lerMinhaNf({ ...base, salario: 0 })!.salario).toBe(0)
  })
})

/* ─────────────────────────── A aba, na tela ─────────────────────────────── */

const { visao, apiFetch, dados } = vi.hoisted(() => ({
  visao: { atual: 'colaborador' as string },
  apiFetch: vi.fn(),
  dados: { solicitacoes: [] as unknown[], importacoes: [] as unknown[] },
}))

const PERFIS = [{ id: 'ueu', nome: 'Ana Prestadora', setor: 'Comercial' }]

function consulta(tabela: string) {
  const passo: Record<string, unknown> = {
    select: () => passo,
    eq: () => passo,
    in: () => passo,
    order: () => passo,
    then: (ok: (r: { data: unknown[]; error: null }) => unknown) => {
      const data =
        tabela === 'profiles' || tabela === 'prestadores_do_financeiro'
          ? PERFIS
          : tabela === 'solicitacoes_financeiras'
            ? dados.solicitacoes
            : tabela === 'comissao_importacoes'
              ? dados.importacoes
              : []
      return Promise.resolve({ data, error: null }).then(ok)
    },
  }
  return passo
}

vi.mock('../../../shared/services/supabaseClient', () => ({
  supabase: { from: (t: string) => consulta(t), rpc: (f: string) => consulta(f) },
}))
vi.mock('../../../shared/services/api', () => ({ apiFetch }))
vi.mock('../../auth/useAuth', () => ({
  useAuth: () => ({
    role: visao.atual,
    realRole: visao.atual,
    funcao: null,
    session: { user: { id: 'ueu' } },
  }),
}))

const { default: FinanceiroPage } = await import('../pages/FinanceiroPage')

/** Uma linha de `solicitacoes_financeiras`, na forma que a página lê. */
function linha(over: Record<string, unknown> = {}) {
  return {
    id: 'l1',
    tipo: 'diaria',
    solicitante_id: 'lider',
    beneficiario_id: 'ueu',
    equipe: null,
    setor: 'Comercial',
    valor: 300,
    motivo: 'outros',
    motivo_outro: null,
    observacao: null,
    status: 'aguardando_aprovacao',
    prazo_em: new Date(Date.now() + 40 * 3600000).toISOString(),
    decidido_por: null,
    decidido_em: null,
    justificativa_decisao: null,
    recebida_por: null,
    recebida_em: null,
    created_at: '2026-09-12T10:00:00.000Z',
    data_ocorrencia: '2026-09-10',
    categoria: 'producao',
    contexto: 'interno_dia_util',
    comprovante_path: null,
    comprovante_nome: null,
    competencia_folha: null,
    excluida_em: null,
    excluida_por: null,
    ...over,
  }
}

/** Abre a aba Nota Fiscal com a resposta que `minha-nf` deve devolver. */
async function abrirNf(minhaNf: unknown) {
  apiFetch.mockImplementation((path: string) =>
    path === '/api/financeiro/minha-nf'
      ? Promise.resolve(minhaNf)
      : Promise.resolve({ solicitacao: { id: 'nf1' } }),
  )
  render(<FinanceiroPage />)
  fireEvent.click(await screen.findByRole('button', { name: 'Nota Fiscal' }))
}

describe('as pílulas na aba Nota Fiscal', () => {
  beforeEach(() => {
    visao.atual = 'colaborador'
    dados.solicitacoes = []
    apiFetch.mockReset()
  })

  it('abrem o salário da folha e o que aguarda pagamento na fila', async () => {
    dados.solicitacoes = [
      linha({ id: 'd1', tipo: 'diaria', valor: 1200 }),
      linha({ id: 'd2', tipo: 'diaria', valor: 800 }),
      linha({ id: 'c1', tipo: 'comissao', valor: 1500 }),
    ]
    await abrirNf({ competencia: '2026-09-01', valor: 8500, salario: 5000 })

    const composicao = await screen.findByRole('list', { name: /composição do valor a emitir/i })
    // Os rótulos e os valores, na ordem do contracheque. `formatarBRL` devolve
    // espaço NÃO-QUEBRÁVEL depois do 'R$' — daí o regex, e não `toBe`.
    expect(within(composicao).getAllByRole('listitem')).toHaveLength(3)
    expect(composicao).toHaveTextContent(/Salário/)
    expect(composicao).toHaveTextContent(/5\.000,00/)
    expect(composicao).toHaveTextContent(/Diárias/)
    // 1.200 + 800 — as duas linhas da fila somadas, não a maior delas.
    expect(composicao).toHaveTextContent(/2\.000,00/)
    expect(composicao).toHaveTextContent(/Comissão/)
    expect(composicao).toHaveTextContent(/1\.500,00/)
  })

  it('o mês sem nada na fila mostra Diárias e Comissão em R$ 0,00', async () => {
    /*
     * O ZERO É ESCRITO, e esta tela é a exceção da casa por isso: a fila do CFO
     * põe '—' no prêmio sem valor em dinheiro, e aqui a pílula aparece com
     * R$ 0,00. A pílula ausente fazia "não houve diária" e "a tela não sabe"
     * ficarem iguais, e aqui a pessoa está conferindo o que vai emitir.
     */
    await abrirNf({ competencia: '2026-09-01', valor: 5000, salario: 5000 })

    const composicao = await screen.findByRole('list', { name: /composição do valor a emitir/i })
    expect(within(composicao).getAllByRole('listitem')).toHaveLength(3)
    /*
     * A BUSCA É DENTRO DA LISTA, com `within`, e isto não é preciosismo: a aba
     * tem um `<select>` de "Tipo da NF" cujas opções são justamente Diária,
     * Comissão e Prestação de serviço mensal. Um `screen.getByText(/Comissão/)`
     * global acha aquele `<option>` e dá verde sem provar nada sobre a pílula.
     */
    expect(within(composicao).getByText(/Diárias/)).toBeInTheDocument()
    expect(within(composicao).getByText(/Comissão/)).toBeInTheDocument()
    /*
     * DUAS vezes R$ 0,00 — uma por pílula. O `\s` do regex é o que casa o espaço
     * NÃO-QUEBRÁVEL que o `formatarBRL` devolve; com espaço normal não casa.
     */
    expect(composicao.textContent!.match(/R\$\s0,00/g)).toHaveLength(2)
    // E o salário continua com o valor dele, não zerado junto.
    expect(composicao).toHaveTextContent(/5\.000,00/)
  })

  it('a diária do colega não entra na minha composição', async () => {
    dados.solicitacoes = [
      linha({ id: 'd1', valor: 300 }),
      linha({ id: 'd2', valor: 9000, beneficiario_id: 'outro' }),
    ]
    await abrirNf({ competencia: '2026-09-01', valor: 8500, salario: 5000 })

    const composicao = await screen.findByRole('list', { name: /composição do valor a emitir/i })
    expect(composicao).toHaveTextContent(/300,00/)
    expect(composicao.textContent).not.toContain('9.000,00')
  })

  it('não promete que as pílulas fecham a conta do valor a emitir', async () => {
    // Com diárias e comissão vindo da fila, elas não estão nem no líquido que a
    // folha fechou. A tela não pode escrever "total" nem "=".
    dados.solicitacoes = [linha({ valor: 300 })]
    await abrirNf({ competencia: '2026-09-01', valor: 9000, salario: 5000 })

    const composicao = await screen.findByRole('list', { name: /composição do valor a emitir/i })
    expect(composicao).not.toHaveTextContent(/total/i)
    expect(composicao.textContent).not.toContain('=')
  })

  it('sem folha fechada, a fila aparece e o salário não', async () => {
    /*
     * Era "sem folha fechada não há pílula nenhuma". Deixou de ser: a fila não
     * espera o fechamento, e o aviso de esperar continua, agora ao lado dela.
     *
     * O SALÁRIO É O ÚNICO QUE SOME, e some porque ali é `null` e não zero — sem
     * folha fechada a tela não sabe o salário, e escrever R$ 0,00 seria afirmar
     * que não há salário.
     */
    dados.solicitacoes = [linha({ valor: 300 })]
    await abrirNf({ competencia: null, valor: null })

    await screen.findByText(/quando o RH fechar a folha/i)
    const composicao = await screen.findByRole('list', { name: /composição do valor a emitir/i })
    expect(within(composicao).getAllByRole('listitem')).toHaveLength(2)
    expect(composicao).toHaveTextContent(/Diárias/)
    expect(composicao).toHaveTextContent(/300,00/)
    expect(within(composicao).queryByText(/Salário/)).toBeNull()
  })

  it('sem folha fechada e sem fila: os dois zeros, e o aviso de esperar', async () => {
    // A lista não depende mais da folha. O que o prestador lê aqui é "nada
    // aguardando pagamento", que é resposta — e não ausência de resposta.
    await abrirNf({ competencia: null, valor: null })

    await screen.findByText(/quando o RH fechar a folha/i)
    const composicao = await screen.findByRole('list', { name: /composição do valor a emitir/i })
    expect(within(composicao).getAllByRole('listitem')).toHaveLength(2)
    expect(composicao.textContent!.match(/R\$\s0,00/g)).toHaveLength(2)
    expect(within(composicao).queryByText(/Salário/)).toBeNull()
  })

  it('a rota fora do ar não derruba a aba, e a fila segue de pé', async () => {
    // A fila vem do Supabase, não de `minha-nf`: a rota caída tira o salário e o
    // valor pré-preenchido, e não as outras duas pílulas.
    dados.solicitacoes = [linha({ valor: 300 })]
    apiFetch.mockImplementation((path: string) =>
      path === '/api/financeiro/minha-nf'
        ? Promise.reject(new Error('Rota não encontrada'))
        : Promise.resolve({ solicitacao: { id: 'nf1' } }),
    )
    render(<FinanceiroPage />)
    fireEvent.click(await screen.findByRole('button', { name: 'Nota Fiscal' }))

    expect(await screen.findByLabelText(/Valor da NF/)).toHaveValue('')
    const composicao = await screen.findByRole('list', { name: /composição do valor a emitir/i })
    expect(composicao).toHaveTextContent(/Diárias/)
    expect(composicao).toHaveTextContent(/300,00/)
  })

  it('o valor pré-preenchido continua sendo o líquido da folha, não a soma da fila', async () => {
    /*
     * A FILA NÃO MEXE NO CAMPO. As pílulas explicam; o número que o prestador
     * emite continua saindo de `minha-nf`. Somar a fila aqui mudaria o valor da
     * nota, e uma diária ainda não aprovada viraria dinheiro faturado.
     */
    dados.solicitacoes = [linha({ valor: 300 })]
    await abrirNf({ competencia: '2026-09-01', valor: 8500, salario: 5000 })

    expect(await screen.findByLabelText(/Valor da NF/)).toHaveValue('8.500,00')
  })
})
