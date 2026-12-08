import type { KeyboardEvent } from 'react'
import { useState } from 'react'
import { ChevronDown, GripVertical, Plus, Trash2 } from 'lucide-react'
import { Button, Field, Modal, SmallButton } from '../../shared/components'
import { apiFetch } from '../../shared/services/api'
import { TIPOS_DO_EDITOR, TIPOS_PERGUNTA, usaOpcoes } from './lib'
import type { Pergunta, Pesquisa, TipoPergunta } from './lib'
import {
  montarCorpoPerguntas,
  moverItem,
  novaOpcaoForm,
  novaPerguntaForm,
  paraForm,
  resumoDaPergunta,
} from './editorForm'
import type { OpcaoForm, PerguntaForm } from './editorForm'

/**
 * O CONSTRUTOR DE FORMULÁRIO — a tela em que o RH monta o questionário.
 *
 * A forma é de LISTA DE CARDS, um por pergunta, arrastáveis. O editor anterior
 * empilhava todos os campos de todas as perguntas abertos ao mesmo tempo: com
 * catorze enunciados (o tamanho real da pesquisa de desligamento) a ordem das
 * perguntas — que é o que o RH está de fato decidindo — sumia dentro de páginas
 * de inputs. Fechado, cada card é uma linha; a lista inteira cabe na tela e a
 * ordem vira algo que se vê e se pega.
 *
 * O CABEÇALHO DA PESQUISA FICOU SÓ COM O NOME. Descrição, público-alvo, setor e
 * prazo vão NULL no banco quando o formulário nasce aqui — o back-end já aceita
 * (`extrairCabecalho` tem default 'empresa' e `textoOuNull` no resto).
 *
 * ⚠️ MAS EDITAR NÃO APAGA O QUE JÁ EXISTE: uma pesquisa criada por setor, ou com
 * prazo, continua com o alvo e a data que tinha. O PUT substitui o cabeçalho
 * inteiro, então omitir o campo da tela e mandar null significaria transformar,
 * sem aviso, uma pesquisa do Comercial em pesquisa de toda a empresa. Os valores
 * existentes viajam junto (ver `cabecalhoPreservado`).
 */

/** Só arrastando pelo cabeçalho o card se move — inputs seguem selecionáveis. */
const ROTULO_ARRASTE = 'Arraste para reordenar (ou usa as setas ↑ ↓ com o card em foco)'

