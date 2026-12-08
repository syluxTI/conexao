import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { MockInstance } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'

/**
 * O POP-UP DO DIA MEXE NOS TRÊS CHIPS QUE A CÉLULA PINTA.
 *
 * Ele listava um — o evento da agenda. A consequência era a tela se
 * contradizer: num dia com o recesso de alguém e o bolo de outro alguém, a
 * célula mostrava dois chips e o pop-up dizia "Nenhum evento neste dia". Quem
 * abria o dia para tirar aquele chip não encontrava por onde, e a conclusão
 * razoável era "não dá para excluir".
 *
 * Os três saem por caminhos diferentes, e é essa diferença que estes testes
 * guardam — porque ela não é arbitrária:
 *
 *   evento      → linha própria: cria, EDITA e apaga;
 *   ausência    → o desfecho depende da ORIGEM, e o backend decide (apagar o
 *                 lançamento do RH, cancelar o pedido do colaborador). A tela
 *                 só não pode prometer "apagar" para o que será cancelado;
 *   aniversário → é DERIVADO de `fichas.nascimento`. Ocultar, nunca apagar: a
 *                 rota de ocultação é a única que a tela pode chamar, e a ficha
 *                 fica intacta.
 */

const DIA = '2026-08-14'

const EVENTO = {
  id: 'ev-1',
  data: DIA,
  tipo: 'marca' as const,
  titulo: 'Salus',
  cor: '#2f8f57',
  emoji: '✦',
}

/** Recesso que veio de uma solicitação do colaborador — tem decisão a preservar. */
const AUSENCIA_DO_COLABORADOR = {
  id: 'aus-1',
  user_id: 'u-ana',
  tipo: 'recesso' as const,
  data_inicio: '2026-08-10',
  data_fim: '2026-08-19',
  periodo: 'dia_todo' as const,
  dias: 10,
  motivo: null,
  status: 'aprovada' as const,
  decidido_por: 'u-lider',
  justificativa: null,
  decidido_em: '2026-07-01T12:00:00Z',
  origem: 'colaborador' as const,
  created_at: '2026-07-01T12:00:00Z',
}

const ANIVERSARIO = { user_id: 'u-bruno', nome: 'Bruno Lima', dia: 14, mes: 8 }

const NOMES = { 'u-ana': 'Ana Souza', 'u-bruno': 'Bruno Lima' }
const PESSOAS = [
  { id: 'u-ana', nome: 'Ana Souza', setor: 'Comercial', papel: 'colaborador' as const, gestor_id: null },
  { id: 'u-bruno', nome: 'Bruno Lima', setor: 'Comercial', papel: 'colaborador' as const, gestor_id: null },
]

const { apiFetch } = vi.hoisted(() => ({ apiFetch: vi.fn() }))
vi.mock('../../../shared/services/api', () => ({ apiFetch }))

const { DiaDoCalendario } = await import('../components/DiaDoCalendario')

const aoMudar = vi.fn(() => Promise.resolve())
/*
 * `MockInstance`, e não `ReturnType<typeof vi.spyOn<typeof window, 'confirm'>>`.
 *
 * Com os argumentos de tipo escritos à mão, o TypeScript resolve a PRIMEIRA
 * sobrecarga de `spyOn` — a dos acessadores (`accessor: 'get'`), cuja chave só
 * aceita propriedade, não método. `confirm` é método, e o erro que sai é um
 * TS2344 que lista 900 chaves de `window` sem dizer nada disso. A chamada da
 * linha 96 não muda: sem argumentos explícitos, a inferência escolhe a
 * sobrecarga certa sozinha.
 */
let confirmar: MockInstance<typeof window.confirm>

function abrir(podeEditar = true, extras: Record<string, unknown> = {}) {
  return render(
    <DiaDoCalendario
      dia={DIA}
      eventos={[EVENTO]}
      ausencias={[AUSENCIA_DO_COLABORADOR]}
      aniversarios={[ANIVERSARIO]}
      nomes={NOMES}
      pessoas={PESSOAS}
      podeEditar={podeEditar}
      onFechar={() => {}}
      aoMudar={aoMudar}
      {...extras}
    />,
  )
}

