import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { ArrowLeft, ArrowRight, Check, Heart } from 'lucide-react'
import logoIcon from '../../assets/logo_icon.png'
import { apiFetch } from '../../shared/services/api'
import { rotuloDoColaborador } from '../../shared/lib/pessoas'
import {
  campoLivreDaPergunta,
  cartoesDaPergunta,
  cartoesMarcados,
  dicaDaPergunta,
  ehCobrada,
  ehMultipla,
  marcarCartao,
  paragrafosDaMensagem,
  paraItens,
  perguntasEmFalta,
  respondida,
  respondivel,
  respostaVazia,
} from './lib'
import type { Obrigatoriedade, PerguntaSaida, RespostaEmAndamento } from './lib'

/**
 * AS TELAS DO FORMULÁRIO DE SAÍDA — compartilhadas pelas duas portas de entrada.
 *
 * A entrevista de desligamento é UMA só, e chega à pessoa por dois caminhos:
 *
 *   • o LINK nominal de uso único (`FormularioSaidaPage`, /saida/:token), que
 *     o RH envia por WhatsApp a quem ainda está no quadro;
 *   • o LOGIN de quem já foi desligado pela ficha (`PesquisaDeDesligamentoPage`,
 *     /pesquisa-de-desligamento), que é a única tela que abre para essa pessoa
 *     até ela encerrar (0117).
 *
 * O que muda entre os dois é só a ROTA do backend — o link responde em
 * `/api/saida-form/:token`, o login em `/api/saida-form/minha` — e é por isso
 * que cada tela recebe `rotaBase` em vez de um token. Abertura, questionário e
 * despedida são os mesmos pixels nos dois caminhos; mantê-los em dois arquivos
 * seria convidar uma pergunta a aparecer num e não no outro.
 */

/** O que o backend devolve do questionário, nos dois caminhos. */
export interface Questionario {
  formulario: {
    id: string
    nome: string
    descricao: string | null
    /** As mensagens que o RH escreveu (0103); `null` em cada uma = não há. */
    mensagem_inicial: string | null
    mensagem_final: string | null
  }
  perguntas: PerguntaSaida[]
  respondido: boolean
}

/** Duração do fade de cada lado, em ms. Igual à do CSS (`.sf-anim-*`). */
const DURACAO_ANIMACAO = 280

/* ──────────────────────────────── Moldura ──────────────────────────────── */

/** O cartão branco de bordas arredondadas, centralizado, em todas as telas. */
export function Moldura({ children }: { children: ReactNode }) {
  return (
    <div className="sf-gate">
      <div className="sf-card">
        <div className="sf-brand">
          <img src={logoIcon} alt="" />
          <div>
            <b>Conexão RH</b>
            <span>BRL Educação</span>
          </div>
        </div>
        {children}
      </div>
    </div>
  )
}

/* ──────────────────────────────── Abertura ─────────────────────────────── */

/**
 * O RECADO DO RH ANTES DA PRIMEIRA PERGUNTA (0103).
 *
 * Só chega aqui quem tem mensagem cadastrada — a decisão é da página, não deste
 * componente. O texto é renderizado como TEXTO, parágrafo por parágrafo: o que o
 * RH digita no editor é conteúdo, e um `dangerouslySetInnerHTML` aqui faria de um
 * campo de formulário um canal de HTML numa página pública.
 *
 * O botão não é enfeite: ele é o que separa "li o recado" de "estou respondendo".
 * Emendar a mensagem na pergunta 1 faria a pessoa escolher um cartão antes de
 * terminar de ler por que está escolhendo.
 */
export function Abertura({
  primeiroNome,
  mensagem,
  perguntas,
  obrigatorias = 'todas',
  aoComecar,
}: {
  primeiroNome: string
  mensagem: string
  perguntas: number
  /** O mesmo de `Questionario` — aqui ele muda só a frase do que vem a seguir. */
  obrigatorias?: Obrigatoriedade
  aoComecar: () => void
}) {
  const paragrafos = paragrafosDaMensagem(mensagem)

  return (
    <>
      <h2 className="sf-titulo">Olá, {primeiroNome}</h2>
      {paragrafos.map((p, i) => (
        <p className="sf-info" key={i}>
          {p}
        </p>
      ))}
      {perguntas > 0 && (
        <p className="sf-aviso">
          {perguntas} {perguntas === 1 ? 'pergunta' : 'perguntas'} · uma por vez,{' '}
          {obrigatorias === 'todas' ? 'todas obrigatórias' : 'e algumas são obrigatórias'}, e você
          pode voltar para refazer a anterior.
        </p>
      )}
      <button type="button" className="sf-principal" onClick={aoComecar}>
        Começar <ArrowRight size={16} />
      </button>
    </>
  )
}

