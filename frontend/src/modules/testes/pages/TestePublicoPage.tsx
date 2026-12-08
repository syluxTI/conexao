import { useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { useParams } from 'react-router-dom'
import logoIcon from '../../../assets/logo_icon.png'
import { useDocumentTitle } from '../../../shared/hooks'
import { EncerramentoDoTeste } from '../components/EncerramentoDoTeste'
import { PerguntaUmaPorVez } from '../components/PerguntaUmaPorVez'
import {
  TESTS,
  calcular,
  ehTesteId,
  jaRespondeuTestePublico,
  marcarTestePublicoRespondido,
  totalDeQuestoes,
} from '../lib'
import type { Respostas, TesteId } from '../lib'

const apiUrl = import.meta.env.VITE_API_URL as string | undefined

export const MENSAGEM_OBRIGADO = 'Obrigado por responder'
export const MENSAGEM_JA_RESPONDEU = 'Você já respondeu a este teste, obrigado por tudo.'

const RE_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

type Fase =
  | { nome: 'identificacao' }
  | { nome: 'respondendo' }
  | { nome: 'enviando' }
  | { nome: 'encerrado'; mensagem: string; animar: boolean }

export default function TestePublicoPage() {
  const { teste } = useParams()
  if (!ehTesteId(teste)) {
    return (
      <main className="tp-pagina">
        <div className="tp-coluna">
          <img src={logoIcon} alt="" className="tp-logo" />
          <p className="tp-aviso">Este teste não existe.</p>
        </div>
      </main>
    )
  }
  return <Questionario teste={teste} />
}

function Questionario({ teste }: { teste: TesteId }) {
  const t = TESTS[teste]
  useDocumentTitle(t.name)

  const [fase, setFase] = useState<Fase>(() =>
    jaRespondeuTestePublico(teste)
      ? { nome: 'encerrado', mensagem: MENSAGEM_JA_RESPONDEU, animar: false }
      : { nome: 'identificacao' },
  )
  const [nome, setNome] = useState('')
  const [email, setEmail] = useState('')
  const [erro, setErro] = useState('')
  const [respostas, setRespostas] = useState<Respostas>(() =>
    Array<number | null>(totalDeQuestoes(teste)).fill(null),
  )
  const respostasRef = useRef<Respostas>(respostas)

  function comecar(e: FormEvent) {
    e.preventDefault()
    setErro('')
    if (nome.trim().length < 2) return setErro('Informe seu nome.')
    if (!RE_EMAIL.test(email.trim())) return setErro('Informe um e-mail válido.')
    setFase({ nome: 'respondendo' })
  }

  function responder(indice: number, valor: number) {
    const proximas = respostasRef.current.map((r, i) => (i === indice ? valor : r))
    respostasRef.current = proximas
    setRespostas(proximas)
  }

  function encerrar(mensagem: string) {
    marcarTestePublicoRespondido(teste)
    setFase({ nome: 'encerrado', mensagem, animar: true })
  }

  async function enviar(finais: Respostas) {
    setErro('')
    if (finais.some((r) => r == null)) {
      setErro('Responda todas as questões antes de enviar.')
      return
    }
    if (!apiUrl) {
      setErro('Página indisponível no momento. Tente novamente mais tarde.')
      return
    }
    setFase({ nome: 'enviando' })
    try {
      const res = await fetch(`${apiUrl}/api/public/testes/${teste}/respostas`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nome: nome.trim(),
          email: email.trim(),
          respostas: Object.fromEntries(finais.map((v, i) => [String(i), v])),
          resultado: calcular(teste, finais),
        }),
      })
      if (res.status === 409) {
        encerrar(MENSAGEM_JA_RESPONDEU)
        return
      }
      if (!res.ok) {
        let mensagem = 'Não foi possível enviar suas respostas. Tente novamente.'
        try {
          const corpo = (await res.json()) as { error?: string }
          if (corpo?.error) mensagem = corpo.error
        } catch {
          mensagem = 'Não foi possível enviar suas respostas. Tente novamente.'
        }
        setErro(mensagem)
        setFase({ nome: 'respondendo' })
        return
      }
      encerrar(MENSAGEM_OBRIGADO)
    } catch {
      setErro('Sem conexão com o servidor. Confira sua internet e tente de novo.')
      setFase({ nome: 'respondendo' })
    }
  }

  function concluir() {
    void enviar(respostasRef.current)
  }

  if (fase.nome === 'encerrado') {
    return (
      <main className="tp-pagina tp-pagina-encerrada">
        <EncerramentoDoTeste mensagem={fase.mensagem} animar={fase.animar} />
      </main>
    )
  }

  const identificando = fase.nome === 'identificacao'
  const enviando = fase.nome === 'enviando'
  const todasRespondidas = respostas.every((r) => r != null)

  return (
    <main className={`tp-pagina ${identificando ? 'tp-desfocada' : ''}`.trim()}>
      <div className="tp-coluna">
        <header className="tp-cabecalho">
          <img src={logoIcon} alt="" className="tp-logo" />
          <div>
            <h1>{t.name}</h1>
            <p>{t.tag}</p>
          </div>
        </header>

        {!identificando && (
          <PerguntaUmaPorVez
            teste={teste}
            respostas={respostas}
            aoResponder={responder}
            aoConcluir={concluir}
            travado={enviando}
          />
        )}

        {enviando && <p className="tp-dica tp-enviando">Enviando suas respostas…</p>}

        {!identificando && erro && (
          <div className="tp-erro">
            <p className="login-err">{erro}</p>
            {todasRespondidas && (
              <button type="button" className="btn pri" onClick={() => void enviar(respostas)}>
                Tentar de novo
              </button>
            )}
          </div>
        )}
      </div>

      {identificando && (
        <div className="tp-modal-fundo">
          <form
            className="tp-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="tp-modal-titulo"
            onSubmit={comecar}
            noValidate
          >
            <img src={logoIcon} alt="" className="tp-logo" />
            <h2 id="tp-modal-titulo">{t.name}</h2>
            <p className="tp-modal-sub">
              {t.desc} São {totalDeQuestoes(teste)} questões, uma por vez. Antes, diga quem é você.
            </p>
            <div className="f">
              <label htmlFor="tp-nome">Nome</label>
              <input
                id="tp-nome"
                type="text"
                autoComplete="name"
                value={nome}
                onChange={(e) => setNome(e.target.value)}
                placeholder="Seu nome completo"
              />
            </div>
            <div className="f">
              <label htmlFor="tp-email">E-mail</label>
              <input
                id="tp-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="voce@exemplo.com"
              />
            </div>
            {erro && <p className="login-err">{erro}</p>}
            <button type="submit" className="btn pri tp-comecar">
              Começar
            </button>
          </form>
        </div>
      )}
    </main>
  )
}
