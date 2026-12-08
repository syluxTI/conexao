import { useState } from 'react'
import type { FormEvent } from 'react'
import { CheckCircle2, Lock } from 'lucide-react'
import logoIcon from '../../../assets/logo_icon.png'
import { CampoArquivo } from '../../../shared/components'

/**
 * Página PÚBLICA do banco de talentos (rota /banco-talentos, FORA do
 * ProtectedRoute).
 *
 * Gêmea da candidatura por vaga, com uma diferença: aqui NÃO há vaga. Por
 * isso não há nada a carregar antes de mostrar o formulário — o banco de
 * talentos está sempre aberto, que é a razão de existir dele, e uma tela de
 * "carregando" só atrasaria quem já chegou decidido a deixar o currículo.
 *
 * Como a irmã: sem login, sem sessão, sem Authorization e sem localStorage —
 * fetch puro contra /api/public, que valida tudo no servidor.
 */

const apiUrl = import.meta.env.VITE_API_URL as string | undefined

export default function BancoTalentosPublicaPage() {
  const [nome, setNome] = useState('')
  const [email, setEmail] = useState('')
  const [whatsapp, setWhatsapp] = useState('')
  const [area, setArea] = useState('')
  const [cv, setCv] = useState<File | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)
  const [sucesso, setSucesso] = useState(false)

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setErro(null)
    if (!nome.trim()) return setErro('Informe o seu nome completo.')
    if (!email.trim() && !whatsapp.trim()) {
      return setErro('Informe ao menos um contato: e-mail ou WhatsApp.')
    }
    if (!cv) return setErro('Anexe o seu currículo (PDF, Word ou imagem, até 5 MB).')
    if (!apiUrl) return setErro('Página indisponível no momento. Tente novamente mais tarde.')

    setEnviando(true)
    try {
      const formData = new FormData()
      formData.append('nome', nome.trim())
      formData.append('email', email.trim())
      formData.append('whatsapp', whatsapp.trim())
      formData.append('area', area.trim())
      formData.append('cv', cv)
      // fetch PURO: sem Authorization e SEM Content-Type manual — o browser
      // define o boundary do multipart sozinho.
      const res = await fetch(`${apiUrl}/api/public/banco-talentos`, {
        method: 'POST',
        body: formData,
      })
      if (!res.ok) {
        let mensagem = 'Não foi possível enviar o seu currículo. Tente novamente.'
        try {
          const body = (await res.json()) as { error?: string }
          if (body?.error) mensagem = body.error
        } catch {
          /* corpo não-JSON — mantém a mensagem genérica */
        }
        setErro(mensagem)
        return
      }
      setSucesso(true)
    } catch {
      setErro('Não foi possível enviar o seu currículo. Verifique a conexão e tente novamente.')
    } finally {
      setEnviando(false)
    }
  }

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

        {sucesso ? (
          <>
            <h2>
              <CheckCircle2 size={20} style={{ verticalAlign: 'text-bottom', marginRight: 6 }} />
              Currículo recebido!
            </h2>
            <p className="login-sub">
              Obrigado, <b>{nome.trim()}</b>. O seu currículo entrou no nosso banco de talentos.
              Quando surgir uma vaga com o seu perfil, o nosso time entra em contato pelo e-mail ou
              WhatsApp informado.
            </p>
          </>
        ) : (
          <>
            <h2>Banco de talentos</h2>
            <p className="login-sub">
              Deixe o seu currículo para futuras oportunidades na BRL Educação. Você não precisa de
              uma vaga aberta: quando surgir uma com o seu perfil, nós procuramos você.
            </p>

            <form onSubmit={handleSubmit} noValidate>
              <label className="login-lbl" htmlFor="bt-nome">
                Nome completo *
              </label>
              <input
                id="bt-nome"
                className="login-input"
                type="text"
                autoComplete="name"
                placeholder="Seu nome completo"
                value={nome}
                onChange={(e) => setNome(e.target.value)}
              />

              <label className="login-lbl" htmlFor="bt-email" style={{ marginTop: 12 }}>
                E-mail
              </label>
              <input
                id="bt-email"
                className="login-input"
                type="email"
                autoComplete="email"
                placeholder="voce@exemplo.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />

              <label className="login-lbl" htmlFor="bt-whatsapp" style={{ marginTop: 12 }}>
                WhatsApp
              </label>
              <input
                id="bt-whatsapp"
                className="login-input"
                type="tel"
                autoComplete="tel"
                placeholder="(11) 99999-9999"
                value={whatsapp}
                onChange={(e) => setWhatsapp(e.target.value)}
              />

              <label className="login-lbl" htmlFor="bt-area" style={{ marginTop: 12 }}>
                Área de interesse
              </label>
              <input
                id="bt-area"
                className="login-input"
                type="text"
                placeholder="Ex.: Comercial, Pedagógico…"
                value={area}
                onChange={(e) => setArea(e.target.value)}
              />

              <label className="login-lbl" htmlFor="bt-cv" style={{ marginTop: 12 }}>
                Currículo (PDF, Word ou imagem, até 5 MB) *
              </label>
              <CampoArquivo
                id="bt-cv"
                accept=".pdf,.doc,.docx,image/*,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                arquivo={cv}
                onEscolher={setCv}
                rotulo="Escolher currículo"
                vazio="Nenhum currículo"
                disabled={enviando}
              />

              <p className="login-sub" style={{ marginTop: 10 }}>
                Informe ao menos um contato (e-mail ou WhatsApp) para retorno.
              </p>

              {erro && <div className="login-err">{erro}</div>}

              <button type="submit" className="login-btn" disabled={enviando}>
                {enviando ? 'Enviando…' : 'Enviar currículo'}
              </button>
            </form>
          </>
        )}

        <div className="login-foot">
          <Lock />
          <span>
            Os seus dados são usados exclusivamente para processos seletivos da BRL Educação e
            tratados conforme a LGPD.
          </span>
        </div>
      </div>
    </div>
  )
}
