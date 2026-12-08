import { beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { escolherPeriodo } from '../../../test/calendario'

/**
 * A DIÁRIA DE EVENTO NA TELA (0099).
 *
 * Quem pede diz se a diária é de evento; a de evento passa pelo CRO e depois
 * pela mesa do CFO, a outra vai direto ao CFO.
 *
 * NA ABA DIÁRIAS NÃO HÁ MAIS COLUNA DE APROVAÇÃO: os botões Aprovar e Reprovar
 * saíram, e toda decisão passou para o chip de status. A etapa do CRO termina
 * pelo item "Aguardando aprovação do CFO" — ver o comentário mais abaixo.
 */

/*
 * A VISÃO E A IDENTIDADE REAL SÃO COISAS DIFERENTES, e é disso que este arquivo
 * passou a tratar.
 *
 * `atual` é a visão que DESENHA a tela (o que `useAuth().role` devolve).
 * `papelReal` e `funcao` são quem a pessoa É — e é por eles que o BANCO
 * responde. A prévia "Ver como → CRO" muda só o primeiro.
 *
 * Sem essa separação o mock servia os mesmos nomes por qualquer porta, e isso
 * escondia o bug: a tela escolhia a fonte dos nomes pela VISÃO, e para o RH em
 * prévia a fonte escolhida respondia vazio.
 */
const { visao, apiFetch, dados } = vi.hoisted(() => ({
  visao: {
    atual: 'lider' as string,
    /** `null` = igual à visão (o caso comum: sem prévia e sem função). */
    papelReal: null as string | null,
    funcao: null as string | null,
  },
  apiFetch: vi.fn(),
  dados: { solicitacoes: [] as unknown[], fontes: [] as string[] },
}))

const PERFIS = [
  { id: 'ueu', nome: 'Eu Mesmo', setor: 'Comercial' },
  { id: 'u1', nome: 'Ana Liderada', setor: 'Comercial' },
  { id: 'ulider', nome: 'Lia Líder', setor: 'Comercial' },
]

/*
 * O CRO NÃO LÊ `profiles`, e o mock precisa dizer isso.
 *
 * A policy da tabela não conhece função específica (ela protege `gestor_id` e
 * as colunas da senha provisória), então para o CRO um `select` em `profiles`
 * volta VAZIO — é a RPC `pessoas_das_diarias` (0099) que lhe entrega os nomes
 * de quem aparece nas diárias.
 *
 * Servir `PERFIS` nas duas portas, como este mock fazia, escondia exatamente o
 * bug que a tela tinha: qualquer porta errada continuava devolvendo os nomes.
 */
/** Quem a pessoa é de verdade — a prévia não mexe nisto, e o banco só olha aqui. */
const papelReal = () => visao.papelReal ?? visao.atual

/** As fontes de nome que a tela consultou nesta montagem. */
function fontesConsultadas(): string[] {
  return dados.fontes
}

/*
 * CADA PORTA RESPONDE A QUEM O BANCO DEIXA, e não a quem a tela acha que é:
 *
 *   · `profiles` — a policy (0044) libera `current_papel() in ('rh','cfo')`, o
 *     gestor e o próprio dono; para o colaborador raso sai praticamente vazio;
 *   · `pessoas_das_diarias()` (0099) — abre com `current_funcao() =
 *     'aprovador_cro'`, que é FALSO para o RH em prévia;
 *   · `prestadores_do_financeiro()` (0053) — a função 'financeiro' e também
 *     rh/cfo, que é a cláusula que torna a prévia honesta.
 */
function consulta(fonte: string) {
  dados.fontes.push(fonte)
  const passo: Record<string, unknown> = {
    select: () => passo,
    eq: () => passo,
    in: () => passo,
    order: () => passo,
    then: (ok: (r: { data: unknown[]; error: null }) => unknown) => {
      const ehPapelQueLeTudo = papelReal() === 'rh' || papelReal() === 'cfo'
      const data =
        fonte === 'profiles'
          ? papelReal() === 'colaborador'
            ? []
            : PERFIS
          : fonte === 'pessoas_das_diarias'
            ? visao.funcao === 'aprovador_cro'
              ? PERFIS
              : []
            : fonte === 'prestadores_do_financeiro'
              ? visao.funcao === 'financeiro' || ehPapelQueLeTudo
                ? PERFIS
                : []
              : fonte === 'solicitacoes_financeiras'
                ? dados.solicitacoes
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
    realRole: visao.papelReal ?? visao.atual,
    funcao: visao.funcao,
    session: { user: { id: 'ueu' } },
  }),
}))

