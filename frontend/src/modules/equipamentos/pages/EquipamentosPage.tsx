import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { rotuloDoColaborador } from '../../../shared/lib/pessoas'
import { Laptop, Pencil, Plus, Trash2 } from 'lucide-react'
import {
  Block,
  BuscaNaColuna,
  Button,
  CabecalhoOrdenavel,
  CampoArquivo,
  EsqueletoDeTabela,
  Field,
  InputMoeda,
  Modal,
  PageHead,
  Pill,
  Select,
  SmallButton,
  Table,
  Tag,
  Toast,
} from '../../../shared/components'
import { useBuscaNaColuna } from '../../../shared/hooks/useBuscaNaColuna'
import { apiFetch } from '../../../shared/services/api'
import { colunasDosEquipamentos } from '../buscaNaTabela'
import {
  ESTADO_LABEL,
  ESTADOS_EQUIPAMENTO,
  STATUS_EQUIPAMENTO,
  STATUS_LABEL,
  formatarBRL,
  formatarData,
  hojeLocal,
  resumoDosEquipamentos,
  type Equipamento,
  type FiltroStatus,
  type PessoaDoControle,
  type StatusEquipamento,
} from '../lib'

/**
 * CONTROLE DE EQUIPAMENTOS — o que cada pessoa recebeu ao entrar e o que
 * devolveu ao sair (0109).
 *
 * RH, C-Level e a função Financeiro alcançam a tela, e os três fazem as mesmas
 * coisas nela: registrar a entrega, dar a baixa, editar e excluir. A barreira
 * de verdade é o `requireAcesso` de `/api/equipamentos`.
 *
 * TUDO PASSA PELO BACKEND, inclusive a leitura: a função Financeiro é
 * `colaborador` no papel, e a policy de `profiles` não lhe devolveria o nome
 * de mais ninguém.
 */

const MSG_ERRO = 'Não consegui salvar. Tente de novo.'

function mensagem(e: unknown): string {
  return e instanceof Error ? e.message : MSG_ERRO
}

const PILL_DO_STATUS: Record<StatusEquipamento, 'info' | 'ok' | 'bad'> = {
  em_uso: 'info',
  devolvido: 'ok',
  nao_devolvido: 'bad',
}

const OPCOES_ESTADO = ESTADOS_EQUIPAMENTO.map((e) => ({ valor: e, label: ESTADO_LABEL[e] }))

function plural(n: number, um: string, varios: string): string {
  return `${n} ${n === 1 ? um : varios}`
}

