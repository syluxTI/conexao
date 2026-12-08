import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'

/**
 * A LISTA DE DESLIGADOS COM O ACESSO DE CADA UM (0125).
 *
 * O pedido: listar quem foi desligado, clicar no nome, o cartão expandir e
 * oferecer três botões de copiar — link, e-mail e senha. E NADA de gerar: o
 * acesso nasce no desligamento (0123) e já vai por e-mail; esta tela só mostra
 * o que foi mandado.
 *
 * ⚠️ POR QUE ISSO EXIGIU UMA TABELA NOVA, e é o que o teste mais protege: até a
 * 0125 esses dados não podiam ser relidos. A 0081 guarda o sha256 do token ("o
 * token cru NUNCA é gravado") e a senha vai cifrada para o Auth. A 0125 passou a
 * guardá-los em claro em `convites_saida_acesso` — com policy só de RH, e com a
 * linha morrendo junto com o acesso.
 *
 * OS TRÊS BOTÕES ESTÃO SEMPRE LÁ, E A MAIOR PARTE DESTE ARQUIVO É SOBRE ISSO.
 *
 * Antes eles SUMIAM quando não havia valor, e a tela virou uma adivinhação: na
 * véspera deste teste a tabela da 0125 tinha 61 desligados e ZERO acessos
 * guardados — ela só é preenchida no desligamento, e quem saiu antes dela
 * existir nunca teve linha. O RH abria cartão atrás de cartão e não encontrava
 * botão nenhum, sem jeito de distinguir "esta tela não serve" de "esta pessoa
 * não tem". Agora Link, E-mail e Senha aparecem sempre que o cartão abre, e o
 * que varia é estarem DESABILITADOS, com a frase ao lado dizendo por quê.
 *
 * O que isso NÃO muda, e é a parte que não pode ceder: botão desabilitado não
 * copia. Copiar string vazia e jurar que mandou a senha segue sendo o pior
 * resultado possível desta tela — e é o que os testes de clique guardam.
 *
 * E A DIVISÃO DE ONDE CADA COISA FICA, que é regra de desenho:
 *
 *   • NA LINHA, à vista: o selo "Enviado" e o "Cancelar acesso" — o que o RH
 *     decide sem precisar ver credencial nenhuma.
 *   • NO BLOCO QUE ABRE, sob um clique: link, e-mail e senha. Fechado, nem no
 *     DOM — e habilitados só ENQUANTO a entrevista não foi respondida.
 */

const PERFIS = [
  { id: 'u-ana', nome: 'Ana Lima', cargo: 'Analista', setor: 'RH', protegido: false },
  { id: 'u-bruno', nome: 'Bruno Costa', cargo: 'Vendedor', setor: 'Comercial', protegido: false },
  { id: 'u-dora', nome: 'Dora Éboli', cargo: 'Assistente', setor: 'Comercial', protegido: false },
  { id: 'u-elias', nome: 'Elias Prado', cargo: 'Técnico', setor: 'TI', protegido: false },
  { id: 'u-flavio', nome: 'Flávio Reis', cargo: 'Consultor', setor: 'Comercial', protegido: false },
  { id: 'u-root', nome: 'Conta Protegida', cargo: 'TI', setor: 'TI', protegido: true },
]

/** Bruno segue na empresa; os outros saíram, em datas diferentes de propósito. */
const DESLIGAMENTOS = [
  { user_id: 'u-ana', data: '2026-10-20' },
  { user_id: 'u-flavio', data: '2026-10-05' },
  { user_id: 'u-dora', data: '2026-09-02' },
  { user_id: 'u-elias', data: '2026-08-01' },
  { user_id: 'u-root', data: '2026-07-01' },
]

/**
 * Quatro estados, um por pessoa — e os quatro mostram os três botões. O que
 * muda é quais deles clicam:
 *   Ana    — acesso vivo e entrevista EM ABERTO  → os três habilitados
 *   Flávio — acesso vivo e entrevista RESPONDIDA → os três off, mas cancelável
 *   Dora   — respondeu e encerrou                → os três off, nem cancelar
 *   Elias  — sem convite nenhum (saiu antes)     → os três off
 */
