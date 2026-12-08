import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Download, HeartPulse, Plus, Send, Trash2, Users } from 'lucide-react'
import {
  Block,
  Button,
  Esqueleto,
  EsqueletoDePilha,
  EsqueletoDeTabela,
  Field,
  Modal,
  PageHead,
  Pill,
  RestrictedBadge,
  SmallButton,
  Table,
  Tag,
  Toast,
} from '../../../shared/components'
import { useDocumentTitle } from '../../../shared/hooks'
import { supabase } from '../../../shared/services/supabaseClient'
import { apiFetch } from '../../../shared/services/api'
import { useAuth } from '../../auth/useAuth'
import {
  ESTADOS_CIVIS,
  PRODUTO_LABEL,
  STATUS_LABEL,
  STATUS_PILL,
  VINCULO_LABEL,
  baixarCsv,
  formatarData,
  rotuloProduto,
  rotuloVinculo,
} from '../lib'
import type { Adesao, Dependente, PerfilResumo, ProdutoPlano, StatusAdesao, Vinculo } from '../lib'
import { formatarSeCompleto } from '../../../shared/lib/mascaras'

type Segmento = 'interesse' | 'interessados'

/**
 * Módulo Plano de saúde: adesão do colaborador (todos) e gestão dos
 * interessados (RH/C-Level). Dado de SAÚDE é sensível (LGPD): o RLS restringe a
 * leitura ao próprio dono e ao RH/C-Level; as escritas passam pelo backend.
 */
export default function PlanoSaudePage() {
  useDocumentTitle('Plano de saúde')
  const { role, session } = useAuth()
  const meuId = session?.user.id ?? ''
  const veGestao = role === 'rh' || role === 'cfo'

  const [segmento, setSegmento] = useState<Segmento>('interesse')
  const [toastMsg, setToastMsg] = useState('')
  const toastTimer = useRef<number | undefined>(undefined)

  const avisar = useCallback((msg: string) => {
    setToastMsg(msg)
    window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToastMsg(''), 3200)
  }, [])

  useEffect(() => () => window.clearTimeout(toastTimer.current), [])

  return (
    <div className="wrap">
      <PageHead
        title="Plano de saúde"
        subtitle="Manifeste seu interesse no plano e acompanhe a cotação. Dados de saúde são sensíveis (LGPD): cada pessoa vê apenas a própria adesão; a gestão é restrita ao RH e ao C-Level."
      />

      <div className="ftabs">
        <button
          type="button"
          className={`gtab ${segmento === 'interesse' ? 'active' : ''}`.trim()}
          onClick={() => setSegmento('interesse')}
        >
          Tenho interesse
        </button>
        {veGestao && (
          <button
            type="button"
            className={`gtab ${segmento === 'interessados' ? 'active' : ''}`.trim()}
            onClick={() => setSegmento('interessados')}
          >
            Interessados
          </button>
        )}
      </div>

      {segmento === 'interesse' && <AbaInteresse meuId={meuId} avisar={avisar} />}
      {segmento === 'interessados' && veGestao && <AbaInteressados avisar={avisar} />}

      <Toast show={toastMsg !== ''}>{toastMsg}</Toast>
    </div>
  )
}

/* ─────────────────────────── Aba Tenho interesse ───────────────────────── */

/** Linha de dependente no formulário (chave local para o React). */
interface DepForm {
  chave: string
  nome: string
  parentesco: string
  data_nascimento: string
  cpf: string
}

function novaLinhaDependente(): DepForm {
  return { chave: crypto.randomUUID(), nome: '', parentesco: '', data_nascimento: '', cpf: '' }
}