const { default: FinanceiroPage } = await import('../pages/FinanceiroPage')

const escolherPeriodoDaDiaria = (inicio: string, fim = inicio) =>
  escolherPeriodo(/Data da diária/, inicio, fim)

function diaria(parcial: Record<string, unknown> = {}) {
  return {
    id: 'd1',
    tipo: 'diaria',
    solicitante_id: 'ulider',
    beneficiario_id: 'u1',
    equipe: null,
    setor: 'Comercial',
    valor: 125,
    motivo: 'turbo',
    motivo_outro: null,
    observacao: null,
    status: 'aguardando_aprovacao',
    prazo_em: '2099-01-01T00:00:00.000Z',
    decidido_por: null,
    decidido_em: null,
    justificativa_decisao: null,
    recebida_por: null,
    recebida_em: null,
    created_at: '2026-09-30T10:00:00.000Z',
    data_ocorrencia: '2026-09-28',
    categoria: 'operacao',
    contexto: 'interno_dia_util',
    vencimento_dias: null,
    vencimento_em: null,
    comprovante_path: null,
    comprovante_nome: null,
    competencia_folha: null,
    excluida_em: null,
    excluida_por: null,
    evento: false,
    aprovada_cro_por: null,
    aprovada_cro_em: null,
    ...parcial,
  }
}

async function abrirDiarias() {
  render(<FinanceiroPage />)
  fireEvent.click(await screen.findByRole('button', { name: 'Diárias' }))
  // A aba abre no calendário (29/10/2026); a lista fica atrás da chave.
  fireEvent.click(await screen.findByRole('button', { name: 'Lista' }))
}

/** O corpo do POST da diária, já parseado. */
function corpoDoPedido(): Record<string, unknown> {
  const chamada = apiFetch.mock.calls.find(([rota]) => rota === '/api/solicitacoes/diarias')
  if (chamada == null) throw new Error('a diária não foi enviada')
  return JSON.parse(String((chamada[1] as RequestInit).body))
}

async function preencherDiaria() {
  fireEvent.change(await screen.findByLabelText(/Colaborador/), { target: { value: 'u1' } })
  await escolherPeriodoDaDiaria('2026-09-28')
}

beforeEach(() => {
  visao.atual = 'lider'
  visao.papelReal = null
  visao.funcao = null
  dados.solicitacoes = []
  dados.fontes = []
  apiFetch.mockReset()
  apiFetch.mockResolvedValue({ solicitacao: { id: 'd1' } })
})

describe('o motivo diz se a diária é de evento', () => {
  it('Turbo é evento dentro da BRL: vai para o CRO sem perguntar', async () => {
    await abrirDiarias()
    await preencherDiaria()
    fireEvent.change(screen.getByLabelText(/Motivo/), { target: { value: 'turbo' } })
    fireEvent.click(screen.getByRole('button', { name: /Enviar para o CRO/ }))
    await waitFor(() => expect(corpoDoPedido().evento).toBe(true))
    expect(corpoDoPedido().contexto).toBe('interno_dia_util')
  })

  it('Match também — o local nem é perguntado', async () => {
    await abrirDiarias()
    await preencherDiaria()
    fireEvent.change(screen.getByLabelText(/Motivo/), { target: { value: 'match' } })
    expect(screen.queryByRole('radio', { name: /Fora da BRL/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /Enviar para o CRO/ }))
    await waitFor(() => expect(corpoDoPedido().evento).toBe(true))
  })

  it('Jantar não é evento: vai direto para o CFO, no local escolhido', async () => {
    await abrirDiarias()
    await preencherDiaria()
    fireEvent.change(screen.getByLabelText(/Motivo/), { target: { value: 'jantar' } })
    fireEvent.click(screen.getByRole('radio', { name: /Fora da BRL/ }))
    fireEvent.click(screen.getByRole('button', { name: /Enviar para o CFO/ }))
    await waitFor(() => expect(corpoDoPedido().evento).toBe(false))
    expect(corpoDoPedido().contexto).toBe('externo_ou_fds')
  })

  it('a pergunta "É diária de evento?" saiu do formulário', async () => {
    await abrirDiarias()
    await preencherDiaria()
    expect(screen.queryByRole('radio', { name: /^Sim/ })).toBeNull()
    expect(screen.queryByRole('radio', { name: /^Não/ })).toBeNull()
    expect(screen.queryByText(/É diária de evento/)).toBeNull()
  })
})