const CONVITES = [
  {
    id: 'c-ana',
    user_id: 'u-ana',
    nome: 'Ana Lima',
    created_at: '2026-10-20T12:00:00Z',
    respondido_em: null,
    concluido_em: null,
    revogado_em: null,
    email_enviado_em: '2026-10-20T12:00:05Z',
    email_destino: 'ana.pessoal@gmail.com',
  },
  {
    id: 'c-flavio',
    user_id: 'u-flavio',
    nome: 'Flávio Reis',
    created_at: '2026-10-05T12:00:00Z',
    respondido_em: '2026-10-06T09:00:00Z',
    concluido_em: null,
    revogado_em: null,
    email_enviado_em: '2026-10-05T12:00:05Z',
    email_destino: 'flavio@gmail.com',
  },
  {
    id: 'c-dora',
    user_id: 'u-dora',
    nome: 'Dora Éboli',
    created_at: '2026-09-02T12:00:00Z',
    respondido_em: '2026-09-03T10:00:00Z',
    concluido_em: '2026-09-03T10:30:00Z',
    revogado_em: null,
    email_enviado_em: '2026-09-02T12:00:05Z',
    email_destino: 'dora@gmail.com',
  },
]

const TOKEN = 'tok3n-da-ana'
const LOGIN = 'ana.lima@brl.com.br'
const SENHA = 'Zx9#kQ2mPrTvWb'

/** Ana e Flávio têm acesso guardado; o da Dora foi apagado ao encerrar. */
const ACESSOS = [
  { convite_id: 'c-ana', user_id: 'u-ana', token: TOKEN, senha: SENHA, login: LOGIN },
  {
    convite_id: 'c-flavio',
    user_id: 'u-flavio',
    token: 'tok3n-do-flavio',
    senha: 'Outra#Senha99',
    login: 'flavio.reis@brl.com.br',
  },
]

const { estado, apiFetch } = vi.hoisted(() => ({
  apiFetch: vi.fn(),
  /** `acessos` vazio imita o que a policy devolve para quem não é RH. */
  estado: { acessos: true as boolean },
}))

function consulta(tabela: string) {
  const dados =
    tabela === 'profiles'
      ? PERFIS
      : tabela === 'desligamentos'
        ? DESLIGAMENTOS
        : tabela === 'convites_saida'
          ? CONVITES
          : tabela === 'convites_saida_acesso'
            ? estado.acessos
              ? ACESSOS
              : []
            : []
  const passo: Record<string, unknown> = {
    select: () => passo,
    eq: () => passo,
    order: () => passo,
    then: (ok: (r: { data: unknown[]; error: null }) => unknown) =>
      Promise.resolve({ data: dados, error: null }).then(ok),
  }
  return passo
}

vi.mock('../../../shared/services/supabaseClient', () => ({
  supabase: { from: (t: string) => consulta(t) },
}))
vi.mock('../../../shared/services/api', () => ({ apiFetch }))

const { copiarTexto } = vi.hoisted(() => ({ copiarTexto: vi.fn(() => Promise.resolve(true)) }))
vi.mock('../../../shared/lib/areaDeTransferencia', () => ({ copiarTexto }))

const { papel } = vi.hoisted(() => ({ papel: { atual: 'rh' } }))
vi.mock('../../auth/useAuth', () => ({ useAuth: () => ({ role: papel.atual }) }))

/** O modal da entrevista buscaria sozinho; aqui só interessa que ele abra. */
vi.mock('../EntrevistaDeSaida', () => ({
  EntrevistaDeSaida: ({ conviteId }: { conviteId: string }) => (
    <div data-testid="entrevista">{conviteId}</div>
  ),
}))

import { ModalLinkDeSaida } from '../ModalLinkDeSaida'

async function abrir(comoRh = true, comAcessos = true) {
  papel.atual = comoRh ? 'rh' : 'cfo'
  estado.acessos = comAcessos
  apiFetch.mockReset()
  apiFetch.mockResolvedValue({})
  copiarTexto.mockClear()
  render(<ModalLinkDeSaida pesquisaId="p-desligamento" avisar={() => {}} aoFechar={() => {}} />)
  await screen.findByText('Ana Lima')
}

/** O <li> daquela pessoa. */
function linha(nome: string): HTMLElement {
  const item = screen.getByText(nome).closest('li')
  if (item == null) throw new Error(`não achei a linha de ${nome}`)
  return item as HTMLElement
}

/**
 * Buscar DENTRO da pessoa, nunca na tela inteira.
 *
 * Mesmo com um cartão aberto por vez, a linha de CADA pessoa tem "Cancelar
 * acesso" e o selo. `screen.getByRole('button', { name: 'Cancelar acesso' })`
 * acharia quatro — e o teste passaria apontando para a pessoa errada.
 */
