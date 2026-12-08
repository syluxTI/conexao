import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'

/**
 * A ENTREVISTA DE DESLIGAMENTO RESPONDIDA — as duas metades, e a parede entre
 * elas.
 *
 * ⚠️ A REGRA QUE ESTE ARQUIVO EXISTE PARA GUARDAR: num modal está o que a
 * PESSOA escreveu; no outro, o que o RH concluiu sobre ela — motivo
 * classificado, risco trabalhista, recomendação de recontratação. Esse
 * documento vira anexo de processo, e confundir uma metade com a outra é o erro
 * caro. Daí o bloco interno ter contêiner próprio, o aviso de que o colaborador
 * nunca o viu, e o C-Level conseguir LER sem conseguir ANOTAR.
 *
 * O formulário do RH ficava no FIM da mesma rolagem; agora abre pelo botão
 * "Resposta do RH", ao lado do "Fechar", em modal próprio — e fechar aquele não
 * fecha a entrevista, porque ir e voltar entre as duas metades é o movimento
 * mais comum desta tela.
 *
 * O resto são regras de leitura que nasceram com o desenho (0126): a resposta
 * em branco não pode parecer resposta, e o comentário livre não pode ser lido
 * como a opção marcada.
 */

const ENTREVISTA = {
  identificacao: {
    nome: 'Ana Lima',
    cargo: 'Analista',
    setor: 'RH',
    gestor: 'Ravell Nava',
    admissao: '2024-02-01',
    desligamento: '2026-10-20',
    entrevista: '2026-10-21',
  },
  respostas: [
    {
      pergunta: 'O que mais pesou na sua decisão de sair?',
      resposta: 'Carreira',
      comentario: 'Faltou clareza sobre os próximos passos.',
    },
    { pergunta: 'Você recomendaria a empresa?', resposta: 'Sim', comentario: null },
    { pergunta: 'Algo que gostaria de registrar?', resposta: null, comentario: null },
  ],
  anotacoes: null as Record<string, unknown> | null,
}

const { apiFetch } = vi.hoisted(() => ({ apiFetch: vi.fn() }))
vi.mock('../../../shared/services/api', () => ({ apiFetch }))

import { EntrevistaDeSaida } from '../EntrevistaDeSaida'

async function abrir(podeAnotar = true, anotacoes: Record<string, unknown> | null = null) {
  apiFetch.mockReset()
  apiFetch.mockImplementation((rota: string) => {
    if (rota.endsWith('/entrevista')) return Promise.resolve({ ...ENTREVISTA, anotacoes })
    return Promise.resolve({ anotacoes: { ...(anotacoes ?? {}), updated_at: '2026-10-22' } })
  })
  const avisar = vi.fn()
  render(
    <EntrevistaDeSaida
      conviteId="c-ana"
      podeAnotar={podeAnotar}
      aoFechar={() => {}}
      avisar={avisar}
    />,
  )
  await screen.findByText('O que mais pesou na sua decisão de sair?')
  return { avisar }
}

/** Abre a entrevista e, em cima dela, o modal da resposta do RH. */
async function abrirComOFormulario(
  podeAnotar = true,
  anotacoes: Record<string, unknown> | null = null,
) {
  const r = await abrir(podeAnotar, anotacoes)
  fireEvent.click(screen.getByRole('button', { name: /Resposta do RH/ }))
  return r
}

/**
 * A lista de respostas.
 *
 * Existe porque vários textos aparecem NAS DUAS metades: "Carreira" é a
 * resposta da pessoa e é também uma ficha de "Motivo classificado" no
 * formulário do RH. Buscar na tela inteira acha as duas — e um teste que acha
 * as duas não está medindo a parede entre elas.
 */
function respostas(): HTMLElement {
  const alvo = document.querySelector('.ent-respostas')
  if (alvo == null) throw new Error('a lista de respostas não foi renderizada')
  return alvo as HTMLElement
}

/** O modal "Resposta do RH" — o que o botão do topo abre. */
function modalDoRh(): HTMLElement {
  return screen.getByRole('dialog', { name: 'Resposta do RH' })
}

