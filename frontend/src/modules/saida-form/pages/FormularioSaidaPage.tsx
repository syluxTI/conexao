import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { useParams } from 'react-router-dom'
import { Lock } from 'lucide-react'
import { Esqueleto, GrupoDeEsqueleto } from '../../../shared/components'
import { apiFetch } from '../../../shared/services/api'
import { useDocumentTitle } from '../../../shared/hooks'
import { useAuth } from '../../auth/useAuth'
import { Abertura, Agradecimento, Encerrado, Moldura, Questionario } from '../telas'
import type { Questionario as DadosDoQuestionario } from '../telas'

/**
 * A PÁGINA DO LINK DE SAÍDA — rota /saida/:token/:nome, PÚBLICA (fora do
 * ProtectedRoute), porque quem chega aqui ainda não está logado.
 *
 * O caminho inteiro em cinco telas:
 *
 *   1. LOGIN. O link sozinho não abre nada: a pessoa entra com o login dela, e
 *      o backend confere que o dono do token é quem está logado. Um link
 *      encaminhado não responde por ninguém. Quem JÁ ESTAVA DESLIGADO entra com
 *      a senha que o RH mandou junto do link (0118) — a antiga foi trocada no
 *      desligamento, e é `acesso_reaberto` que diz a esta tela qual pedir.
 *   2. ABERTURA, o recado que o RH escreveu no editor do formulário — e SÓ
 *      quando ele existe: sem mensagem cadastrada esta tela não aparece, porque
 *      uma tela de boas-vindas em branco não informa nada (0103).
 *   3. QUESTIONÁRIO, uma pergunta por vez. Escolher um cartão já avança.
 *   4. AGRADECIMENTO, com as respostas já gravadas. O texto é o do RH quando ele
 *      escreveu um; sem isso, vale a despedida padrão.
 *   5. "Ok, obrigado" — e é aqui, só aqui, que o acesso acaba.
 *
 * As telas 2 a 5 moram em `telas.tsx`, porque são as mesmas da
 * `PesquisaDeDesligamentoPage` — a outra porta da mesma entrevista, para quem
 * foi desligado pela ficha e entrou pelo login (0117). Só a tela 1 é desta
 * página: quem vem pelo link ainda não tem sessão.
 *
 * ⚠️ POR QUE RESPONDER E ENCERRAR SÃO DUAS CHAMADAS: gravar as respostas depois
 * de revogar o acesso seria escrever em nome de uma conta que o RLS já não
 * reconhece. E quem fecha o navegador na tela de agradecimento fica com as
 * respostas salvas e a conta de pé — o que é melhor que o contrário.
 */

type Fase =
  | 'carregando'
  | 'invalido'
  | 'login'
  | 'abertura'
  | 'questionario'
  | 'agradecimento'
  | 'encerrado'

interface Cabecalho {
  primeiro_nome: string
  formulario: string
  /**
   * A conta desta pessoa foi REABERTA para ela responder (0118) — ou seja, ela
   * já estava desligada. Muda uma frase da tela de login, e é uma frase que
   * decide se a pessoa consegue entrar: a senha dela é a que o RH mandou junto
   * do link, não a antiga, que o desligamento trocou.
   */
  acesso_reaberto?: boolean
}