function dentro(nome: string) {
  return within(linha(nome))
}

/**
 * O botão invisível que cobre a faixa. Não é a faixa inteira: desde que o
 * "Cancelar acesso" passou a morar na linha, ela é uma div com este botão por
 * cima — `closest('button')` a partir do nome devolveria `null`.
 */
function cartao(nome: string): HTMLButtonElement {
  const alvo = linha(nome).querySelector('.mls-abrir')
  if (alvo == null) throw new Error(`não achei o gatilho de ${nome}`)
  return alvo as HTMLButtonElement
}

/**
 * O bloco aberto daquela pessoa, ou `null` — ele SÓ EXISTE quando aberto.
 *
 * Já ficou sempre montado e escondido por CSS, para a animação de fechamento
 * ter o que animar. Sem animação, quem esconde é o React: não renderiza. Daí
 * este ajudante devolver `null` em vez de um elemento com `data-aberto=false`.
 */
function aberto(nome: string): HTMLElement | null {
  return linha(nome).querySelector('.mls-acesso')
}

/** Os três botões daquela pessoa, na ordem em que a tela os põe. */
function tres(nome: string): HTMLButtonElement[] {
  return ['Link', 'E-mail', 'Senha'].map(
    (r) => dentro(nome).getByRole('button', { name: r }) as HTMLButtonElement,
  )
}

/** Os nomes na ordem em que estão na tela. */
function nomesNaTela(): string[] {
  return [...document.querySelectorAll('.mls-nome')].map((n) => n.textContent ?? '')
}

describe('a lista', () => {
  it('traz somente quem já foi desligado, e sem a conta protegida', async () => {
    await abrir()
    expect(screen.getByText('Ana Lima')).toBeInTheDocument()
    expect(screen.getByText('Dora Éboli')).toBeInTheDocument()
    expect(screen.getByText('Elias Prado')).toBeInTheDocument()
    expect(screen.queryByText('Bruno Costa')).toBeNull()
    expect(screen.queryByText('Conta Protegida')).toBeNull()
  })

  it('não oferece gerar nada — o acesso nasce no desligamento', async () => {
    await abrir()
    // A palavra não aparece em botão nenhum, em lugar nenhum da tela: esta tela
    // não cria acesso.
    expect(screen.queryByRole('button', { name: /gerar/i })).toBeNull()
  })

  it('mostra cargo, setor e a data da saída', async () => {
    // A data de saída fica à vista porque é por ELA que a lista ordena: pílula
    // de ordenação sobre um campo invisível deixa o RH sem saber o que mudou.
    await abrir()
    expect(dentro('Ana Lima').getByText('Analista · RH · saiu 20/10/2026')).toBeInTheDocument()
  })

  it('marca na linha quem já recebeu o acesso por e-mail', async () => {
    await abrir()
    expect(dentro('Ana Lima').getByText('Enviado 20/10/2026')).toBeInTheDocument()
  })

  it('a busca filtra por nome, cargo ou setor, ignorando acento', async () => {
    await abrir()
    const campo = screen.getByRole('searchbox', { name: 'Buscar colaborador desligado' })

    fireEvent.change(campo, { target: { value: 'eboli' } })
    expect(screen.getByText('Dora Éboli')).toBeInTheDocument()
    expect(screen.queryByText('Ana Lima')).toBeNull()
    expect(document.querySelector('.mls-conta')?.textContent).toBe('1 de 4')

    fireEvent.change(campo, { target: { value: 'comercial' } })
    expect(screen.getByText('Dora Éboli')).toBeInTheDocument()
    expect(screen.getByText('Flávio Reis')).toBeInTheDocument()

    fireEvent.change(campo, { target: { value: 'zzzz' } })
    expect(screen.getByText('Nenhum desligado com esse nome.')).toBeInTheDocument()
  })
})

