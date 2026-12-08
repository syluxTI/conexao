import { useState } from 'react'
import type { FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { Eye, EyeOff } from 'lucide-react'
import logoIcon from '../../../assets/logo_icon.png'
import { SENHA_MIN } from '../../conta/lib'
import { useAuth } from '../useAuth'
import { RECADO_LOGIN } from '../recado'
import { apiFetch } from '../../../shared/services/api'

/**
 * "Crie a sua senha" — a única tela que abre enquanto a credencial é provisória.
 *
 * Fica DENTRO do ProtectedRoute (a pessoa já tem sessão) mas FORA do AppLayout:
 * sem sidebar e sem topbar, não há um link sequer para clicar. O bloqueio de
 * verdade é do backend, que recusa qualquer outra rota — esta tela é o caminho
 * de saída, não a barreira.
 *
 * Não pede a senha provisória de novo: a sessão já é prova de que a pessoa a
 * tinha, e repetir o aniversário que ela acabou de digitar é atrito sem ganho.
 */
export default function PrimeiroAcessoPage() {
  const { profile, signOut } = useAuth()
  const navigate = useNavigate()

  const [senha, setSenha] = useState('')
  const [confirmacao, setConfirmacao] = useState('')
  const [mostrar, setMostrar] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)

  async function enviar(e: FormEvent) {
    e.preventDefault()
    if (senha.length < SENHA_MIN) {
      return setErro(`A senha precisa ter ao menos ${SENHA_MIN} caracteres.`)
    }
    if (senha !== confirmacao) return setErro('As duas senhas não são iguais.')

    setErro(null)
    setSalvando(true)
    try {
      await apiFetch('/api/conta/primeira-senha', {
        method: 'POST',
        body: JSON.stringify({ senha_nova: senha, confirmacao }),
      })
      // Trocar a senha encerra a sessão no Supabase; sair e mandar para o login
      // já explicando evita a pessoa cair num portal quebrado.
      sessionStorage.setItem(RECADO_LOGIN, 'Senha criada. Entre com ela para acessar o portal.')
      await signOut()
      navigate('/login', { replace: true })
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível criar a senha.')
    } finally {
      setSalvando(false)
    }
  }

  const primeiroNome = (profile?.nome ?? '').trim().split(/\s+/)[0]

  return (
    <div className="login-gate">
      <div className="login-card">
        <div className="login-brand">
          <img src={logoIcon} alt="" />
          <div>
            <b>Conexão RH</b>
            <span>BRL Educação</span>
          </div>
        </div>

        <h2>Crie a sua senha</h2>
        <p className="login-sub">
          {primeiroNome !== '' ? `Primeiro acesso de ${primeiroNome}. ` : 'Primeiro acesso. '}
          A senha que você usou para entrar é provisória — escolha a sua para os próximos acessos.
        </p>

        <form onSubmit={enviar} noValidate>
          <label className="login-lbl" htmlFor="pa-senha">
            Nova senha
          </label>
          <div className="pw-wrap">
            <input
              id="pa-senha"
              className="login-input"
              type={mostrar ? 'text' : 'password'}
              autoComplete="new-password"
              placeholder={`Ao menos ${SENHA_MIN} caracteres`}
              value={senha}
              onChange={(e) => setSenha(e.target.value)}
            />
            <button
              type="button"
              className="pw-eye"
              aria-label={mostrar ? 'Ocultar senha' : 'Mostrar senha'}
              aria-pressed={mostrar}
              onClick={() => setMostrar((v) => !v)}
            >
              {mostrar ? <EyeOff /> : <Eye />}
            </button>
          </div>

          <label className="login-lbl" htmlFor="pa-conf" style={{ marginTop: 12 }}>
            Repita a senha
          </label>
          <input
            id="pa-conf"
            className="login-input"
            type={mostrar ? 'text' : 'password'}
            autoComplete="new-password"
            placeholder="A mesma senha"
            value={confirmacao}
            onChange={(e) => setConfirmacao(e.target.value)}
          />

          {erro != null && (
            <div className="login-err" role="alert">
              {erro}
            </div>
          )}

          <button type="submit" className="login-btn" disabled={salvando} style={{ marginTop: 16 }}>
            {salvando ? 'Salvando…' : 'Salvar senha e entrar'}
          </button>
        </form>

        <p className="login-foot">
          Enquanto a senha provisória valer, o portal fica bloqueado. Perdeu o acesso? Peça ao RH
          uma nova senha.
        </p>
      </div>
    </div>
  )
}