/**
 * O "Fechar" DAS AÇÕES do modal do RH.
 *
 * O `Modal` tem dois jeitos de fechar com esse nome acessível — o × do canto e
 * o botão das ações —, e `getByRole('button', { name: 'Fechar' })` acha os
 * dois. É o botão das ações que este arquivo exercita: ele é o caminho que o RH
 * usa, e é dele que depende a regra de a entrevista continuar aberta atrás.
 */
function fecharDoRh(): HTMLElement {
  const acoes = modalDoRh().querySelector('.modal-acoes')
  if (acoes == null) throw new Error('o modal do RH não tem ações no topo')
  return within(acoes as HTMLElement).getByRole('button', { name: 'Fechar' })
}

/** O bloco "Uso interno do RH", dentro daquele modal. */
function blocoInterno(): HTMLElement {
  const alvo = document.querySelector('.ent-bloco.interno')
  if (alvo == null) throw new Error('o bloco de uso interno não foi renderizado')
  return alvo as HTMLElement
}

/** As fichas de um grupo de opções, na ordem em que o documento as lista. */
function opcoesDe(rotulo: string): string[] {
  const grupo = within(blocoInterno()).getByRole('radiogroup', { name: rotulo })
  return within(grupo)
    .getAllByRole('radio')
    .map((f) => f.textContent ?? '')
}

describe('a identificação', () => {
  it('vem do cadastro, com as três datas formatadas', async () => {
    // Não é perguntada a quem sai — é lida do convite e do Cadastro.
    await abrir()
    const ident = document.querySelector('.ent-ident') as HTMLElement
    const texto = ident.textContent ?? ''
    expect(texto).toContain('Ana Lima')
    expect(texto).toContain('Ravell Nava')
    expect(texto).toContain('01/02/2024')
    expect(texto).toContain('20/10/2026')
    expect(texto).toContain('21/10/2026')
  })

  it('o campo sem valor vira travessão, não fica em branco', async () => {
    apiFetch.mockReset()
    apiFetch.mockResolvedValue({
      ...ENTREVISTA,
      identificacao: { ...ENTREVISTA.identificacao, gestor: null, admissao: null },
    })
    render(
      <EntrevistaDeSaida conviteId="c-ana" podeAnotar aoFechar={() => {}} avisar={() => {}} />,
    )
    await screen.findByText('Identificação')
    const ident = document.querySelector('.ent-ident') as HTMLElement
    expect(within(ident).getAllByText('—').length).toBeGreaterThanOrEqual(2)
  })
})

describe('as respostas', () => {
  it('são numeradas pelo próprio <ol>, sem número escrito à mão', async () => {
    /*
     * A ordem é a do formulário e o navegador já a conhece (contador CSS).
     * Escrever o número no JSX criaria uma segunda fonte de verdade para a
     * mesma coisa — e é o tipo de duplicação que sai de sincronia na primeira
     * pergunta que alguém remove.
     */
    await abrir()
    const lista = document.querySelector('.ent-respostas')
    expect(lista?.tagName).toBe('OL')
    expect(lista?.querySelectorAll('li').length).toBe(3)
    expect(lista?.textContent).not.toMatch(/^1\./)
  })

  it('separam a pergunta da resposta', async () => {
    await abrir()
    expect(document.querySelectorAll('.ent-pergunta').length).toBe(3)
    expect(within(respostas()).getByText('Carreira')).toHaveClass('ent-resposta')
  })

  it('marcam a pergunta pulada, para ela não parecer uma resposta', async () => {
    await abrir()
    const vazia = screen.getByText('Sem resposta')
    expect(vazia).toHaveClass('ent-resposta')
    expect(vazia).toHaveClass('vazia')
  })

  it('o comentário livre fica separado da resposta fechada', async () => {
    /*
     * O comentário é a VOZ da pessoa. Misturá-lo com a opção marcada faria o
     * leitor atribuir à alternativa uma ressalva que é dela — e numa entrevista
     * de saída essa diferença muda a conclusão.
     */
    await abrir()
    const comentario = screen.getByText('Faltou clareza sobre os próximos passos.')
    expect(comentario).toHaveClass('ent-comentario')
    // As aspas são do CSS, não do texto: o que o RH copia sai limpo.
    expect(comentario.textContent).toBe('Faltou clareza sobre os próximos passos.')
  })

  it('diz quantas respostas há, antes de a pessoa rolar', async () => {
    await abrir()
    expect(document.querySelector('.ent-conta')?.textContent).toBe('3')
  })
})