describe('a pílula de ordem', () => {
  it('começa na saída mais recente', async () => {
    await abrir()
    expect(nomesNaTela()).toEqual(['Ana Lima', 'Flávio Reis', 'Dora Éboli', 'Elias Prado'])
    expect(screen.getByRole('button', { name: /mais recentes primeiro/i })).toBeInTheDocument()
  })

  it('inverte a ordem no clique, e o rótulo acompanha', async () => {
    await abrir()
    fireEvent.click(screen.getByRole('button', { name: /mais recentes primeiro/i }))

    expect(nomesNaTela()).toEqual(['Elias Prado', 'Dora Éboli', 'Flávio Reis', 'Ana Lima'])
    expect(screen.getByText('Mais antigos')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /mais antigas primeiro/i }))
    expect(nomesNaTela()[0]).toBe('Ana Lima')
    expect(screen.getByText('Mais recentes')).toBeInTheDocument()
  })

  it('tem seta, que é o que a faz ser lida como filtro', async () => {
    // Sem o ícone, "Mais recentes" parece rótulo do que está na tela, não um
    // controle que se clica.
    await abrir()
    const pilula = screen.getByRole('button', { name: /mais recentes primeiro/i })
    expect(pilula.querySelector('svg')).not.toBeNull()
  })

  it('ordena pela data de SAÍDA, não pelo convite', async () => {
    /*
     * Elias não tem convite nenhum (saiu antes da 0123). Ordenar pelo
     * `created_at` do convite jogaria todos os "sem convite" para uma ponta,
     * como se tivessem saído no mesmo dia; a data de saída existe para todos.
     */
    await abrir()
    const nomes = nomesNaTela()
    expect(nomes.indexOf('Elias Prado')).toBe(nomes.length - 1)
  })
})

describe('o cartão que abre', () => {
  it('nasce fechado, abre no clique e fecha no seguinte', async () => {
    await abrir()
    expect(aberto('Ana Lima')).toBeNull()
    expect(cartao('Ana Lima')).toHaveAttribute('aria-expanded', 'false')

    fireEvent.click(cartao('Ana Lima'))
    expect(aberto('Ana Lima')).not.toBeNull()
    expect(cartao('Ana Lima')).toHaveAttribute('aria-expanded', 'true')

    fireEvent.click(cartao('Ana Lima'))
    expect(aberto('Ana Lima')).toBeNull()
  })

  it('o que está fechado não existe no DOM — nem a senha, nem no caminho do Tab', async () => {
    /*
     * Isto foi a troca de uma coisa por outra melhor. O bloco ficava sempre
     * montado e escondido por CSS, porque animar o FECHAMENTO exige o conteúdo
     * de pé durante a transição — e, por ficar montado, exigia `inert` e
     * `visibility: hidden` para sair do caminho do teclado. Retirada a
     * animação, o React simplesmente não renderiza: não há o que tabular, e a
     * senha de quem ninguém abriu não espera no DOM por um inspetor aberto numa
     * tela compartilhada.
     */
    await abrir()
    expect(linha('Ana Lima').querySelector('.mls-sanfona')).toBeNull()
    // Fechado, nem desabilitado: não existe. É a diferença entre "não pode
    // copiar" e "não está na tela".
    expect(dentro('Ana Lima').queryByRole('button', { name: 'Senha' })).toBeNull()
    expect(document.body.textContent).not.toContain(SENHA)

    fireEvent.click(cartao('Ana Lima'))
    expect(dentro('Ana Lima').getByRole('button', { name: 'Senha' })).toBeInTheDocument()
  })

  it('abre um por vez: a credencial de duas pessoas não fica junta na tela', async () => {
    await abrir()
    fireEvent.click(cartao('Ana Lima'))
    fireEvent.click(cartao('Dora Éboli'))
    expect(aberto('Ana Lima')).toBeNull()
    expect(aberto('Dora Éboli')).not.toBeNull()
    expect(document.querySelectorAll('.mls-acesso').length).toBe(1)
  })
})