/* ────────────────────────────── Questionário ───────────────────────────── */

export function Questionario({
  rotaBase,
  perguntas,
  obrigatorias = 'todas',
  colaboradores = null,
  aoConcluir,
}: {
  /**
   * `/api/saida-form/<token>`, `/api/saida-form/minha` ou, nas pesquisas da
   * empresa, `/api/pesquisas/<id>` — o envio vai sempre em `/responder`, e os
   * três aceitam o MESMO corpo (`{ itens }`).
   */
  rotaBase: string
  perguntas: PerguntaSaida[]
  /**
   * O que o formulário cobra. Omitido = `todas`, que é a entrevista de saída e
   * era a única regra que estas telas conheciam.
   *
   * O default não é preguiça: as duas portas da saída não mandam `obrigatoria`
   * nas perguntas, e trocar o default por `marcadas` faria a entrevista inteira
   * virar opcional em silêncio — gravada pela metade, sem ninguém poder refazer.
   */
  obrigatorias?: Obrigatoriedade
  /**
   * A lista da pergunta "Colaboradores" (0142), já carregada por quem chama. Só
   * a pesquisa da empresa a passa; na entrevista de saída fica `null`, e essa
   * pergunta é pulada com aviso (ver `respondivel`).
   */
  colaboradores?: { id: string; nome: string | null; setor: string | null }[] | null
  aoConcluir: () => void
}) {
  const temColaboradores = (colaboradores ?? []).length > 0
  const [indice, setIndice] = useState(0)
  const [respostas, setRespostas] = useState<Record<string, RespostaEmAndamento>>({})
  /** Qual animação está rodando — `null` é a pergunta parada na tela. */
  const [anim, setAnim] = useState<'sai-esq' | 'entra-dir' | 'sai-dir' | 'entra-esq' | null>(null)
  const [erro, setErro] = useState('')
  const [enviando, setEnviando] = useState(false)
  const timers = useRef<number[]>([])

  useEffect(() => () => timers.current.forEach((t) => window.clearTimeout(t)), [])

  const pergunta = perguntas[indice]
  const resposta = (pergunta != null ? respostas[pergunta.id] : undefined) ?? respostaVazia()

  /**
   * TRAVA SÓ A METADE DE SAÍDA.
   *
   * Enquanto o cartão está indo embora, um segundo clique pularia uma pergunta
   * — ele acertaria o botão da que já está saindo. Mas quando o cartão novo
   * está ENTRANDO a pergunta já é outra e já se lê na tela: recusar o clique
   * ali faz a tela parecer travada nos 280ms mais prováveis de alguém clicar.
   */
  const saindo = anim === 'sai-esq' || anim === 'sai-dir'

  function agendar(fn: () => void, ms: number) {
    timers.current.push(window.setTimeout(fn, ms))
  }

  /**
   * Cancela o que estava agendado antes de começar outra transição.
   *
   * Sem isto, quem clica durante a animação de entrada leva junto o timer
   * pendente da transição anterior — que dispara no meio da nova e zera o
   * `anim`, cortando a animação pela metade.
   */
  function limparAgendados() {
    timers.current.forEach((t) => window.clearTimeout(t))
    timers.current = []
  }

  /**
   * A TRANSIÇÃO ENTRE PERGUNTAS.
   *
   * Duas metades: a de fora (fade-out arrastando para um lado) e a de dentro
   * (fade-in vindo do outro). Elas não podem rodar juntas — se o índice mudasse
   * antes do fim da primeira, o texto da pergunta seguinte apareceria dentro do
   * cartão que ainda está saindo, e a animação viraria um piscar.
   */
  function andar(destino: number, sentido: 'frente' | 'tras') {
    if (saindo) return
    limparAgendados()
    setAnim(sentido === 'frente' ? 'sai-esq' : 'sai-dir')
    agendar(() => {
      setIndice(destino)
      setAnim(sentido === 'frente' ? 'entra-dir' : 'entra-esq')
      agendar(() => setAnim(null), DURACAO_ANIMACAO)
    }, DURACAO_ANIMACAO)
  }

  function mudarResposta(mudanca: Partial<RespostaEmAndamento>) {
    if (pergunta == null) return
    setRespostas((r) => ({ ...r, [pergunta.id]: { ...resposta, ...mudanca } }))
  }

  function avancar() {
    if (pergunta == null) return
    if (indice + 1 < perguntas.length) {
      andar(indice + 1, 'frente')
    } else {
      void enviar()
    }
  }

  /**
   * "Voltar" desfaz os dois: a animação E a escolha da pergunta para onde se
   * volta. Voltar e reencontrar a resposta antiga marcada faria o botão parecer
   * quebrado — quem volta, volta para escolher de novo.
   */
  function voltar() {
    if (indice === 0 || saindo) return
    const anterior = perguntas[indice - 1]
    setRespostas((r) => ({ ...r, [anterior.id]: { ...respostaVazia() } }))
    andar(indice - 1, 'tras')
  }

  function escolherCartao(valor: string) {
    if (pergunta == null || saindo) return
    // Na múltipla seleção o cartão só liga e desliga: quem avança é o
    // "Continuar", depois de marcar quantos quiser. A alternância lê o estado
    // MAIS RECENTE — dois toques seguidos antes do re-render não podem fazer o
    // segundo desfazer o primeiro.
    if (ehMultipla(pergunta.tipo)) {
      setRespostas((r) => ({
        ...r,
        [pergunta.id]: marcarCartao(pergunta, r[pergunta.id] ?? respostaVazia(), valor),
      }))
      return
    }
    const nova = marcarCartao(pergunta, resposta, valor)
    setRespostas((r) => ({ ...r, [pergunta.id]: nova }))
    // Escolher já avança: é o gesto único que o formulário pede de quem responde.
    agendar(() => {
      if (indice + 1 < perguntas.length) andar(indice + 1, 'frente')
      else void enviar({ ...respostas, [pergunta.id]: nova })
    }, 160)
  }

  async function enviar(finais?: Record<string, RespostaEmAndamento>) {
    setErro('')
    /*
     * A ÚLTIMA CONFERÊNCIA antes de gravar — nenhuma pergunta em branco.
     *
     * Em teoria ela não acha nada: a tela não deixa avançar sem resposta, uma
     * pergunta por vez. Mas a entrevista de saída é gravada UMA vez e o acesso
     * cai depois; se algum caminho novo deixar uma pergunta para trás, é melhor
     * parar aqui e dizer qual falta do que gravar uma entrevista pela metade
     * que ninguém vai poder refazer.
     */
    const falta = perguntasEmFalta(
      perguntas.filter((p) => ehCobrada(p, obrigatorias)),
      finais ?? respostas,
      temColaboradores,
    )
    if (falta.length > 0) {
      setErro(`Falta responder “${falta[0].texto}”. Nenhuma pergunta pode ficar em branco.`)
      return
    }
    setEnviando(true)
    try {
      await apiFetch(`${rotaBase}/responder`, {
        method: 'POST',
        body: JSON.stringify({ itens: paraItens(perguntas, finais ?? respostas) }),
      })
      aoConcluir()
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível enviar as suas respostas.')
    } finally {
      setEnviando(false)
    }
  }

  if (pergunta == null) {
    return <p className="sf-info">Este formulário está sem perguntas. Fale com o RH.</p>
  }

  const cartoes = cartoesDaPergunta(pergunta)
  const marcados = cartoesMarcados(pergunta, resposta)
  const multipla = ehMultipla(pergunta.tipo)
  const campo = campoLivreDaPergunta(pergunta)
  /**
   * A pergunta de escolha que o RH cadastrou SEM opções: não há o que marcar.
   *
   * É a única que avança sem resposta, e não por concessão — exigir resposta de
   * uma pergunta sem alternativas prenderia nesta tela alguém que já está
   * desligado. Ver `respondivel`.
   */
  const semComoResponder = !respondivel(pergunta, temColaboradores)
  /**
   * Esta pergunta trava o avanço?
   *
   * Na saída, sempre. Numa pesquisa da empresa, só a que o RH marcou — e é por
   * isso que a pergunta opcional ganha o "Continuar" mesmo quando é de cartões:
   * sem ele, quem não quer responder uma pergunta de múltipla escolha opcional
   * não teria gesto nenhum para seguir adiante.
   */
  const cobrada = ehCobrada(pergunta, obrigatorias)

  return (
    <>
      <div className="sf-topo">
        <button
          type="button"
          className="sf-voltar"
          onClick={voltar}
          disabled={indice === 0 || saindo}
        >
          <ArrowLeft size={15} /> Voltar
        </button>
        <span className="sf-passo">
          {indice + 1} de {perguntas.length}
        </span>
      </div>

      <div className="sf-trilho">
        <div className="sf-trilho-i" style={{ width: `${((indice + 1) / perguntas.length) * 100}%` }} />
      </div>

      <div className={`sf-pergunta ${anim != null ? `sf-anim-${anim}` : ''}`.trim()}>
        <h2 className="sf-enunciado">{pergunta.texto}</h2>
        {!semComoResponder && (
          <p className="sf-dica">
            {cobrada ? dicaDaPergunta(pergunta) : 'Responda se quiser — esta pergunta é opcional.'}
          </p>
        )}

        {semComoResponder ? (
          /* Nem cartões nem caixa de texto: o campo de texto no lugar das
             opções que faltam faria a pessoa escrever uma resposta que a
             apuração não lê — a pergunta é de escolha, e a apuração conta
             `valor_opcao`. Ver `respondivel`. */
          <p className="sf-aviso">
            {pergunta.tipo === 'colaborador'
              ? 'Esta pergunta pede para escolher um colaborador e não está disponível neste formulário. Siga para a próxima.'
              : 'Esta pergunta foi cadastrada sem opções de resposta, então não há o que marcar aqui. Siga para a próxima — e, se puder, avise o RH.'}
          </p>
        ) : cartoes.length > 0 ? (
          <div className={`sf-cartoes ${pergunta.tipo === 'escala' ? 'escala' : ''}`.trim()}>
            {cartoes.map((c) => (
              <button
                key={c.valor}
                type="button"
                className={`sf-cartao ${marcados.includes(c.valor) ? 'ativo' : ''}`.trim()}
                aria-pressed={marcados.includes(c.valor)}
                onClick={() => escolherCartao(c.valor)}
              >
                <span className="sf-cartao-t">{c.rotulo}</span>
                {marcados.includes(c.valor) && <Check size={15} />}
              </button>
            ))}
          </div>
        ) : (
          <div className="sf-livre">
            {pergunta.tipo === 'colaborador' ? (
              /* A lista vem do servidor: o RLS de `profiles` não mostra a um
                 colaborador quem não é do time dele. "Nome · Setor", como toda
                 lista de pessoas do portal; o que vai no envio é o ID. */
              <select
                className="sf-input"
                aria-label={pergunta.texto}
                value={resposta.opcao ?? ''}
                onChange={(e) => mudarResposta({ opcao: e.target.value === '' ? null : e.target.value })}
              >
                <option value="">Selecione um colaborador…</option>
                {(colaboradores ?? []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {rotuloDoColaborador(c)}
                  </option>
                ))}
              </select>
            ) : campo === 'data' ? (
              <input
                type="date"
                className="sf-input"
                aria-label={pergunta.texto}
                value={resposta.texto}
                onChange={(e) => mudarResposta({ texto: e.target.value })}
              />
            ) : campo === 'numero' ? (
              /* O NÚMERO GUARDA OS DOIS: o que foi digitado em `texto`, para o
                 campo não apagar um "-" ou um "1." no meio da digitação, e o
                 número já convertido em `valor` — é ele que `respondida` cobra
                 e `paraItens` manda como `valor_num`. Escrever só `texto`, como
                 era antes, deixava o botão de avançar desabilitado para sempre. */
              <input
                type="number"
                className="sf-input"
                aria-label={pergunta.texto}
                value={resposta.texto}
                onChange={(e) => {
                  const digitado = e.target.value
                  const num = Number(digitado)
                  mudarResposta({
                    texto: digitado,
                    valor: digitado.trim() === '' || !Number.isFinite(num) ? null : num,
                  })
                }}
              />
            ) : (
              <textarea
                className="sf-input"
                rows={4}
                aria-label={pergunta.texto}
                placeholder="Escreva aqui…"
                value={resposta.texto}
                onChange={(e) => mudarResposta({ texto: e.target.value })}
              />
            )}
          </div>
        )}

        {/* O comentário é opcional em TODA pergunta, inclusive nas de cartão: é
            onde cabe o "escolhi remuneração, mas o que pesou mesmo foi…". */}
        <label className="sf-lbl" htmlFor={`c-${pergunta.id}`}>
          Quer comentar? <span className="sf-op">(opcional)</span>
        </label>
        <input
          id={`c-${pergunta.id}`}
          className="sf-input"
          type="text"
          value={resposta.comentario}
          onChange={(e) => mudarResposta({ comentario: e.target.value })}
        />
      </div>

      {erro && <p className="sf-erro">{erro}</p>}

      {/* Cartão de escolha única avança sozinho; texto, data e a múltipla
          seleção precisam de um "continuar" — não há gesto ali que sirva de
          sinal de "terminei".

          E ele só liga com a pergunta respondida: é esta linha que faz a
          obrigatoriedade existir na tela. A única exceção é a pergunta sem
          opções cadastradas, que não tem resposta possível. */}
      {(cartoes.length === 0 || multipla || !cobrada) && (
        <button
          type="button"
          className="sf-principal"
          disabled={
            (!respondida(pergunta, resposta) && !semComoResponder && cobrada) || enviando || saindo
          }
          onClick={avancar}
        >
          {indice + 1 < perguntas.length ? 'Continuar' : enviando ? 'Enviando…' : 'Finalizar'}
        </button>
      )}
    </>
  )
}

