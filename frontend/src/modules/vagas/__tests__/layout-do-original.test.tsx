import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render as renderRaw, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

/**
 * O LAYOUT DA TELA DE VAGAS, CONFERIDO CONTRA O PORTAL ANTIGO.
 *
 * A primeira versão desta tela usou os componentes genéricos do portal e saiu
 * PARECIDA em vez de igual — sem contagem nas abas, sem a faixa do banco de
 * talentos, com texto solto onde o original tem pílula colorida.
 *
 * Estes testes fixam a estrutura contra a referência em
 * `<scratchpad>/legado/01-view-vagas.html`, que é o recorte literal do
 * original. Cada asserção aqui corresponde a algo que se vê na tela de lá.
 */

const { visao, apiFetch, dados } = vi.hoisted(() => ({
  visao: { atual: 'rh' as string },
  apiFetch: vi.fn(),
  dados: {
    vagas: [] as unknown[],
    candidaturas: [] as unknown[],
    jds: [] as unknown[],
    talentos: [] as unknown[],
    entregues: [] as unknown[],
  },
}))

function vaga(over: Record<string, unknown> = {}) {
  return {
    id: 'v1',
    cargo: 'Consultor especialista em Marketing',
    setor: 'Marketing',
    descricao: null,
    requisitos: null,
    responsabilidades: null,
    tipo_contrato: null,
    modelo_trabalho: null,
    faixa_salarial: null,
    lider_responsavel: 'Marcia',
    sla_dias: 30,
    etapa: 'entrevistas',
    status: 'aberta',
    visibilidade: 'visivel',
    abertura: '2026-06-22',
    preenchimento: null,
    criado_por: null,
    created_at: '2026-06-22T00:00:00.000Z',
    tipo: 'interna',
    cliente: null,
    valor_abertura: null,
    valor_fechamento: null,
    prioridade: false,
    ...over,
  }
}

function consulta(tabela: string) {
  // `semVaga` guarda se a consulta pediu `.is('vaga_id', null)` — é assim que
  // a tela pede o banco de talentos, e o teste precisa distinguir isso de uma
  // consulta por vaga.
  let semVaga = false
  const passo: Record<string, unknown> = {
    select: () => passo,
    eq: () => passo,
    is: () => {
      semVaga = true
      return passo
    },
    in: () => passo,
    order: () => passo,
    then: (ok: (r: { data: unknown[]; error: null }) => unknown) =>
      Promise.resolve({
        data:
          tabela === 'vagas'
            ? dados.vagas
            : tabela === 'candidaturas'
              ? semVaga
                ? dados.talentos
                : dados.candidaturas
              : tabela === 'job_descriptions'
                ? dados.jds
                : tabela === 'candidatos_entregues'
                  ? dados.entregues
                  : [],
        error: null,
      }).then(ok),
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
    session: { user: { id: 'u-rh' } },
  }),
}))

const { default: VagasPage } = await import('../pages/VagasPage')

/**
 * A página navega para a Requisição pelo segmento, então precisa de Router.
 * Envolver aqui, e não trocar o `useNavigate` por um `<a href>`, mantém a
 * navegação em SPA — um href recarregaria o portal inteiro a cada clique.
 */
const render = (ui: React.ReactElement) => renderRaw(<MemoryRouter>{ui}</MemoryRouter>)

describe('as abas, como no original', () => {
  beforeEach(() => {
    visao.atual = 'rh'
    apiFetch.mockReset()
    dados.candidaturas = []
    dados.vagas = [vaga(), vaga({ id: 'v2' }), vaga({ id: 'v3', status: 'fechada' })]
  })

  it('mostra a contagem ao lado do nome da aba', async () => {
    // "Abertas 8 · Fechadas 3" — sem o número, a aba não informa nada de
    // relance, que é justamente para o que ela serve no original.
    render(<VagasPage />)
    const abertas = await screen.findByRole('button', { name: /^Abertas/ })
    await waitFor(() => expect(abertas).toHaveTextContent('2'))
    expect(screen.getByRole('button', { name: /^Fechadas/ })).toHaveTextContent('1')
  })

  it('oferece ao RH a aba Financeiro BRL Talentos', async () => {
    render(<VagasPage />)
    expect(
      await screen.findByRole('button', { name: 'Financeiro BRL Talentos' }),
    ).toBeInTheDocument()
  })

  it('esconde a aba Financeiro do líder', async () => {
    // A carteira é do RH. O banco já recusa a vaga externa para o líder (0061);
    // a aba some para ele não abrir uma tela sempre vazia.
    visao.atual = 'lider'
    render(<VagasPage />)
    await screen.findByRole('button', { name: /^Abertas/ })
    expect(screen.queryByRole('button', { name: 'Financeiro BRL Talentos' })).not.toBeInTheDocument()
  })
})