describe('os três botões de copiar', () => {
  it('aparecem habilitados para quem ainda não respondeu a entrevista', async () => {
    await abrir()
    fireEvent.click(cartao('Ana Lima'))
    for (const botao of tres('Ana Lima')) {
      expect(botao).toBeInTheDocument()
      expect(botao).toBeEnabled()
    }
  })

  it('aparecem SEMPRE que o cartão abre, mesmo sem nada para copiar', async () => {
    /*
     * A regra que inverteu o desenho desta tela. Eles sumiam quando não havia
     * valor, e o banco real tinha 61 desligados e nenhum acesso guardado: o RH
     * abria cartão atrás de cartão e não encontrava botão nenhum, sem saber se
     * a tela estava quebrada ou se a pessoa é que não tinha acesso. Presentes e
     * apagados, a resposta está na própria tela.
     */
    await abrir()
    for (const nome of ['Ana Lima', 'Flávio Reis', 'Dora Éboli', 'Elias Prado']) {
      fireEvent.click(cartao(nome))
      expect(tres(nome)).toHaveLength(3)
    }
  })

  it('ficam desabilitados depois de o formulário ser preenchido', async () => {
    /*
     * Flávio respondeu e o RH ainda não encerrou: o acesso existe e está vivo,
     * mas não há mais o que reenviar — mandar a senha de novo agora não serve a
     * ninguém. Os botões continuam à vista para o cartão ser o mesmo em todas as
     * pessoas; o que fecha a porta é o `disabled`, e a frase diz por quê.
     */
    await abrir()
    fireEvent.click(cartao('Flávio Reis'))

    for (const botao of tres('Flávio Reis')) expect(botao).toBeDisabled()
    expect(
      dentro('Flávio Reis').getByText(/já foi respondida em 06\/10\/2026/i),
    ).toBeInTheDocument()
  })

  it('a senha de quem não pode copiar não entra no DOM nem apagada', async () => {
    /*
     * O botão desabilitado não carrega valor nenhum — nem em `title`, nem em
     * atributo escondido. Senão o `disabled` seria só maquiagem: a credencial
     * estaria na tela de quem compartilha o monitor, a um inspetor de distância.
     */
    await abrir()
    fireEvent.click(cartao('Flávio Reis'))
    expect(linha('Flávio Reis').innerHTML).not.toContain('Outra#Senha99')
    expect(linha('Flávio Reis').innerHTML).not.toContain('tok3n-do-flavio')
  })

  it('botão desabilitado não copia — nem string vazia', async () => {
    // O pior resultado possível desta tela: o aviso dizer "senha copiada" e a
    // área de transferência ficar com nada.
    await abrir()
    fireEvent.click(cartao('Elias Prado'))
    for (const botao of tres('Elias Prado')) fireEvent.click(botao)
    expect(copiarTexto).not.toHaveBeenCalled()
  })

  it('cada um copia o seu pedaço', async () => {
    await abrir()
    fireEvent.click(cartao('Ana Lima'))
    const ana = dentro('Ana Lima')

    fireEvent.click(ana.getByRole('button', { name: 'Link' }))
    await waitFor(() =>
      expect(copiarTexto).toHaveBeenCalledWith(
        expect.stringContaining(`/saida/${TOKEN}/ana-lima`),
      ),
    )

    fireEvent.click(ana.getByRole('button', { name: 'E-mail' }))
    await waitFor(() => expect(copiarTexto).toHaveBeenCalledWith(LOGIN))

    fireEvent.click(ana.getByRole('button', { name: 'Senha' }))
    await waitFor(() => expect(copiarTexto).toHaveBeenCalledWith(SENHA))
  })

  it('e não dispara requisição nenhuma — isto é só leitura', async () => {
    await abrir()
    fireEvent.click(cartao('Ana Lima'))
    fireEvent.click(dentro('Ana Lima').getByRole('button', { name: 'Senha' }))
    await waitFor(() => expect(copiarTexto).toHaveBeenCalled())
    expect(apiFetch).not.toHaveBeenCalled()
  })

  it('diz para qual caixa o acesso tinha ido', async () => {
    await abrir()
    fireEvent.click(cartao('Ana Lima'))
    expect(dentro('Ana Lima').getByText(/ana\.pessoal@gmail\.com/)).toBeInTheDocument()
  })
})

describe('quem não tem os três valores', () => {
  it('acesso já encerrado explica, e deixa os três apagados', async () => {
    await abrir()
    fireEvent.click(cartao('Dora Éboli'))

    expect(
      dentro('Dora Éboli').getByText(/o acesso foi encerrado e a senha deixou de valer/i),
    ).toBeInTheDocument()
    for (const botao of tres('Dora Éboli')) expect(botao).toBeDisabled()
  })

  it('quem saiu antes do envio automático recebe a frase certa', async () => {
    await abrir()
    fireEvent.click(cartao('Elias Prado'))
    expect(
      dentro('Elias Prado').getByText(/desligada antes de o envio automático existir/i),
    ).toBeInTheDocument()
    for (const botao of tres('Elias Prado')) expect(botao).toBeDisabled()
  })

  it('o C-Level vê a lista mas não as credenciais, e a tela diz isso', async () => {
    /*
     * A policy da 0125 é `current_papel() = 'rh'` e devolve VAZIO para o CFO —
     * não erro. Sem esta frase, a tela diria a ele "nenhum acesso registrado",
     * que é informação falsa.
     */
    await abrir(false, false)
    fireEvent.click(cartao('Ana Lima'))
    expect(dentro('Ana Lima').getByText(/visíveis apenas para o RH/i)).toBeInTheDocument()
    for (const botao of tres('Ana Lima')) expect(botao).toBeDisabled()
  })
})