/* ─────────────────────────────── Despedida ─────────────────────────────── */

/**
 * A DESPEDIDA — com o texto do RH quando ele escreveu um (0103).
 *
 * O que NÃO sai daqui em nenhum caso: o aviso de que o próximo clique encerra o
 * acesso, e o botão que o faz. Eles são da página, não da mensagem — um RH que
 * escreveu só "obrigado!" não pode, sem perceber, apagar o único aviso que
 * existe antes de um ato irreversível.
 */
export function Agradecimento({
  rotaBase,
  primeiroNome,
  mensagem,
  aoEncerrar,
}: {
  /** `/api/saida-form/<token>` ou `/api/saida-form/minha` — o fim vai em `/encerrar`. */
  rotaBase: string
  primeiroNome: string
  mensagem: string
  /** Chamado DEPOIS de o encerramento ter respondido — nunca antes. */
  aoEncerrar: () => Promise<void>
}) {
  const [erro, setErro] = useState('')
  const [enviando, setEnviando] = useState(false)

  async function encerrar() {
    setErro('')
    setEnviando(true)
    try {
      await apiFetch(`${rotaBase}/encerrar`, { method: 'POST' })
      await aoEncerrar()
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível encerrar. Tente novamente.')
      setEnviando(false)
    }
  }

  const paragrafos = paragrafosDaMensagem(mensagem)

  return (
    <>
      <div className="sf-coracao">
        <Heart size={26} />
      </div>
      <h2 className="sf-titulo">Obrigado, {primeiroNome}</h2>
      {paragrafos.length > 0 ? (
        paragrafos.map((p, i) => (
          <p className="sf-info" key={i}>
            {p}
          </p>
        ))
      ) : (
        <p className="sf-info">
          Obrigado pelo tempo de serviço prestado à BRL Educação, pelo cuidado com o trabalho e por
          tudo o que você deixa com o time. As suas respostas chegaram ao RH e vão ajudar a empresa a
          melhorar para quem fica.
        </p>
      )}
      <p className="sf-aviso">
        Ao confirmar abaixo, o seu acesso ao portal é encerrado imediatamente.
      </p>
      {erro && <p className="sf-erro">{erro}</p>}
      <button type="button" className="sf-principal" disabled={enviando} onClick={() => void encerrar()}>
        {enviando ? 'Encerrando…' : 'Ok, obrigado'}
      </button>
    </>
  )
}

/* ──────────────────────────────── Encerrado ────────────────────────────── */

/** A última tela dos dois caminhos: a sessão já caiu, e não há para onde ir. */
export function Encerrado() {
  return (
    <Moldura>
      <h2 className="sf-titulo">Até uma próxima</h2>
      <p className="sf-info">
        O seu acesso ao Conexão RH foi encerrado. Obrigado por tudo — e boa sorte no que vem
        agora.
      </p>
    </Moldura>
  )
}