describe('a faixa do banco de talentos', () => {
  beforeEach(() => {
    visao.atual = 'rh'
    dados.vagas = [vaga()]
    dados.candidaturas = []
  })

  it('explica o link de candidatura e oferece o banco de talentos', async () => {
    render(<VagasPage />)
    expect(await screen.findByText(/Cada vaga tem um link de candidatura/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Link do banco de talentos/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cadastrar currículo' })).toBeInTheDocument()
  })

  it('dá ao RH os três recortes de relatório', async () => {
    render(<VagasPage />)
    expect(await screen.findByRole('button', { name: 'Todas' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Só internas' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Só externas' })).toBeInTheDocument()
  })

  it('não oferece relatório ao líder', async () => {
    visao.atual = 'lider'
    render(<VagasPage />)
    await screen.findByText(/Cada vaga tem um link de candidatura/)
    expect(screen.queryByRole('button', { name: 'Só externas' })).not.toBeInTheDocument()
  })

  it('escreve o relatório na janela que abre, e não numa aba em branco', async () => {
    // O window.open simulado se comporta como o navegador real: pedir
    // 'noopener' faz ele devolver null — foi o que deixou o RH com uma aba
    // em branco, porque o document.write do relatório nunca rodava.
    const escrever = vi.fn()
    const abrir = vi.spyOn(window, 'open').mockImplementation((_url, _alvo, features) =>
      features?.includes('noopener')
        ? null
        : ({
            document: { write: escrever, close: vi.fn() },
            focus: vi.fn(),
            print: vi.fn(),
          } as unknown as Window),
    )
    render(<VagasPage />)
    fireEvent.click(await screen.findByRole('button', { name: 'Todas' }))
    expect(escrever).toHaveBeenCalledWith(expect.stringContaining('Relatório de todas as vagas abertas'))
    abrir.mockRestore()
  })

  it('abre o diálogo de impressão — é por ele que se salva o PDF', async () => {
    // Mesmo arranjo do relatório de metas: sem o print(), quem quer o PDF
    // fica olhando uma página sem saída de download.
    const imprimir = vi.fn()
    const abrir = vi.spyOn(window, 'open').mockReturnValue({
      document: { write: vi.fn(), close: vi.fn() },
      focus: vi.fn(),
      print: imprimir,
    } as unknown as Window)
    render(<VagasPage />)
    fireEvent.click(await screen.findByRole('button', { name: 'Só externas' }))
    expect(imprimir).toHaveBeenCalled()
    abrir.mockRestore()
  })

  it('some na aba de fechadas — lá não há link a divulgar', async () => {
    render(<VagasPage />)
    fireEvent.click(await screen.findByRole('button', { name: /^Fechadas/ }))
    expect(screen.queryByText(/Cada vaga tem um link de candidatura/)).not.toBeInTheDocument()
  })
})

describe('a linha da vaga, célula a célula', () => {
  beforeEach(() => {
    visao.atual = 'rh'
    dados.candidaturas = [{ vaga_id: 'v1' }, { vaga_id: 'v1' }]
    dados.vagas = [vaga()]
  })

  it('mostra o tipo como pílula, e não como texto solto', async () => {
    render(<VagasPage />)
    const pilula = await screen.findByText('Interna')
    expect(pilula.className).toContain('vt-badge')
    expect(pilula.className).toContain('vt-int')
  })

  it('pinta a vaga externa com a cor âmbar do original', async () => {
    dados.vagas = [vaga({ tipo: 'externa', cliente: 'Cliente A' })]
    render(<VagasPage />)
    const pilula = await screen.findByText('Externa')
    expect(pilula.className).toContain('vt-ext')
    // O cliente vai numa sub-linha própria, como o `.v-cli` de lá.
    expect(screen.getByText('Cliente A').className).toContain('v-cli')
  })

  it('usa o nome por extenso da etapa, e não a abreviação', async () => {
    // Era "Triagem" e "Testes"; no original é "Triagem de currículos" e
    // "Testes e fit cultural" — a abreviação perde o que distingue a etapa.
    dados.vagas = [vaga({ etapa: 'triagem' })]
    visao.atual = 'lider'
    render(<VagasPage />)
    expect(await screen.findByText('Triagem de currículos')).toBeInTheDocument()
  })

  it('mostra o SLA calculado como pílula, e não o prazo cru', async () => {
    // A vaga abriu em 22/06 com SLA 30 — está atrasada. O original mostra
    // "Atrasada Nd" em vermelho; "30 dias" não dizia nada.
    render(<VagasPage />)
    const sla = await screen.findByText(/Atrasada \d+d/)
    expect(sla.className).toContain('sla-bad')
  })

  it('escreve os selos com o texto do original', async () => {
    dados.vagas = [vaga({ prioridade: true, visibilidade: 'sigilosa' })]
    render(<VagasPage />)
    expect(await screen.findByText('★ PRIORIDADE MÁXIMA')).toBeInTheDocument()
    expect(screen.getByText('🔒 SIGILOSA')).toBeInTheDocument()
  })

  it('chama o líder ausente de "A definir", e não de travessão', async () => {
    // A vaga existe e falta designar alguém: é pendência, não ausência de dado.
    dados.vagas = [vaga({ lider_responsavel: null })]
    render(<VagasPage />)
    expect(await screen.findByText('A definir')).toBeInTheDocument()
  })

  it('mostra a contagem de currículos no botão', async () => {
    render(<VagasPage />)
    expect(await screen.findByRole('button', { name: 'Currículos (2)' })).toBeInTheDocument()
  })

  it('põe as prioritárias no topo da lista', async () => {
    dados.vagas = [
      vaga({ id: 'v1', cargo: 'Comum' }),
      vaga({ id: 'v2', cargo: 'Urgente', prioridade: true }),
    ]
    render(<VagasPage />)
    await screen.findByText('Urgente')
    const linhas = screen.getAllByRole('row')
    // linhas[0] é o cabeçalho.
    expect(within(linhas[1]).getByText('Urgente')).toBeInTheDocument()
  })

  it('chama a última coluna de "Candidatura" para quem não gere', async () => {
    visao.atual = 'lider'
    render(<VagasPage />)
    expect(await screen.findByRole('columnheader', { name: 'Candidatura' })).toBeInTheDocument()
  })
})

/* ─────────────── As duas abas que faltavam do original ──────────────────── */

const JD = {
  id: 'j1',
  dept: 'COMERCIAL',
  cargo: 'SDR — Representante de Desenvolvimento de Vendas',
  missao: 'O SDR gera oportunidades qualificadas para o time de vendas.',
  perfil_comp: null,
  perfil_tec: null,
  metas: [],
  escolaridade: [{ item: 'Superior', desc: 'Administração ou áreas afins' }],
  conhecimentos: ['Prospecção ativa'],
  dia_a_dia: ['Qualificar leads'],
  ordem: 1,
  criado_por: null,
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: '2026-01-01T00:00:00.000Z',
}

function entregue(over: Record<string, unknown> = {}) {
  return {
    id: 'c1',
    nome: 'Joana Ribeiro',
    cargo: 'Designer Gráfico',
    data_entrega: '2026-08-10',
    status: 'pendente',
    motivo_reprovacao: null,
    registrado_por: 'u-rh',
    decidido_por: null,
    decidido_em: null,
    created_at: '2026-08-10T12:00:00.000Z',
    ...over,
  }
}

describe('a aba de anúncios', () => {
  beforeEach(() => {
    visao.atual = 'rh'
    dados.vagas = [vaga()]
    dados.candidaturas = []
    dados.jds = [JD]
    dados.entregues = []
  })

  it('monta o anúncio a partir do Job Description, sem cadastro à parte', async () => {
    render(<VagasPage />)
    fireEvent.click(await screen.findByRole('button', { name: 'Anúncios de vagas' }))
    // O cargo aparece na lista lateral e no título do anúncio.
    await waitFor(() => expect(screen.getAllByText(JD.cargo).length).toBeGreaterThan(1))
    expect(screen.getByText(/Qualificar leads/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Copiar anúncio/ })).toBeInTheDocument()
  })

  it('agrupa os cargos por departamento, como o catálogo', async () => {
    render(<VagasPage />)
    fireEvent.click(await screen.findByRole('button', { name: 'Anúncios de vagas' }))
    expect(await screen.findByText('COMERCIAL')).toBeInTheDocument()
  })

  it('não existe para o líder — a aba é restrita ao RH', async () => {
    visao.atual = 'lider'
    render(<VagasPage />)
    await screen.findByRole('button', { name: /^Abertas/ })
    expect(screen.queryByRole('button', { name: 'Anúncios de vagas' })).not.toBeInTheDocument()
  })
})

describe('a aba de candidatos entregues', () => {
  beforeEach(() => {
    visao.atual = 'rh'
    dados.vagas = [vaga()]
    dados.candidaturas = []
    dados.jds = []
    dados.entregues = [entregue()]
    apiFetch.mockReset()
    apiFetch.mockResolvedValue({ candidato: entregue() })
  })

  it('conta os entregues no nome da aba', async () => {
    render(<VagasPage />)
    const botao = await screen.findByRole('button', { name: /^Candidatos entregues/ })
    await waitFor(() => expect(botao).toHaveTextContent('1'))
  })

  it('mostra o status como pílula, e não como texto solto', async () => {
    render(<VagasPage />)
    fireEvent.click(await screen.findByRole('button', { name: /^Candidatos entregues/ }))
    const selo = await screen.findByText('Pendente')
    expect(selo.className).toContain('ce-badge')
  })

  it('mostra o motivo embaixo da reprovação', async () => {
    dados.entregues = [
      entregue({ status: 'reprovado', motivo_reprovacao: 'Sem experiência com B2B' }),
    ]
    render(<VagasPage />)
    fireEvent.click(await screen.findByRole('button', { name: /^Candidatos entregues/ }))
    expect(await screen.findByText(/Sem experiência com B2B/)).toBeInTheDocument()
  })

  it('não deixa reprovar sem motivo — o banco recusaria de todo jeito', async () => {
    render(<VagasPage />)
    fireEvent.click(await screen.findByRole('button', { name: /^Candidatos entregues/ }))
    fireEvent.click(await screen.findByRole('button', { name: /Reprovar/ }))
    fireEvent.click(await screen.findByRole('button', { name: 'Confirmar reprovação' }))
    expect(await screen.findByText(/Informe o motivo da reprovação/)).toBeInTheDocument()
    expect(apiFetch).not.toHaveBeenCalled()
  })

  it('manda a reprovação com o motivo escrito', async () => {
    render(<VagasPage />)
    fireEvent.click(await screen.findByRole('button', { name: /^Candidatos entregues/ }))
    fireEvent.click(await screen.findByRole('button', { name: /Reprovar/ }))
    fireEvent.change(await screen.findByLabelText(/Motivo da reprovação de Joana/), {
      target: { value: 'Sem experiência com B2B' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar reprovação' }))
    await waitFor(() => expect(apiFetch).toHaveBeenCalled())
    const [rota, opcoes] = apiFetch.mock.calls[0] as [string, { method: string; body: string }]
    expect(rota).toBe('/api/vagas/candidatos-entregues/c1')
    expect(opcoes.method).toBe('PATCH')
    expect(JSON.parse(opcoes.body)).toMatchObject({
      status: 'reprovado',
      motivo_reprovacao: 'Sem experiência com B2B',
    })
  })

  it('filtra pela busca, por nome ou por cargo', async () => {
    dados.entregues = [entregue(), entregue({ id: 'c2', nome: 'Outro Nome', cargo: 'Copywriter' })]
    render(<VagasPage />)
    fireEvent.click(await screen.findByRole('button', { name: /^Candidatos entregues/ }))
    await screen.findByText('Joana Ribeiro')
    fireEvent.change(screen.getByLabelText(/Buscar por candidato ou cargo/), {
      target: { value: 'copy' },
    })
    expect(screen.getByText('Outro Nome')).toBeInTheDocument()
    expect(screen.queryByText('Joana Ribeiro')).not.toBeInTheDocument()
  })

  it('avisa quando não há ninguém entregue', async () => {
    dados.entregues = []
    render(<VagasPage />)
    fireEvent.click(await screen.findByRole('button', { name: /^Candidatos entregues/ }))
    expect(await screen.findByText(/Nenhum candidato entregue ainda/)).toBeInTheDocument()
  })
})

/* ───────────────────────── O banco de talentos ──────────────────────────── */

function ficha(over: Record<string, unknown> = {}) {
  return {
    id: 'f1',
    vaga_id: null,
    nome: 'Talento Guardado',
    email: 't@exemplo.com',
    whatsapp: null,
    area: 'Marketing',
    cv_path: 'banco-de-talentos/cv.pdf',
    cv_nome: 'cv.pdf',
    created_at: '2026-08-01T12:00:00.000Z',
    ...over,
  }
}

describe('o banco de talentos', () => {
  beforeEach(() => {
    visao.atual = 'rh'
    dados.vagas = [vaga()]
    dados.candidaturas = []
    dados.talentos = []
    dados.jds = []
    dados.entregues = []
    apiFetch.mockReset()
    apiFetch.mockResolvedValue({ ok: true })
  })

  it('copia o link público apontando para o mesmo lugar de onde foi copiado', async () => {
    // O link tem de valer para quem o recebe: em produção o domínio do portal,
    // em desenvolvimento o localhost de quem testa. Daí sair do `origin`.
    const escrever = vi.fn().mockResolvedValue(undefined)
    Object.assign(navigator, { clipboard: { writeText: escrever } })
    render(<VagasPage />)
    fireEvent.click(await screen.findByRole('button', { name: /Link do banco de talentos/ }))
    await waitFor(() => expect(escrever).toHaveBeenCalledWith(`${window.location.origin}/banco-talentos`))
  })

  it('abre a página pública para cadastrar currículo', async () => {
    const abrir = vi.spyOn(window, 'open').mockReturnValue(null)
    render(<VagasPage />)
    fireEvent.click(await screen.findByRole('button', { name: 'Cadastrar currículo' }))
    expect(abrir).toHaveBeenCalledWith('/banco-talentos', '_blank', 'noopener,noreferrer')
    abrir.mockRestore()
  })

  it('conta no botão só as fichas SEM vaga', async () => {
    // O mesmo `select('vaga_id')` traz as duas coisas; sem separar, a
    // candidatura de uma vaga inflaria o banco de talentos.
    dados.candidaturas = [{ vaga_id: 'v1' }, { vaga_id: null }, { vaga_id: null }]
    render(<VagasPage />)
    expect(await screen.findByRole('button', { name: 'Ver banco de talentos (2)' })).toBeInTheDocument()
  })

  it('não deixa a ficha sem vaga contar como currículo de uma vaga', async () => {
    dados.candidaturas = [{ vaga_id: 'v1' }, { vaga_id: null }]
    render(<VagasPage />)
    expect(await screen.findByRole('button', { name: 'Currículos (1)' })).toBeInTheDocument()
  })

  it('abre o banco no mesmo modal das candidaturas, com título próprio', async () => {
    dados.talentos = [ficha()]
    render(<VagasPage />)
    fireEvent.click(await screen.findByRole('button', { name: /Ver banco de talentos/ }))
    expect(await screen.findByText('Banco de talentos')).toBeInTheDocument()
    expect(await screen.findByText('Talento Guardado')).toBeInTheDocument()
  })

  it('avisa quando o banco está vazio, com a frase do banco e não a da vaga', async () => {
    render(<VagasPage />)
    fireEvent.click(await screen.findByRole('button', { name: /Ver banco de talentos/ }))
    expect(await screen.findByText(/Nenhum currículo no banco de talentos ainda/)).toBeInTheDocument()
  })

  it('não oferece "→ Talentos" dentro do próprio banco — já está lá', async () => {
    dados.talentos = [ficha()]
    render(<VagasPage />)
    fireEvent.click(await screen.findByRole('button', { name: /Ver banco de talentos/ }))
    await screen.findByText('Talento Guardado')
    expect(screen.queryByRole('button', { name: /→ Talentos/ })).not.toBeInTheDocument()
  })

  it('move o candidato de uma vaga para o banco com um POST só', async () => {
    dados.candidaturas = [ficha({ id: 'c9', vaga_id: 'v1', nome: 'Quase Contratado' })]
    render(<VagasPage />)
    fireEvent.click(await screen.findByRole('button', { name: /^Currículos/ }))
    fireEvent.click(await screen.findByRole('button', { name: /→ Talentos/ }))
    await waitFor(() => expect(apiFetch).toHaveBeenCalled())
    const [rota, opcoes] = apiFetch.mock.calls[0] as [string, { method: string }]
    expect(rota).toBe('/api/vagas/candidaturas/c9/para-talentos')
    expect(opcoes.method).toBe('POST')
  })

  it('esconde o banco de talentos do líder — é dado de terceiro', async () => {
    visao.atual = 'lider'
    render(<VagasPage />)
    await screen.findByRole('button', { name: /^Abertas/ })
    expect(screen.queryByRole('button', { name: /Ver banco de talentos/ })).not.toBeInTheDocument()
  })
})
