import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { escolherPeriodo } from '../../../test/calendario'

/**
 * AS ABAS DE REEMBOLSO E DIÁRIA.
 *
 * Dois pontos que estes testes existem para segurar:
 *
 * 1. O VALOR DA DIÁRIA NÃO É DIGITADO. Ele sai da tabela do §8 pelo par
 *    (categoria, contexto), e a tela não pode mandá-lo no corpo — quem decide é
 *    o servidor. Se alguém transformar o campo em `<input>` um dia, aqui fica
 *    vermelho.
 * 2. QUEM ABRE SOLICITAÇÃO É A LIDERANÇA. O colaborador LÊ a aba (são os
 *    registros dele), mas não tem formulário: as duas rotas são
 *    `requireRole('lider','rh','cfo')`.
 */

const { visao, apiFetch, dados } = vi.hoisted(() => ({
  visao: { atual: 'lider' as string },
  apiFetch: vi.fn(),
  dados: { solicitacoes: [] as unknown[], meuTime: [] as { user_id: string }[] },
}))

const PERFIS = [
  { id: 'ueu', nome: 'Eu Solicitante', setor: 'Comercial' },
  { id: 'u1', nome: 'Ana Liderada', setor: 'Comercial' },
  { id: 'u9', nome: 'Bruno Desligado', setor: 'Comercial' },
  // A categoria saiu do `<select>` e vem do SETOR de quem recebe: sem alguém
  // da limpeza na base, não há como exercitar a coluna própria dela.
  { id: 'u2', nome: 'Carla Limpeza', setor: 'Limpeza' },
  // Setor e categoria com nomes DIFERENTES: é o que mostra que a tela exibe os
  // dois, e não o mesmo texto duas vezes.
  { id: 'u3', nome: 'Davi Audiovisual', setor: 'Audiovisual' },
]

/*
 * `profiles` devolve quem saiu também — e tem que devolver, senão o histórico
 * perderia o nome de quem foi reembolsado antes de sair. Quem separa os dois é
 * `desligados_ids` (0049), que entrega só os ids.
 */
const DESLIGADOS = [{ user_id: 'u9' }]