export function ModalEditor({
  pesquisa,
  perguntas,
  aoFechar,
  aoSalvo,
  aoExcluir,
}: {
  pesquisa: Pesquisa | null
  perguntas: Pergunta[]
  aoFechar: () => void
  aoSalvo: (mensagem: string, criada?: Pesquisa | null) => Promise<void>
  /** Ausente enquanto o formulário não existe no banco — não há o que excluir. */
  aoExcluir?: () => Promise<void>
}) {
  const editando = pesquisa != null
  const [nome, setNome] = useState(pesquisa?.nome ?? '')
  const [msgInicial, setMsgInicial] = useState(pesquisa?.mensagem_inicial ?? '')
  const [msgFinal, setMsgFinal] = useState(pesquisa?.mensagem_final ?? '')
  const [lista, setLista] = useState<PerguntaForm[]>(
    perguntas.length > 0 ? perguntas.map(paraForm) : [novaPerguntaForm()],
  )
  /** Um card aberto por vez: é o que mantém a lista legível como lista. */
  const [abertoId, setAbertoId] = useState<string | null>(null)
  const [arrastandoId, setArrastandoId] = useState<string | null>(null)
  const [alvoId, setAlvoId] = useState<string | null>(null)
  const [erro, setErro] = useState('')
  const [enviando, setEnviando] = useState(false)

  function mudarPergunta(id: string, mudanca: Partial<PerguntaForm>) {
    setLista((l) => l.map((p) => (p.id === id ? { ...p, ...mudanca } : p)))
  }

  function excluirPergunta(id: string) {
    setLista((l) => l.filter((p) => p.id !== id))
    if (abertoId === id) setAbertoId(null)
  }

  function adicionarPergunta() {
    const nova = novaPerguntaForm()
    setLista((l) => [...l, nova])
    // Nasce aberta: quem acabou de clicar em "adicionar" vai digitar agora.
    setAbertoId(nova.id)
  }

  function mover(de: number, para: number) {
    setLista((l) => moverItem(l, de, para))
  }

  function mudarOpcao(perguntaId: string, opcaoId: string, texto: string) {
    setLista((l) =>
      l.map((p) =>
        p.id === perguntaId
          ? { ...p, opcoes: p.opcoes.map((o) => (o.id === opcaoId ? { ...o, texto } : o)) }
          : p,
      ),
    )
  }

  function excluirOpcao(perguntaId: string, opcaoId: string) {
    setLista((l) =>
      l.map((p) =>
        p.id === perguntaId ? { ...p, opcoes: p.opcoes.filter((o) => o.id !== opcaoId) } : p,
      ),
    )
  }

  function adicionarOpcao(perguntaId: string) {
    setLista((l) =>
      l.map((p) => (p.id === perguntaId ? { ...p, opcoes: [...p.opcoes, novaOpcaoForm()] } : p)),
    )
  }

  /** Solta o card arrastado na posição de quem está embaixo do cursor. */
  function soltarSobre(idDestino: string) {
    const de = lista.findIndex((p) => p.id === arrastandoId)
    const para = lista.findIndex((p) => p.id === idDestino)
    if (de >= 0 && para >= 0) mover(de, para)
    setArrastandoId(null)
    setAlvoId(null)
  }

  /**
   * O cabeçalho que sai daqui: nome e as duas mensagens são digitados, o resto é
   * o que já estava gravado (ou null, no formulário novo). Ver o comentário do
   * topo — e note que as mensagens NÃO entram aqui justamente por serem campos
   * que esta tela edita: preservá-las impediria o RH de apagar uma.
   */
  function cabecalhoPreservado() {
    return {
      descricao: pesquisa?.descricao ?? null,
      alvo: pesquisa?.alvo ?? 'empresa',
      setor: pesquisa?.setor ?? null,
      data_expiracao: pesquisa?.data_expiracao ?? null,
      status: pesquisa?.status ?? 'ativa',
    }
  }

  /**
   * Campo em branco (ou só com espaços) viaja como `null`, e não como ''.
   *
   * O backend já faz isso (`textoOuNull`), mas o corpo sair daqui ambíguo
   * esconderia a decisão: apagar a mensagem é um ATO — quem limpa o campo quer
   * que a tela de abertura pare de aparecer, não que ela apareça vazia.
   */
  function mensagemOuNull(valor: string): string | null {
    const aparado = valor.trim()
    return aparado === '' ? null : aparado
  }

  async function salvar() {
    setErro('')
    if (!nome.trim()) {
      setErro('Informe o nome do formulário.')
      return
    }
    const corpo = montarCorpoPerguntas(lista)
    if (!corpo.ok) {
      setErro(corpo.erro)
      return
    }
    const body = {
      nome: nome.trim(),
      ...cabecalhoPreservado(),
      mensagem_inicial: mensagemOuNull(msgInicial),
      mensagem_final: mensagemOuNull(msgFinal),
      perguntas: corpo.perguntas,
    }
    setEnviando(true)
    try {
      if (editando) {
        await apiFetch(`/api/pesquisas/${pesquisa.id}`, {
          method: 'PUT',
          body: JSON.stringify(body),
        })
        await aoSalvo('Formulário atualizado.')
      } else {
        const criado = await apiFetch<{ pesquisa: Pesquisa }>('/api/pesquisas', {
          method: 'POST',
          body: JSON.stringify(body),
        })
        await aoSalvo(
          'Formulário criado. Agora escolha quem recebe o link por e-mail.',
          criado?.pesquisa ?? null,
        )
      }
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível salvar o formulário.')
    } finally {
      setEnviando(false)
    }
  }

  return (
    <Modal
      open
      title={editando ? 'Editar formulário' : 'Novo formulário'}
      subtitle={
        editando
          ? 'As respostas já dadas ficam. Só saem as de uma pergunta excluída ou que mudou de tipo.'
          : 'Dê um nome, empilhe as perguntas e arraste para definir a ordem em que serão respondidas.'
      }
      onClose={aoFechar}
    >
      <div className="pqe-topo">
        <div className="f full">
          <label htmlFor="pqe-nome">
            Nome do formulário <span className="req">*</span>
          </label>
          <input
            id="pqe-nome"
            type="text"
            placeholder="Ex.: Clima organizacional · 2º semestre"
            value={nome}
            onChange={(e) => setNome(e.target.value)}
          />
        </div>
        {editando && aoExcluir && (
          <SmallButton
            tone="reject"
            className="pqe-excluir-form"
            disabled={enviando}
            onClick={() => void aoExcluir()}
          >
            <Trash2 size={12} /> Excluir formulário
          </SmallButton>
        )}

        {/* As duas mensagens que cercam o questionário no link de saída (0103).
            `textarea` e não `input`: é um parágrafo que alguém vai LER, e um
            campo de uma linha esconde o fim do que foi escrito justamente de
            quem o está escrevendo. Em branco, cada uma simplesmente não aparece
            para quem responde. */}
        <div className="f full pqe-msg">
          <label htmlFor="pqe-msg-inicial">Mensagem de abertura</label>
          <textarea
            id="pqe-msg-inicial"
            rows={3}
            placeholder="Aparece antes da primeira pergunta. Ex.: Esta pesquisa é confidencial e leva cinco minutos."
            value={msgInicial}
            onChange={(e) => setMsgInicial(e.target.value)}
          />
          <span className="hint">
            Em branco, o questionário abre direto na primeira pergunta.
          </span>
        </div>

        <div className="f full pqe-msg">
          <label htmlFor="pqe-msg-final">Mensagem de encerramento</label>
          <textarea
            id="pqe-msg-final"
            rows={3}
            placeholder="Aparece depois da última pergunta. Ex.: Obrigado pela franqueza — o que você escreveu chega só ao RH."
            value={msgFinal}
            onChange={(e) => setMsgFinal(e.target.value)}
          />
          <span className="hint">
            Em branco, vale a despedida padrão da página.
          </span>
        </div>
      </div>

      <div className="pqe-lista">
        {lista.length === 0 && (
          <p className="pqe-vazio">Nenhuma pergunta ainda. Comece por “Adicionar pergunta”.</p>
        )}
        {lista.map((p, indice) => (
          <CardPergunta
            key={p.id}
            pergunta={p}
            indice={indice}
            total={lista.length}
            aberto={abertoId === p.id}
            arrastando={arrastandoId === p.id}
            alvoDoArraste={alvoId === p.id && arrastandoId !== p.id}
            aoAlternar={() => setAbertoId((atual) => (atual === p.id ? null : p.id))}
            aoMudar={(mudanca) => mudarPergunta(p.id, mudanca)}
            aoExcluir={() => excluirPergunta(p.id)}
            aoMover={(destino) => mover(indice, destino)}
            aoIniciarArraste={() => setArrastandoId(p.id)}
            aoEntrarNoArraste={() => setAlvoId(p.id)}
            aoSoltar={() => soltarSobre(p.id)}
            aoTerminarArraste={() => {
              setArrastandoId(null)
              setAlvoId(null)
            }}
            aoMudarOpcao={(opcaoId, texto) => mudarOpcao(p.id, opcaoId, texto)}
            aoExcluirOpcao={(opcaoId) => excluirOpcao(p.id, opcaoId)}
            aoAdicionarOpcao={() => adicionarOpcao(p.id)}
          />
        ))}
      </div>

      <button type="button" className="pqe-add" onClick={adicionarPergunta}>
        <Plus size={16} /> Adicionar pergunta
      </button>

      {erro && (
        <p className="login-err" style={{ marginTop: 12 }}>
          {erro}
        </p>
      )}

      <div className="pqe-rodape">
        <span className="tr-legend">
          {lista.length} {lista.length === 1 ? 'pergunta' : 'perguntas'}
        </span>
        <Button variant="sec" onClick={aoFechar}>
          Cancelar
        </Button>
        <Button variant="pri" disabled={enviando} onClick={() => void salvar()}>
          {enviando ? 'Salvando…' : editando ? 'Salvar formulário' : 'Criar formulário'}
        </Button>
      </div>
    </Modal>
  )
}