describe('o "Cancelar acesso", agora na linha', () => {
  it('fica à vista no cartão, sem precisar abri-lo', async () => {
    /*
     * Cancelar não pode exigir abrir um bloco que mostra uma SENHA na tela para
     * só então fechar a porta. Daí ele morar na linha, ao lado do selo.
     */
    await abrir()
    expect(aberto('Ana Lima')).toBeNull()
    const botao = dentro('Ana Lima').getByRole('button', { name: 'Cancelar acesso' })
    expect(botao).toBeInTheDocument()
    // Na linha, e não no bloco que abre.
    expect(linha('Ana Lima').querySelector('.mls-card')?.contains(botao)).toBe(true)
  })

  it('aparece também para quem já respondeu, porque o acesso segue vivo', async () => {
    await abrir()
    expect(dentro('Flávio Reis').getByRole('button', { name: 'Cancelar acesso' })).toBeInTheDocument()
  })

  it('não aparece para acesso já encerrado nem para quem nunca teve', async () => {
    await abrir()
    expect(dentro('Dora Éboli').queryByRole('button', { name: 'Cancelar acesso' })).toBeNull()
    expect(dentro('Elias Prado').queryByRole('button', { name: 'Cancelar acesso' })).toBeNull()
  })

  it('avisa que os três saem da tela, e só então chama a rota', async () => {
    const confirmar = vi.spyOn(window, 'confirm').mockReturnValue(true)
    await abrir()
    fireEvent.click(dentro('Ana Lima').getByRole('button', { name: 'Cancelar acesso' }))

    const perguntado = confirmar.mock.calls[0]?.[0] ?? ''
    expect(perguntado).toContain('Ana Lima')
    expect(perguntado).toMatch(/bloquead/i)
    // O RH precisa saber, antes de clicar, que isto apaga a única cópia.
    expect(perguntado).toMatch(/para sempre|desta tela/i)

    await waitFor(() =>
      expect(apiFetch).toHaveBeenCalledWith('/api/pesquisas/convites-saida/c-ana', {
        method: 'DELETE',
      }),
    )
    confirmar.mockRestore()
  })

  it('cancelar não abre o cartão da pessoa', async () => {
    // O bug que a sobreposição consertou: com botão dentro de botão, o clique ia
    // todo para o de fora e cancelar ABRIA o bloco em vez de cancelar.
    const confirmar = vi.spyOn(window, 'confirm').mockReturnValue(false)
    await abrir()
    fireEvent.click(dentro('Ana Lima').getByRole('button', { name: 'Cancelar acesso' }))
    expect(aberto('Ana Lima')).toBeNull()
    confirmar.mockRestore()
  })

  it('recusar a confirmação não chama rota nenhuma', async () => {
    const confirmar = vi.spyOn(window, 'confirm').mockReturnValue(false)
    await abrir()
    fireEvent.click(dentro('Ana Lima').getByRole('button', { name: 'Cancelar acesso' }))
    expect(apiFetch).not.toHaveBeenCalled()
    confirmar.mockRestore()
  })

  it('o C-Level não pode cancelar acesso de ninguém', async () => {
    await abrir(false, false)
    expect(dentro('Ana Lima').queryByRole('button', { name: 'Cancelar acesso' })).toBeNull()
  })
})

describe('a entrevista respondida', () => {
  it('"Ver entrevista" continua existindo, para quem respondeu', async () => {
    // Era a única forma de ler a entrevista de uma pessoa com as anotações do
    // RH — o People Analytics só mostra o agregado. Apagar o painel sem trazer
    // isto para cá teria perdido a leitura individual.
    await abrir()
    fireEvent.click(cartao('Dora Éboli'))
    fireEvent.click(dentro('Dora Éboli').getByRole('button', { name: 'Ver entrevista' }))
    expect(screen.getByTestId('entrevista').textContent).toBe('c-dora')
  })

  it('não oferece "Ver entrevista" para quem não respondeu', async () => {
    await abrir()
    fireEvent.click(cartao('Ana Lima'))
    // Escopado: a Dora respondeu, e o botão DELA está montado na mesma tela.
    expect(dentro('Ana Lima').queryByRole('button', { name: 'Ver entrevista' })).toBeNull()
  })
})