export default function EquipamentosPage() {
  const [equipamentos, setEquipamentos] = useState<Equipamento[]>([])
  const [pessoas, setPessoas] = useState<PessoaDoControle[]>([])
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState('')
  const [status, setStatus] = useState<FiltroStatus>('todos')
  const [editando, setEditando] = useState<Equipamento | 'novo' | null>(null)
  const [dandoBaixa, setDandoBaixa] = useState<Equipamento | null>(null)
  const [toastMsg, setToastMsg] = useState('')
  const toastTimer = useRef<number | undefined>(undefined)

  const avisar = useCallback((msg: string) => {
    setToastMsg(msg)
    window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToastMsg(''), 3200)
  }, [])

  const recarregar = useCallback(async () => {
    try {
      const resp = await apiFetch<{ equipamentos: Equipamento[]; pessoas: PessoaDoControle[] }>(
        '/api/equipamentos',
      )
      setEquipamentos(resp.equipamentos ?? [])
      setPessoas(resp.pessoas ?? [])
      setErro('')
    } catch (e) {
      setErro(mensagem(e))
    } finally {
      setCarregando(false)
    }
  }, [])

  useEffect(() => {
    void recarregar()
    return () => window.clearTimeout(toastTimer.current)
  }, [recarregar])

  const porId = useMemo(() => new Map(pessoas.map((p) => [p.id, p])), [pessoas])
  /* `porId` na dependência, e não as closures do catálogo: elas são novas a
     cada render e remontariam o catálogo a cada tecla digitada na pílula. */
  const colunasDaBusca = useMemo(() => colunasDosEquipamentos(porId), [porId])
  const b = useBuscaNaColuna(colunasDaBusca)
  /*
   * A ORDEM DAS ETAPAS: situação, depois busca, depois ordenação.
   *
   * O recorte de situação delimita o assunto — procurar "notebook" dentro dos
   * não devolvidos é outra pergunta que procurar no acervo inteiro. Invertido,
   * o "nada encontrado" mentiria sobre qual dos dois filtros esvaziou a tabela.
   */
  const lista = b.aplicar(
    useMemo(
      () => equipamentos.filter((e) => status === 'todos' || e.status === status),
      [equipamentos, status],
    ),
  )
  const resumo = useMemo(() => resumoDosEquipamentos(equipamentos, porId), [equipamentos, porId])
  const filtrando = b.buscando || status !== 'todos'

  async function baixarTermo(e: Equipamento) {
    try {
      const { url } = await apiFetch<{ url: string }>(`/api/equipamentos/${e.id}/termo`)
      window.open(url, '_blank', 'noopener')
    } catch (err) {
      avisar(mensagem(err))
    }
  }

  async function excluir(e: Equipamento) {
    const nome = porId.get(e.user_id)?.nome ?? 'esta pessoa'
    if (
      !window.confirm(
        `Excluir "${e.descricao}" de ${nome}? Use só para registro feito por engano — o item que não voltou se marca "Não devolvido".`,
      )
    ) {
      return
    }
    try {
      await apiFetch(`/api/equipamentos/${e.id}`, { method: 'DELETE' })
      avisar('Equipamento excluído.')
      await recarregar()
    } catch (err) {
      avisar(mensagem(err))
    }
  }

  return (
    <div className="wrap">
      <PageHead
        title="Controle de equipamentos"
        subtitle="O que cada pessoa recebeu na entrada e o que devolveu na saída. A aba Saída do Cadastro mostra a mesma lista."
        right={
          <Button variant="pri" onClick={() => setEditando('novo')}>
            <Plus size={16} /> Registrar entrega
          </Button>
        }
      />

      <Block
        number={<Laptop size={15} />}
        title="Equipamentos"
        subtitle="Um item por linha, da entrega à devolução"
        headerRight={
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, justifyContent: 'flex-end' }}>
            <Tag>{`${resumo.emUso} em uso`}</Tag>
            <Tag>{plural(resumo.devolvidos, 'devolvido', 'devolvidos')}</Tag>
            {resumo.naoDevolvidos > 0 && (
              <Pill variant="bad">
                {`${plural(resumo.naoDevolvidos, 'não devolvido', 'não devolvidos')} · ${formatarBRL(resumo.valorNaoDevolvido)}`}
              </Pill>
            )}
            {resumo.comQuemSaiu > 0 && (
              <Pill variant="bad">{`${resumo.comQuemSaiu} com quem já saiu`}</Pill>
            )}
          </div>
        }
      >
        {/* O CAMPO DE BUSCA SAIU DAQUI e virou a pílula acima da tabela. Era
            uma busca global ("Pessoa, setor, equipamento ou nº de série"), e a
            troca por busca-por-coluna é a mesma que as outras tabelas do portal
            fizeram — ver o cabeçalho de `buscaNaTabela.ts`. A Situação fica:
            ela é recorte de três opções, não texto a digitar. */}
        <div className="cad-filtros">
          <Field label="Situação" htmlFor="filtro-situacao">
            <Select
              id="filtro-situacao"
              value={status}
              onChange={(v) => setStatus(v as FiltroStatus)}
              opcoes={[
                { valor: 'todos', label: 'Todas' },
                ...STATUS_EQUIPAMENTO.map((s) => ({ valor: s, label: STATUS_LABEL[s] })),
              ]}
            />
          </Field>
          {filtrando && (
            <Button
              variant="ghost"
              onClick={() => {
                /* Limpa os DOIS: um "Limpar filtros" que deixasse texto na
                   pílula devolveria uma tabela ainda filtrada depois de dizer
                   que limpou. */
                b.setBusca('')
                setStatus('todos')
              }}
            >
              Limpar filtros
            </Button>
          )}
        </div>

        {erro && <p className="login-err">{erro}</p>}

        <BuscaNaColuna {...b.props} />

        <Table scroll>
          {/* `th-ordenavel` é o que faz o cabeçalho continuar sendo cabeçalho no
              celular, em vez de virar a primeira linha do cartão. "Ação" vai em
              `extras`: é botão, e ordenar por ela não responde nada. */}
          <thead className="th-ordenavel">
            <CabecalhoOrdenavel {...b.cabecalho} extras={<th>Ação</th>} />
          </thead>
          <tbody>
            {carregando && <EsqueletoDeTabela colunas={7} rotulo="Carregando os equipamentos…" />}
            {!carregando && lista.length === 0 && (
              <tr>
                <td colSpan={7} style={{ textAlign: 'center', padding: 18, color: 'var(--muted)' }}>
                  {b.buscando
                    ? `Nada encontrado em ${b.rotuloDaColuna} para “${b.busca.trim()}”.`
                    : filtrando
                      ? 'Nenhum equipamento com esse filtro.'
                      : 'Nenhum equipamento registrado ainda.'}
                </td>
              </tr>
            )}
            {lista.map((e) => {
              const p = porId.get(e.user_id)
              return (
                <tr key={e.id}>
                  <td>
                    {p?.nome ?? '—'}
                    <div style={{ fontSize: 11, color: 'var(--muted)' }}>
                      {[p?.setor, p?.cargo].filter(Boolean).join(' · ') || '—'}
                    </div>
                    {p?.desligado_em != null && (
                      <div style={{ fontSize: 11, color: 'var(--bad, #b42318)' }}>
                        {`Saiu em ${formatarData(p.desligado_em)}`}
                      </div>
                    )}
                  </td>
                  <td>
                    {e.descricao}
                    {e.quantidade > 1 && <span style={{ color: 'var(--muted)' }}>{` × ${e.quantidade}`}</span>}
                    {e.numero_serie && (
                      <div style={{ fontSize: 11, color: 'var(--muted)' }}>{`Nº ${e.numero_serie}`}</div>
                    )}
                  </td>
                  <td className="num">{formatarBRL(e.valor)}</td>
                  <td>
                    {e.entregue_em == null ? (
                      <span style={{ fontSize: 11.5, color: 'var(--muted)' }}>Não registrado na entrada</span>
                    ) : (
                      <>
                        <span className="num">{formatarData(e.entregue_em)}</span>
                        {e.estado_entrega && (
                          <div style={{ fontSize: 11, color: 'var(--muted)' }}>
                            {ESTADO_LABEL[e.estado_entrega]}
                          </div>
                        )}
                      </>
                    )}
                  </td>
                  <td>
                    {e.termo_path ? (
                      <SmallButton
                        tone="neutral"
                        aria-label={`Baixar termo de ${e.descricao}`}
                        onClick={() => void baixarTermo(e)}
                      >
                        Baixar
                      </SmallButton>
                    ) : (
                      <span style={{ color: 'var(--muted)' }}>—</span>
                    )}
                  </td>
                  <td>
                    <Pill variant={PILL_DO_STATUS[e.status]}>{STATUS_LABEL[e.status]}</Pill>
                    {e.status === 'devolvido' && (
                      <div style={{ fontSize: 11, color: 'var(--muted)' }}>
                        {`em ${formatarData(e.devolvido_em)}`}
                        {e.estado_devolucao && ` · ${ESTADO_LABEL[e.estado_devolucao]}`}
                      </div>
                    )}
                  </td>
                  <td>
                    <div className="act">
                      <SmallButton
                        tone="approve"
                        aria-label={
                          e.status === 'em_uso'
                            ? `Registrar devolução de ${e.descricao}`
                            : `Alterar situação de ${e.descricao}`
                        }
                        onClick={() => setDandoBaixa(e)}
                      >
                        {e.status === 'em_uso' ? 'Devolução' : 'Situação'}
                      </SmallButton>
                      <SmallButton
                        tone="neutral"
                        aria-label={`Editar ${e.descricao}`}
                        onClick={() => setEditando(e)}
                      >
                        <Pencil size={13} />
                      </SmallButton>
                      <SmallButton
                        tone="reject"
                        aria-label={`Excluir ${e.descricao}`}
                        onClick={() => void excluir(e)}
                      >
                        <Trash2 size={13} />
                      </SmallButton>
                    </div>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </Table>
      </Block>

      {editando != null && (
        <ModalEntrega
          equipamento={editando === 'novo' ? null : editando}
          pessoas={pessoas}
          aoFechar={() => setEditando(null)}
          aoSalvar={async (texto) => {
            setEditando(null)
            avisar(texto)
            await recarregar()
          }}
        />
      )}

      {dandoBaixa != null && (
        <ModalDevolucao
          equipamento={dandoBaixa}
          pessoa={porId.get(dandoBaixa.user_id) ?? null}
          aoFechar={() => setDandoBaixa(null)}
          aoSalvar={async (texto) => {
            setDandoBaixa(null)
            avisar(texto)
            await recarregar()
          }}
        />
      )}

      <Toast show={toastMsg !== ''}>{toastMsg}</Toast>
    </div>
  )
}

/* ───────────────────── A entrega: registrar e editar ───────────────────── */

/**
 * O MESMO FORMULÁRIO registra e edita. Na edição a pessoa não aparece: trocar
 * o dono de um item seria outra entrega, e se registra como tal.
 *
 * O registro vai em MULTIPART, porque o termo segue junto. A edição vai em
 * JSON, e o termo trocado sobe depois, pela rota própria dele.
 */
function ModalEntrega({
  equipamento,
  pessoas,
  aoFechar,
  aoSalvar,
}: {
  equipamento: Equipamento | null
  pessoas: PessoaDoControle[]
  aoFechar: () => void
  aoSalvar: (texto: string) => Promise<void>
}) {
  const novo = equipamento == null
  const [pessoa, setPessoa] = useState('')
  const [descricao, setDescricao] = useState(equipamento?.descricao ?? '')
  const [quantidade, setQuantidade] = useState(String(equipamento?.quantidade ?? 1))
  const [numeroSerie, setNumeroSerie] = useState(equipamento?.numero_serie ?? '')
  const [valor, setValor] = useState(equipamento?.valor != null ? equipamento.valor.toFixed(2) : '')
  const [entregueEm, setEntregueEm] = useState(novo ? hojeLocal() : (equipamento.entregue_em ?? ''))
  const [estado, setEstado] = useState<string>(equipamento?.estado_entrega ?? '')
  const [observacao, setObservacao] = useState(equipamento?.observacao ?? '')
  const [termo, setTermo] = useState<File | null>(null)
  const [erro, setErro] = useState('')
  const [enviando, setEnviando] = useState(false)

  // Quem ainda está na empresa primeiro: é a quem se entrega equipamento.
  const opcoesPessoa = useMemo(
    () =>
      [...pessoas]
        .sort((a, b) => Number(a.desligado_em != null) - Number(b.desligado_em != null))
        .map((p) => ({
          valor: p.id,
          label:
            p.desligado_em != null
              ? `${rotuloDoColaborador(p)} — saiu em ${formatarData(p.desligado_em)}`
              : rotuloDoColaborador(p),
        })),
    [pessoas],
  )

  async function salvar() {
    if (novo && pessoa === '') {
      setErro('Escolha a pessoa que recebeu o equipamento.')
      return
    }
    if (descricao.trim() === '') {
      setErro('Descreva o equipamento.')
      return
    }
    setErro('')
    setEnviando(true)
    try {
      if (novo) {
        const form = new FormData()
        form.append('user_id', pessoa)
        form.append('descricao', descricao.trim())
        form.append('quantidade', quantidade)
        if (numeroSerie.trim() !== '') form.append('numero_serie', numeroSerie.trim())
        if (valor !== '') form.append('valor', valor)
        if (entregueEm !== '') form.append('entregue_em', entregueEm)
        if (estado !== '') form.append('estado_entrega', estado)
        if (observacao.trim() !== '') form.append('observacao', observacao.trim())
        if (termo != null) form.append('termo', termo)
        await apiFetch('/api/equipamentos', { method: 'POST', body: form })
        await aoSalvar('Entrega registrada.')
      } else {
        await apiFetch(`/api/equipamentos/${equipamento.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            descricao: descricao.trim(),
            quantidade,
            numero_serie: numeroSerie,
            valor,
            entregue_em: entregueEm,
            estado_entrega: estado,
            observacao,
          }),
        })
        if (termo != null) {
          const form = new FormData()
          form.append('termo', termo)
          await apiFetch(`/api/equipamentos/${equipamento.id}/termo`, { method: 'POST', body: form })
        }
        await aoSalvar('Equipamento atualizado.')
      }
    } catch (e) {
      setErro(mensagem(e))
    } finally {
      setEnviando(false)
    }
  }

  return (
    <Modal
      open
      title={novo ? 'Registrar entrega' : `Editar — ${equipamento.descricao}`}
      subtitle={novo ? 'O item fica com a pessoa até a baixa na saída' : undefined}
      onClose={aoFechar}
    >
      {erro && <p className="login-err">{erro}</p>}
      <div className="grid">
        {novo && (
          <Field label="Pessoa" required htmlFor="eq-pessoa">
            <Select
              id="eq-pessoa"
              value={pessoa}
              onChange={setPessoa}
              opcoes={opcoesPessoa}
              placeholder="Escolha a pessoa"
            />
          </Field>
        )}
        <Field label="Equipamento" required htmlFor="eq-descricao">
          <input
            id="eq-descricao"
            value={descricao}
            onChange={(e) => setDescricao(e.target.value)}
            placeholder="Notebook Dell, crachá, chip..."
          />
        </Field>
        <Field label="Quantidade" htmlFor="eq-quantidade">
          <input
            id="eq-quantidade"
            type="number"
            min={1}
            value={quantidade}
            onChange={(e) => setQuantidade(e.target.value)}
          />
        </Field>
        <Field label="Nº de série / patrimônio" hint="· opcional" htmlFor="eq-serie">
          <input id="eq-serie" value={numeroSerie} onChange={(e) => setNumeroSerie(e.target.value)} />
        </Field>
        <Field label="Valor unitário" hint="· opcional" htmlFor="eq-valor">
          <InputMoeda id="eq-valor" valor={valor} placeholder="0" aoMudar={setValor} />
        </Field>
        <Field label="Data da entrega" hint="· vazio = não registrado na entrada" htmlFor="eq-entregue-em">
          <input
            id="eq-entregue-em"
            type="date"
            value={entregueEm}
            onChange={(e) => setEntregueEm(e.target.value)}
          />
        </Field>
        <Field label="Estado na entrega" hint="· opcional" htmlFor="eq-estado">
          <Select
            id="eq-estado"
            value={estado}
            onChange={setEstado}
            opcoes={OPCOES_ESTADO}
            placeholder="Não informado"
          />
        </Field>
        <Field
          label="Termo de entrega"
          hint={equipamento?.termo_nome ? `· atual: ${equipamento.termo_nome}` : '· PDF ou imagem'}
          htmlFor="eq-termo"
        >
          <CampoArquivo
            id="eq-termo"
            accept="application/pdf,image/*"
            arquivo={termo}
            onEscolher={setTermo}
            rotulo={equipamento?.termo_path ? 'Trocar termo' : 'Escolher termo'}
            vazio={equipamento?.termo_path ? 'Mantém o atual' : 'Nenhum termo'}
            disabled={enviando}
          />
        </Field>
      </div>
      <div className="f full" style={{ marginTop: 16 }}>
        <label htmlFor="eq-observacao">
          Observação <span className="hint">· opcional</span>
        </label>
        <textarea
          id="eq-observacao"
          value={observacao}
          onChange={(e) => setObservacao(e.target.value)}
          rows={2}
        />
      </div>
      <div style={{ marginTop: 16, display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
        <Button variant="ghost" onClick={aoFechar} disabled={enviando}>
          Cancelar
        </Button>
        <Button variant="pri" onClick={() => void salvar()} disabled={enviando}>
          Salvar entrega
        </Button>
      </div>
    </Modal>
  )
}

/* ────────────────────────── A devolução (baixa) ────────────────────────── */

/**
 * Data e estado só existem no item devolvido — os campos somem nos outros
 * dois estados, e o servidor recusa a combinação de qualquer jeito.
 */
function ModalDevolucao({
  equipamento,
  pessoa,
  aoFechar,
  aoSalvar,
}: {
  equipamento: Equipamento
  pessoa: PessoaDoControle | null
  aoFechar: () => void
  aoSalvar: (texto: string) => Promise<void>
}) {
  const [status, setStatus] = useState<StatusEquipamento>(
    equipamento.status === 'em_uso' ? 'devolvido' : equipamento.status,
  )
  const [devolvidoEm, setDevolvidoEm] = useState(equipamento.devolvido_em ?? hojeLocal())
  const [estado, setEstado] = useState<string>(equipamento.estado_devolucao ?? '')
  const [erro, setErro] = useState('')
  const [enviando, setEnviando] = useState(false)

  async function salvar() {
    if (status === 'devolvido' && devolvidoEm === '') {
      setErro('Informe a data da devolução.')
      return
    }
    setErro('')
    setEnviando(true)
    try {
      const corpo =
        status === 'devolvido'
          ? { status, devolvido_em: devolvidoEm, estado_devolucao: estado === '' ? null : estado }
          : { status }
      await apiFetch(`/api/equipamentos/${equipamento.id}`, {
        method: 'PATCH',
        body: JSON.stringify(corpo),
      })
      await aoSalvar(status === 'devolvido' ? 'Devolução registrada.' : 'Situação atualizada.')
    } catch (e) {
      setErro(mensagem(e))
    } finally {
      setEnviando(false)
    }
  }

  return (
    <Modal
      open
      title={`Devolução — ${equipamento.descricao}`}
      subtitle={pessoa?.nome ?? undefined}
      onClose={aoFechar}
    >
      {erro && <p className="login-err">{erro}</p>}
      <div className="grid">
        <Field label="Situação do item" htmlFor="dev-status">
          <Select
            id="dev-status"
            value={status}
            onChange={(v) => setStatus(v as StatusEquipamento)}
            opcoes={STATUS_EQUIPAMENTO.map((s) => ({ valor: s, label: STATUS_LABEL[s] }))}
          />
        </Field>
        {status === 'devolvido' && (
          <>
            <Field label="Data da devolução" required htmlFor="dev-data">
              <input
                id="dev-data"
                type="date"
                value={devolvidoEm}
                onChange={(e) => setDevolvidoEm(e.target.value)}
              />
            </Field>
            <Field label="Estado na devolução" hint="· opcional" htmlFor="dev-estado">
              <Select
                id="dev-estado"
                value={estado}
                onChange={setEstado}
                opcoes={OPCOES_ESTADO}
                placeholder="Não informado"
              />
            </Field>
          </>
        )}
      </div>
      {status === 'nao_devolvido' && (
        <p style={{ margin: '12px 0 0', fontSize: 12.5, color: 'var(--bad, #b42318)' }}>
          O item fica registrado como dívida em aberto, para o Financeiro descontar ou cobrar.
        </p>
      )}
      <div style={{ marginTop: 16, display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
        <Button variant="ghost" onClick={aoFechar} disabled={enviando}>
          Cancelar
        </Button>
        <Button variant="pri" onClick={() => void salvar()} disabled={enviando}>
          Salvar devolução
        </Button>
      </div>
    </Modal>
  )
}