/* ───────────────────────────── O card da pergunta ───────────────────────── */

interface CardProps {
  pergunta: PerguntaForm
  indice: number
  total: number
  aberto: boolean
  arrastando: boolean
  alvoDoArraste: boolean
  aoAlternar: () => void
  aoMudar: (mudanca: Partial<PerguntaForm>) => void
  aoExcluir: () => void
  aoMover: (destino: number) => void
  aoIniciarArraste: () => void
  aoEntrarNoArraste: () => void
  aoSoltar: () => void
  aoTerminarArraste: () => void
  aoMudarOpcao: (opcaoId: string, texto: string) => void
  aoExcluirOpcao: (opcaoId: string) => void
  aoAdicionarOpcao: () => void
}

function CardPergunta({
  pergunta,
  indice,
  total,
  aberto,
  arrastando,
  alvoDoArraste,
  aoAlternar,
  aoMudar,
  aoExcluir,
  aoMover,
  aoIniciarArraste,
  aoEntrarNoArraste,
  aoSoltar,
  aoTerminarArraste,
  aoMudarOpcao,
  aoExcluirOpcao,
  aoAdicionarOpcao,
}: CardProps) {
  const escolha = usaOpcoes(pergunta.tipo)

  /**
   * As setas fazem no teclado o que o arrasto faz no mouse. Não é enfeite: o
   * arrasto seria a ÚNICA forma de ordenar, e quem navega por teclado ficaria
   * sem nenhuma. Como a `key` do card é o id da pergunta, o nó — e o foco
   * dentro dele — acompanha a pergunta quando ela muda de lugar.
   */
  function teclasDeMover(e: KeyboardEvent<HTMLButtonElement>) {
    if (e.key === 'ArrowUp' && indice > 0) {
      e.preventDefault()
      aoMover(indice - 1)
    } else if (e.key === 'ArrowDown' && indice < total - 1) {
      e.preventDefault()
      aoMover(indice + 1)
    }
  }

  return (
    <div
      className={`pqe-card ${arrastando ? 'arrastando' : ''} ${alvoDoArraste ? 'alvo' : ''}`.trim()}
      onDragOver={(e) => {
        // Sem o preventDefault o navegador recusa o drop e o card não cai.
        e.preventDefault()
        aoEntrarNoArraste()
      }}
      onDrop={(e) => {
        e.preventDefault()
        aoSoltar()
      }}
    >
      <div
        className="pqe-card-h"
        draggable
        onDragStart={aoIniciarArraste}
        onDragEnd={aoTerminarArraste}
      >
        <span className="pqe-grip" title={ROTULO_ARRASTE} aria-hidden="true">
          <GripVertical size={15} />
        </span>
        <button
          type="button"
          className="pqe-abrir"
          aria-expanded={aberto}
          aria-label={`Pergunta ${indice + 1}: ${resumoDaPergunta(pergunta)}`}
          onClick={aoAlternar}
          onKeyDown={teclasDeMover}
        >
          <span className="pqe-num">{indice + 1}</span>
          <span className={`pqe-titulo ${pergunta.texto.trim() === '' ? 'vazio' : ''}`.trim()}>
            {resumoDaPergunta(pergunta)}
          </span>
          <span className="pq-badge">{TIPOS_PERGUNTA[pergunta.tipo]}</span>
          <ChevronDown size={15} className={`pqe-seta ${aberto ? 'aberta' : ''}`.trim()} />
        </button>
        <SmallButton
          tone="reject"
          className="pqe-x"
          aria-label={`Excluir pergunta ${indice + 1}`}
          onClick={aoExcluir}
        >
          <Trash2 size={13} />
        </SmallButton>
      </div>

      {aberto && (
        <div className="pqe-corpo">
          <div className="f full">
            <label htmlFor={`texto-${pergunta.id}`}>
              Enunciado <span className="req">*</span>
            </label>
            <input
              id={`texto-${pergunta.id}`}
              type="text"
              placeholder="Ex.: De 0 a 10, o quanto você recomendaria a BRL como lugar para trabalhar?"
              value={pergunta.texto}
              onChange={(e) => aoMudar({ texto: e.target.value })}
            />
          </div>

          <div className="grid" style={{ marginTop: 12 }}>
            <Field label="Tipo" required>
              <select
                aria-label={`Tipo da pergunta ${indice + 1}`}
                value={pergunta.tipo}
                onChange={(e) => aoMudar({ tipo: e.target.value as TipoPergunta })}
              >
                {TIPOS_DO_EDITOR.map((t) => (
                  <option key={t} value={t}>
                    {TIPOS_PERGUNTA[t]}
                  </option>
                ))}
              </select>
            </Field>
            {pergunta.tipo === 'escala' && (
              <>
                <Field label="Escala mínima" required hint="· 0 a 10 habilita o eNPS">
                  <input
                    type="number"
                    aria-label={`Escala mínima da pergunta ${indice + 1}`}
                    value={pergunta.escalaMin}
                    onChange={(e) => aoMudar({ escalaMin: e.target.value })}
                  />
                </Field>
                <Field label="Escala máxima" required>
                  <input
                    type="number"
                    aria-label={`Escala máxima da pergunta ${indice + 1}`}
                    value={pergunta.escalaMax}
                    onChange={(e) => aoMudar({ escalaMax: e.target.value })}
                  />
                </Field>
              </>
            )}
          </div>

          <label className="pqe-obrigatoria">
            <input
              type="checkbox"
              checked={pergunta.obrigatoria}
              onChange={(e) => aoMudar({ obrigatoria: e.target.checked })}
            />{' '}
            Obrigatória <span className="hint">· sem resposta, o formulário não é enviado</span>
          </label>

          {escolha && (
            <LinhasDeOpcao
              opcoes={pergunta.opcoes}
              aoMudar={aoMudarOpcao}
              aoExcluir={aoExcluirOpcao}
              aoAdicionar={aoAdicionarOpcao}
            />
          )}
        </div>
      )}
    </div>
  )
}

