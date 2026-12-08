import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Camera, KeyRound, UserCircle } from 'lucide-react'
import { Block, Button, Esqueleto, Field, PageHead } from '../../../shared/components'
import { useDocumentTitle } from '../../../shared/hooks'
import { apiFetch } from '../../../shared/services/api'
import { ROLE_LABEL } from '../../../shared/lib/roles'
import { useAuth } from '../../auth/useAuth'
import { RECADO_LOGIN } from '../../auth/recado'
import { SENHA_MIN, problemaNaTrocaDeSenha } from '../lib'
import { problemaNaFoto } from '../../../shared/lib/foto'
import { comprimirRosto } from '../../../shared/lib/imagem'
import { RecorteFoto } from '../components/RecorteFoto'

/**
 * Minha conta — a pessoa vê os próprios dados de acesso e troca a senha.
 *
 * Existe porque o RH entrega uma senha temporária e pede que seja trocada no
 * primeiro acesso: até aqui, não havia como. Não há recuperação por e-mail
 * (o SMTP do projeto está desligado); quem perde a senha pede ao RH uma nova.
 * Continua valendo depois da 0123: o único e-mail que o portal manda é o acesso
 * da entrevista de saída, por fora do Auth.
 */
export function MinhaContaPage() {
  useDocumentTitle('Minha conta')
  const { profile, session, realRole, signOut } = useAuth()
  const navigate = useNavigate()

  const [atual, setAtual] = useState('')
  const [nova, setNova] = useState('')
  const [confirmacao, setConfirmacao] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)

  /**
   * Foto de perfil. `fotoUrl` é uma URL ASSINADA que expira em 5 minutos — não
   * dá para guardar em cache nem mandar para ninguém; é buscada a cada visita.
   */
  const [fotoUrl, setFotoUrl] = useState<string | null>(null)
  /**
   * A URL assinada da foto ainda está em voo.
   *
   * Sem isto, quem TEM foto via o ícone de câmera — o mesmo desenho de quem não
   * tem — e ele era trocado pela foto um instante depois. Os dois estados
   * pareciam o mesmo, e o primeiro dizia a coisa errada.
   */
  const [carregandoFoto, setCarregandoFoto] = useState(true)
  const [previa, setPrevia] = useState<string | null>(null)
  const [erroFoto, setErroFoto] = useState<string | null>(null)
  const [avisoFoto, setAvisoFoto] = useState<string | null>(null)
  const [enviandoFoto, setEnviandoFoto] = useState(false)
  /**
   * Nome do arquivo escolhido. Com o controle nativo escondido, some junto o
   * "Nenhum arquivo escolhido" dele — e sem nada no lugar a pessoa não tem como
   * saber se o clique pegou.
   */
  const [nomeEscolhido, setNomeEscolhido] = useState<string | null>(null)
  /** Arquivo cru esperando o recorte — enquanto não for null, o modal está aberto. */
  const [paraRecortar, setParaRecortar] = useState<File | null>(null)
  /** O que vai subir: já recortado e reduzido, nunca o arquivo cru. */
  const [arquivoFinal, setArquivoFinal] = useState<File | null>(null)
  const campoFoto = useRef<HTMLInputElement>(null)

  useEffect(() => {
    let ativo = true
    apiFetch<{ url: string | null }>('/api/conta/foto')
      .then((r) => {
        if (ativo) setFotoUrl(r.url)
      })
      // Falhar aqui não merece alarme: a tela continua servindo para trocar a
      // senha, e o bloco da foto mostra o espaço vazio de quem não tem foto.
      .catch(() => undefined)
      .finally(() => {
        if (ativo) setCarregandoFoto(false)
      })
    return () => {
      ativo = false
    }
  }, [])

  // A prévia é um object URL; sem revogar, cada troca de arquivo deixa um blob
  // preso na memória da aba até a página ser recarregada.
  useEffect(() => {
    return () => {
      if (previa != null) URL.revokeObjectURL(previa)
    }
  }, [previa])

  function escolherFoto(arquivo: File | null) {
    setAvisoFoto(null)
    // Limpa o campo já: sem isso, escolher O MESMO arquivo depois de cancelar o
    // recorte não dispara `onChange` — o valor do input não mudou — e o botão
    // parece morto.
    if (campoFoto.current) campoFoto.current.value = ''

    const problema = problemaNaFoto(arquivo)
    if (problema != null) {
      setErroFoto(problema)
      return
    }
    setErroFoto(null)
    // Nada de prévia ainda: quem manda para o envio é a imagem RECORTADA.
    setParaRecortar(arquivo)
  }

  /** Sai do modal de recorte com a imagem pronta. */
  function aoRecortar(recortada: File) {
    setParaRecortar(null)
    setArquivoFinal(recortada)
    setNomeEscolhido(recortada.name)
    setPrevia(URL.createObjectURL(recortada))
  }

  async function enviarFoto() {
    const arquivo = arquivoFinal
    const problema = problemaNaFoto(arquivo)
    if (problema != null) return setErroFoto(problema)

    setErroFoto(null)
    setAvisoFoto(null)
    setEnviandoFoto(true)
    try {
      const corpo = new FormData()
      corpo.append('foto', await comprimirRosto(arquivo as File))
      // Sem Content-Type: o browser monta o boundary do multipart sozinho.
      const r = await apiFetch<{ url: string | null }>('/api/conta/foto', {
        method: 'POST',
        body: corpo,
      })
      setFotoUrl(r.url)
      setPrevia(null)
      setNomeEscolhido(null)
      setArquivoFinal(null)
      setAvisoFoto('Foto atualizada.')
    } catch (err) {
      setErroFoto(err instanceof Error ? err.message : 'Não foi possível enviar a foto.')
    } finally {
      setEnviandoFoto(false)
    }
  }

  // O papel exibido é o VERDADEIRO, não a prévia do "ver como": esta tela fala
  // da conta real, e mostrar 'Colaborador' para o RH em prévia seria mentira.
  const papel = realRole

  async function enviar(e: React.FormEvent) {
    e.preventDefault()
    const problema = problemaNaTrocaDeSenha({ atual, nova, confirmacao })
    if (problema != null) return setErro(problema)

    setErro(null)
    setSalvando(true)
    try {
      await apiFetch('/api/conta/senha', {
        method: 'POST',
        body: JSON.stringify({ senha_atual: atual, senha_nova: nova }),
      })
      // O Supabase encerra as sessões existentes ao trocar a senha — inclusive
      // esta aba. Sem sair daqui, a próxima ação do usuário responderia
      // "sessão inválida" do nada; melhor mandar para o login já explicando.
      sessionStorage.setItem(RECADO_LOGIN, 'Senha trocada. Entre de novo com a senha nova.')
      await signOut()
      navigate('/login', { replace: true })
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Não foi possível trocar a senha.')
    } finally {
      setSalvando(false)
    }
  }

  return (
    /*
     * `.wrap` é o contêiner de conteúdo do portal: 1180px no máximo, centrado,
     * com a folga lateral que o `index.css` encolhe para 14px no celular.
     *
     * Quem o desenha é a PÁGINA, não o `AppLayout` — a `.scroll` dele só cuida
     * da rolagem e do espaço do vidro da topbar. Sem esta caixa, os blocos
     * encostavam nas duas bordas da janela e a linha de leitura atravessava a
     * tela inteira, do jeito que nenhuma outra tela de dentro do portal faz.
     */
    <div className="wrap">
      <PageHead
        title="Minha conta"
        subtitle="Seus dados de acesso ao portal e a troca de senha."
      />

      <Block
        number={<UserCircle size={15} />}
        title="Dados de acesso"
        subtitle="Para corrigir qualquer um destes, fale com o RH."
      >
        <div className="grid">
          <Field label="Nome">
            <input value={profile?.nome ?? '—'} readOnly />
          </Field>
          <Field label="E-mail de acesso">
            <input value={session?.user.email ?? '—'} readOnly />
          </Field>
          <Field label="Papel no portal">
            <input value={papel ? ROLE_LABEL[papel] : 'Sem papel definido'} readOnly />
          </Field>
        </div>
      </Block>

      <Block
        number={<Camera size={15} />}
        title="Foto de perfil"
        // Dizer "só você e o RH veem" seria mentira: é a mesma foto que o RH
        // usa nas artes de boas-vindas e aniversariantes, feitas para publicar.
        // Quem escolhe a foto merece saber disso antes de escolher.
        subtitle="A mesma foto da sua ficha — o RH também a usa nas artes de boas-vindas e de aniversariantes."
      >
        <div className="conta-foto">
          <div className="conta-foto-previa">
            {previa ?? fotoUrl ? (
              <img src={(previa ?? fotoUrl) as string} alt="Sua foto de perfil" />
            ) : carregandoFoto ? (
              // O diâmetro do `.conta-foto-previa`, para o osso preencher a moldura.
              <Esqueleto circulo altura={104} />
            ) : (
              <span aria-hidden="true">
                <Camera size={22} />
              </span>
            )}
          </div>

          <div className="conta-foto-acoes">
            <Field label="Escolher imagem" hint="· até 10 MB">
              {/* O controle nativo fica escondido e quem aparece é um botão de
                  verdade: `<input type="file">` não é estilizável, e o texto
                  solto "Procurar… Nenhum arquivo selecionado" não se lê como
                  algo clicável. `hidden` (e não display:none no CSS) porque o
                  clique é sempre disparado pelo botão. */}
              <input
                id="conta-foto"
                ref={campoFoto}
                type="file"
                accept="image/*"
                hidden
                onChange={(e) => escolherFoto(e.target.files?.[0] ?? null)}
              />
              <div className="conta-foto-escolha">
                <Button
                  type="button"
                  variant="sec"
                  onClick={() => campoFoto.current?.click()}
                  aria-describedby="conta-foto-nome"
                >
                  <Camera size={16} /> Procurar foto
                </Button>
                <span id="conta-foto-nome" className="conta-foto-nome">
                  {nomeEscolhido ?? 'Nenhuma imagem escolhida'}
                </span>
              </div>
            </Field>

            {erroFoto != null && (
              <p className="login-err" role="alert">
                {erroFoto}
              </p>
            )}
            {avisoFoto != null && <p className="priv-note">{avisoFoto}</p>}

            <div style={{ marginTop: 12 }}>
              <Button
                variant="pri"
                disabled={enviandoFoto || arquivoFinal == null}
                onClick={() => void enviarFoto()}
              >
                {enviandoFoto ? 'Enviando…' : 'Salvar foto'}
              </Button>
            </div>
          </div>
        </div>
      </Block>

      <RecorteFoto
        arquivo={paraRecortar}
        onCancelar={() => setParaRecortar(null)}
        onConfirmar={aoRecortar}
      />

      <Block
        number={<KeyRound size={15} />}
        title="Trocar senha"
        subtitle="Pedimos a senha atual para confirmar que é você."
      >
        <form onSubmit={enviar}>
          <div className="grid">
            <Field label="Senha atual" htmlFor="senha-atual" required>
              <input
                id="senha-atual"
                type="password"
                autoComplete="current-password"
                value={atual}
                onChange={(e) => setAtual(e.target.value)}
              />
            </Field>
            <Field
              label="Nova senha"
              htmlFor="senha-nova"
              required
              hint={`· ao menos ${SENHA_MIN} caracteres`}
            >
              <input
                id="senha-nova"
                type="password"
                autoComplete="new-password"
                value={nova}
                onChange={(e) => setNova(e.target.value)}
              />
            </Field>
            <Field label="Repita a nova senha" htmlFor="senha-confirmacao" required>
              <input
                id="senha-confirmacao"
                type="password"
                autoComplete="new-password"
                value={confirmacao}
                onChange={(e) => setConfirmacao(e.target.value)}
              />
            </Field>
          </div>

          {erro != null && (
            <p className="login-err" role="alert">
              {erro}
            </p>
          )}

          <p className="priv-note" style={{ marginTop: 12 }}>
            Não existe recuperação por e-mail neste portal. Se esquecer a senha, peça ao RH uma
            nova — ele gera e repassa, sem ver a antiga.
          </p>

          <div style={{ marginTop: 16, display: 'flex', justifyContent: 'flex-end' }}>
            <Button type="submit" variant="pri" disabled={salvando}>
              {salvando ? 'Trocando…' : 'Trocar senha'}
            </Button>
          </div>
        </form>
      </Block>
    </div>
  )
}