function AbaInteresse({ meuId, avisar }: { meuId: string; avisar: (msg: string) => void }) {
  const [adesao, setAdesao] = useState<Adesao | null>(null)
  const [dependentes, setDependentes] = useState<Dependente[]>([])
  const [carregando, setCarregando] = useState(true)
  const [editando, setEditando] = useState(false)

  // Campos do formulário.
  const [email, setEmail] = useState('')
  const [celular, setCelular] = useState('')
  const [nascimento, setNascimento] = useState('')
  const [estadoCivil, setEstadoCivil] = useState('')
  const [vinculo, setVinculo] = useState<Vinculo | ''>('')
  const [vinculoOutro, setVinculoOutro] = useState('')
  const [aberturaCnpj, setAberturaCnpj] = useState('')
  const [cnpj, setCnpj] = useState('')
  const [produto, setProduto] = useState<ProdutoPlano | ''>('')
  const [produtoOutro, setProdutoOutro] = useState('')
  const [deps, setDeps] = useState<DepForm[]>([])
  const [confirmado, setConfirmado] = useState(false)
  const [erro, setErro] = useState('')
  const [enviando, setEnviando] = useState(false)

  const preencher = useCallback((a: Adesao, lista: Dependente[]) => {
    setEmail(a.email ?? '')
    setCelular(a.celular ?? '')
    setNascimento(a.nascimento ?? '')
    setEstadoCivil(a.estado_civil ?? '')
    setVinculo(a.vinculo ?? '')
    setVinculoOutro(a.vinculo_outro ?? '')
    setAberturaCnpj(a.abertura_cnpj ?? '')
    setCnpj(a.cnpj ?? '')
    setProduto(a.produto ?? '')
    setProdutoOutro(a.produto_outro ?? '')
    setDeps(
      lista.map((d) => ({
        chave: d.id,
        nome: d.nome,
        parentesco: d.parentesco ?? '',
        data_nascimento: d.data_nascimento ?? '',
        cpf: d.cpf ?? '',
      })),
    )
    setConfirmado(a.confirmado)
  }, [])

  /** Leituras via supabase (anon key): o RLS libera a própria adesão ao dono. */
  const carregar = useCallback(async () => {
    if (!meuId) return
    setCarregando(true)
    const { data: a } = await supabase
      .from('plano_saude_adesao')
      .select('*')
      .eq('user_id', meuId)
      .maybeSingle()

    if (a != null) {
      const adesaoAtual = a as Adesao
      const { data: lista } = await supabase
        .from('plano_saude_dependente')
        .select('*')
        .eq('adesao_id', adesaoAtual.id)
        .order('created_at', { ascending: true })
      setAdesao(adesaoAtual)
      setDependentes((lista ?? []) as Dependente[])
      preencher(adesaoAtual, (lista ?? []) as Dependente[])
      setEditando(false)
    } else {
      // Sem adesão ainda: pré-preenche o contato a partir da PRÓPRIA ficha.
      setAdesao(null)
      setDependentes([])
      const { data: ficha } = await supabase
        .from('fichas')
        .select('email_pessoal, celular, cnpj, nascimento')
        .eq('user_id', meuId)
        .maybeSingle()
      if (ficha != null) {
        setEmail((ficha.email_pessoal as string | null) ?? '')
        // `fichas` guarda celular/CNPJ só com dígitos (ver 0026): remascara aqui,
        // senão o formulário exibiria '11999990000' / '12345678000195'.
        setCelular(formatarSeCompleto('telefone', ficha.celular as string | null))
        setCnpj(formatarSeCompleto('cnpj', ficha.cnpj as string | null))
        setNascimento((ficha.nascimento as string | null) ?? '')
      }
      setEditando(true)
    }
    setCarregando(false)
  }, [meuId, preencher])

  useEffect(() => {
    void carregar()
  }, [carregar])

  async function enviar() {
    setErro('')
    if (!vinculo) {
      setErro('Escolha o seu vínculo com a empresa.')
      return
    }
    if (vinculo === 'outro' && !vinculoOutro.trim()) {
      setErro('Descreva o vínculo quando escolher "Outro".')
      return
    }
    if (!produto) {
      setErro('Escolha o produto de interesse.')
      return
    }
    if (produto === 'outro' && !produtoOutro.trim()) {
      setErro('Descreva o produto quando escolher "Outro".')
      return
    }
    if (deps.some((d) => !d.nome.trim())) {
      setErro('Informe o nome de todos os dependentes (ou remova as linhas vazias).')
      return
    }
    if (!confirmado) {
      setErro('Confirme a veracidade das informações para enviar a adesão.')
      return
    }
    setEnviando(true)
    try {
      await apiFetch('/api/plano-saude/adesao', {
        method: 'POST',
        body: JSON.stringify({
          email: email.trim() || null,
          nascimento: nascimento || null,
          celular: celular.trim() || null,
          vinculo,
          vinculo_outro: vinculo === 'outro' ? vinculoOutro.trim() : null,
          abertura_cnpj: aberturaCnpj || null,
          cnpj: cnpj.trim() || null,
          estado_civil: estadoCivil || null,
          produto,
          produto_outro: produto === 'outro' ? produtoOutro.trim() : null,
          confirmado,
          dependentes: deps.map((d) => ({
            nome: d.nome.trim(),
            parentesco: d.parentesco.trim() || null,
            data_nascimento: d.data_nascimento || null,
            cpf: d.cpf.trim() || null,
          })),
        }),
      })
      avisar(adesao != null ? 'Adesão atualizada.' : 'Interesse no plano de saúde enviado ao RH.')
      await carregar()
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível enviar a adesão.')
    } finally {
      setEnviando(false)
    }
  }

  async function cancelar() {
    if (adesao == null) return
    if (
      !window.confirm(
        'Cancelar sua adesão ao plano de saúde? Os dependentes informados também serão removidos.',
      )
    ) {
      return
    }
    try {
      await apiFetch(`/api/plano-saude/adesao/${adesao.id}`, { method: 'DELETE' })
      avisar('Adesão cancelada.')
      setConfirmado(false)
      await carregar()
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível cancelar a adesão.')
    }
  }

  if (carregando) {
    return (
      <Block number={<HeartPulse size={15} />} title="Tenho interesse" subtitle="Carregando sua adesão…">
        <Esqueleto altura={40} radius={9} style={{ marginBottom: 12 }} />
        <EsqueletoDePilha quantidade={2} altura={84} rotulo="Carregando a sua adesão…" />
      </Block>
    )
  }

  // Já existe adesão e não está revisando: resumo + status.
  if (adesao != null && !editando) {
    return (
      <Block
        number={<HeartPulse size={15} />}
        title="Minha adesão"
        subtitle="Acompanhe a situação do seu interesse no plano de saúde"
        headerRight={<Pill variant={STATUS_PILL[adesao.status]}>{STATUS_LABEL[adesao.status]}</Pill>}
      >
        <div className="grid">
          <ValorRo rotulo="E-mail" valor={adesao.email ?? '—'} />
          <ValorRo rotulo="Celular" valor={adesao.celular ?? '—'} />
          <ValorRo rotulo="Nascimento" valor={formatarData(adesao.nascimento)} />
          <ValorRo rotulo="Estado civil" valor={adesao.estado_civil ?? '—'} />
          <ValorRo rotulo="Vínculo" valor={rotuloVinculo(adesao)} />
          <ValorRo rotulo="Produto de interesse" valor={rotuloProduto(adesao)} />
          <ValorRo rotulo="CNPJ" valor={adesao.cnpj ?? '—'} />
          <ValorRo rotulo="Abertura do CNPJ" valor={formatarData(adesao.abertura_cnpj)} />
        </div>

        <h3 className="ps-sech">Dependentes ({dependentes.length})</h3>
        {dependentes.length === 0 ? (
          <p className="priv-note">Nenhum dependente informado.</p>
        ) : (
          <Table>
            <thead>
              <tr>
                <th>Nome</th>
                <th>Parentesco</th>
                <th>Nascimento</th>
                <th>CPF</th>
              </tr>
            </thead>
            <tbody>
              {dependentes.map((d) => (
                <tr key={d.id}>
                  <td>{d.nome}</td>
                  <td>{d.parentesco ?? '—'}</td>
                  <td className="num">{formatarData(d.data_nascimento)}</td>
                  <td className="num">{d.cpf ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}

        {adesao.status_obs != null && (
          <p className="flow-note" style={{ marginTop: 14 }}>
            Observação do RH: {adesao.status_obs}
          </p>
        )}
        {erro && <p className="login-err">{erro}</p>}

        <div style={{ marginTop: 18, display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
          <Button variant="danger" onClick={() => void cancelar()}>
            Cancelar adesão
          </Button>
          <Button variant="pri" onClick={() => setEditando(true)}>
            Revisar meus dados
          </Button>
        </div>
      </Block>
    )
  }

  // Formulário (primeira adesão ou revisão dos dados).
  return (
    <Block
      number={<HeartPulse size={15} />}
      title="Tenho interesse"
      subtitle="Preencha seus dados; o RH conduz a cotação com a operadora"
      headerRight={
        adesao != null ? (
          <Pill variant={STATUS_PILL[adesao.status]}>{STATUS_LABEL[adesao.status]}</Pill>
        ) : (
          <Tag>Visão do colaborador</Tag>
        )
      }
    >
      <div className="grid">
        <Field label="E-mail de contato">
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="voce@email.com"
          />
        </Field>
        <Field label="Celular">
          <input
            type="tel"
            value={celular}
            onChange={(e) => setCelular(e.target.value)}
            placeholder="(11) 90000-0000"
          />
        </Field>
        <Field label="Data de nascimento">
          <input type="date" value={nascimento} onChange={(e) => setNascimento(e.target.value)} />
        </Field>
        <Field label="Estado civil">
          <select value={estadoCivil} onChange={(e) => setEstadoCivil(e.target.value)}>
            <option value="">— Escolha —</option>
            {ESTADOS_CIVIS.map((op) => (
              <option key={op} value={op}>
                {op}
              </option>
            ))}
          </select>
        </Field>
      </div>

      <div className="f full" style={{ marginTop: 16 }}>
        <label>
          Vínculo com a empresa <span className="req">*</span>
        </label>
        <div className="seg">
          {(Object.keys(VINCULO_LABEL) as Vinculo[]).map((v) => (
            <label key={v}>
              <input
                type="radio"
                name="ps-vinculo"
                checked={vinculo === v}
                onChange={() => setVinculo(v)}
              />
              <span>{VINCULO_LABEL[v]}</span>
            </label>
          ))}
        </div>
      </div>

      {vinculo === 'outro' && (
        <div className="f full" style={{ marginTop: 12 }}>
          <label>
            Descreva o vínculo <span className="req">*</span>
          </label>
          <input
            value={vinculoOutro}
            onChange={(e) => setVinculoOutro(e.target.value)}
            placeholder="Ex.: estágio, cooperado…"
          />
        </div>
      )}

      <div className="grid" style={{ marginTop: 16 }}>
        <Field label="Abertura do CNPJ" hint="· para vínculo PJ">
          <input type="date" value={aberturaCnpj} onChange={(e) => setAberturaCnpj(e.target.value)} />
        </Field>
        <Field label="CNPJ" hint="· para vínculo PJ">
          <input
            value={cnpj}
            onChange={(e) => setCnpj(e.target.value)}
            placeholder="00.000.000/0001-00"
          />
        </Field>
      </div>

      <div className="f full" style={{ marginTop: 16 }}>
        <label>
          Produto de interesse <span className="req">*</span>
        </label>
        <div className="seg">
          {(Object.keys(PRODUTO_LABEL) as ProdutoPlano[]).map((p) => (
            <label key={p}>
              <input
                type="radio"
                name="ps-produto"
                checked={produto === p}
                onChange={() => setProduto(p)}
              />
              <span>{PRODUTO_LABEL[p]}</span>
            </label>
          ))}
        </div>
      </div>

      {produto === 'outro' && (
        <div className="f full" style={{ marginTop: 12 }}>
          <label>
            Descreva o produto <span className="req">*</span>
          </label>
          <input
            value={produtoOutro}
            onChange={(e) => setProdutoOutro(e.target.value)}
            placeholder="Qual plano você gostaria de cotar?"
          />
        </div>
      )}

      <h3 className="ps-sech">Dependentes</h3>
      {deps.length === 0 && (
        <p className="priv-note">
          Nenhum dependente informado. Adicione se quiser incluí-los na cotação.
        </p>
      )}
      {deps.map((d, i) => (
        <div className="ps-dep" key={d.chave}>
          <Field label={`Nome do dependente ${i + 1}`} required>
            <input
              value={d.nome}
              onChange={(e) =>
                setDeps((atual) =>
                  atual.map((x) => (x.chave === d.chave ? { ...x, nome: e.target.value } : x)),
                )
              }
              placeholder="Nome completo"
            />
          </Field>
          <Field label="Parentesco">
            <input
              value={d.parentesco}
              onChange={(e) =>
                setDeps((atual) =>
                  atual.map((x) => (x.chave === d.chave ? { ...x, parentesco: e.target.value } : x)),
                )
              }
              placeholder="Cônjuge, filho(a)…"
            />
          </Field>
          <Field label="Nascimento">
            <input
              type="date"
              value={d.data_nascimento}
              onChange={(e) =>
                setDeps((atual) =>
                  atual.map((x) =>
                    x.chave === d.chave ? { ...x, data_nascimento: e.target.value } : x,
                  ),
                )
              }
            />
          </Field>
          <Field label="CPF">
            <input
              value={d.cpf}
              onChange={(e) =>
                setDeps((atual) =>
                  atual.map((x) => (x.chave === d.chave ? { ...x, cpf: e.target.value } : x)),
                )
              }
              placeholder="000.000.000-00"
            />
          </Field>
          <SmallButton
            tone="reject"
            onClick={() => setDeps((atual) => atual.filter((x) => x.chave !== d.chave))}
          >
            <Trash2 size={13} /> Remover
          </SmallButton>
        </div>
      ))}
      <div style={{ marginTop: 12 }}>
        <Button variant="sec" onClick={() => setDeps((atual) => [...atual, novaLinhaDependente()])}>
          <Plus size={16} /> Adicionar dependente
        </Button>
      </div>

      <label className="ps-confirm">
        <input
          type="checkbox"
          checked={confirmado}
          onChange={(e) => setConfirmado(e.target.checked)}
        />
        <span>
          Confirmo que as informações acima são verdadeiras e autorizo o RH a usá-las na cotação do
          plano de saúde. <span className="req">*</span>
        </span>
      </label>

      {erro && <p className="login-err">{erro}</p>}

      <div style={{ marginTop: 18, display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
        {adesao != null && (
          <Button variant="sec" onClick={() => setEditando(false)} disabled={enviando}>
            Voltar
          </Button>
        )}
        <Button variant="pri" onClick={() => void enviar()} disabled={enviando}>
          <Send size={16} />{' '}
          {enviando ? 'Enviando…' : adesao != null ? 'Salvar adesão' : 'Enviar interesse'}
        </Button>
      </div>
    </Block>
  )
}

/** Valor somente-leitura no resumo da adesão (`.ro`). */
function ValorRo({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <Field label={rotulo}>
      <div className="ro val">
        <b>{valor}</b>
      </div>
    </Field>
  )
}

/* ───────────────────────── Aba Interessados (RH/C-Level) ───────────────────── */

function AbaInteressados({ avisar }: { avisar: (msg: string) => void }) {
  const [adesoes, setAdesoes] = useState<Adesao[]>([])
  const [dependentes, setDependentes] = useState<Dependente[]>([])
  const [perfis, setPerfis] = useState<Record<string, PerfilResumo>>({})
  const [statusAlvo, setStatusAlvo] = useState<Adesao | null>(null)
  const [depsAlvo, setDepsAlvo] = useState<Adesao | null>(null)
  const [erro, setErro] = useState('')
  /**
   * A primeira leitura ainda está em voo.
   *
   * Sem isto a aba abria com "Nenhum interessado no plano de saúde até agora" —
   * e é dessa frase que sai a decisão de contratar ou não o plano.
   */
  const [carregando, setCarregando] = useState(true)

  /** Leituras via supabase (anon key): o RLS libera todas as adesões ao RH/C-Level. */
  const recarregar = useCallback(async () => {
    const [{ data: dataAdesoes }, { data: dataDeps }, { data: dataPerfis }] = await Promise.all([
      supabase.from('plano_saude_adesao').select('*').order('created_at', { ascending: false }),
      supabase.from('plano_saude_dependente').select('*').order('created_at', { ascending: true }),
      supabase.from('profiles').select('id, nome, setor'),
    ])
    setAdesoes((dataAdesoes ?? []) as Adesao[])
    setDependentes((dataDeps ?? []) as Dependente[])
    const mapa: Record<string, PerfilResumo> = {}
    for (const p of (dataPerfis ?? []) as PerfilResumo[]) mapa[p.id] = p
    setPerfis(mapa)
  }, [])

  useEffect(() => {
    void recarregar().finally(() => setCarregando(false))
  }, [recarregar])

  const depsPorAdesao = useMemo(() => {
    const mapa = new Map<string, Dependente[]>()
    for (const d of dependentes) {
      const lista = mapa.get(d.adesao_id) ?? []
      lista.push(d)
      mapa.set(d.adesao_id, lista)
    }
    return mapa
  }, [dependentes])

  const kpis = useMemo(() => {
    const total = adesoes.length
    const comDependentes = adesoes.filter((a) => (depsPorAdesao.get(a.id) ?? []).length > 0).length
    const vinculoPj = adesoes.filter((a) => a.vinculo === 'pj').length
    const porProduto = new Map<ProdutoPlano, number>()
    for (const a of adesoes) {
      if (a.produto == null) continue
      porProduto.set(a.produto, (porProduto.get(a.produto) ?? 0) + 1)
    }
    let produtoTop = '—'
    let maior = 0
    for (const [p, qtd] of porProduto) {
      if (qtd > maior) {
        maior = qtd
        produtoTop = PRODUTO_LABEL[p]
      }
    }
    const porStatus = {} as Record<StatusAdesao, number>
    for (const s of Object.keys(STATUS_LABEL) as StatusAdesao[]) porStatus[s] = 0
    for (const a of adesoes) porStatus[a.status] += 1
    return { total, comDependentes, vinculoPj, produtoTop, porStatus }
  }, [adesoes, depsPorAdesao])

  async function remover(a: Adesao) {
    const nome = perfis[a.user_id]?.nome ?? 'este colaborador'
    if (!window.confirm(`Remover a adesão de ${nome}? Os dependentes também serão removidos.`)) return
    setErro('')
    try {
      await apiFetch(`/api/plano-saude/adesao/${a.id}`, { method: 'DELETE' })
      avisar('Adesão removida.')
      await recarregar()
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível remover a adesão.')
    }
  }

  function exportarCsv() {
    const linhas: string[][] = [
      [
        'Nome',
        'Área',
        'E-mail',
        'Celular',
        'Nascimento',
        'Estado civil',
        'Vínculo',
        'CNPJ',
        'Abertura CNPJ',
        'Produto',
        'Dependentes',
        'Status',
        'Observação',
      ],
      ...adesoes.map((a) => [
        perfis[a.user_id]?.nome ?? '',
        perfis[a.user_id]?.setor ?? '',
        a.email ?? '',
        a.celular ?? '',
        a.nascimento != null ? formatarData(a.nascimento) : '',
        a.estado_civil ?? '',
        a.vinculo != null ? rotuloVinculo(a) : '',
        a.cnpj ?? '',
        a.abertura_cnpj != null ? formatarData(a.abertura_cnpj) : '',
        a.produto != null ? rotuloProduto(a) : '',
        String((depsPorAdesao.get(a.id) ?? []).length),
        STATUS_LABEL[a.status],
        a.status_obs ?? '',
      ]),
    ]
    const hoje = new Date().toISOString().slice(0, 10)
    baixarCsv(`plano_saude_interessados_${hoje}.csv`, linhas)
  }

  return (
    <>
      <div className="ps-kpis">
        <div className="ps-kpi">
          <b>{kpis.total}</b>
          <span>Interessados no plano</span>
        </div>
        <div className="ps-kpi">
          <b>{kpis.comDependentes}</b>
          <span>Com dependentes</span>
        </div>
        <div className="ps-kpi">
          <b>{kpis.vinculoPj}</b>
          <span>Vínculo PJ</span>
        </div>
        <div className="ps-kpi">
          <b style={{ fontSize: 17 }}>{kpis.produtoTop}</b>
          <span>Produto mais pedido</span>
        </div>
      </div>
      <div className="ps-status-row">
        {(Object.keys(STATUS_LABEL) as StatusAdesao[]).map((s) => (
          <Pill key={s} variant={STATUS_PILL[s]}>
            {STATUS_LABEL[s]}: {kpis.porStatus[s]}
          </Pill>
        ))}
      </div>

      <Block
        number={<Users size={15} />}
        title="Interessados no plano de saúde"
        subtitle="Conduza a cotação e mantenha o status de cada adesão"
        headerRight={<RestrictedBadge>Acesso restrito ao RH e ao C-Level</RestrictedBadge>}
      >
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 12 }}>
          <Button variant="sec" onClick={exportarCsv} disabled={adesoes.length === 0}>
            <Download size={16} /> Baixar CSV
          </Button>
        </div>

        <Table>
          <thead>
            <tr>
              <th>Nome</th>
              <th>Vínculo</th>
              <th>Celular / E-mail</th>
              <th>Dependentes</th>
              <th>Produto</th>
              <th>Status</th>
              <th>Ações</th>
            </tr>
          </thead>
          <tbody>
            {carregando && (
              <EsqueletoDeTabela colunas={7} rotulo="Carregando os interessados…" />
            )}
            {!carregando && adesoes.length === 0 && (
              <tr>
                <td colSpan={7} style={{ textAlign: 'center', padding: 18, color: 'var(--muted)' }}>
                  Nenhum interessado no plano de saúde até agora.
                </td>
              </tr>
            )}
            {adesoes.map((a) => {
              const qtdDeps = (depsPorAdesao.get(a.id) ?? []).length
              const perfil = perfis[a.user_id]
              return (
                <tr key={a.id}>
                  <td>
                    {perfil?.nome ?? '—'}
                    {perfil?.setor != null && (
                      <span style={{ color: 'var(--muted)' }}> · {perfil.setor}</span>
                    )}
                  </td>
                  <td>{rotuloVinculo(a)}</td>
                  <td>
                    {a.celular ?? '—'}
                    <br />
                    <span style={{ color: 'var(--muted)' }}>{a.email ?? '—'}</span>
                  </td>
                  <td className="num">{qtdDeps}</td>
                  <td>{rotuloProduto(a)}</td>
                  <td>
                    <Pill variant={STATUS_PILL[a.status]}>{STATUS_LABEL[a.status]}</Pill>
                  </td>
                  <td>
                    <div className="act" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      <SmallButton tone="approve" onClick={() => setStatusAlvo(a)}>
                        Mudar status
                      </SmallButton>
                      <SmallButton
                        tone="approve"
                        onClick={() => setDepsAlvo(a)}
                        disabled={qtdDeps === 0}
                      >
                        Ver dependentes
                      </SmallButton>
                      <SmallButton tone="reject" onClick={() => void remover(a)}>
                        Remover
                      </SmallButton>
                    </div>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </Table>
        {erro && <p className="login-err">{erro}</p>}
        <p className="priv-note">
          Dado de saúde é sensível (LGPD): use estas informações apenas para a cotação e gestão do
          plano. O colaborador vê o status e a observação registrados aqui.
        </p>
      </Block>

      {statusAlvo != null && (
        <ModalStatus
          adesao={statusAlvo}
          nome={perfis[statusAlvo.user_id]?.nome ?? '—'}
          aoFechar={() => setStatusAlvo(null)}
          aoSalvo={async () => {
            setStatusAlvo(null)
            avisar('Status da adesão atualizado.')
            await recarregar()
          }}
        />
      )}

      <Modal
        open={depsAlvo != null}
        title="Dependentes"
        subtitle={`Adesão de ${perfis[depsAlvo?.user_id ?? '']?.nome ?? '—'}`}
        onClose={() => setDepsAlvo(null)}
      >
        <Table>
          <thead>
            <tr>
              <th>Nome</th>
              <th>Parentesco</th>
              <th>Nascimento</th>
              <th>CPF</th>
            </tr>
          </thead>
          <tbody>
            {(depsAlvo != null ? (depsPorAdesao.get(depsAlvo.id) ?? []) : []).map((d) => (
              <tr key={d.id}>
                <td>{d.nome}</td>
                <td>{d.parentesco ?? '—'}</td>
                <td className="num">{formatarData(d.data_nascimento)}</td>
                <td className="num">{d.cpf ?? '—'}</td>
              </tr>
            ))}
          </tbody>
        </Table>
      </Modal>
    </>
  )
}

/* ───────────────────────── Modal de mudança de status ──────────────────── */

function ModalStatus({
  adesao,
  nome,
  aoFechar,
  aoSalvo,
}: {
  adesao: Adesao
  nome: string
  aoFechar: () => void
  aoSalvo: () => Promise<void>
}) {
  const [status, setStatus] = useState<StatusAdesao>(adesao.status)
  const [obs, setObs] = useState(adesao.status_obs ?? '')
  const [erro, setErro] = useState('')
  const [enviando, setEnviando] = useState(false)

  async function salvar() {
    setErro('')
    setEnviando(true)
    try {
      await apiFetch(`/api/plano-saude/adesao/${adesao.id}/status`, {
        method: 'PUT',
        body: JSON.stringify({ status, status_obs: obs.trim() || null }),
      })
      await aoSalvo()
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível atualizar o status.')
    } finally {
      setEnviando(false)
    }
  }

  return (
    <Modal
      open
      title="Mudar status da adesão"
      subtitle={`${nome} — o colaborador vê o status e a observação na aba "Tenho interesse".`}
      onClose={aoFechar}
    >
      <Field label="Status" required>
        <select value={status} onChange={(e) => setStatus(e.target.value as StatusAdesao)}>
          {(Object.keys(STATUS_LABEL) as StatusAdesao[]).map((s) => (
            <option key={s} value={s}>
              {STATUS_LABEL[s]}
            </option>
          ))}
        </select>
      </Field>
      <div className="f full" style={{ marginTop: 14 }}>
        <label>Observação</label>
        <textarea
          rows={3}
          placeholder="Contexto da decisão (visível ao colaborador)…"
          value={obs}
          onChange={(e) => setObs(e.target.value)}
        />
      </div>
      {erro && (
        <p className="login-err" style={{ marginTop: 12 }}>
          {erro}
        </p>
      )}
      <div style={{ marginTop: 16, display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
        <Button variant="sec" onClick={aoFechar}>
          Cancelar
        </Button>
        <Button variant="pri" disabled={enviando} onClick={() => void salvar()}>
          {enviando ? 'Salvando…' : 'Salvar status'}
        </Button>
      </div>
    </Modal>
  )
}