describe('o botão "Resposta do RH"', () => {
  it('fica no topo, ao lado do Fechar, e não no fim da rolagem', async () => {
    /*
     * A entrevista tem identificação, N perguntas e os comentários; o
     * formulário do RH tem seis grupos de opção e dois campos longos. Numa
     * rolagem só, anotar exigia descer a entrevista inteira e subir de volta
     * para reler uma resposta.
     */
    await abrir()
    const topo = document.querySelector('.modal-acoes') as HTMLElement
    expect(topo).not.toBeNull()
    expect(within(topo).getByRole('button', { name: /Resposta do RH/ })).toBeInTheDocument()
    expect(within(topo).getByRole('button', { name: 'Fechar' })).toBeInTheDocument()
  })

  it('o formulário do RH não está na tela antes de ele ser clicado', async () => {
    await abrir()
    expect(document.querySelector('.ent-bloco.interno')).toBeNull()
    expect(screen.queryByRole('dialog', { name: 'Resposta do RH' })).toBeNull()
  })

  it('abre o formulário sem fechar a entrevista', async () => {
    // Ir e voltar entre o que a pessoa disse e o que o RH concluiu é o
    // movimento mais comum desta tela — um modal não substitui o outro.
    await abrirComOFormulario()
    expect(modalDoRh()).toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: 'Entrevista de desligamento' })).toBeInTheDocument()
  })

  it('fecha devolvendo a entrevista, que continua aberta', async () => {
    await abrirComOFormulario()
    fireEvent.click(fecharDoRh())
    expect(screen.queryByRole('dialog', { name: 'Resposta do RH' })).toBeNull()
    expect(screen.getByText('O que mais pesou na sua decisão de sair?')).toBeInTheDocument()
  })
})

describe('o formulário do RH', () => {
  it('fica num contêiner próprio, avisando que o colaborador não o viu', async () => {
    await abrirComOFormulario()
    const interno = blocoInterno()
    expect(within(interno).getByText(/Uso interno do RH/i)).toBeInTheDocument()
    expect(within(interno).getByText(/nunca visto por ele/i)).toBeInTheDocument()
  })

  it('pergunta o que o documento pergunta, com as opções do documento', async () => {
    /*
     * Esta é a lista do PDF da entrevista de saída, e ela casa com
     * `OPCOES_ANOTACAO` nas duas cópias do backend: opção que não está lá é
     * recusada na gravação, então mudar uma ponta sem a outra dá erro de salvar
     * e não tela diferente.
     */
    await abrirComOFormulario()
    expect(opcoesDe('Motivo classificado')).toEqual([
      'Remuneração',
      'Liderança',
      'Carreira',
      'Clima / Ambiente',
      'Motivo pessoal',
      'Proposta externa',
      'Comportamental',
      'Flexibilidade',
      'Outro',
    ])
    expect(opcoesDe('Desligamento evitável?')).toEqual(['Sim', 'Não', 'Parcialmente'])
    expect(opcoesDe('Recontratação recomendada?')).toEqual(['Sim', 'Não', 'Com ressalvas'])
    expect(opcoesDe('Risco de perda de conhecimento crítico?')).toEqual([
      'Alto',
      'Médio',
      'Baixo',
    ])
    expect(opcoesDe('Risco de processo trabalhista?')).toEqual(['Alto', 'Médio', 'Baixo'])
    expect(opcoesDe('Encaminhar para')).toEqual([
      'Diretoria',
      'Gestor da área',
      'Somente arquivo RH',
    ])
    expect(screen.getByLabelText('Pontos de atenção identificados').tagName).toBe('TEXTAREA')
    expect(screen.getByLabelText('Ações sugeridas e encaminhamentos').tagName).toBe('TEXTAREA')
  })

  it('não mistura as anotações do RH com as respostas da pessoa', async () => {
    // A parede, literalmente: o que o RH classifica não pode cair dentro da
    // lista de respostas.
    await abrirComOFormulario()
    expect(within(respostas()).queryByText('Motivo classificado')).toBeNull()
    expect(blocoInterno().querySelector('.ent-respostas')).toBeNull()
  })

  it('as opções são fichas de rádio desmarcáveis', async () => {
    /*
     * Desmarcável é o motivo de não ser `<input type="radio">`: o RH precisa
     * poder TIRAR uma classificação que pôs por engano, e radio nativo não
     * solta. O `aria-checked` dá ao leitor de tela o que o nativo daria.
     */
    await abrirComOFormulario()
    const interno = blocoInterno()
    const carreira = within(interno).getByRole('radio', { name: 'Carreira' })
    expect(carreira).toHaveAttribute('aria-checked', 'false')

    fireEvent.click(carreira)
    expect(carreira).toHaveAttribute('aria-checked', 'true')
    expect(carreira).toHaveClass('on')

    fireEvent.click(carreira)
    expect(carreira).toHaveAttribute('aria-checked', 'false')
  })

  it('"Outro" abre o campo de texto livre, e só ele', async () => {
    await abrirComOFormulario()
    const interno = blocoInterno()
    expect(screen.queryByLabelText('Outro motivo')).toBeNull()
    fireEvent.click(within(interno).getByRole('radio', { name: 'Outro' }))
    expect(screen.getByLabelText('Outro motivo')).toBeInTheDocument()
  })

  it('o que foi marcado sobrevive a fechar e reabrir o formulário', async () => {
    // O rascunho mora na entrevista, não no modal: fechar sem salvar para
    // reler uma resposta não pode apagar a classificação já marcada.
    await abrirComOFormulario()
    fireEvent.click(within(blocoInterno()).getByRole('radio', { name: 'Liderança' }))
    fireEvent.click(fecharDoRh())
    fireEvent.click(screen.getByRole('button', { name: /Resposta do RH/ }))
    expect(within(blocoInterno()).getByRole('radio', { name: 'Liderança' })).toHaveAttribute(
      'aria-checked',
      'true',
    )
  })
})