/*
 * A COLUNA "APROVAÇÃO" SAIU DA TABELA — os botões Aprovar e Reprovar, e o modal
 * de motivo que o segundo abria.
 *
 * Toda decisão passou para o CHIP DE STATUS, que desde a rodada anterior aceita
 * qualquer estado para C-Level, RH, CFO, CRO e Financeiro. Com isso as rotas
 * `/aprovar-cro` e `/reprovar-cro` deixaram de ser chamadas pela tela: a etapa
 * do CRO anda pelo item "Aguardando aprovação do CFO", e é o `alterarStatus` do
 * servidor que a encaminha para `aprovarComoCro` — carimbando a assinatura do
 * CRO como o botão carimbava.
 *
 * É a parte desta mudança que mais importa segurar: sem esse encaminhamento, a
 * etapa do CRO (0099) ficaria sem como terminar a não ser pulando o CFO.
 */

/** Abre o menu do chip de status da única linha da tabela. */
async function abrirMenuDoStatus(rotulo: RegExp) {
  fireEvent.click(await screen.findByRole('button', { name: rotulo }))
}

describe('a tabela não tem mais coluna de aprovação', () => {
  it('nem para o CRO na etapa dele', async () => {
    // CRO de verdade: papel `colaborador` + função `aprovador_cro`. É assim que
    // o acesso é cadastrado — a função é adicional ao papel, nunca substituta.
    visao.atual = 'aprovador_cro'
    visao.papelReal = 'colaborador'
    visao.funcao = 'aprovador_cro'
    dados.solicitacoes = [diaria({ evento: true, status: 'aguardando_cro' })]
    render(<FinanceiroPage />)
    // A aba abre no calendário (29/10/2026); o chip de status mora na lista.
    fireEvent.click(await screen.findByRole('button', { name: 'Lista' }))
    await within(await screen.findByRole('table')).findByText('Aguardando aprovação do CRO')
    expect(screen.queryByRole('columnheader', { name: 'Aprovação' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Aprovar' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Reprovar' })).toBeNull()
  })

  it('nem para o CFO na mesa', async () => {
    visao.atual = 'aprovador_financeiro'
    dados.solicitacoes = [diaria()]
    await abrirDiarias()
    await within(await screen.findByRole('table')).findByText('Aguardando aprovação do CFO')
    expect(screen.queryByRole('columnheader', { name: 'Aprovação' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Aprovar' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Reprovar' })).toBeNull()
  })
})

describe('a prévia "Ver como → CRO" também mostra os nomes', () => {
  /*
   * O BUG: o RH escolhia "Ver como → CRO", abria a aba Diárias e via as linhas
   * certas — valor, data, setor, status — com a coluna Colaborador inteira
   * em "—".
   *
   * A CAUSA estava na TELA, e numa linha só: ela escolhia a FONTE dos nomes
   * pela VISÃO. Vendo 'aprovador_cro', pedia à `pessoas_das_diarias()`, que
   * abre com `current_funcao() = 'aprovador_cro'` — falso para o RH. A consulta
   * respondia 200 com lista vazia: nem erro, nem nome.
   *
   * A prévia é cosmética DE PROPÓSITO (o banco responde ao papel real, senão um
   * `<select>` no navegador concederia acesso). Então quem escolhe a fonte tem
   * de olhar a identidade REAL, não a visão: o RH lê `profiles` inteira pela
   * policy, e é de lá que os nomes dele saem — em prévia ou fora dela.
   */
  beforeEach(() => {
    visao.atual = 'aprovador_cro'
    // Em prévia a função NÃO é a do CRO: é a do RH, que não tem nenhuma.
    visao.papelReal = 'rh'
    visao.funcao = null
    dados.solicitacoes = [diaria({ evento: true, status: 'aguardando_cro' })]
  })

  it('mostra o nome do beneficiário, e não um "—"', async () => {
    render(<FinanceiroPage />)
    const tabela = within(await screen.findByRole('table'))
    expect(await tabela.findByText('Ana Liderada')).toBeInTheDocument()
  })

  it('não pede os nomes à função do CRO, que responderia vazio para o RH', async () => {
    render(<FinanceiroPage />)
    await screen.findByRole('table')
    expect(fontesConsultadas()).toContain('profiles')
    expect(fontesConsultadas()).not.toContain('pessoas_das_diarias')
  })
})