beforeEach(() => {
  apiFetch.mockReset()
  apiFetch.mockResolvedValue({ ok: true })
  aoMudar.mockClear()
  // O `window.confirm` do jsdom não está implementado: sem o stub, todo clique
  // num botão destrutivo estoura antes de chegar na rota. `mockClear` porque o
  // `spyOn` devolve O MESMO espião a cada `beforeEach` — sem limpar, as chamadas
  // de um teste contam no seguinte, e o "não pede confirmação" nasce verde por
  // acidente e vermelho por herança.
  confirmar = vi.spyOn(window, 'confirm').mockReturnValue(true)
  confirmar.mockClear()
})

describe('o pop-up de um dia do mapa', () => {
  it('lista o evento, a ausência e o aniversário do dia', () => {
    abrir()
    // `getAllByText`: os dois nomes aparecem também como <option> do seletor de
    // quem recebe uma ausência nova. O que se afirma aqui é que os três chips
    // CHEGARAM ao pop-up, não quantas vezes cada nome está escrito.
    expect(screen.getByText(/Salus/)).toBeInTheDocument()
    expect(screen.getAllByText('Ana Souza').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Bruno Lima').length).toBeGreaterThan(0)
  })

  /**
   * A ausência aparece com O TIPO, e não só com o nome. No calendário o chip
   * mostra o primeiro nome e a cor; aqui é onde se descobre se "Ana" está de
   * recesso ou de liberação de meio período — e é essa a decisão de quem veio
   * conferir o dia antes de tirar o chip.
   */
  it('diz de que tipo é a ausência e que período ela cobre', () => {
    abrir()
    expect(screen.getByText(/Recesso · 10\/08\/2026 – 19\/08\/2026/)).toBeInTheDocument()
  })

  it('não mostra nenhum botão de ação para quem não é RH', () => {
    abrir(false)
    expect(screen.queryByRole('button', { name: /Remover Salus/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Tirar do calendário/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Tirar do mapa/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Adicionar' })).not.toBeInTheDocument()
  })
})

describe('editar um evento já criado', () => {
  /**
   * O lápis CARREGA o evento no formulário. Sem isso, corrigir "Salus é dia 15"
   * era apagar e redigitar nome, tipo, cor e emoji — e redigitar é onde se
   * perde a cor certa da submarca.
   */
  it('o lápis traz o evento para o formulário', () => {
    abrir()
    fireEvent.click(screen.getByRole('button', { name: 'Editar Salus' }))
    expect(screen.getByText('Editar evento')).toBeInTheDocument()
    expect(screen.getByLabelText(/Nome do evento/)).toHaveValue('Salus')
    expect(screen.getByLabelText(/Data/)).toHaveValue(DIA)
  })

  /**
   * E grava por PATCH na rota DO EVENTO, não por POST. Um POST aqui criaria um
   * segundo evento igual e deixaria o antigo no dia — dois chips "Salus" na
   * mesma célula, que é o estado em que ninguém sabe qual apagar.
   */
  it('grava a alteração por PATCH na rota do próprio evento', async () => {
    abrir()
    fireEvent.click(screen.getByRole('button', { name: 'Editar Salus' }))
    fireEvent.change(screen.getByLabelText(/Nome do evento/), { target: { value: 'Salus · turma 2' } })
    fireEvent.click(screen.getByRole('button', { name: /Salvar alterações/ }))

    await waitFor(() => expect(apiFetch).toHaveBeenCalled())
    const [rota, opcoes] = apiFetch.mock.calls[0]
    expect(rota).toBe('/api/folgas/agenda/ev-1')
    expect(opcoes.method).toBe('PATCH')
    expect(JSON.parse(opcoes.body as string)).toMatchObject({
      titulo: 'Salus · turma 2',
      data: DIA,
      cor: '#2f8f57',
    })
  })

  it('cria por POST quando não se está editando nada', async () => {
    abrir()
    fireEvent.change(screen.getByLabelText(/Nome do evento/), { target: { value: 'Iron Times' } })
    fireEvent.click(screen.getByRole('button', { name: /Adicionar/ }))

    await waitFor(() => expect(apiFetch).toHaveBeenCalled())
    const [rota, opcoes] = apiFetch.mock.calls[0]
    expect(rota).toBe('/api/folgas/agenda')
    expect(opcoes.method).toBe('POST')
  })

  /**
   * Cancelar a edição tem de LIMPAR o formulário, e não só trocar o título do
   * bloco: deixar o id pendurado faria o próximo "Adicionar" sobrescrever o
   * evento que o RH tinha aberto e desistiu de mexer.
   */
  it('cancelar a edição volta o formulário ao modo de criação', async () => {
    abrir()
    fireEvent.click(screen.getByRole('button', { name: 'Editar Salus' }))
    fireEvent.click(screen.getByRole('button', { name: /Cancelar edição/ }))
    expect(screen.getByText('Adicionar evento neste dia')).toBeInTheDocument()
    expect(screen.getByLabelText(/Nome do evento/)).toHaveValue('')
  })

  it('remove o evento pela rota de exclusão da agenda', async () => {
    abrir()
    fireEvent.click(screen.getByRole('button', { name: 'Remover Salus' }))
    await waitFor(() => expect(apiFetch).toHaveBeenCalled())
    expect(apiFetch.mock.calls[0][0]).toBe('/api/folgas/agenda/ev-1')
    expect(apiFetch.mock.calls[0][1].method).toBe('DELETE')
  })
})

describe('a ausência no pop-up do dia', () => {
  /**
   * A ROTA É A NOVA, e não a do retroativo. `DELETE /retroativo/:id` recusa
   * ausência que veio do colaborador (409), e era a única rota de remoção que
   * existia: usá-la aqui faria o botão falhar justamente no caso mais comum do
   * calendário, que é o recesso que alguém pediu e o líder aprovou.
   */
  it('sai do calendário pela rota que sabe tratar pedido do colaborador', async () => {
    abrir()
    fireEvent.click(
      screen.getByRole('button', { name: /Tirar do calendário a ausência de Ana Souza/ }),
    )
    await waitFor(() => expect(apiFetch).toHaveBeenCalled())
    expect(apiFetch.mock.calls[0][0]).toBe('/api/folgas/ausencia/aus-1')
    expect(apiFetch.mock.calls[0][1].method).toBe('DELETE')
  })

  /**
   * E o aviso não promete apagar o que não vai ser apagado. Pedido de
   * colaborador é CANCELADO — a linha fica, com quem aprovou —, e dizer
   * "o lançamento será apagado" ali seria a tela afirmando o contrário do que o
   * backend faz.
   */
  it('avisa que o pedido do colaborador fica no histórico, não apagado', () => {
    abrir()
    fireEvent.click(
      screen.getByRole('button', { name: /Tirar do calendário a ausência de Ana Souza/ }),
    )
    expect(confirmar).toHaveBeenCalledWith(expect.stringContaining('histórico'))
  })

  it('avisa que o lançamento do RH é apagado de verdade', () => {
    abrir(true, {
      ausencias: [{ ...AUSENCIA_DO_COLABORADOR, origem: 'rh_retroativo' }],
    })
    fireEvent.click(
      screen.getByRole('button', { name: /Tirar do calendário a ausência de Ana Souza/ }),
    )
    expect(confirmar).toHaveBeenCalledWith(expect.stringContaining('apagado'))
  })

  /**
   * Lançar do pop-up é um DIA SÓ: `data_fim` igual ao início. O pop-up se chama
   * "14 de agosto de 2026" — oferecer ali um intervalo que começa noutro dia
   * seria contrariar o próprio título.
   */
  it('registra a ausência nova no dia aberto, começando e terminando nele', async () => {
    abrir()
    fireEvent.change(screen.getByLabelText(/Colaborador/), { target: { value: 'u-bruno' } })
    fireEvent.change(screen.getByLabelText(/Tipo de ausência/), { target: { value: 'folga' } })
    fireEvent.click(screen.getByRole('button', { name: /Registrar neste dia/ }))

    await waitFor(() => expect(apiFetch).toHaveBeenCalled())
    const [rota, opcoes] = apiFetch.mock.calls[0]
    expect(rota).toBe('/api/folgas/retroativo')
    expect(JSON.parse(opcoes.body as string)).toMatchObject({
      user_ids: ['u-bruno'],
      tipo: 'folga',
      data_inicio: DIA,
      data_fim: DIA,
    })
  })

  it('não vai ao servidor sem alguém escolhido', async () => {
    abrir()
    fireEvent.click(screen.getByRole('button', { name: /Registrar neste dia/ }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Escolha quem fica fora')
    expect(apiFetch).not.toHaveBeenCalled()
  })
})

describe('o aniversário no pop-up do dia', () => {
  /**
   * OCULTAR, e nunca apagar. O aniversário é derivado de `fichas.nascimento`:
   * não há linha de evento, e limpar a data de nascimento para limpar o
   * calendário destruiria o cadastro de alguém por um motivo de aparência.
   */
  it('sai do mapa pela rota de ocultação, sem tocar na ficha', async () => {
    abrir()
    fireEvent.click(
      screen.getByRole('button', { name: /Tirar do mapa o aniversário de Bruno Lima/ }),
    )
    await waitFor(() => expect(apiFetch).toHaveBeenCalled())
    expect(apiFetch.mock.calls[0][0]).toBe('/api/folgas/aniversario/u-bruno/ocultar')
    expect(apiFetch.mock.calls[0][1].method).toBe('POST')
  })

  /**
   * E o que já está oculto aparece aqui com o botão de volta. É o ÚNICO lugar
   * de onde se desfaz: a grade não desenha o oculto, então sem esta linha
   * ocultar seria mão única e só um acesso ao SQL Editor restauraria.
   */
  it('o que já está oculto oferece a volta ao mapa, por DELETE', async () => {
    abrir(true, { aniversarios: [{ ...ANIVERSARIO, oculto: true }] })
    expect(screen.getByText('Fora do mapa')).toBeInTheDocument()

    fireEvent.click(
      screen.getByRole('button', { name: /Devolver ao mapa o aniversário de Bruno Lima/ }),
    )
    await waitFor(() => expect(apiFetch).toHaveBeenCalled())
    expect(apiFetch.mock.calls[0][0]).toBe('/api/folgas/aniversario/u-bruno/ocultar')
    expect(apiFetch.mock.calls[0][1].method).toBe('DELETE')
  })

  /** Devolver ao mapa não é destrutivo — não faz sentido pedir confirmação. */
  it('não pede confirmação para devolver ao mapa', () => {
    abrir(true, { aniversarios: [{ ...ANIVERSARIO, oculto: true }] })
    fireEvent.click(
      screen.getByRole('button', { name: /Devolver ao mapa o aniversário de Bruno Lima/ }),
    )
    expect(confirmar).not.toHaveBeenCalled()
  })
})

describe('depois de qualquer mudança', () => {
  /**
   * A grade se redesenha. Sem isto, o chip que o RH acabou de remover continua
   * pintado na célula atrás do pop-up — e o RH clica de novo, agora numa linha
   * que já não existe, e recebe 404 por uma operação que deu certo.
   */
  it('recarrega o mapa', async () => {
    abrir()
    fireEvent.click(screen.getByRole('button', { name: 'Remover Salus' }))
    await waitFor(() => expect(aoMudar).toHaveBeenCalled())
  })

  it('mostra a frase do backend quando a gravação falha', async () => {
    apiFetch.mockRejectedValueOnce(new Error('Este evento não existe mais na agenda.'))
    abrir()
    fireEvent.click(screen.getByRole('button', { name: 'Remover Salus' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Este evento não existe mais na agenda.',
    )
  })
})
