import { useState } from 'react'
import type { FormEvent } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { RECADO_LOGIN } from '../recado'
import { Eye, EyeOff, Lock } from 'lucide-react'
import { useAuth } from '../useAuth'
import { FundoDoLogin } from '../components/FundoDoLogin'
import { EnfeitesDeNatal } from '../components/EnfeitesDeNatal'
import logoIcon from '../../../assets/logo_icon.png'

/**
 * Tela de login — card branco de radius 20px sobre a noite azul, autenticando
 * via Supabase Auth com e-mail e senha.
 *
 * O CENÁRIO (céu de estrelas que se arrasta com o cursor, mar em camadas no pé
 * da tela) é o `FundoDoLogin`, e fica SÓ aqui: as outras páginas que dividem o
 * `.login-gate` — candidatura, banco de talentos, autocadastro — continuam com
 * o fundo liso, porque nelas a pessoa chega para preencher formulário longo e
 * cenário animado atrás de vinte campos é ruído.
 */
export default function LoginPage() {
  const { session, loading, signIn } = useAuth()
  const location = useLocation()

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPw, setShowPw] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const from = (location.state as { from?: string } | null)?.from ?? '/'
  // Recado de quem chegou aqui por um caminho legítimo (ex.: acabou de trocar a
  // senha, e o Supabase encerrou a sessão antiga). Vem pelo sessionStorage e
  // não pelo state da navegação: ao sair, o ProtectedRoute redireciona sozinho
  // para cá e o state do nosso navigate se perde no caminho.
  const [recado] = useState(() => {
    const msg = sessionStorage.getItem(RECADO_LOGIN)
    if (msg != null) sessionStorage.removeItem(RECADO_LOGIN)
    return msg
  })

  if (!loading && session) {
    return <Navigate to={from} replace />
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    if (!email.trim() || !password) {
      setError('Informe o seu CNPJ, CPF ou e-mail, e a sua senha.')
      return
    }
    setSubmitting(true)
    const { error: err } = await signIn(email.trim(), password)
    setSubmitting(false)
    if (err) setError(err)
  }

  return (
    <div className="login-gate login-gate-mar">
      <FundoDoLogin />

      <div className="login-card">
        <EnfeitesDeNatal />
        <div className="login-brand">
          <img src={logoIcon} alt="" />
          <div>
            <b>Conexão RH</b>
            <span>BRL Educação</span>
          </div>
        </div>

        <h2>Acesso ao sistema</h2>
        <p className="login-sub">
          Entre com o CNPJ do seu contrato — ou o CPF, se for CLT — e a sua senha. No primeiro acesso, a senha é a sua data de nascimento (ddmmaaaa).
        </p>

        <form onSubmit={handleSubmit} noValidate>
          <label className="login-lbl" htmlFor="loginEmail">
            CNPJ, CPF ou e-mail
          </label>
          <input
            id="loginEmail"
            className="login-input"
            type="text"
            autoComplete="username"
            placeholder="65.867.249/0001-44 ou voce@brleducacao.com.br"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />

          <label className="login-lbl" htmlFor="loginSenha" style={{ marginTop: 12 }}>
            Senha
          </label>
          <div className="pw-wrap">
            <input
              id="loginSenha"
              className="login-input"
              type={showPw ? 'text' : 'password'}
              autoComplete="current-password"
              placeholder="No primeiro acesso, a sua data de nascimento"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <button
              type="button"
              className="pw-eye"
              aria-label={showPw ? 'Ocultar senha' : 'Mostrar senha'}
              aria-pressed={showPw}
              onClick={() => setShowPw((v) => !v)}
            >
              {showPw ? <EyeOff /> : <Eye />}
            </button>
          </div>

          {recado != null && error == null && <div className="login-aviso">{recado}</div>}
          {error && <div className="login-err">{error}</div>}

          <button type="submit" className="login-btn" disabled={submitting}>
            {submitting ? 'Entrando…' : 'Entrar'}
          </button>
        </form>

        <div className="login-foot">
          <Lock />
          <span>
            Ambiente restrito da BRL Educação. O acesso de cada pessoa é definido pelo RH conforme o
            seu papel.
          </span>
        </div>
      </div>
    </div>
  )
}