function consulta(tabela: string) {
  const passo: Record<string, unknown> = {
    select: () => passo,
    eq: () => passo,
    in: () => passo,
    order: () => passo,
    then: (ok: (r: { data: unknown[]; error: null }) => unknown) => {
      const data =
        tabela === 'profiles'
          ? PERFIS
          : tabela === 'desligados_ids'
            ? DESLIGADOS
            : tabela === 'solicitacoes_financeiras'
              ? dados.solicitacoes
              : tabela === 'meu_time'
                ? dados.meuTime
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

const escolherPeriodoDaDiaria = (inicio: string, fim = inicio) =>
  escolherPeriodo(/Data da diária/, inicio, fim)

async function abrir(aba: 'Reembolso' | 'Diárias') {
  render(<FinanceiroPage />)
  fireEvent.click(await screen.findByRole('button', { name: aba }))
  // A aba Diárias abre no CALENDÁRIO (29/10/2026); a lista que estes testes
  // medem fica atrás da chave. O calendário tem arquivo próprio.
  if (aba === 'Diárias') fireEvent.click(await screen.findByRole('button', { name: 'Lista' }))
}

/** Os corpos de todos os POSTs de diária, na ordem em que saíram. */
function corposEnviados(): Record<string, unknown>[] {
  return apiFetch.mock.calls
    .filter(([rota]) => rota === '/api/solicitacoes/diarias')
    .map(([, opcoes]) => JSON.parse((opcoes as { body: string }).body) as Record<string, unknown>)
}

describe('solicitar diária', () => {
  beforeEach(() => {
    visao.atual = 'lider'
    dados.solicitacoes = []
    apiFetch.mockReset()
    apiFetch.mockResolvedValue({ solicitacao: { id: 'd1' } })
  })

  it('mostra o valor da tabela para o par escolhido', async () => {
    await abrir('Diárias')
    // Operação (o colaborador comum) + espaço interno em dia útil = R$ 125.
    expect(await screen.findByText(/125,00/)).toBeInTheDocument()
  })

  it('recalcula o valor ao trocar de colaborador — a coluna vem do setor dele', async () => {
    // A categoria deixou de ser escolhida: escolher Carla, da Limpeza, muda a
    // coluna da tabela de Operação (125) para Limpeza (100).
    await abrir('Diárias')
    fireEvent.change(await screen.findByLabelText(/Colaborador/), { target: { value: 'u2' } })
    expect(await screen.findByText(/100,00/)).toBeInTheDocument()
  })

  it('mostra o setor derivado e a coluna a que ele levou', async () => {
    // O que impede a derivação de ser calada: quem lança LÊ o setor e a
    // categoria antes de enviar, ao lado do valor. Audiovisual → Produção.
    await abrir('Diárias')
    fireEvent.change(await screen.findByLabelText(/Colaborador/), { target: { value: 'u3' } })
    expect(await screen.findByText('Audiovisual')).toBeInTheDocument()
    expect(screen.getByText('Produção', { selector: '.auto' })).toBeInTheDocument()
    // E o valor acompanha: Produção no espaço interno paga 250, não 125.
    expect(screen.getByText(/250,00/)).toBeInTheDocument()
  })

  it('não oferece mais um campo de categoria — ela sai do setor', async () => {
    await abrir('Diárias')
    await screen.findByLabelText(/Colaborador/)
    expect(screen.queryByLabelText(/Categoria/)).toBeNull()
  })

  it('o campo de contexto saiu: o motivo e o local é que dizem a linha da tabela', async () => {
    await abrir('Diárias')
    await screen.findByLabelText(/Colaborador/)
    expect(screen.queryByLabelText(/Contexto/)).toBeNull()
  })

  it('recalcula o valor ao marcar "Fora da BRL" num motivo que não é evento da BRL', async () => {
    await abrir('Diárias')
    fireEvent.change(await screen.findByLabelText(/Motivo/), { target: { value: 'jantar' } })
    fireEvent.click(screen.getByRole('radio', { name: /Fora da BRL/ }))
    expect(await screen.findByText(/250,00/)).toBeInTheDocument()
  })

  it('não deixa o valor ser digitado — não existe campo para isso', async () => {
    await abrir('Diárias')
    await screen.findByLabelText(/Motivo/)
    const campoValor = screen.queryByLabelText(/^Valor/)
    // O rótulo "Valor" existe, mas sem controle de formulário associado: é um
    // `<div>` de leitura. `getByLabelText` só encontra controles.
    expect(campoValor).toBeNull()
  })

  it('manda a categoria e o contexto, e NUNCA o valor', async () => {
    await abrir('Diárias')
    fireEvent.change(await screen.findByLabelText(/Colaborador/), { target: { value: 'u1' } })
    await escolherPeriodoDaDiaria('2026-08-10')
    fireEvent.click(screen.getByRole('button', { name: /Enviar para o CRO/ }))

    await waitFor(() => expect(apiFetch).toHaveBeenCalled())
    const [rota, opcoes] = apiFetch.mock.calls[0]
    expect(rota).toBe('/api/solicitacoes/diarias')
    const corpo = JSON.parse((opcoes as { body: string }).body)
    expect(corpo.categoria).toBe('operacao')
    expect(corpo.contexto).toBe('interno_dia_util')
    expect(corpo.data_ocorrencia).toBe('2026-08-10')
    expect(corpo).not.toHaveProperty('valor')
  })

  it('um período de três dias vira três diárias, uma por dia', async () => {
    await abrir('Diárias')
    fireEvent.change(await screen.findByLabelText(/Colaborador/), { target: { value: 'u1' } })
    await escolherPeriodoDaDiaria('2026-08-10', '2026-08-12')
    expect(screen.getByText(/375,00/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Enviar para o CRO/ }))

    await waitFor(() => expect(corposEnviados()).toHaveLength(3))
    expect(corposEnviados().map((c) => c.data_ocorrencia)).toEqual([
      '2026-08-10',
      '2026-08-11',
      '2026-08-12',
    ])
  })

  it('o fim de semana dentro do período entra no total pela linha de fim de semana', async () => {
    // Sexta 14, sábado 15 e domingo 16 de agosto de 2026: 125 + 250 + 250.
    await abrir('Diárias')
    fireEvent.change(await screen.findByLabelText(/Colaborador/), { target: { value: 'u1' } })
    await escolherPeriodoDaDiaria('2026-08-14', '2026-08-16')
    expect(await screen.findByText(/625,00/)).toBeInTheDocument()
    const porDia = within(screen.getByRole('list', { name: /Valor de cada dia/ }))
    expect(porDia.getAllByRole('listitem')).toHaveLength(3)
  })

  it('clicar o fim antes do início também é um período', async () => {
    await abrir('Diárias')
    fireEvent.change(await screen.findByLabelText(/Colaborador/), { target: { value: 'u1' } })
    await escolherPeriodoDaDiaria('2026-08-12', '2026-08-10')
    expect(screen.getByText(/375,00/)).toBeInTheDocument()
  })

  it('o local só aparece nos motivos que não são evento dentro da BRL', async () => {
    await abrir('Diárias')
    await screen.findByLabelText(/Motivo/)
    expect(screen.queryByRole('radio', { name: /Dentro da BRL/ })).toBeNull()
    fireEvent.change(screen.getByLabelText(/Motivo/), { target: { value: 'jantar' } })
    expect(screen.getByRole('radio', { name: /Dentro da BRL/ })).toBeChecked()
    expect(screen.getByRole('radio', { name: /Fora da BRL/ })).not.toBeChecked()
    fireEvent.change(screen.getByLabelText(/Motivo/), { target: { value: 'match' } })
    expect(screen.queryByRole('radio', { name: /Fora da BRL/ })).toBeNull()
  })

  it('a lista de motivos já diz quais são eventos dentro da BRL', async () => {
    await abrir('Diárias')
    const lista = await screen.findByLabelText(/Motivo/)
    expect(within(lista).getByRole('option', { name: 'Turbo · evento dentro da BRL' })).toBeInTheDocument()
    expect(within(lista).getByRole('option', { name: 'Jantar' })).toBeInTheDocument()
  })

  it('o líder lança a própria diária — ele também trabalha no evento', async () => {
    // Diferente do reembolso: na diária o líder entra na lista junto com os
    // liderados. Quem ASSINA continua sendo o CFO, e é isso que segura o
    // conflito de interesse.
    await abrir('Diárias')
    const lista = await screen.findByLabelText(/Colaborador/)
    expect(within(lista).getByRole('option', { name: /Eu Solicitante/ })).toBeInTheDocument()
    fireEvent.change(lista, { target: { value: 'ueu' } })
    await escolherPeriodoDaDiaria('2026-08-10')
    fireEvent.click(screen.getByRole('button', { name: /Enviar para o CRO/ }))
    await waitFor(() => expect(apiFetch).toHaveBeenCalled())
    const corpo = JSON.parse((apiFetch.mock.calls[0][1] as { body: string }).body)
    expect(corpo.beneficiario_id).toBe('ueu')
  })

  it('no reembolso o líder segue fora da própria lista', async () => {
    // A exceção é SÓ da diária. Reembolso para si mesmo continua sendo do RH,
    // que não tem ninguém acima para lançar o dele.
    await abrir('Reembolso')
    const lista = await screen.findByLabelText(/Colaborador/)
    expect(within(lista).queryByRole('option', { name: /Eu Solicitante/ })).toBeNull()
  })

  it('exige observação quando o motivo é "Outros"', async () => {
    await abrir('Diárias')
    fireEvent.change(await screen.findByLabelText(/Colaborador/), { target: { value: 'u1' } })
    await escolherPeriodoDaDiaria('2026-08-10')
    fireEvent.change(screen.getByLabelText(/Motivo/), { target: { value: 'outros' } })
    fireEvent.click(screen.getByRole('button', { name: /Enviar para o CFO/ }))

    expect(await screen.findByText(/Descreva o motivo da diária/)).toBeInTheDocument()
    expect(apiFetch).not.toHaveBeenCalled()
  })

  it('não exige observação nos motivos nomeados', async () => {
    await abrir('Diárias')
    fireEvent.change(await screen.findByLabelText(/Colaborador/), { target: { value: 'u1' } })
    await escolherPeriodoDaDiaria('2026-08-10')
    fireEvent.change(screen.getByLabelText(/Motivo/), { target: { value: 'fechamento' } })
    fireEvent.click(screen.getByRole('button', { name: /Enviar para o CRO/ }))

    await waitFor(() => expect(apiFetch).toHaveBeenCalled())
  })

  it('recusa a diária sem data, sem chamar o servidor', async () => {
    await abrir('Diárias')
    fireEvent.change(await screen.findByLabelText(/Colaborador/), { target: { value: 'u1' } })
    fireEvent.click(screen.getByRole('button', { name: /Enviar para o CRO/ }))
    expect(await screen.findByText(/Informe a data/)).toBeInTheDocument()
    expect(apiFetch).not.toHaveBeenCalled()
  })
})

describe('solicitar reembolso', () => {
  beforeEach(() => {
    visao.atual = 'lider'
    dados.solicitacoes = []
    apiFetch.mockReset()
    apiFetch.mockResolvedValue({ solicitacao: { id: 'r1' } })
  })

  it('recusa o envio sem comprovante', async () => {
    // Sem ele o valor é a palavra de quem pediu, e o CFO assina no escuro.
    await abrir('Reembolso')
    fireEvent.change(await screen.findByLabelText(/Colaborador/), { target: { value: 'u1' } })
    fireEvent.change(screen.getByLabelText(/Valor/), { target: { value: '48,90' } })
    fireEvent.change(screen.getByLabelText(/Observação/), { target: { value: 'Corrida.' } })
    fireEvent.click(screen.getByRole('button', { name: /Enviar para o CFO/ }))

    expect(await screen.findByText(/Anexe o comprovante/)).toBeInTheDocument()
    expect(apiFetch).not.toHaveBeenCalled()
  })

  it('recusa valor zerado ou negativo', async () => {
    await abrir('Reembolso')
    fireEvent.change(await screen.findByLabelText(/Colaborador/), { target: { value: 'u1' } })
    fireEvent.change(screen.getByLabelText(/Valor/), { target: { value: '0' } })
    fireEvent.click(screen.getByRole('button', { name: /Enviar para o CFO/ }))
    expect(await screen.findByText(/maior que zero/)).toBeInTheDocument()
  })

  it('manda multipart com o comprovante, e não JSON', async () => {
    await abrir('Reembolso')
    fireEvent.change(await screen.findByLabelText(/Colaborador/), { target: { value: 'u1' } })
    fireEvent.change(screen.getByLabelText(/Valor/), { target: { value: '48,90' } })
    fireEvent.change(screen.getByLabelText(/Observação/), { target: { value: 'Corrida.' } })
    const arquivo = new File(['x'], 'nota.pdf', { type: 'application/pdf' })
    fireEvent.change(screen.getByLabelText(/Comprovante/), { target: { files: [arquivo] } })
    fireEvent.click(screen.getByRole('button', { name: /Enviar para o CFO/ }))

    await waitFor(() => expect(apiFetch).toHaveBeenCalled())
    const [rota, opcoes] = apiFetch.mock.calls[0]
    expect(rota).toBe('/api/solicitacoes/reembolsos')
    const corpo = (opcoes as { body: FormData }).body
    expect(corpo).toBeInstanceOf(FormData)
    expect(corpo.get('valor')).toBe('48.9')
    expect(corpo.get('comprovante')).toBe(arquivo)
  })

  /*
   * ILIMITADOS COMPROVANTES (0104).
   *
   * Uma despesa reembolsável raramente cabe num arquivo: a ida e a volta são
   * dois recibos, e o almoço da equipe é a nota mais o comprovante do cartão.
   * Com um anexo só, o resto chegava por WhatsApp — fora da trilha do §15.
   */
  it('manda um item de multipart por comprovante, quantos forem', async () => {
    await abrir('Reembolso')
    fireEvent.change(await screen.findByLabelText(/Colaborador/), { target: { value: 'u1' } })
    fireEvent.change(screen.getByLabelText(/Valor/), { target: { value: '120,00' } })
    fireEvent.change(screen.getByLabelText(/Observação/), { target: { value: 'Ida e volta.' } })
    const ida = new File(['x'], 'ida.pdf', { type: 'application/pdf' })
    const volta = new File(['x'], 'volta.pdf', { type: 'application/pdf' })
    const cartao = new File(['x'], 'cartao.jpg', { type: 'image/jpeg' })
    fireEvent.change(screen.getByLabelText(/Comprovante/), {
      target: { files: [ida, volta, cartao] },
    })
    fireEvent.click(screen.getByRole('button', { name: /Enviar para o CFO/ }))

    await waitFor(() => expect(apiFetch).toHaveBeenCalled())
    const corpo = (apiFetch.mock.calls[0][1] as { body: FormData }).body
    // O MESMO nome de campo repetido, que é o que o `.array('comprovante')` do
    // multer e o `getAll` do Deno leem. Campos numerados (comprovante_1…) não
    // seriam lidos por nenhum dos dois.
    expect(corpo.getAll('comprovante')).toEqual([ida, volta, cartao])
  })

  it('acumula os arquivos de escolhas sucessivas em vez de trocar', async () => {
    // Quem já anexou dois e lembra do terceiro escolhe de novo — e o seletor
    // nativo só devolve os da ÚLTIMA escolha. Substituir perderia os dois
    // primeiros sem avisar, que é a forma mais calada de perder comprovante.
    await abrir('Reembolso')
    fireEvent.change(await screen.findByLabelText(/Colaborador/), { target: { value: 'u1' } })
    fireEvent.change(screen.getByLabelText(/Valor/), { target: { value: '10' } })
    fireEvent.change(screen.getByLabelText(/Observação/), { target: { value: 'x' } })
    const campo = screen.getByLabelText(/Comprovante/)
    fireEvent.change(campo, {
      target: { files: [new File(['x'], 'um.pdf', { type: 'application/pdf' })] },
    })
    fireEvent.change(campo, {
      target: { files: [new File(['x'], 'dois.pdf', { type: 'application/pdf' })] },
    })
    fireEvent.click(screen.getByRole('button', { name: /Enviar para o CFO/ }))

    await waitFor(() => expect(apiFetch).toHaveBeenCalled())
    const corpo = (apiFetch.mock.calls[0][1] as { body: FormData }).body
    expect(corpo.getAll('comprovante')).toHaveLength(2)
  })

  it('tira da lista o arquivo anexado por engano', async () => {
    await abrir('Reembolso')
    fireEvent.change(await screen.findByLabelText(/Colaborador/), { target: { value: 'u1' } })
    fireEvent.change(screen.getByLabelText(/Valor/), { target: { value: '10' } })
    fireEvent.change(screen.getByLabelText(/Observação/), { target: { value: 'x' } })
    fireEvent.change(screen.getByLabelText(/Comprovante/), {
      target: {
        files: [
          new File(['x'], 'certo.pdf', { type: 'application/pdf' }),
          new File(['x'], 'engano.pdf', { type: 'application/pdf' }),
        ],
      },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Remover engano.pdf' }))
    fireEvent.click(screen.getByRole('button', { name: /Enviar para o CFO/ }))

    await waitFor(() => expect(apiFetch).toHaveBeenCalled())
    const corpo = (apiFetch.mock.calls[0][1] as { body: FormData }).body
    const nomes = corpo.getAll('comprovante').map((f) => (f as File).name)
    expect(nomes).toEqual(['certo.pdf'])
  })

  it('aceita vírgula como separador decimal', async () => {
    // Quem digita valor em português escreve 48,90.
    await abrir('Reembolso')
    fireEvent.change(await screen.findByLabelText(/Colaborador/), { target: { value: 'u1' } })
    fireEvent.change(screen.getByLabelText(/Valor/), { target: { value: '1234,56' } })
    fireEvent.change(screen.getByLabelText(/Observação/), { target: { value: 'x' } })
    fireEvent.change(screen.getByLabelText(/Comprovante/), {
      target: { files: [new File(['x'], 'n.pdf', { type: 'application/pdf' })] },
    })
    fireEvent.click(screen.getByRole('button', { name: /Enviar para o CFO/ }))

    await waitFor(() => expect(apiFetch).toHaveBeenCalled())
    expect((apiFetch.mock.calls[0][1] as { body: FormData }).body.get('valor')).toBe('1234.56')
  })
})

describe('quem solicita e quem apenas lê', () => {
  beforeEach(() => {
    dados.solicitacoes = []
    apiFetch.mockReset()
    apiFetch.mockResolvedValue({})
  })

  it('o colaborador lê a aba mas não tem formulário', async () => {
    visao.atual = 'colaborador'
    await abrir('Reembolso')
    expect(await screen.findByRole('heading', { name: 'Reembolsos' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Enviar para o CFO/ })).not.toBeInTheDocument()
  })

  it('o líder tem o formulário', async () => {
    visao.atual = 'lider'
    await abrir('Reembolso')
    expect(await screen.findByRole('button', { name: /Enviar para o CFO/ })).toBeInTheDocument()
  })

  it('as abas aparecem para todo mundo — cada um lê o que é seu', async () => {
    for (const papel of ['colaborador', 'lider', 'rh', 'cfo', 'financeiro']) {
      visao.atual = papel
      const { unmount } = render(<FinanceiroPage />)
      expect(await screen.findByRole('button', { name: 'Reembolso' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Diárias' })).toBeInTheDocument()
      unmount()
    }
  })
})

describe('histórico', () => {
  const REEMBOLSO = {
    id: 'r1',
    tipo: 'reembolso',
    solicitante_id: 'ueu',
    beneficiario_id: 'u1',
    equipe: null,
    setor: 'Comercial',
    valor: 48.9,
    motivo: 'uber',
    motivo_outro: null,
    observacao: 'Corrida do aeroporto.',
    status: 'aprovada',
    prazo_em: new Date(Date.now() + 40 * 3600000).toISOString(),
    decidido_por: 'ucfo',
    decidido_em: '2026-08-13T10:00:00.000Z',
    justificativa_decisao: null,
    recebida_por: null,
    recebida_em: null,
    created_at: '2026-08-12T10:00:00.000Z',
    data_ocorrencia: null,
    categoria: null,
    contexto: null,
    comprovante_path: 'u1/abc-nota.pdf',
    comprovante_nome: 'nota.pdf',
    competencia_folha: '2026-08-01',
  }

  beforeEach(() => {
    visao.atual = 'lider'
    apiFetch.mockReset()
    dados.solicitacoes = [REEMBOLSO]
  })

  /*
   * O MOTIVO DO REEMBOLSO FICA ATRÁS DE UM BOTÃO.
   *
   * A célula empilhava o rótulo do motivo, a observação inteira (como o valor
   * foi usado, em texto livre) e, na diária, a marca de evento — num card de
   * sete colunas isso é o que decide a altura da linha. Em botão, a tabela
   * volta a ser comparável linha a linha, e quem precisa do detalhe abre.
   */
  it('mostra o motivo num botão, e o conteúdo ao ser clicado', async () => {
    await abrir('Reembolso')
    const tabela = within(await screen.findByRole('table'))
    // O rótulo não está na célula: está no modal, depois do clique. Escopado à
    // tabela porque o `<select>` do formulário também tem a opção "Uber".
    expect(tabela.queryByText('Uber')).toBeNull()
    fireEvent.click(tabela.getByRole('button', { name: 'Ver motivo' }))

    const modal = within(await screen.findByRole('dialog'))
    expect(modal.getByText('Uber')).toBeInTheDocument()
    expect(modal.getByText('Corrida do aeroporto.')).toBeInTheDocument()
  })

  /*
   * A COLUNA "FOLHA" SAIU DAS DUAS TABELAS.
   *
   * Ela mostrava `competencia_folha`, que só existe DEPOIS da aprovação — numa
   * lista em que a maioria das linhas está pendente, era uma coluna de travessões
   * ocupando largura que o motivo e os anexos usam melhor. Quem fecha a folha lê
   * a competência na aba Pagamentos, que é onde ela é o assunto.
   */
  it('a tabela de reembolsos não tem mais a coluna Folha', async () => {
    await abrir('Reembolso')
    const tabela = within(await screen.findByRole('table'))
    expect(tabela.queryByRole('columnheader', { name: 'Folha' })).toBeNull()
    expect(tabela.queryByText('Agosto de 2026')).toBeNull()
  })

  it('a tabela de diárias não tem mais a coluna Folha', async () => {
    dados.solicitacoes = [
      { ...REEMBOLSO, id: 'd1', tipo: 'diaria', motivo: 'turbo', data_ocorrencia: '2026-08-05' },
    ]
    await abrir('Diárias')
    const tabela = within(await screen.findByRole('table'))
    expect(tabela.queryByRole('columnheader', { name: 'Folha' })).toBeNull()
  })

  /*
   * UM BOTÃO SÓ, QUE BAIXA TODOS.
   *
   * Eram N botões numerados ("Abrir 1", "Abrir 2"…). Com três recibos a coluna
   * virava uma fileira de botões iguais em que o número não dizia nada sobre o
   * arquivo — para saber qual era qual, havia que passar o mouse em cada um. E a
   * pergunta de quem confere um reembolso nunca é "quero o segundo": é "quero
   * ver os comprovantes".
   *
   * O clique pede uma URL assinada POR ANEXO — a rota entrega um arquivo por
   * vez, e continua assim — e dispara o download de cada uma. Quem faz o
   * navegador SALVAR em vez de navegar é o `Content-Disposition: attachment`
   * que o servidor pede ao assinar; sem ele, N arquivos exigiriam N abas e o
   * bloqueador de pop-up mataria todas menos a primeira.
   */
  it('baixa todos os comprovantes num clique só', async () => {
    apiFetch.mockImplementation((rota: string) =>
      Promise.resolve({ url: `https://exemplo${rota}`, nome: 'x.pdf' }),
    )
    dados.solicitacoes = [
      {
        ...REEMBOLSO,
        comprovantes: [
          { path: 'u1/a-ida.pdf', nome: 'ida.pdf' },
          { path: 'u1/b-volta.pdf', nome: 'volta.pdf' },
          { path: 'u1/c-cartao.jpg', nome: 'cartao.jpg' },
        ],
      },
    ]
    await abrir('Reembolso')
    const tabela = within(await screen.findByRole('table'))

    // UM botão, e ele diz quantos arquivos vêm. Os numerados não existem mais.
    expect(tabela.queryByRole('button', { name: /Abrir 2/ })).toBeNull()
    fireEvent.click(await tabela.findByRole('button', { name: 'Baixar 3 arquivos' }))

    // Uma URL assinada por anexo, na ordem da lista.
    await waitFor(() => expect(apiFetch).toHaveBeenCalledTimes(3))
    expect(apiFetch.mock.calls.map(([rota]) => rota)).toEqual([
      '/api/solicitacoes/r1/comprovante?indice=0',
      '/api/solicitacoes/r1/comprovante?indice=1',
      '/api/solicitacoes/r1/comprovante?indice=2',
    ])
  })

  it('ficha antiga, de um anexo só, baixa pelo mesmo botão', async () => {
    /*
     * Dado legado: a linha tem `comprovante_path` e `comprovantes` vazio. Sem o
     * fallback de `anexosDoComprovante`, o reembolso de antes da 0104 perderia o
     * anexo na tela.
     *
     * E o botão NÃO conta arquivo: "Baixar 1 arquivo" ao lado de um reembolso de
     * um recibo é ruído — o número só informa quando há mais de um.
     */
    dados.solicitacoes = [{ ...REEMBOLSO, comprovantes: [] }]
    await abrir('Reembolso')
    expect(await screen.findByRole('button', { name: 'Baixar' })).toBeInTheDocument()
  })

  it('a linha sem comprovante nenhum não ganha botão', async () => {
    dados.solicitacoes = [{ ...REEMBOLSO, comprovante_path: null, comprovantes: [] }]
    await abrir('Reembolso')
    const tabela = within(await screen.findByRole('table'))
    await tabela.findByText(/48,90/)
    expect(tabela.queryByRole('button', { name: /Baixar/ })).toBeNull()
  })

  it('busca a URL assinada em vez de linkar o Storage direto', async () => {
    // O bucket é privado e sem policy: link direto daria 400 para todo mundo.
    apiFetch.mockResolvedValue({ url: 'https://exemplo/assinada', nome: 'nota.pdf' })
    await abrir('Reembolso')
    fireEvent.click(await screen.findByRole('button', { name: 'Baixar' }))

    await waitFor(() =>
      // `indice` sempre, inclusive no anexo único: a rota entrega UM arquivo por
      // clique, e quem diz qual é a tela — não a ordem do banco.
      expect(apiFetch).toHaveBeenCalledWith('/api/solicitacoes/r1/comprovante?indice=0'),
    )
  })

  it('a diária mostra a data em que ocorreu, não a do pedido', async () => {
    dados.solicitacoes = [
      {
        ...REEMBOLSO,
        id: 'd1',
        tipo: 'diaria',
        motivo: 'turbo',
        comprovante_path: null,
        data_ocorrencia: '2026-08-05',
        categoria: 'producao',
        contexto: 'viagem',
      },
    ]
    await abrir('Diárias')
    // 05/08 é quando a diária aconteceu; 12/08 é quando o líder lançou.
    expect(await screen.findByText('05/08/2026')).toBeInTheDocument()
    expect(screen.queryByText('12/08/2026')).not.toBeInTheDocument()
  })

  /*
   * A COLUNA DE STATUS DA DIÁRIA MOSTRA STATUS, E SÓ.
   *
   * A justificativa da decisão é um texto livre do CFO, e na diária ela empilha
   * um parágrafo dentro de uma célula que a tabela ordena e destaca — a coluna
   * deixa de ser um punhado de chips comparáveis e vira lista de recados. Ela
   * continua no reembolso, que tem menos linhas e onde a recusa costuma vir com
   * o motivo do que faltou no comprovante.
   */
  it('a diária mostra o status sem a justificativa da decisão', async () => {
    dados.solicitacoes = [
      {
        ...REEMBOLSO,
        id: 'd1',
        tipo: 'diaria',
        comprovante_path: null,
        data_ocorrencia: '2026-08-05',
        status: 'reprovada',
        justificativa_decisao: 'Fora do orçamento do trimestre.',
      },
    ]
    await abrir('Diárias')
    expect(await within(await screen.findByRole('table')).findByText('Reprovada')).toBeInTheDocument()
    expect(screen.queryByText('Fora do orçamento do trimestre.')).toBeNull()
  })

  it('o reembolso continua dizendo por que foi reprovado', async () => {
    dados.solicitacoes = [
      {
        ...REEMBOLSO,
        status: 'reprovada',
        justificativa_decisao: 'Fora do orçamento do trimestre.',
      },
    ]
    await abrir('Reembolso')
    expect(await screen.findByText('Fora do orçamento do trimestre.')).toBeInTheDocument()
  })

  it('a diária não oferece comprovante — ela não tem anexo', async () => {
    dados.solicitacoes = [
      { ...REEMBOLSO, id: 'd1', tipo: 'diaria', comprovante_path: null, data_ocorrencia: '2026-08-05' },
    ]
    await abrir('Diárias')
    await waitFor(() => expect(screen.getByText('05/08/2026')).toBeInTheDocument())
    expect(screen.queryByRole('button', { name: 'Abrir' })).not.toBeInTheDocument()
  })

  it('cada aba mostra só o próprio tipo', async () => {
    dados.solicitacoes = [
      REEMBOLSO,
      { ...REEMBOLSO, id: 'd1', tipo: 'diaria', motivo: 'turbo', data_ocorrencia: '2026-08-05' },
    ]
    await abrir('Reembolso')
    const tabela = within(await screen.findByRole('table'))
    // Pela DATA, e não pelo motivo: desde que a coluna Motivo virou botão, o
    // rótulo do pedido não está mais na tabela. O reembolso mostra o dia do
    // pedido (12/08) e a diária, o do fato (05/08).
    expect(tabela.getByText('12/08/2026')).toBeInTheDocument()
    expect(tabela.queryByText('05/08/2026')).toBeNull()
    // Cabeçalho + uma linha: a diária não entrou nem como linha vazia.
    expect(tabela.getAllByRole('row')).toHaveLength(2)
  })
})

/**
 * QUEM SAIU NÃO ENTRA NO SELETOR, MAS CONTINUA NO HISTÓRICO.
 *
 * São duas listas com o mesmo nome de coluna e propósitos opostos:
 *
 *   * o `<select>` "Colaborador" é uma decisão futura — abrir reembolso ou
 *     diária para quem já foi desligado é despesa que ninguém pode autorizar;
 *   * a tabela abaixo é registro do passado — a despesa de quem saiu em julho
 *     aconteceu, foi paga, e tem que continuar com nome próprio.
 *
 * Por isso o filtro é do seletor, e não do mapa `perfis`: filtrar o mapa apaga
 * o nome do histórico e deixa "—" no lugar de quem recebeu o dinheiro.
 */
describe('prestador desligado', () => {
  beforeEach(() => {
    visao.atual = 'lider'
    dados.solicitacoes = []
    apiFetch.mockReset()
    apiFetch.mockResolvedValue({})
  })

  it('não aparece no seletor de colaborador do reembolso', async () => {
    await abrir('Reembolso')
    const seletor = await screen.findByLabelText(/Colaborador/)
    await waitFor(() =>
      expect(within(seletor).queryByRole('option', { name: /Bruno Desligado/ })).toBeNull(),
    )
  })

  it('não aparece no seletor de colaborador da diária', async () => {
    await abrir('Diárias')
    const seletor = await screen.findByLabelText(/Colaborador/)
    await waitFor(() =>
      expect(within(seletor).queryByRole('option', { name: /Bruno Desligado/ })).toBeNull(),
    )
  })

  it('não leva junto quem continua ativo', async () => {
    await abrir('Reembolso')
    const seletor = await screen.findByLabelText(/Colaborador/)
    expect(within(seletor).getByRole('option', { name: /Ana Liderada/ })).toBeInTheDocument()
  })

  it('continua com nome próprio no histórico de quem já recebeu', async () => {
    dados.solicitacoes = [
      {
        id: 'r9',
        tipo: 'reembolso',
        solicitante_id: 'ueu',
        beneficiario_id: 'u9',
        equipe: null,
        setor: 'Comercial',
        valor: 48.9,
        motivo: 'uber',
        motivo_outro: null,
        observacao: null,
        status: 'aprovada',
        prazo_em: null,
        decidido_por: 'ucfo',
        decidido_em: '2026-07-13T10:00:00.000Z',
        justificativa_decisao: null,
        recebida_por: null,
        recebida_em: null,
        created_at: '2026-07-12T10:00:00.000Z',
        data_ocorrencia: null,
        categoria: null,
        contexto: null,
        comprovante_path: null,
        comprovante_nome: null,
        competencia_folha: '2026-07-01',
      },
    ]
    await abrir('Reembolso')
    const tabela = within(await screen.findByRole('table'))
    expect(tabela.getByText('Bruno Desligado')).toBeInTheDocument()
  })
})

/**
 * O PRÓPRIO SOLICITANTE COMO BENEFICIÁRIO.
 *
 * A regra geral é que ninguém abre a própria despesa: quem responde por ela é
 * quem autorizou o gasto, e é o líder que lança o reembolso e a diária do
 * liderado. O RH é a exceção, e por falta de alternativa — acima dele não há
 * quem lance a despesa dele, e sem isso a pessoa simplesmente não recebe o que
 * gastou do próprio bolso. O conflito não se abre porque quem ASSINA continua
 * sendo outro: a aprovação é do CFO, não de quem pediu.
 */
describe('o próprio solicitante como beneficiário', () => {
  beforeEach(() => {
    dados.solicitacoes = []
    apiFetch.mockReset()
    apiFetch.mockResolvedValue({})
  })

  it('o RH se seleciona no reembolso', async () => {
    visao.atual = 'rh'
    await abrir('Reembolso')
    const seletor = await screen.findByLabelText(/Colaborador/)
    expect(within(seletor).getByRole('option', { name: /Eu Solicitante/ })).toBeInTheDocument()
  })

  it('o RH se seleciona na diária', async () => {
    visao.atual = 'rh'
    await abrir('Diárias')
    const seletor = await screen.findByLabelText(/Colaborador/)
    expect(within(seletor).getByRole('option', { name: /Eu Solicitante/ })).toBeInTheDocument()
  })

  it('o líder não se seleciona — quem lança a despesa dele é quem o lidera', async () => {
    visao.atual = 'lider'
    await abrir('Reembolso')
    const seletor = await screen.findByLabelText(/Colaborador/)
    expect(within(seletor).queryByRole('option', { name: /Eu Solicitante/ })).toBeNull()
  })
})

/*
 * A TELA DO COLABORADOR NÃO É A TELA DO FINANCEIRO.
 *
 * Quem tem a função `financeiro` recebe do banco TODAS as solicitações — a
 * policy da 0056 concede à PESSOA, e está certa. Mas quando essa pessoa abre o
 * Financeiro pelo próprio papel, ela está na tela do colaborador, e ali só
 * cabem as dela. Antes disto, ela via os reembolsos dos colegas ali.
 *
 * Não é vazamento de permissão — ela pode mesmo ler aquilo. É vazamento de
 * CONTEXTO, e o banco não tem como evitar: ele não sabe o que é acesso adicional.
 */
describe('cada visão do Financeiro mostra o que é dela', () => {
  const DE_TODOS = [
    {
      id: 'r-minha',
      tipo: 'reembolso',
      solicitante_id: 'u1',
      beneficiario_id: 'ueu',
      equipe: null,
      setor: 'Comercial',
      valor: 31.68,
      motivo: 'uber',
      motivo_outro: null,
      observacao: 'Corrida minha',
      status: 'aguardando_aprovacao',
      prazo_em: '2099-01-01T00:00:00.000Z',
      created_at: '2026-08-19T10:00:00.000Z',
      decidido_por: null,
      decidido_em: null,
      justificativa_decisao: null,
    },
    {
      id: 'r-da-ana',
      tipo: 'reembolso',
      solicitante_id: 'u1',
      beneficiario_id: 'u1',
      equipe: null,
      setor: 'Comercial',
      valor: 90,
      motivo: 'estacionamento',
      motivo_outro: null,
      observacao: 'Corrida da Ana',
      status: 'aguardando_aprovacao',
      prazo_em: '2099-01-01T00:00:00.000Z',
      created_at: '2026-08-19T11:00:00.000Z',
      decidido_por: null,
      decidido_em: null,
      justificativa_decisao: null,
    },
  ]

  beforeEach(() => {
    dados.solicitacoes = DE_TODOS
    dados.meuTime = []
    apiFetch.mockReset()
  })

  /*
   * QUAL LINHA APARECEU, PELO VALOR.
   *
   * Era pela observação ("Corrida minha" / "Corrida da Ana"), que saiu da
   * tabela quando a coluna Motivo virou botão. O valor é o que resta único em
   * cada uma das duas — e, ao contrário do nome do beneficiário, ele não aparece
   * também no `<select>` do formulário, que está em cena para líder e RH.
   */
  async function valoresDaTabela() {
    const tabela = await screen.findByRole('table')
    return within(tabela)
      .getAllByRole('row')
      .slice(1)
      .map((linha) => within(linha).getAllByRole('cell')[3].textContent ?? '')
      .join(' | ')
  }

  it('o líder vê o de quem é do time da squad dele, mesmo sem gestor na ficha (0098)', async () => {
    visao.atual = 'lider'
    dados.meuTime = [{ user_id: 'u1' }]
    await abrir('Reembolso')
    expect(await valoresDaTabela()).toMatch(/90,00/)
  })

  it('fora do time dele, o líder não vê', async () => {
    visao.atual = 'lider'
    await abrir('Reembolso')
    const valores = await valoresDaTabela()
    expect(valores).toMatch(/31,68/)
    expect(valores).not.toMatch(/90,00/)
  })

  it('no papel de colaborador, o reembolso do colega não aparece', async () => {
    visao.atual = 'colaborador'
    await abrir('Reembolso')
    const valores = await valoresDaTabela()
    expect(valores).toMatch(/31,68/)
    expect(valores).not.toMatch(/90,00/)
  })

  it('na visão do financeiro, os dois aparecem — é a tela de quem paga', async () => {
    visao.atual = 'financeiro'
    await abrir('Reembolso')
    const valores = await valoresDaTabela()
    expect(valores).toMatch(/31,68/)
    expect(valores).toMatch(/90,00/)
  })

  it('o RH continua vendo tudo, que é o papel dele', async () => {
    visao.atual = 'rh'
    await abrir('Reembolso')
    expect(await valoresDaTabela()).toMatch(/90,00/)
  })
})

/**
 * O CABEÇALHO QUE ORDENA (só nas Diárias).
 *
 * Três coisas que estes testes seguram: o ciclo do clique (crescente,
 * decrescente, e recomeço ao trocar de coluna), o destaque que diz QUAL coluna
 * manda na lista, e o fato de Reembolsos continuar sem nada disso — ligar a
 * ordenação lá é decisão, não consequência.
 */
describe('ordenar o histórico de diárias', () => {
  const DIARIA = {
    id: 'd0',
    tipo: 'diaria',
    solicitante_id: 'ueu',
    beneficiario_id: 'u1',
    equipe: null,
    setor: 'Comercial',
    valor: 125,
    motivo: 'evento',
    motivo_outro: null,
    observacao: null,
    status: 'aprovada',
    prazo_em: '2099-01-01T00:00:00.000Z',
    decidido_por: 'ucfo',
    decidido_em: null,
    justificativa_decisao: null,
    recebida_por: null,
    recebida_em: null,
    created_at: '2026-08-12T10:00:00.000Z',
    data_ocorrencia: '2026-08-10',
    categoria: 'operacao',
    contexto: 'interno_dia_util',
    comprovante_path: null,
    comprovante_nome: null,
    competencia_folha: '2026-08-01',
  }

  beforeEach(() => {
    visao.atual = 'rh'
    apiFetch.mockReset()
    dados.solicitacoes = [
      { ...DIARIA, id: 'd1', beneficiario_id: 'u1', valor: 900, data_ocorrencia: '2026-08-02' },
      { ...DIARIA, id: 'd2', beneficiario_id: 'u9', valor: 125, data_ocorrencia: '2026-08-25' },
      { ...DIARIA, id: 'd3', beneficiario_id: 'ueu', valor: 300, data_ocorrencia: '2026-08-14' },
    ]
  })

  /** Os nomes na ordem em que a tabela os desenha. */
  function nomes(): string[] {
    const linhas = within(screen.getByRole('table')).getAllByRole('row').slice(1)
    return linhas.map((l) => within(l).getAllByRole('cell')[0].textContent ?? '')
  }

  async function abrirDiarias() {
    await abrir('Diárias')
    await screen.findByRole('button', { name: 'Valor' })
  }

  it('mantém a ordem do servidor enquanto ninguém clica', async () => {
    await abrirDiarias()
    expect(nomes()).toEqual(['Ana Liderada', 'Bruno Desligado', 'Eu Solicitante'])
  })

  it('o primeiro clique em Valor ordena do menor para o maior', async () => {
    await abrirDiarias()
    fireEvent.click(screen.getByRole('button', { name: 'Valor' }))
    // 125 (Bruno), 300 (Eu), 900 (Ana) — e não a ordem alfabética do texto.
    expect(nomes()).toEqual(['Bruno Desligado', 'Eu Solicitante', 'Ana Liderada'])
  })

  it('o segundo clique na mesma coluna inverte para o maior primeiro', async () => {
    await abrirDiarias()
    fireEvent.click(screen.getByRole('button', { name: 'Valor' }))
    fireEvent.click(screen.getByRole('button', { name: 'Valor' }))
    expect(nomes()).toEqual(['Ana Liderada', 'Eu Solicitante', 'Bruno Desligado'])
  })

  it('clicar em outra coluna troca a ordem inteira, sem herdar a direção', async () => {
    await abrirDiarias()
    fireEvent.click(screen.getByRole('button', { name: 'Valor' }))
    fireEvent.click(screen.getByRole('button', { name: 'Valor' }))
    fireEvent.click(screen.getByRole('button', { name: 'Data' }))
    // Data crescente: 02/08 (Ana), 14/08 (Eu), 25/08 (Bruno).
    expect(nomes()).toEqual(['Ana Liderada', 'Eu Solicitante', 'Bruno Desligado'])
  })

  it('ordena o colaborador em ordem alfabética', async () => {
    await abrirDiarias()
    fireEvent.click(screen.getByRole('button', { name: 'Colaborador' }))
    expect(nomes()).toEqual(['Ana Liderada', 'Bruno Desligado', 'Eu Solicitante'])
    fireEvent.click(screen.getByRole('button', { name: 'Colaborador' }))
    expect(nomes()).toEqual(['Eu Solicitante', 'Bruno Desligado', 'Ana Liderada'])
  })

  it('marca a direção no aria-sort do cabeçalho, e só em um por vez', async () => {
    await abrirDiarias()
    const valor = screen.getByRole('columnheader', { name: 'Valor' })
    const data = screen.getByRole('columnheader', { name: 'Data' })
    expect(valor).toHaveAttribute('aria-sort', 'none')

    fireEvent.click(within(valor).getByRole('button'))
    expect(valor).toHaveAttribute('aria-sort', 'ascending')
    fireEvent.click(within(valor).getByRole('button'))
    expect(valor).toHaveAttribute('aria-sort', 'descending')

    fireEvent.click(within(data).getByRole('button'))
    expect(data).toHaveAttribute('aria-sort', 'ascending')
    expect(valor).toHaveAttribute('aria-sort', 'none')
  })

  it('ordenar não destaca mais coluna nenhuma, em nenhuma das colunas', async () => {
    /*
     * ERA O DESTAQUE QUE ACOMPANHAVA A TROCA: clicar em Setor tingia a coluna
     * Setor, clicar em Valor passava o tom para Valor. Saiu com as cores das
     * tabelas desta aba.
     *
     * O destaque tinha função enquanto o cabeçalho clicado também escolhia onde
     * a busca procurava — a cor era o fio que ligava o campo de busca à coluna.
     * Com a escolha no dropdown o fio não existe mais, e o que sobrava era
     * pintar uma coluna por ter sido ordenada, coisa que a seta do `aria-sort`
     * já diz sem tirar a tabela do cinza.
     *
     * O TESTE CLICA NAS DUAS de propósito: provar que a classe não aparece na
     * coluna recém-clicada é fraco se ela nunca aparecesse em lugar nenhum por
     * outro motivo — a ordenação em si continua funcionando, e é ela que este
     * teste atravessa.
     */
    await abrirDiarias()
    fireEvent.click(screen.getByRole('button', { name: 'Setor' }))
    const primeira = within(screen.getByRole('table')).getAllByRole('row')[1]
    const celulas = within(primeira).getAllByRole('cell')
    // Colaborador, Setor, Motivo, Valor, Data, Status, Folha.
    expect(celulas[1].className).not.toContain('col-ordenada')
    expect(celulas[3].className).not.toContain('col-ordenada')

    fireEvent.click(screen.getByRole('button', { name: 'Valor' }))
    expect(celulas[1].className).not.toContain('col-ordenada')
    expect(celulas[3].className).not.toContain('col-ordenada')
    // E nenhuma célula da linha ganhou `data-acento`, que era quem dizia a cor.
    for (const c of celulas) expect(c).not.toHaveAttribute('data-acento')
  })

  it('a dica do cabeçalho diz a ordem que está valendo, e só na coluna ativa', async () => {
    await abrirDiarias()
    // Sem ordem escolhida não há o que dizer: nenhuma coluna tem dica.
    expect(screen.queryByText('Crescente')).toBeNull()

    const valor = screen.getByRole('columnheader', { name: 'Valor' })
    fireEvent.click(within(valor).getByRole('button'))
    expect(within(valor).getByText('Crescente')).toBeInTheDocument()

    fireEvent.click(within(valor).getByRole('button'))
    expect(within(valor).getByText('Decrescente')).toBeInTheDocument()
    expect(within(valor).queryByText('Crescente')).toBeNull()

    const data = screen.getByRole('columnheader', { name: 'Data' })
    fireEvent.click(within(data).getByRole('button'))
    expect(within(data).getByText('Crescente')).toBeInTheDocument()
    expect(within(valor).queryByText(/crescente/i)).toBeNull()
  })

  it('a dica não entra no nome do botão do cabeçalho', async () => {
    // Ela é `aria-hidden`: quem usa leitor de tela ouve a direção pelo
    // `aria-sort` do <th>, e ouvi-la de novo colada no rótulo atrapalharia.
    await abrirDiarias()
    fireEvent.click(screen.getByRole('button', { name: 'Valor' }))
    expect(screen.getByRole('button', { name: 'Valor' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Crescente/ })).toBeNull()
  })

  it('a busca começa procurando por nome, sem ninguém escolher nada', async () => {
    await abrirDiarias()
    expect(screen.getByRole('searchbox')).toHaveAttribute(
      'aria-label',
      'Pesquisar por colaborador',
    )
  })

  it('filtra a tabela pelo que foi digitado', async () => {
    await abrirDiarias()
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'bru' } })
    expect(nomes()).toEqual(['Bruno Desligado'])
  })

  it('a busca é fixa no nome: não há dropdown, e o setor não responde', async () => {
    // SEM O SELETOR DE COLUNA (30/10/2026), pedido do dono do sistema — como
    // em Reembolsos. "Comercial" é o setor das três e está na tabela; mesmo
    // assim não acha nada, porque a coluna é só Colaborador.
    await abrirDiarias()
    expect(screen.queryByRole('combobox', { name: 'Coluna onde pesquisar' })).toBeNull()
    expect(screen.getByRole('searchbox')).toHaveAttribute('aria-label', 'Pesquisar por colaborador')
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'comerc' } })
    expect(screen.getByText(/Nada encontrado em colaborador/)).toBeInTheDocument()
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'ana' } })
    expect(nomes()).toEqual(['Ana Liderada'])
  })

  it('o clique no cabeçalho NÃO muda mais a coluna da busca', async () => {
    /*
     * A SEPARAÇÃO, provada dos dois lados. O clique fazia as duas coisas, e
     * quem queria procurar em Valor pagava uma reordenação por valor que não
     * tinha pedido. Hoje ordenar é ordenar, e onde a busca procura está escrito
     * no dropdown — que não se move quando o cabeçalho é clicado.
     */
    await abrirDiarias()
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'ana' } })
    fireEvent.click(screen.getByRole('button', { name: 'Setor' }))
    expect(screen.getByRole('searchbox')).toHaveAttribute(
      'aria-label',
      'Pesquisar por colaborador',
    )
    // E o filtro continua valendo em Colaborador, não migrou para Setor.
    expect(nomes()).toEqual(['Ana Liderada'])
  })

  it('a legenda da pílula diz onde procura, já que o dropdown não está mais lá', async () => {
    await abrirDiarias()
    expect(screen.getByText('Pesquisar em Colaborador')).toBeInTheDocument()
  })

  it('a pílula não pinta nada: a coluna escolhida não tem mais acento', async () => {
    // Era um `data-acento` que o CSS lia para tingir campo, cabeçalho e coluna
    // com um tom por coluna. A escolha está escrita no dropdown; pintá-la de
    // novo seria a mesma informação em dois lugares, e a cor não diz QUAL.
    await abrirDiarias()
    const pilula = screen.getByRole('searchbox').closest('.busca-pilula')
    expect(pilula).not.toBeNull()
    expect(pilula).not.toHaveAttribute('data-acento')
    expect(screen.getByRole('searchbox').closest('.busca-coluna')).toBeNull()
  })

  it('a busca e a ordem convivem — o filtro sobrevive à inversão', async () => {
    await abrirDiarias()
    fireEvent.click(screen.getByRole('button', { name: 'Colaborador' }))
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'a' } })
    const comFiltro = nomes()
    fireEvent.click(screen.getByRole('button', { name: 'Colaborador' }))
    expect(nomes()).toEqual([...comFiltro].reverse())
  })

  /*
   * O FILTRO DE DATA (30/10/2026) — no lugar do seletor de mês.
   *
   * A pílula das Diárias ganhou os três filtros da fila de adiantamentos (data,
   * valor e status), e o seletor de mês saiu: o filtro de data já oferece os
   * meses das linhas. Os meses oferecidos saem das LINHAS, então um mês sem
   * lançamento não aparece — a frase de "mês vazio" deixou de existir aqui.
   */
  function seletorDeMes(): HTMLSelectElement {
    return screen.getByRole('combobox', { name: 'Filtrar por data' }) as HTMLSelectElement
  }

  it('a pílula tem data, valor e status — e o seletor de mês antigo saiu', async () => {
    await abrirDiarias()
    expect(screen.queryByRole('combobox', { name: 'Filtrar por mês' })).toBeNull()
    expect(screen.getByRole('combobox', { name: 'Filtrar por status' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /ordenar por valor/i })).toBeInTheDocument()
    const seletor = seletorDeMes()
    expect(seletor.value).toBe('')
    expect(nomes()).toHaveLength(3)
    const rotulos = [...seletor.options].map((o) => o.textContent)
    expect(rotulos.slice(0, 5)).toEqual([
      'Qualquer data',
      'Hoje',
      'Últimos 7 dias',
      'Este mês',
      'Período (de – até)',
    ])
    expect(rotulos).toContain('Agosto de 2026')
  })

  it('o status oferece o que está na tabela, pelo rótulo da célula', async () => {
    dados.solicitacoes = [
      { ...DIARIA, id: 'd1', beneficiario_id: 'u1', status: 'aguardando_aprovacao' },
      { ...DIARIA, id: 'd2', beneficiario_id: 'u9', status: 'aprovada' },
    ]
    await abrirDiarias()
    const seletor = screen.getByRole('combobox', { name: 'Filtrar por status' }) as HTMLSelectElement
    expect([...seletor.options].map((o) => o.textContent)).toEqual([
      'Qualquer status',
      'Aguardando aprovação do CFO',
      'Aprovada',
    ])
    fireEvent.change(seletor, { target: { value: 'Aprovada' } })
    expect(nomes()).toEqual(['Bruno Desligado'])
  })

  it('escolher um mês deixa na tabela só o que ocorreu nele', async () => {
    dados.solicitacoes = [
      { ...DIARIA, id: 'd1', beneficiario_id: 'u1', data_ocorrencia: '2026-08-02' },
      { ...DIARIA, id: 'd2', beneficiario_id: 'u9', data_ocorrencia: '2026-07-15' },
    ]
    await abrirDiarias()
    fireEvent.change(seletorDeMes(), { target: { value: '2026-07' } })
    expect(nomes()).toEqual(['Bruno Desligado'])
  })

  it('o mês é o em que a diária OCORREU, não o em que ela foi pedida', async () => {
    // Lançada em 2 de agosto, ocorrida em 31 de julho: é de julho. Lida pelo
    // `created_at`, ela cairia em agosto e a coluna Data mostraria 31/07 numa
    // lista que diz o contrário.
    dados.solicitacoes = [
      {
        ...DIARIA,
        id: 'd1',
        beneficiario_id: 'u1',
        data_ocorrencia: '2026-07-31',
        created_at: '2026-08-02T10:00:00.000Z',
      },
    ]
    await abrirDiarias()
    fireEvent.change(seletorDeMes(), { target: { value: '2026-07' } })
    expect(nomes()).toEqual(['Ana Liderada'])
  })

  it('o mês e a busca se somam, em vez de um substituir o outro', async () => {
    dados.solicitacoes = [
      { ...DIARIA, id: 'd1', beneficiario_id: 'u1', data_ocorrencia: '2026-08-02' },
      { ...DIARIA, id: 'd2', beneficiario_id: 'u9', data_ocorrencia: '2026-08-25' },
      { ...DIARIA, id: 'd3', beneficiario_id: 'u1', data_ocorrencia: '2026-07-10' },
    ]
    await abrirDiarias()
    fireEvent.change(seletorDeMes(), { target: { value: '2026-08' } })
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'ana' } })
    expect(nomes()).toEqual(['Ana Liderada'])
  })

  it('só os meses COM lançamento são oferecidos — não há mês vazio para escolher', async () => {
    // Junho e agosto têm lançamento, julho não: julho não entra na lista, e o
    // filtro nunca zera a tabela por um mês que não existe nela.
    dados.solicitacoes = [
      { ...DIARIA, id: 'd1', beneficiario_id: 'u1', data_ocorrencia: '2026-06-10' },
      { ...DIARIA, id: 'd2', beneficiario_id: 'u9', data_ocorrencia: '2026-08-25' },
    ]
    await abrirDiarias()
    const rotulos = [...seletorDeMes().options].map((o) => o.textContent)
    expect(rotulos).toContain('Junho de 2026')
    expect(rotulos).toContain('Agosto de 2026')
    expect(rotulos).not.toContain('Julho de 2026')
  })

  it('o histórico de reembolsos segue sem seletor de mês', async () => {
    dados.solicitacoes = [{ ...DIARIA, id: 'r1', tipo: 'reembolso', data_ocorrencia: null }]
    await abrir('Reembolso')
    await screen.findByRole('table')
    expect(screen.queryByRole('combobox', { name: 'Filtrar por mês' })).toBeNull()
  })

  it('o histórico de reembolsos GANHOU busca, sem ganhar cabeçalho clicável', async () => {
    /*
     * O QUE O DESACOPLAMENTO LIBEROU. Esta tabela não tinha busca, e não tinha
     * porque a busca dependia do cabeçalho clicável para escolher a coluna —
     * um mecanismo que ela não usa. Com a escolha no dropdown, a pílula aparece
     * aqui sem que o cabeçalho precise virar botão.
     */
    dados.solicitacoes = [{ ...DIARIA, id: 'r1', tipo: 'reembolso', data_ocorrencia: null }]
    await abrir('Reembolso')
    await screen.findByRole('table')
    expect(screen.getByRole('searchbox')).toBeInTheDocument()
    // E desde 30/10/2026 SEM o seletor de coluna: a busca é fixa no nome.
    expect(screen.queryByRole('combobox', { name: 'Coluna onde pesquisar' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Valor' })).toBeNull()
  })

  it('a coluna Folha não ordena — a competência só existe depois da aprovação', async () => {
    await abrirDiarias()
    expect(screen.queryByRole('button', { name: 'Folha' })).toBeNull()
  })

  it('ordenar não tinge mais a coluna, e o .num do dinheiro sobrevive', async () => {
    /*
     * `col-ordenada` SAIU com as cores das tabelas desta aba. Ela existia para
     * casar a coluna com o cabeçalho que alimentava o campo de busca; sem esse
     * casamento, o que resta é tingir uma coluna por ter sido ordenada — e a
     * seta do `aria-sort` já diz isso sem pintar.
     *
     * O `.num` é a metade que NÃO podia ir embora junto: ele alinha os dígitos
     * da coluna de dinheiro, e sumi-lo tiraria o alinhamento da tabela inteira.
     */
    await abrirDiarias()
    fireEvent.click(screen.getByRole('button', { name: 'Valor' }))
    const primeira = within(screen.getByRole('table')).getAllByRole('row')[1]
    const valor = within(primeira).getAllByRole('cell')[3]
    expect(valor.className).toContain('num')
    expect(valor.className).not.toContain('col-ordenada')
  })

  it('o histórico de reembolsos segue sem cabeçalho clicável', async () => {
    dados.solicitacoes = [{ ...DIARIA, id: 'r1', tipo: 'reembolso', data_ocorrencia: null }]
    await abrir('Reembolso')
    await screen.findByRole('table')
    expect(screen.queryByRole('button', { name: 'Valor' })).toBeNull()
  })
})

/**
 * MUDAR O STATUS PELA CÉLULA DA TABELA.
 *
 * A régua é a do backend, e estes testes existem para a tela não OFERECER o que
 * a rota recusaria: o CFO assina, o Financeiro confere a entrega, ninguém decide
 * a própria solicitação, e diária recebida é ponto final.
 */
describe('o menu de status da diária', () => {
  const NA_FILA = {
    id: 'd1',
    tipo: 'diaria',
    solicitante_id: 'ulider',
    beneficiario_id: 'u1',
    equipe: null,
    setor: 'Comercial',
    valor: 125,
    motivo: 'evento',
    motivo_outro: null,
    observacao: null,
    status: 'aguardando_aprovacao',
    prazo_em: '2099-01-01T00:00:00.000Z',
    decidido_por: null,
    decidido_em: null,
    justificativa_decisao: null,
    recebida_por: null,
    recebida_em: null,
    created_at: '2026-08-12T10:00:00.000Z',
    data_ocorrencia: '2026-08-10',
    categoria: 'operacao',
    contexto: 'interno_dia_util',
    comprovante_path: null,
    comprovante_nome: null,
    competencia_folha: null,
    excluida_em: null,
    excluida_por: null,
  }

  beforeEach(() => {
    visao.atual = 'aprovador_financeiro'
    apiFetch.mockReset()
    apiFetch.mockResolvedValue({ solicitacao: { id: 'd1' } })
    dados.solicitacoes = [NA_FILA]
  })

  /** O chip clicável da linha — o gatilho do menu. */
  async function abrirMenu() {
    await abrir('Diárias')
    const gatilho = await screen.findByRole('button', { name: /Aguardando aprovação/ })
    fireEvent.click(gatilho)
    return gatilho
  }

  it('abre com as três opções ao clicar no status', async () => {
    await abrirMenu()
    const menu = screen.getByRole('menu')
    expect(within(menu).getByRole('menuitem', { name: /Aprovada/ })).toBeInTheDocument()
    expect(within(menu).getByRole('menuitem', { name: /Reprovada/ })).toBeInTheDocument()
    expect(within(menu).getByRole('menuitem', { name: /Recebida/ })).toBeInTheDocument()
  })

  it('marca a célula como ativa enquanto o menu está aberto', async () => {
    const gatilho = await abrirMenu()
    const celula = gatilho.closest('td')
    expect(celula?.className).toContain('st-aberta')
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(celula?.className).not.toContain('st-aberta')
  })

  it('manda PATCH com o status escolhido', async () => {
    await abrirMenu()
    fireEvent.click(screen.getByRole('menuitem', { name: /Aprovada/ }))
    await waitFor(() => expect(apiFetch).toHaveBeenCalled())
    const [rota, opcoes] = apiFetch.mock.calls[0]
    expect(rota).toBe('/api/solicitacoes/d1/status')
    expect((opcoes as { method: string }).method).toBe('PATCH')
    expect(JSON.parse((opcoes as { body: string }).body).status).toBe('aprovada')
  })

  it('reprova no clique, sem pedir motivo — o menu não tem segundo passo', async () => {
    // A justificativa é exigida na mesa do CFO (aba Aprovações), onde a decisão
    // é o trabalho. Aqui a mudança é de correção, e um campo obrigatório no
    // meio do menu transforma um clique em formulário.
    await abrirMenu()
    fireEvent.click(screen.getByRole('menuitem', { name: /Reprovada/ }))
    await waitFor(() => expect(apiFetch).toHaveBeenCalled())
    expect(screen.queryByLabelText(/Motivo da reprovação/)).toBeNull()
    const corpo = JSON.parse((apiFetch.mock.calls[0][1] as { body: string }).body)
    expect(corpo.status).toBe('reprovada')
  })

  it('as três opções mudam o status com um clique cada', async () => {
    // Nenhuma delas abre campo, confirmação ou segundo passo.
    visao.atual = 'financeiro'
    dados.solicitacoes = [{ ...NA_FILA, status: 'aprovada' }]
    await abrir('Diárias')
    fireEvent.click(await screen.findByRole('button', { name: /Aprovada/ }))
    fireEvent.click(screen.getByRole('menuitem', { name: /Recebida/ }))
    await waitFor(() => expect(apiFetch).toHaveBeenCalled())
    expect(JSON.parse((apiFetch.mock.calls[0][1] as { body: string }).body).status).toBe('recebida')
  })

  /*
   * NA DIÁRIA, A ORDEM DOS ESTADOS DEIXOU DE VALER para C-Level, RH, CFO, CRO e
   * Financeiro: eles mudam de qualquer estado para qualquer outro, sem o par
   * devolver-para-a-fila + decidir de novo.
   *
   * Os quatro testes abaixo mediam o desenho ANTERIOR — a entrega só do
   * Financeiro, a reprovada como ponto final, a aprovada que não se reprova
   * direto. Agora medem o contrário, e é a troca pedida. O que NÃO mudou é o
   * conflito de interesse, e isso tem teste próprio logo adiante.
   */
  it('a entrega abre para o CFO também — ele manda no status da diária', async () => {
    await abrirMenu()
    expect(screen.getByRole('menuitem', { name: /Recebida/ })).toBeEnabled()
  })

  it('para o Financeiro, de uma aprovada abre tudo — entrega e reprovação', async () => {
    visao.atual = 'financeiro'
    dados.solicitacoes = [{ ...NA_FILA, status: 'aprovada' }]
    await abrir('Diárias')
    fireEvent.click(await screen.findByRole('button', { name: /Aprovada/ }))
    expect(screen.getByRole('menuitem', { name: /Recebida/ })).toBeEnabled()
    // Era o passo que exigia voltar para a fila primeiro.
    expect(screen.getByRole('menuitem', { name: /Reprovada/ })).toBeEnabled()
  })

  it('o RH, que não decidia pagamento nenhum, agora muda o status da diária', async () => {
    visao.atual = 'rh'
    await abrir('Diárias')
    fireEvent.click(await screen.findByRole('button', { name: /Aguardando aprovação/ }))
    for (const opcao of [/^Aprovada/, /Reprovada/, /Recebida/]) {
      expect(screen.getByRole('menuitem', { name: opcao })).toBeEnabled()
    }
  })

  it('e manda o PATCH como qualquer outro', async () => {
    visao.atual = 'rh'
    dados.solicitacoes = [{ ...NA_FILA, status: 'reprovada' }]
    await abrir('Diárias')
    fireEvent.click(await screen.findByRole('button', { name: /Reprovada/ }))
    fireEvent.click(screen.getByRole('menuitem', { name: /^Aprovada/ }))
    await waitFor(() => expect(apiFetch).toHaveBeenCalled())
    const [rota, opcoes] = apiFetch.mock.calls[0]
    expect(rota).toBe('/api/solicitacoes/d1/status')
    expect(JSON.parse((opcoes as { body: string }).body).status).toBe('aprovada')
  })

  it('o líder não tem menu nenhum — o status é só um chip', async () => {
    visao.atual = 'lider'
    // Linha que o líder ENXERGA: `solicitacoesDaVisao` só lhe entrega o que é
    // dele ou dos liderados — com outra, o teste passaria por não achar nada.
    dados.solicitacoes = [{ ...NA_FILA, solicitante_id: 'ueu' }]
    await abrir('Diárias')
    // Na diária a mesa tem nome desde a 0099 (a etapa do CRO veio antes dela).
    await within(await screen.findByRole('table')).findByText('Aguardando aprovação do CFO')
    expect(screen.queryByRole('button', { name: /Aguardando aprovação/ })).toBeNull()
  })

  it('de uma diária recebida sai qualquer coisa — nenhum estado é ponto final', async () => {
    /*
     * DUAS MUDANÇAS, uma sobre a outra. Primeiro a volta para a fila passou a
     * existir (o estorno do Financeiro, que conserta o erro sem abrir pedido
     * novo e duplicar o lançamento). Agora as outras duas abriram também: de
     * uma recebida se sai aprovando ou reprovando, direto.
     */
    visao.atual = 'financeiro'
    dados.solicitacoes = [{ ...NA_FILA, status: 'recebida' }]
    await abrir('Diárias')
    fireEvent.click(await screen.findByRole('button', { name: /Recebida/ }))
    for (const opcao of [/Aguardando aprovação/, /^Aprovada/, /Reprovada/]) {
      expect(screen.getByRole('menuitem', { name: opcao })).toBeEnabled()
    }
  })

  it('voltar para a fila manda PATCH com aguardando_aprovacao', async () => {
    visao.atual = 'financeiro'
    dados.solicitacoes = [{ ...NA_FILA, status: 'recebida' }]
    await abrir('Diárias')
    fireEvent.click(await screen.findByRole('button', { name: /Recebida/ }))
    fireEvent.click(screen.getByRole('menuitem', { name: /Aguardando aprovação/ }))
    await waitFor(() => expect(apiFetch).toHaveBeenCalled())
    const corpo = JSON.parse((apiFetch.mock.calls[0][1] as { body: string }).body)
    expect(corpo.status).toBe('aguardando_aprovacao')
    // Sem justificativa no corpo: o menu não tem segundo passo em opção nenhuma.
    expect(corpo.justificativa).toBeUndefined()
  })

  it('o CFO não decide a diária em que ele é o beneficiário', async () => {
    /*
     * O CONFLITO DE INTERESSE NÃO AFROUXOU — é o que mais importa segurar nesta
     * mudança. O que mudou é que a célula agora ABRE (marcar entrega não é
     * assinar, e o servidor faz a mesma separação: `recusarAutoDecisao` vive em
     * `decidir`, não em `marcarRecebida`); as duas DECISÕES é que continuam
     * fechadas, com o motivo à mão.
     */
    dados.solicitacoes = [{ ...NA_FILA, beneficiario_id: 'ueu' }]
    await abrir('Diárias')
    fireEvent.click(await screen.findByRole('button', { name: /Aguardando aprovação/ }))
    for (const opcao of [/^Aprovada/, /Reprovada/]) {
      expect(screen.getByRole('menuitem', { name: opcao })).toBeDisabled()
    }
    expect(screen.getByRole('menuitem', { name: /^Aprovada/ })).toHaveAttribute(
      'title',
      expect.stringMatching(/seu próprio nome/i),
    )
  })

  /**
   * O C-LEVEL PASSOU A DECIDIR JUNTO COM O CFO.
   *
   * Era regra desde a 0056 que só a função `aprovador_financeiro` assinasse — a
   * §9 dizia que toda solicitação passa pelo CFO. O pedido do Financeiro somou
   * o papel à decisão, e a rota PATCH deixou de ser só das duas funções.
   */
  it('o C-Level aprova e reprova, como o CFO', async () => {
    visao.atual = 'cfo'
    await abrir('Diárias')
    fireEvent.click(await screen.findByRole('button', { name: /Aguardando aprovação/ }))
    expect(screen.getByRole('menuitem', { name: /^Aprovada/ })).toBeEnabled()
    expect(screen.getByRole('menuitem', { name: /Reprovada/ })).toBeEnabled()
    // A entrega passou a ser dele também: ele manda no status da diária.
    expect(screen.getByRole('menuitem', { name: /Recebida/ })).toBeEnabled()
  })

  it('o C-Level também devolve uma diária decidida para a fila', async () => {
    visao.atual = 'cfo'
    dados.solicitacoes = [{ ...NA_FILA, status: 'aprovada' }]
    await abrir('Diárias')
    fireEvent.click(await screen.findByRole('button', { name: /Aprovada/ }))
    fireEvent.click(screen.getByRole('menuitem', { name: /Aguardando aprovação/ }))
    await waitFor(() => expect(apiFetch).toHaveBeenCalled())
    expect(JSON.parse((apiFetch.mock.calls[0][1] as { body: string }).body).status).toBe(
      'aguardando_aprovacao',
    )
  })

  it('o Financeiro marca a entrega direto da fila, sem assinatura no meio', async () => {
    /*
     * AFROUXAMENTO CONSCIENTE: antes só uma diária APROVADA podia ser marcada
     * como recebida. O pedido foi poder alternar entre "recebido" e "aguardando
     * aprovação" — e a régua do backend acompanha, com a lista de origens de
     * `marcarRecebida`. Da REPROVADA continua não saindo, e é o teste seguinte.
     */
    visao.atual = 'financeiro'
    await abrir('Diárias')
    fireEvent.click(await screen.findByRole('button', { name: /Aguardando aprovação/ }))
    fireEvent.click(screen.getByRole('menuitem', { name: /Recebida/ }))
    await waitFor(() => expect(apiFetch).toHaveBeenCalled())
    expect(JSON.parse((apiFetch.mock.calls[0][1] as { body: string }).body).status).toBe('recebida')
  })

  it('e marca entrega até de uma diária reprovada', async () => {
    /*
     * ERA A CONTRADIÇÃO BARRADA: "marcar entrega do que foi negado não é
     * atalho". Para quem manda no status da diária passou a ser conserto de um
     * clique errado, em vez do par devolver-para-a-fila + decidir de novo.
     *
     * Quem NÃO tem esses acessos continua barrado pela régua de estado, que não
     * mudou — ver `impedimentoDeEstado` em `status-da-diaria.test.ts`.
     */
    visao.atual = 'financeiro'
    dados.solicitacoes = [{ ...NA_FILA, status: 'reprovada' }]
    await abrir('Diárias')
    fireEvent.click(await screen.findByRole('button', { name: /Reprovada/ }))
    expect(screen.getByRole('menuitem', { name: /Recebida/ })).toBeEnabled()
    expect(screen.getByRole('menuitem', { name: /Aguardando aprovação/ })).toBeEnabled()
  })
})

/**
 * A COLUNA DE EXCLUSÃO SAIU DA TABELA — das três abas, por pedido.
 *
 * Era a mesma coluna em Diárias, Reembolsos e Notas fiscais (o
 * `HistoricoSolicitacoes` é um só), e o botão saiu das três. A rota DELETE
 * continua de pé no servidor, com a régua de sempre: o que foi removido é o
 * caminho da tela até ela.
 */
describe('a tabela não exclui mais', () => {
  const DIARIA = {
    id: 'd1',
    tipo: 'diaria',
    solicitante_id: 'ulider',
    beneficiario_id: 'u1',
    equipe: null,
    setor: 'Comercial',
    valor: 125,
    motivo: 'evento',
    motivo_outro: null,
    observacao: null,
    status: 'aguardando_aprovacao',
    prazo_em: '2099-01-01T00:00:00.000Z',
    decidido_por: null,
    decidido_em: null,
    justificativa_decisao: null,
    recebida_por: null,
    recebida_em: null,
    created_at: '2026-08-12T10:00:00.000Z',
    data_ocorrencia: '2026-08-10',
    categoria: 'operacao',
    contexto: 'interno_dia_util',
    comprovante_path: null,
    comprovante_nome: null,
    competencia_folha: null,
    excluida_em: null,
    excluida_por: null,
  }

  beforeEach(() => {
    visao.atual = 'financeiro'
    apiFetch.mockReset()
    apiFetch.mockResolvedValue({})
    dados.solicitacoes = [DIARIA]
  })

  /*
   * A LIXEIRA SAIU DA TABELA — das três abas, por pedido.
   *
   * A rota DELETE continua de pé no servidor (a exclusão é lógica, carimba
   * `excluida_em`, e a trilha de `solicitacoes_eventos` depende dela). O que
   * saiu é o botão: nenhuma tela do Financeiro apaga lançamento.
   *
   * O teste olha para quem MAIS podia — o Financeiro. Se a coluna voltar para
   * alguém, volta para ele primeiro.
   */
  it('não oferece excluir nem para o Financeiro, que é quem mais podia', async () => {
    await abrir('Diárias')
    const tabela = within(await screen.findByRole('table'))
    expect(tabela.queryByRole('button', { name: /Excluir/i })).toBeNull()
  })

  it('e o líder também não vê', async () => {
    visao.atual = 'lider'
    dados.solicitacoes = [{ ...DIARIA, solicitante_id: 'ueu' }]
    await abrir('Diárias')
    const tabela = within(await screen.findByRole('table'))
    expect(tabela.queryByRole('button', { name: /Excluir/i })).toBeNull()
  })

  it('nenhum DELETE sai da tabela', async () => {
    await abrir('Diárias')
    await screen.findByRole('table')
    const deletes = apiFetch.mock.calls.filter(
      ([, opcoes]) => (opcoes as { method?: string } | undefined)?.method === 'DELETE',
    )
    expect(deletes).toEqual([])
  })

  /*
   * E NEM PELO MENU DE STATUS — que é por onde a exclusão voltou na NOTA
   * FISCAL (ver `nf-e-comissao.test.tsx`).
   *
   * A nota é a única que não passa por aprovação: o que se faz com uma nota
   * errada é tirar da lista. A diária tem reprovar e voltar para a fila, e um
   * "Excluir" ao lado dessas duas ofereceria apagar onde o certo é decidir.
   */
  it('nem o menu de status da diária oferece excluir', async () => {
    await abrir('Diárias')
    fireEvent.click(await screen.findByRole('button', { name: /Aguardando/ }))
    expect(screen.getByRole('menuitem', { name: /Aprovada/ })).toBeInTheDocument()
    expect(screen.queryByRole('menuitem', { name: /Excluir/i })).toBeNull()
  })
})
