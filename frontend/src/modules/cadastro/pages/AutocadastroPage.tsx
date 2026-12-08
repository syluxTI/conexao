import { useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { useParams } from 'react-router-dom'
import { CheckCircle2, ImagePlus, Lock } from 'lucide-react'
import logoIcon from '../../../assets/logo_icon.png'
import { somenteDigitos } from '../../../shared/lib/mascaras'
import { problemaNaFoto } from '../../../shared/lib/foto'
import { comprimirRosto } from '../../../shared/lib/imagem'
import { problemaNoAnexo } from '../../../shared/lib/anexoDaFicha'
import { validarCnpj, validarCpf } from '../../../shared/lib/documento'
import { Esqueleto, GrupoDeEsqueleto } from '../../../shared/components'
import { formatarBRL, formatarData } from '../lib'

/**
 * Página PÚBLICA de autocadastro (rota /convite/:token, FORA do ProtectedRoute).
 *
 * O prestador ainda não tem conta: não há login, não há sessão, e NADA aqui usa
 * `apiFetch` ou o cliente do supabase — só `fetch` puro contra /api/public. Isso
 * é deliberado: `apiFetch` anexaria o token de quem estivesse logado na mesma
 * máquina (o RH testando o próprio link, por exemplo).
 *
 * A rota é `/convite/:token` e não `/cadastro/:token` porque o módulo do RH já
 * mora em `/cadastro` — um RH logado clicando no link cairia aqui em vez de na
 * própria tela.
 */

const apiUrl = import.meta.env.VITE_API_URL as string | undefined

interface ConvitePublico {
  primeiro_nome: string
  tipo_contrato: 'pj' | 'clt'
  /** O que o RH combinou. Aparece em LEITURA — a pessoa confere, não digita. */
  cargo: string | null
  setor: string | null
  data_contrato: string | null
  valor_mensal: number | null
  expira_em: string | null
}

type Estado =
  | { fase: 'carregando' }
  | { fase: 'erro'; mensagem: string }
  | { fase: 'pronta'; convite: ConvitePublico }

/** Campos que o prestador preenche. Cargo, setor e data vêm do convite. */
const VAZIO = {
  nome: '',
  email_pessoal: '',
  nascimento: '',
  cpf: '',
  cnpj: '',
  celular: '',
  endereco: '',
  bairro: '',
  cidade: '',
  cep: '',
  banco: '',
  agencia: '',
  conta: '',
  pix: '',
  emergencia: '',
  restricao_alimentar: '',
  recomendacao_medica: '',
  medicacao: '',
  familia: '',
  tam_calca: '',
  tam_blusa: '',
  num_calcado: '',
}

export default function AutocadastroPage() {
  const { token = '' } = useParams()
  const [estado, setEstado] = useState<Estado>({ fase: 'carregando' })
  const [form, setForm] = useState({ ...VAZIO })
  const [foto, setFoto] = useState<File | null>(null)
  const [docIdentidade, setDocIdentidade] = useState<File | null>(null)
  const [docResidencia, setDocResidencia] = useState<File | null>(null)
  const [erro, setErro] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [sucesso, setSucesso] = useState(false)

  const campo = (k: keyof typeof VAZIO, v: string) => setForm((f) => ({ ...f, [k]: v }))

  /** Prévia local da foto, revogada ao trocar — senão vaza um object URL por escolha. */
  const previa = useMemo(() => (foto ? URL.createObjectURL(foto) : null), [foto])
  useEffect(() => {
    return () => {
      if (previa != null) URL.revokeObjectURL(previa)
    }
  }, [previa])

  useEffect(() => {
    let ativo = true
    if (!apiUrl) {
      setEstado({ fase: 'erro', mensagem: 'Portal mal configurado. Fale com o RH.' })
      return
    }
    fetch(`${apiUrl}/api/public/convites/${encodeURIComponent(token)}`)
      .then(async (r) => {
        const corpo = (await r.json()) as { convite?: ConvitePublico; error?: string }
        if (!ativo) return
        if (!r.ok || corpo.convite == null) {
          setEstado({
            fase: 'erro',
            mensagem: corpo.error ?? 'Este link de cadastro não é válido ou já expirou.',
          })
          return
        }
        setEstado({ fase: 'pronta', convite: corpo.convite })
      })
      .catch(() => {
        if (ativo) setEstado({ fase: 'erro', mensagem: 'Não foi possível abrir o cadastro.' })
      })
    return () => {
      ativo = false
    }
  }, [token])

  async function enviar(e: FormEvent) {
    e.preventDefault()
    if (estado.fase !== 'pronta') return
    const ehPj = estado.convite.tipo_contrato === 'pj'

    if (!form.email_pessoal.includes('@')) return setErro('Informe um e-mail válido.')
    if (form.nascimento === '') return setErro('Informe a sua data de nascimento.')
    if (form.cnpj !== '' && !validarCnpj(form.cnpj)) return setErro('CNPJ inválido. Confira os números.')
    if (form.cpf !== '' && !validarCpf(form.cpf)) {
      return setErro(
        ehPj
          ? 'CPF do sócio responsável inválido. Confira os números.'
          : 'CPF inválido. Confira os números.',
      )
    }
    if (foto != null) {
      const problemaFoto = problemaNaFoto(foto)
      if (problemaFoto != null) return setErro(problemaFoto)
    }
    if (docIdentidade != null) {
      const problemaIdentidade = problemaNoAnexo(docIdentidade, 'o RG ou a CNH')
      if (problemaIdentidade != null) return setErro(problemaIdentidade)
    }
    if (docResidencia != null) {
      const problemaResidencia = problemaNoAnexo(docResidencia, 'o comprovante de residência')
      if (problemaResidencia != null) return setErro(problemaResidencia)
    }

    setErro('')
    setEnviando(true)
    try {
      const dados = new FormData()
      for (const [k, v] of Object.entries(form)) if (v !== '') dados.append(k, v)
      if (foto) dados.append('foto', await comprimirRosto(foto))
      if (docIdentidade) dados.append('doc_identidade', docIdentidade)
      if (docResidencia) dados.append('doc_residencia', docResidencia)

      // fetch PURO: sem Authorization e sem Content-Type manual (o browser
      // define o boundary do multipart sozinho).
      const r = await fetch(`${apiUrl}/api/public/convites/${encodeURIComponent(token)}/cadastro`, {
        method: 'POST',
        body: dados,
      })
      const corpo = (await r.json()) as { error?: string }
      if (!r.ok) {
        setErro(corpo.error ?? 'Não foi possível concluir o cadastro.')
        return
      }
      setSucesso(true)
    } catch {
      setErro('Não foi possível concluir o cadastro. Tente de novo.')
    } finally {
      setEnviando(false)
    }
  }

  if (estado.fase === 'carregando') {
    return (
      <div className="login-gate">
        <div className="login-card">
          <Marca />
          {/* Título, três campos e o botão: a silhueta do formulário que vem.
              Quem abre o link pelo celular com 3G vê o card já do tamanho
              certo, em vez de uma frase que vira um formulário de uma tela. */}
          <GrupoDeEsqueleto rotulo="Abrindo o seu cadastro…" className="skel-pilha">
            <Esqueleto altura={20} largura="55%" />
            <Esqueleto altura={40} radius={9} />
            <Esqueleto altura={40} radius={9} />
            <Esqueleto altura={40} radius={9} />
            <Esqueleto altura={42} radius={10} />
          </GrupoDeEsqueleto>
        </div>
      </div>
    )
  }

  if (estado.fase === 'erro') {
    return (
      <div className="login-gate">
        <div className="login-card">
          <Marca />
          <h2>Link indisponível</h2>
          <p className="login-sub">{estado.mensagem}</p>
          <p className="login-foot">
            <Lock size={13} /> Peça ao RH um link novo.
          </p>
        </div>
      </div>
    )
  }

  if (sucesso) {
    const doc = estado.convite.tipo_contrato === 'pj' ? 'CNPJ' : 'CPF'
    const nasc = form.nascimento.split('-')
    return (
      <div className="login-gate">
        <div className="login-card">
          <Marca />
          <h2>
            <CheckCircle2 size={20} style={{ verticalAlign: '-3px' }} /> Cadastro enviado
          </h2>
          <p className="login-sub">
            Agora entre no portal com o seu <b>{doc}</b> e, como senha, a sua data de nascimento:{' '}
            <b>
              {nasc[2]}
              {nasc[1]}
              {nasc[0]}
            </b>
            . Na primeira entrada o portal pede para você criar a sua senha.
          </p>
          <a className="login-btn" href="/login" style={{ display: 'block', textAlign: 'center' }}>
            Ir para o login
          </a>
        </div>
      </div>
    )
  }

  const ehPj = estado.convite.tipo_contrato === 'pj'

  return (
    <div className="autocad">
      <div className="autocad-head">
        <Marca />
        <h1>Olá, {estado.convite.primeiro_nome}</h1>
        <p>
          Complete o seu cadastro na BRL Educação. Leva alguns minutos, e só você preenche — o RH
          usa esses dados para o contrato, o pagamento e o dia a dia.
        </p>
      </div>

      <form className="autocad-form" onSubmit={enviar}>
        {/*
          O que o RH definiu ao gerar o link. Fica em leitura de propósito:
          função, data e valor são acordo entre as duas partes, e quem está sendo
          contratado não escreve o próprio contrato. Se algo estiver errado, a
          pessoa fala com o RH antes de enviar.
        */}
        <Secao titulo="O que foi combinado">
          <div className="autocad-combinado">
            <div>
              <span>Função contratada</span>
              <b>{estado.convite.cargo ?? 'a definir com o RH'}</b>
            </div>
            <div>
              <span>Setor</span>
              <b>{estado.convite.setor ?? 'a definir com o RH'}</b>
            </div>
            <div>
              <span>Data da contratação</span>
              <b>
                {estado.convite.data_contrato != null
                  ? formatarData(estado.convite.data_contrato)
                  : 'a definir com o RH'}
              </b>
            </div>
            <div>
              <span>Valor mensal do contrato</span>
              <b>
                {estado.convite.valor_mensal != null
                  ? formatarBRL(estado.convite.valor_mensal)
                  : 'a definir com o RH'}
              </b>
            </div>
          </div>
          <p className="autocad-nota autocad-combinado-nota">
            Confira com o que foi acordado. Se algo estiver diferente, fale com o RH antes de
            enviar — estes campos não são editáveis aqui.
          </p>
        </Secao>

        <Secao titulo="Identificação">
          <Campo id="ac-nome" label="Nome completo">
            <input
              id="ac-nome"
              name="nome"
              autoComplete="name"
              autoCapitalize="words"
              value={form.nome}
              onChange={(e) => campo('nome', e.target.value)}
            />
          </Campo>
          <Campo id="ac-email" label="E-mail" obrigatorio dica="· é por ele que o RH fala com você">
            <input
              id="ac-email"
              name="email"
              type="email"
              autoComplete="email"
              autoCapitalize="none"
              autoCorrect="off"
              value={form.email_pessoal}
              onChange={(e) => campo('email_pessoal', e.target.value)}
            />
          </Campo>
          <Campo id="ac-nasc" label="Data de nascimento" obrigatorio dica="· será a sua senha no primeiro acesso">
            <input
              id="ac-nasc"
              name="nascimento"
              type="date"
              autoComplete="bday"
              value={form.nascimento}
              onChange={(e) => campo('nascimento', e.target.value)}
            />
          </Campo>
          {ehPj ? (
            <Campo id="ac-cnpj" label="CNPJ" dica="· com ele você entra no portal">
              <input
                id="ac-cnpj"
                inputMode="numeric"
                autoComplete="off"
                value={form.cnpj}
                onChange={(e) => campo('cnpj', somenteDigitos(e.target.value).slice(0, 14))}
              />
            </Campo>
          ) : (
            <Campo id="ac-cpf" label="CPF" dica="· com ele você entra no portal">
              <input
                id="ac-cpf"
                inputMode="numeric"
                autoComplete="off"
                value={form.cpf}
                onChange={(e) => campo('cpf', somenteDigitos(e.target.value).slice(0, 11))}
              />
            </Campo>
          )}
          {ehPj && (
            <Campo id="ac-cpf2" label="CPF" dica="· do sócio responsável">
              <input
                id="ac-cpf2"
                inputMode="numeric"
                autoComplete="off"
                value={form.cpf}
                onChange={(e) => campo('cpf', somenteDigitos(e.target.value).slice(0, 11))}
              />
            </Campo>
          )}
          <Campo id="ac-cel" label="Celular / WhatsApp">
            <input
              id="ac-cel"
              name="celular"
              type="tel"
              autoComplete="tel-national"
              value={form.celular}
              onChange={(e) => campo('celular', somenteDigitos(e.target.value).slice(0, 11))}
            />
          </Campo>
        </Secao>

        <Secao titulo="Foto de perfil">
          <div className="autocad-foto">
            {previa != null ? (
              <img src={previa} alt="Prévia da sua foto" />
            ) : (
              <div className="autocad-foto-vazia">
                <ImagePlus size={20} />
              </div>
            )}
            <div>
              <label className="login-btn autocad-foto-btn">
                {foto ? 'Trocar foto' : 'Anexar foto'}
                <input
                  type="file"
                  accept="image/*"
                  style={{ display: 'none' }}
                  onChange={(e) => setFoto(e.target.files?.[0] ?? null)}
                />
              </label>
              <p className="autocad-nota">
                {foto ? foto.name : 'É a foto que aparece no portal.'}
              </p>
            </div>
          </div>
        </Secao>

        <Secao titulo="Documentos">
          <p className="autocad-nota" style={{ marginBottom: 12 }}>
            Foto ou PDF, até 10 MB cada. Vão direto para a sua ficha e só o RH enxerga.
          </p>
          <CampoDeArquivo
            id="ac-doc-id"
            rotulo="RG ou CNH"
            dica="Frente e verso na mesma imagem, ou o PDF do documento."
            arquivo={docIdentidade}
            aoEscolher={setDocIdentidade}
          />
          <CampoDeArquivo
            id="ac-doc-res"
            rotulo="Comprovante de residência"
            dica="Conta de luz, água ou telefone dos últimos três meses."
            arquivo={docResidencia}
            aoEscolher={setDocResidencia}
          />
        </Secao>

        <Secao titulo="Endereço">
          <Campo id="ac-end" label="Endereço">
            <input
              id="ac-end"
              name="endereco"
              autoComplete="street-address"
              value={form.endereco}
              onChange={(e) => campo('endereco', e.target.value)}
            />
          </Campo>
          <Campo id="ac-bairro" label="Bairro">
            <input
              id="ac-bairro"
              name="bairro"
              autoComplete="address-level3"
              value={form.bairro}
              onChange={(e) => campo('bairro', e.target.value)}
            />
          </Campo>
          <Campo id="ac-cidade" label="Cidade">
            <input
              id="ac-cidade"
              name="cidade"
              autoComplete="address-level2"
              value={form.cidade}
              onChange={(e) => campo('cidade', e.target.value)}
            />
          </Campo>
          <Campo id="ac-cep" label="CEP">
            <input
              id="ac-cep"
              name="cep"
              inputMode="numeric"
              autoComplete="postal-code"
              value={form.cep}
              onChange={(e) => campo('cep', somenteDigitos(e.target.value).slice(0, 8))}
            />
          </Campo>
        </Secao>

        <Secao titulo="Dados bancários">
          <Campo id="ac-banco" label="Banco">
            <input id="ac-banco" value={form.banco} onChange={(e) => campo('banco', e.target.value)} />
          </Campo>
          <Campo id="ac-ag" label="Agência">
            <input id="ac-ag" value={form.agencia} onChange={(e) => campo('agencia', e.target.value)} />
          </Campo>
          <Campo id="ac-conta" label="Conta">
            <input id="ac-conta" value={form.conta} onChange={(e) => campo('conta', e.target.value)} />
          </Campo>
          <Campo id="ac-pix" label="Chave Pix">
            <input id="ac-pix" value={form.pix} onChange={(e) => campo('pix', e.target.value)} />
          </Campo>
        </Secao>

        <Secao titulo="Família">
          <Campo
            id="ac-familia"
            label="É pai ou mãe? Se sim, indique idades e sexo"
            dica={'· escreva "não" se não for'}
          >
            <input
              id="ac-familia"
              value={form.familia}
              placeholder="Ex.: sim, 2 filhos (menina 8 anos, menino 5 anos)"
              onChange={(e) => campo('familia', e.target.value)}
            />
          </Campo>
        </Secao>

        <Secao titulo="Uniforme e saúde">
          <Campo id="ac-calca" label="Tamanho da calça">
            <input
              id="ac-calca"
              inputMode="numeric"
              value={form.tam_calca}
              onChange={(e) => campo('tam_calca', somenteDigitos(e.target.value).slice(0, 2))}
            />
          </Campo>
          <Campo id="ac-blusa" label="Tamanho da blusa">
            <select id="ac-blusa" value={form.tam_blusa} onChange={(e) => campo('tam_blusa', e.target.value)}>
              <option value="">—</option>
              {['PP', 'P', 'M', 'G', 'GG', 'XG', 'XXG'].map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </Campo>
          <Campo id="ac-calcado" label="Número do calçado">
            <input
              id="ac-calcado"
              inputMode="numeric"
              value={form.num_calcado}
              onChange={(e) => campo('num_calcado', somenteDigitos(e.target.value).slice(0, 2))}
            />
          </Campo>
          <Campo id="ac-emerg" label="Contato de emergência" dica="· nome e telefone">
            <input id="ac-emerg" value={form.emergencia} onChange={(e) => campo('emergencia', e.target.value)} />
          </Campo>
          <Campo id="ac-rest" label="Restrição alimentar" dica={'· escreva "nenhuma" se não tiver'}>
            <input
              id="ac-rest"
              value={form.restricao_alimentar}
              onChange={(e) => campo('restricao_alimentar', e.target.value)}
            />
          </Campo>
          <Campo
            id="ac-recom"
            label="Recomendação médica"
            dica={'· escreva "nenhuma" se não tiver'}
          >
            <input
              id="ac-recom"
              value={form.recomendacao_medica}
              onChange={(e) => campo('recomendacao_medica', e.target.value)}
            />
          </Campo>
          <Campo id="ac-medic" label="Medicação de uso contínuo" dica={'· escreva "nenhuma" se não tomar'}>
            <input id="ac-medic" value={form.medicacao} onChange={(e) => campo('medicacao', e.target.value)} />
          </Campo>
        </Secao>

        {erro !== '' && <p className="login-err">{erro}</p>}

        <div className="autocad-envio">
          <button type="submit" className="login-btn" disabled={enviando}>
            {enviando ? 'Enviando…' : 'Enviar cadastro'}
          </button>
          <p className="autocad-nota">
            <Lock size={13} /> Seus dados vão direto para a ficha do RH e não são usados para
            outra coisa.
          </p>
        </div>
      </form>
    </div>
  )
}

/**
 * Um documento a anexar.
 *
 * Segue o visual do botão da foto (`.login-btn`), e não o `CampoArquivo`
 * compartilhado: esta tela é PÚBLICA e não usa os componentes do portal
 * logado — ela tem a casca do login, com as classes `login-*`.
 */
function CampoDeArquivo({
  id,
  rotulo,
  dica,
  arquivo,
  aoEscolher,
}: {
  id: string
  rotulo: string
  dica: string
  arquivo: File | null
  aoEscolher: (f: File | null) => void
}) {
  return (
    <div className="f autocad-doc">
      <label htmlFor={id}>
        {rotulo}
      </label>
      <div className="autocad-doc-linha">
        <label className="login-btn autocad-foto-btn">
          {arquivo ? 'Trocar arquivo' : 'Anexar arquivo'}
          <input
            id={id}
            type="file"
            accept="image/*,application/pdf"
            style={{ display: 'none' }}
            onChange={(e) => aoEscolher(e.target.files?.[0] ?? null)}
          />
        </label>
        {arquivo != null && <span className="autocad-doc-nome">{arquivo.name}</span>}
      </div>
      <p className="autocad-nota">{dica}</p>
    </div>
  )
}

function Marca() {
  return (
    <div className="login-brand">
      <img src={logoIcon} alt="" />
      <div>
        <b>Conexão RH</b>
        <span>BRL Educação</span>
      </div>
    </div>
  )
}

function Secao({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <section className="autocad-secao">
      <h2>{titulo}</h2>
      <div className="autocad-grid">{children}</div>
    </section>
  )
}

function Campo({
  id,
  label,
  dica,
  obrigatorio,
  children,
}: {
  id: string
  label: string
  dica?: string
  obrigatorio?: boolean
  children: React.ReactNode
}) {
  return (
    <div className="f">
      <label htmlFor={id}>
        {label}
        {obrigatorio && <span className="req">*</span>}
        {dica && <span className="hint">{dica}</span>}
      </label>
      {children}
    </div>
  )
}