/* ─────────────────────────── As opções de resposta ──────────────────────── */

/**
 * Cubo numerado + barra + excluir, e o botão de adicionar GRUDADO no rodapé da
 * lista (`position: sticky`). Uma pergunta de escolha com dez opções rola para
 * fora da tela, e um botão no fim da lista rolaria junto — para acrescentar a
 * décima primeira seria preciso caçá-lo. Assim ele não sai de vista.
 */
function LinhasDeOpcao({
  opcoes,
  aoMudar,
  aoExcluir,
  aoAdicionar,
}: {
  opcoes: OpcaoForm[]
  aoMudar: (opcaoId: string, texto: string) => void
  aoExcluir: (opcaoId: string) => void
  aoAdicionar: () => void
}) {
  return (
    <div className="pqe-ops">
      <span className="pqe-ops-t">
        Opções de resposta <span className="req">*</span>
      </span>
      {opcoes.length === 0 && (
        <p className="pqe-ops-vazio">
          Sem opções — ninguém consegue responder a esta pergunta assim.
        </p>
      )}
      {opcoes.map((o, j) => (
        <div className="pqe-op" key={o.id}>
          <span className="pqe-cubo">{j + 1}</span>
          <input
            className="pqe-barra"
            type="text"
            aria-label={`Opção ${j + 1}`}
            placeholder={`Opção ${j + 1}`}
            value={o.texto}
            onChange={(e) => aoMudar(o.id, e.target.value)}
          />
          <button
            type="button"
            className="pqe-op-x"
            aria-label={`Excluir opção ${j + 1}`}
            onClick={() => aoExcluir(o.id)}
          >
            <Trash2 size={14} />
          </button>
        </div>
      ))}
      <div className="pqe-ops-fixo">
        <button type="button" className="pqe-add-op" onClick={aoAdicionar}>
          <Plus size={15} /> Adicionar opção
        </button>
      </div>
    </div>
  )
}