describe('o CRO lê o nome de quem recebeu a diária', () => {
  /*
   * O NOME DA PESSOA É O QUE A ETAPA DO CRO PRECISA MOSTRAR — sem ele a tabela
   * é uma lista de valores e datas, e não há como decidir nada.
   *
   * O CRO não lê `profiles` (a policy não conhece função específica), então o
   * mapa de nomes dele vem da RPC `pessoas_das_diarias` (0099). Este teste
   * segura a escolha da porta: com `profiles` vazio, só passa quem chamou a RPC.
   */
  beforeEach(() => {
    // CRO de verdade: papel `colaborador` + função `aprovador_cro`. É assim que
    // o acesso é cadastrado — a função é adicional ao papel, nunca substituta.
    visao.atual = 'aprovador_cro'
    visao.papelReal = 'colaborador'
    visao.funcao = 'aprovador_cro'
    dados.solicitacoes = [diaria({ evento: true, status: 'aguardando_cro' })]
  })

  it('mostra o nome do beneficiário, e não um "—"', async () => {
    render(<FinanceiroPage />)
    const tabela = within(await screen.findByRole('table'))
    expect(await tabela.findByText('Ana Liderada')).toBeInTheDocument()
  })

  it('e o setor da linha continua vindo da própria solicitação', async () => {
    render(<FinanceiroPage />)
    const tabela = within(await screen.findByRole('table'))
    expect(await tabela.findByText('Comercial')).toBeInTheDocument()
  })

  it('o CRO de verdade pede à função dele — é a única porta que lhe responde', async () => {
    // Ele não lê `profiles`: a policy não conhece função específica, porque ela
    // protege `gestor_id` e as colunas da senha provisória.
    render(<FinanceiroPage />)
    await screen.findByRole('table')
    expect(fontesConsultadas()).toContain('pessoas_das_diarias')
  })
})