describe('as ações', () => {
  it('salvar fica no topo do modal que salva, e não no fim dele', async () => {
    await abrirComOFormulario()
    const topo = modalDoRh().querySelector('.modal-acoes') as HTMLElement
    expect(topo).not.toBeNull()
    expect(within(topo).getByRole('button', { name: 'Salvar anotações' })).toBeInTheDocument()
  })

  it('salvar manda as anotações e avisa', async () => {
    const { avisar } = await abrirComOFormulario()
    fireEvent.click(within(blocoInterno()).getByRole('radio', { name: 'Liderança' }))
    fireEvent.click(screen.getByRole('button', { name: 'Salvar anotações' }))

    await waitFor(() => expect(avisar).toHaveBeenCalledWith('Anotações do RH salvas.'))
    const chamada = apiFetch.mock.calls.find(([rota]) => String(rota).endsWith('/anotacoes'))
    if (chamada == null) throw new Error('o PUT das anotações não foi chamado')
    const corpo = JSON.parse((chamada[1] as { body: string }).body)
    expect(corpo.motivo_classificado).toBe('Liderança')
  })

  it('mostra quando as anotações foram salvas já na entrevista', async () => {
    // Sem abrir o formulário: o RH precisa saber se aquela saída já foi
    // classificada antes de decidir entrar nela.
    await abrir(true, { motivo_classificado: 'Carreira', updated_at: '2026-10-21' })
    expect(screen.getByText('Anotações salvas em 21/10/2026')).toBeInTheDocument()
  })
})

describe('o C-Level', () => {
  it('lê a entrevista inteira', async () => {
    await abrirComOFormulario(false)
    expect(within(respostas()).getByText('Carreira')).toBeInTheDocument()
    expect(within(blocoInterno()).getByText(/Uso interno do RH/i)).toBeInTheDocument()
  })

  it('mas não anota nem salva', async () => {
    await abrirComOFormulario(false)
    expect(screen.queryByRole('button', { name: 'Salvar anotações' })).toBeNull()
    for (const ficha of within(blocoInterno()).getAllByRole('radio')) {
      expect(ficha).toBeDisabled()
    }
    expect(screen.getByText(/Somente o RH edita este bloco/i)).toBeInTheDocument()
  })
})