export default function FormularioSaidaPage() {
  useDocumentTitle('Formulário de saída')
  const { token = '' } = useParams()
  const { session, loading: carregandoSessao, signIn, signOut } = useAuth()

  const [fase, setFase] = useState<Fase>('carregando')
  const [cabecalho, setCabecalho] = useState<Cabecalho | null>(null)
  const [questionario, setQuestionario] = useState<DadosDoQuestionario | null>(null)
  const [erro, setErro] = useState('')

  const rotaBase = `/api/saida-form/${token}`

  /* ---------------------------- 1. O cabeçalho ---------------------------- */

  useEffect(() => {
    let vivo = true
    void (async () => {
      try {
        const dados = await apiFetch<Cabecalho>(`/api/public/saida/${token}`)
        if (!vivo) return
        setCabecalho(dados)
        setFase('login')
      } catch (e) {
        if (!vivo) return
        setErro(e instanceof Error ? e.message : 'Este link não é válido.')
        setFase('invalido')
      }
    })()
    return () => {
      vivo = false
    }
  }, [token])

  /* ------------------- 2. Com sessão, busca o questionário ----------------- */

  const carregarQuestionario = useCallback(async () => {
    try {
      const dados = await apiFetch<DadosDoQuestionario>(rotaBase)
      setQuestionario(dados)
      /*
       * Quem já respondeu e voltou ao link cai direto no agradecimento: o que
       * falta para essa pessoa é só o último clique — e reler a abertura de um
       * questionário que ela já respondeu seria voltar no caminho.
       *
       * Sem mensagem de abertura, a tela intermediária não existe: `?? ''` para
       * tratar o formulário antigo (anterior à 0103, sem a coluna na resposta)
       * igual ao formulário sem mensagem.
       */
      const abertura = (dados.formulario.mensagem_inicial ?? '').trim()
      if (dados.respondido) setFase('agradecimento')
      else setFase(abertura === '' ? 'questionario' : 'abertura')
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível abrir o formulário.')
      setFase('invalido')
    }
  }, [rotaBase])

  useEffect(() => {
    if (carregandoSessao || session == null) return
    if (fase !== 'login') return
    void carregarQuestionario()
  }, [carregandoSessao, session, fase, carregarQuestionario])

  if (fase === 'carregando' || carregandoSessao) {
    return (
      <Moldura>
        {/* Título e as primeiras perguntas: a silhueta do questionário. Quem
            abre isto está saindo da empresa, muitas vezes pelo celular — a
            frase sozinha num card vazio parecia tela travada. */}
        <GrupoDeEsqueleto rotulo="Abrindo o seu formulário…" className="skel-pilha">
          <Esqueleto altura={20} largura="60%" />
          <Esqueleto altura={56} radius={10} />
          <Esqueleto altura={56} radius={10} />
          <Esqueleto altura={42} radius={10} />
        </GrupoDeEsqueleto>
      </Moldura>
    )
  }

  if (fase === 'invalido') {
    return (
      <Moldura>
        <h2 className="sf-titulo">Link indisponível</h2>
        <p className="sf-info">{erro}</p>
        {session != null && (
          <button type="button" className="sf-secundario" onClick={() => void signOut()}>
            Sair desta conta
          </button>
        )}
      </Moldura>
    )
  }

  if (fase === 'encerrado') return <Encerrado />

  if (session != null && fase === 'login') {
    return <Moldura>{<p className="sf-info">Abrindo o seu formulário…</p>}</Moldura>
  }

  if (session == null) {
    return (
      <Moldura>
        <Login
          primeiroNome={cabecalho?.primeiro_nome ?? ''}
          formulario={cabecalho?.formulario ?? ''}
          acessoReaberto={cabecalho?.acesso_reaberto === true}
          aoEntrar={signIn}
        />
      </Moldura>
    )
  }

  if (fase === 'abertura') {
    return (
      <Moldura>
        <Abertura
          primeiroNome={cabecalho?.primeiro_nome ?? ''}
          mensagem={questionario?.formulario.mensagem_inicial ?? ''}
          perguntas={questionario?.perguntas.length ?? 0}
          aoComecar={() => setFase('questionario')}
        />
      </Moldura>
    )
  }

  if (fase === 'agradecimento') {
    return (
      <Moldura>
        <Agradecimento
          rotaBase={rotaBase}
          primeiroNome={cabecalho?.primeiro_nome ?? ''}
          mensagem={questionario?.formulario.mensagem_final ?? ''}
          /* Chamado DEPOIS de o encerramento ter respondido: sair antes faria a
             chamada que revoga o acesso partir sem token, e a conta ficaria de
             pé com o link já queimado. */
          aoEncerrar={async () => {
            await signOut()
            setFase('encerrado')
          }}
        />
      </Moldura>
    )
  }

  return (
    <Moldura>
      <Questionario
        rotaBase={rotaBase}
        perguntas={questionario?.perguntas ?? []}
        aoConcluir={() => setFase('agradecimento')}
      />
    </Moldura>
  )
}

/* ───────────────────────────────── Login ───────────────────────────────── */

function Login({
  primeiroNome,
  formulario,
  acessoReaberto,
  aoEntrar,
}: {
  primeiroNome: string
  formulario: string
  acessoReaberto: boolean
  aoEntrar: (identificador: string, senha: string) => Promise<{ error: string | null }>
}) {
  const [identificador, setIdentificador] = useState('')
  const [senha, setSenha] = useState('')
  const [erro, setErro] = useState('')
  const [enviando, setEnviando] = useState(false)

  async function entrar(e: FormEvent) {
    e.preventDefault()
    setErro('')
    if (!identificador.trim() || !senha) {
      setErro('Informe o seu CNPJ, CPF ou e-mail, e a sua senha.')
      return
    }
    setEnviando(true)
    const { error } = await aoEntrar(identificador.trim(), senha)
    setEnviando(false)
    if (error) setErro(error)
  }

  return (
    <>
      <h2 className="sf-titulo">Olá, {primeiroNome}</h2>
      {/* QUAL SENHA PEDIR (0118). Quem teve o acesso reaberto não tem mais a
          senha de antes — o desligamento a trocou — e tentar a antiga devolve
          "documento ou senha incorretos", que não explica nada de propósito. */}
      {acessoReaberto ? (
        <p className="sf-info">
          Este é o seu último acesso, e ele serve só para responder{' '}
          <b>{formulario}</b>. Entre com o seu CNPJ, CPF ou e-mail e a{' '}
          <b>senha que o RH enviou</b> junto deste link.
        </p>
      ) : (
        <p className="sf-info">
          Este link é só seu e vale uma vez. Entre com o seu login para responder{' '}
          <b>{formulario}</b>.
        </p>
      )}
      <form onSubmit={entrar} noValidate>
        <label className="sf-lbl" htmlFor="sf-id">
          CNPJ, CPF ou e-mail
        </label>
        <input
          id="sf-id"
          className="sf-input"
          type="text"
          autoComplete="username"
          value={identificador}
          onChange={(e) => setIdentificador(e.target.value)}
        />
        <label className="sf-lbl" htmlFor="sf-senha">
          Senha
        </label>
        <input
          id="sf-senha"
          className="sf-input"
          type="password"
          autoComplete="current-password"
          value={senha}
          onChange={(e) => setSenha(e.target.value)}
        />
        {erro && <p className="sf-erro">{erro}</p>}
        <button type="submit" className="sf-principal" disabled={enviando}>
          <Lock size={16} /> {enviando ? 'Entrando…' : 'Entrar e responder'}
        </button>
      </form>
    </>
  )
}
