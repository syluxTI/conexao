import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import { CheckCircle2, Lock } from 'lucide-react'
import logoIcon from '../../../assets/logo_icon.png'
import { CampoArquivo, Esqueleto, GrupoDeEsqueleto } from '../../../shared/components'
import { MODELO_LABEL, TIPO_CONTRATO_LABEL } from '../lib'
import type { VagaPublica } from '../lib'

/**
 * Página PÚBLICA de candidatura (rota /candidatura?vaga=<id>, FORA do
 * ProtectedRoute). O candidato é externo: não há login, não há sessão e
 * NADA aqui usa Authorization ou localStorage — só fetch puro contra as
 * rotas públicas do backend (/api/public), que valida tudo no servidor.
 */

const apiUrl = import.meta.env.VITE_API_URL as string | undefined

type EstadoVaga =
  | { fase: 'carregando' }
  | { fase: 'erro'; mensagem: string }
  | { fase: 'pronta'; vaga: VagaPublica }

export default function CandidaturaPublicaPage() {
  const [params] = useSearchParams()
  const vagaId = params.get('vaga') ?? ''

  const [estado, setEstado] = useState<EstadoVaga>({ fase: 'carregando' })
  const [nome, setNome] = useState('')
  const [email, setEmail] = useState('')
  const [whatsapp, setWhatsapp] = useState('')
  const [area, setArea] = useState('')
  const [cv, setCv] = useState<File | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)
  const [sucesso, setSucesso] = useState(false)

  useEffect(() => {
    let ativo = true
    async function carregar() {
      if (!vagaId) {
        setEstado({ fase: 'erro', mensagem: 'Link de candidatura inválido: a vaga não foi informada.' })
        return
      }
      if (!apiUrl) {
        setEstado({ fase: 'erro', mensagem: 'Página indisponível no momento. Tente novamente mais tarde.' })
        return
      }
      try {
        const res = await fetch(`${apiUrl}/api/public/vagas/${vagaId}`)
        if (!res.ok) {
          let mensagem = 'Esta vaga não está mais disponível.'
          try {
            const body = (await res.json()) as { error?: string }
            if (body?.error) mensagem = body.error
          } catch {
            /* corpo não-JSON — mantém a mensagem genérica */
          }
          if (ativo) setEstado({ fase: 'erro', mensagem })
          return
        }
        const body = (await res.json()) as { vaga: VagaPublica }
        if (ativo) setEstado({ fase: 'pronta', vaga: body.vaga })
      } catch {
        if (ativo) {
          setEstado({ fase: 'erro', mensagem: 'Não foi possível carregar a vaga. Tente novamente.' })
        }
      }
    }
    void carregar()
    return () => {
      ativo = false
    }
  }, [vagaId])

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setErro(null)
    if (!nome.trim()) {
      setErro('Informe o seu nome completo.')
      return
    }
    if (!email.trim() && !whatsapp.trim()) {
      setErro('Informe ao menos um contato: e-mail ou WhatsApp.')
      return
    }
    if (!cv) {
      setErro('Anexe o seu currículo (PDF, Word ou imagem, até 5 MB).')
      return
    }
    setEnviando(true)
    try {
      const formData = new FormData()
      formData.append('vaga_id', vagaId)
      formData.append('nome', nome.trim())
      formData.append('email', email.trim())
      formData.append('whatsapp', whatsapp.trim())
      formData.append('area', area.trim())
      formData.append('cv', cv)
      // fetch PURO: sem Authorization e SEM Content-Type manual — o browser
      // define o boundary do multipart sozinho.
      const res = await fetch(`${apiUrl}/api/public/candidaturas`, {
        method: 'POST',
        body: formData,
      })
      if (!res.ok) {
        let mensagem = 'Não foi possível enviar a sua candidatura. Tente novamente.'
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
      setErro('Não foi possível enviar a sua candidatura. Verifique a conexão e tente novamente.')
    } finally {
      setEnviando(false)
    }
  }

  const vaga = estado.fase === 'pronta' ? estado.vaga : null
  const detalhes = vaga
    ? [
        vaga.setor,
        vaga.tipo_contrato ? TIPO_CONTRATO_LABEL[vaga.tipo_contrato] : null,
        vaga.modelo_trabalho ? MODELO_LABEL[vaga.modelo_trabalho] : null,
      ].filter(Boolean)
    : []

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

        {estado.fase === 'carregando' && (
          <GrupoDeEsqueleto rotulo="Carregando a vaga…" className="skel-pilha">
            <Esqueleto altura={22} largura="65%" />
            <Esqueleto altura={13} largura="40%" />
            <Esqueleto altura={120} radius={10} />
          </GrupoDeEsqueleto>
        )}

        {estado.fase === 'erro' && (
          <>
            <h2>Vaga indisponível</h2>
            <p className="login-sub">{estado.mensagem}</p>
          </>
        )}

        {vaga && sucesso && (
          <>
            <h2>
              <CheckCircle2 size={20} style={{ verticalAlign: 'text-bottom', marginRight: 6 }} />
              Candidatura enviada!
            </h2>
            <p className="login-sub">
              Recebemos a sua candidatura para a vaga de <b>{vaga.cargo}</b>. Se o seu perfil
              avançar no processo, o nosso time entrará em contato pelo e-mail ou WhatsApp
              informado. Boa sorte!
            </p>
          </>
        )}

        {vaga && !sucesso && (
          <>
            <h2>Candidatura — {vaga.cargo}</h2>
            {detalhes.length > 0 && <p className="login-sub">{detalhes.join(' · ')}</p>}
            {vaga.descricao && <p className="login-sub">{vaga.descricao}</p>}
            {vaga.requisitos && (
              <p className="login-sub">
                <b>Requisitos:</b> {vaga.requisitos}
              </p>
            )}
            {vaga.responsabilidades && (
              <p className="login-sub">
                <b>Responsabilidades:</b> {vaga.responsabilidades}
              </p>
            )}

            <form onSubmit={handleSubmit} noValidate>
              <label className="login-lbl" htmlFor="candNome">
                Nome completo *
              </label>
              <input
                id="candNome"
                className="login-input"
                type="text"
                autoComplete="name"
                placeholder="Seu nome completo"
                value={nome}
                onChange={(e) => setNome(e.target.value)}
              />

              <label className="login-lbl" htmlFor="candEmail" style={{ marginTop: 12 }}>
                E-mail
              </label>
              <input
                id="candEmail"
                className="login-input"
                type="email"
                autoComplete="email"
                placeholder="voce@exemplo.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />

              <label className="login-lbl" htmlFor="candWhatsapp" style={{ marginTop: 12 }}>
                WhatsApp
              </label>
              <input
                id="candWhatsapp"
                className="login-input"
                type="tel"
                autoComplete="tel"
                placeholder="(11) 99999-9999"
                value={whatsapp}
                onChange={(e) => setWhatsapp(e.target.value)}
              />

              <label className="login-lbl" htmlFor="candArea" style={{ marginTop: 12 }}>
                Área de interesse (opcional)
              </label>
              <input
                id="candArea"
                className="login-input"
                type="text"
                placeholder="Ex.: Comercial, Pedagógico…"
                value={area}
                onChange={(e) => setArea(e.target.value)}
              />

              <label className="login-lbl" htmlFor="candCv" style={{ marginTop: 12 }}>
                Currículo (PDF, Word ou imagem, até 5 MB) *
              </label>
              <CampoArquivo
                id="candCv"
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
                {enviando ? 'Enviando…' : 'Enviar candidatura'}
              </button>
            </form>
          </>
        )}

        <div className="login-foot">
          <Lock />
          <span>
            Os seus dados são usados exclusivamente neste processo seletivo da BRL Educação e
            tratados conforme a LGPD.
          </span>
        </div>
      </div>
    </div>
  )
}