describe('o CRO termina a etapa dele pelo chip de status', () => {
  beforeEach(() => {
    // CRO de verdade: papel `colaborador` + função `aprovador_cro`. É assim que
    // o acesso é cadastrado — a função é adicional ao papel, nunca substituta.
    visao.atual = 'aprovador_cro'
    visao.papelReal = 'colaborador'
    visao.funcao = 'aprovador_cro'
    dados.solicitacoes = [diaria({ evento: true, status: 'aguardando_cro' })]
  })

  it('o Financeiro do CRO abre nas Diárias, com o chip clicável', async () => {
    render(<FinanceiroPage />)
    // A aba abre no calendário (29/10/2026); o chip de status mora na lista.
    fireEvent.click(await screen.findByRole('button', { name: 'Lista' }))
    expect(await screen.findByRole('button', { name: /Aguardando aprovação do CRO/ })).toBeEnabled()
  })

  /*
   * O ITEM DIZ "DO CFO", e é o `destinoDaVolta` que o nomeia: numa diária que
   * está NA etapa do CRO, escolher "aguardando aprovação" a tira de lá. Rotular
   * de "do CRO" seria prometer que ela fica onde está.
   */
  it('o item nomeia o destino de verdade: a mesa do CFO', async () => {
    render(<FinanceiroPage />)
    // A aba abre no calendário (29/10/2026); o chip de status mora na lista.
    fireEvent.click(await screen.findByRole('button', { name: 'Lista' }))
    await abrirMenuDoStatus(/Aguardando aprovação do CRO/)
    expect(
      screen.getByRole('menuitem', { name: /Aguardando aprovação do CFO/ }),
    ).toBeEnabled()
  })

  it('e manda o PATCH — é o servidor que o encaminha para a etapa do CRO', async () => {
    render(<FinanceiroPage />)
    // A aba abre no calendário (29/10/2026); o chip de status mora na lista.
    fireEvent.click(await screen.findByRole('button', { name: 'Lista' }))
    await abrirMenuDoStatus(/Aguardando aprovação do CRO/)
    fireEvent.click(screen.getByRole('menuitem', { name: /Aguardando aprovação do CFO/ }))
    await waitFor(() => expect(apiFetch).toHaveBeenCalled())
    const [rota, opcoes] = apiFetch.mock.calls[0]
    expect(rota).toBe('/api/solicitacoes/d1/status')
    expect((opcoes as { method: string }).method).toBe('PATCH')
    expect(JSON.parse((opcoes as { body: string }).body).status).toBe('aguardando_aprovacao')
  })

  it('a tela não chama mais as rotas da etapa', async () => {
    // Elas continuam de pé no servidor; o que saiu é o caminho da tela até elas.
    render(<FinanceiroPage />)
    // A aba abre no calendário (29/10/2026); o chip de status mora na lista.
    fireEvent.click(await screen.findByRole('button', { name: 'Lista' }))
    await abrirMenuDoStatus(/Aguardando aprovação do CRO/)
    fireEvent.click(screen.getByRole('menuitem', { name: /Aguardando aprovação do CFO/ }))
    await waitFor(() => expect(apiFetch).toHaveBeenCalled())
    const rotas = apiFetch.mock.calls.map(([rota]) => String(rota))
    expect(rotas.some((r) => r.includes('-cro'))).toBe(false)
  })

  it('reprovar pelo chip não pede motivo — a justificativa é da mesa do CFO', async () => {
    // Na tabela a mudança é de CORREÇÃO, e um campo obrigatório no meio do menu
    // transforma um clique em formulário. Quem quer registrar o porquê tem a
    // aba Aprovações, onde reprovar é o trabalho.
    render(<FinanceiroPage />)
    // A aba abre no calendário (29/10/2026); o chip de status mora na lista.
    fireEvent.click(await screen.findByRole('button', { name: 'Lista' }))
    await abrirMenuDoStatus(/Aguardando aprovação do CRO/)
    fireEvent.click(screen.getByRole('menuitem', { name: /Reprovada/ }))
    await waitFor(() => expect(apiFetch).toHaveBeenCalled())
    expect(screen.queryByLabelText(/Motivo da reprovação/)).toBeNull()
    const corpo = JSON.parse((apiFetch.mock.calls[0][1] as { body: string }).body)
    expect(corpo.status).toBe('reprovada')
    expect(corpo.justificativa).toBeUndefined()
  })

  it('a diária que ele mesmo pediu não aceita decisão dele', async () => {
    // O conflito de interesse não afrouxou. O chip abre (marcar entrega não é
    // assinar), e as duas decisões vêm desabilitadas com o motivo à mão.
    dados.solicitacoes = [diaria({ evento: true, status: 'aguardando_cro', solicitante_id: 'ueu' })]
    render(<FinanceiroPage />)
    // A aba abre no calendário (29/10/2026); o chip de status mora na lista.
    fireEvent.click(await screen.findByRole('button', { name: 'Lista' }))
    await abrirMenuDoStatus(/Aguardando aprovação do CRO/)
    for (const opcao of [/^Aprovada/, /Reprovada/]) {
      expect(screen.getByRole('menuitem', { name: opcao })).toBeDisabled()
    }
  })
})

describe('o CFO e o Financeiro decidem na mesa pelo chip', () => {
  for (const quem of ['aprovador_financeiro', 'financeiro', 'cfo']) {
    it(`${quem} aprova pela rota de status`, async () => {
      visao.atual = quem
      dados.solicitacoes = [diaria()]
      await abrirDiarias()
      await abrirMenuDoStatus(/Aguardando aprovação do CFO/)
      fireEvent.click(screen.getByRole('menuitem', { name: /^Aprovada/ }))
      await waitFor(() =>
        expect(apiFetch).toHaveBeenCalledWith('/api/solicitacoes/d1/status', {
          method: 'PATCH',
          body: JSON.stringify({ status: 'aprovada' }),
        }),
      )
      cleanup()
    })
  }

  it('a mesa da diária se lê "Aguardando aprovação do CFO"', async () => {
    visao.atual = 'aprovador_financeiro'
    dados.solicitacoes = [diaria()]
    await abrirDiarias()
    expect(await within(await screen.findByRole('table')).findByText('Aguardando aprovação do CFO')).toBeInTheDocument()
  })

  it('o líder continua só lendo: o chip dele não é botão', async () => {
    visao.atual = 'lider'
    dados.solicitacoes = [diaria({ solicitante_id: 'ueu' })]
    await abrirDiarias()
    await within(await screen.findByRole('table')).findByText('Aguardando aprovação do CFO')
    expect(screen.queryByRole('button', { name: /Aguardando aprovação/ })).toBeNull()
  })
})
