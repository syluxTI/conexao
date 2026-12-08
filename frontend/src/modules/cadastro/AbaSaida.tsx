import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  ArrowRight,
  ClipboardCheck,
  FileSignature,
  Laptop,
  LogOut,
  MessagesSquare,
  Plus,
  Send,
  Settings2,
  Trash2,
} from 'lucide-react'
import {
  Block,
  BuscaNaColuna,
  Button,
  CabecalhoOrdenavel,
  Field,
  Modal,
  Paginacao,
  Pill,
  SmallButton,
  Table,
  Tag,
} from '../../shared/components'
import { useBuscaNaColuna } from '../../shared/hooks/useBuscaNaColuna'
import { paginar } from '../../shared/lib/paginacao'
import { COLUNAS_DO_OFFBOARDING } from './buscaNaTabela'
import type { LinhaDoOffboarding } from './buscaNaTabela'
import { apiFetch } from '../../shared/services/api'
import { supabase } from '../../shared/services/supabaseClient'
import {
  equipamentosEmAberto,
  VENCIMENTO_PADRAO_DIAS,
  progressoDaSaida,
  RESPONSAVEIS_SAIDA,
  RESPONSAVEL_LABEL,
  saidaConcluida,
  STATUS_EQUIPAMENTO,
  STATUS_EQUIPAMENTO_LABEL,
  STATUS_ITEM_LABEL,
  STATUS_ITEM_SAIDA,
  type DistratoResumo,
  type EquipamentoSaida,
  type ItemModeloSaida,
  type RescisaoResumo,
  type ItemSaida,
  type ResponsavelSaida,
  type StatusEquipamento,
  type StatusItemSaida,
} from './saida'
import {
  formatarBRL,
  formatarData,
  MOTIVO_LABEL,
  type Desligamento,
  type Prestador,
} from './lib'
import { rotuloDoStatus } from '../../shared/lib/premiacoes'
import { somarDiasCorridos } from '../../shared/lib/datas'

/**
 * ABA SAÍDA — o processo entre o botão "Desligar" e o fim.
 *
 * Fica em arquivo próprio, e é a única aba do Cadastro que fica: ela sozinha
 * tem lista, painel por pessoa e um editor de modelo, e `CadastroPage.tsx` já
 * passa de três mil linhas. O precedente de componente de módulo em arquivo
 * separado é o `blog/EditorRicoInterno.tsx`.
 *
 * QUEM ESCREVE É SÓ O RH. O C-Level enxerga tudo e não opera — a mesma
 * assimetria que já vale na ficha, e a mesma que as rotas do backend impõem.
 * O que a tela esconde é conveniência; a barreira que vale é a do servidor.
 */

const MSG_ERRO = 'Não consegui salvar. Tente de novo.'

function mensagem(e: unknown): string {
  return e instanceof Error ? e.message : MSG_ERRO
}

type VistaDoOffboarding = 'andamento' | 'concluidos'

const POR_PAGINA = 10

const TOM_DO_EQUIPAMENTO: Record<StatusEquipamento, string> = {
  em_uso: 'aviso',
  nao_devolvido: 'erro',
  devolvido: 'ok',
}

function ProximoPasso({
  emAndamento,
  concluidas,
  ehRh,
}: {
  emAndamento: number
  concluidas: number
  ehRh: boolean
}) {
  const total = emAndamento + concluidas
  return (
    <section className="off-proximo" aria-label="Próximo passo do offboarding">
      <ol className="off-trilha">
        <li className="feito">
          <span className="off-ponto">
            <ClipboardCheck size={14} aria-hidden="true" />
          </span>
          <div>
            <strong>Checklist e devolução</strong>
            <small>
              {total === 0
                ? 'Nenhuma saída registrada'
                : `${concluidas} de ${total} ${total === 1 ? 'concluída' : 'concluídas'}`}
            </small>
          </div>
        </li>
        <li className="feito">
          <span className="off-ponto">
            <FileSignature size={14} aria-hidden="true" />
          </span>
          <div>
            <strong>Distrato e quitação</strong>
            <small>Termo e acerto final, na aba Distrato</small>
          </div>
        </li>
        <li className="agora">
          <span className="off-ponto">
            <MessagesSquare size={14} aria-hidden="true" />
          </span>
          <div>
            <strong>Entrevista de desligamento</strong>
            <small>Ouvir quem saiu fecha o ciclo</small>
          </div>
        </li>
      </ol>
      {ehRh && (
        <a className="off-cta" href="/pesquisas">
          Entrevista de desligamento
          <ArrowRight size={15} aria-hidden="true" />
        </a>
      )}
    </section>
  )
}

export function AbaSaida({
  desligados,
  desligamentos,
  itensPorPessoa,
  equipamentosPorPessoa,
  ehRh,
  recarregar,
  avisar,
}: {
  desligados: Prestador[]
  desligamentos: Record<string, Desligamento>
  itensPorPessoa: Record<string, ItemSaida[]>
  equipamentosPorPessoa: Record<string, EquipamentoSaida[]>
  ehRh: boolean
  recarregar: () => Promise<void>
  avisar: (texto: string) => void
}) {
  const [vista, setVista] = useState<VistaDoOffboarding>('andamento')
  const [pagina, setPagina] = useState(1)
  const [conduzindo, setConduzindo] = useState<string | null>(null)
  const [editandoModelo, setEditandoModelo] = useState(false)
  const [abrindo, setAbrindo] = useState<string | null>(null)
  const [erro, setErro] = useState('')
  const [rescisoes, setRescisoes] = useState<Record<string, RescisaoResumo>>({})
  const [distratos, setDistratos] = useState<Record<string, DistratoResumo>>({})

  /*
   * O LADO FINANCEIRO DA SAÍDA, carregado aqui e não em `CadastroPage`.
   *
   * A rescisão é DERIVADA a cada consulta (0072) e só sai por rota autenticada;
   * o distrato é uma linha de `solicitacoes_financeiras`, que o RLS da 0056 já
   * libera ao RH. São as duas únicas leituras do Cadastro que não cabem no
   * `recarregar()` da página — uma por não ser tabela, a outra por ser de outro
   * módulo — e ficam ao lado de quem as usa.
   */
  const carregarFinanceiro = useCallback(async () => {
    try {
      const [resp, distratoRes] = await Promise.all([
        apiFetch<{ rescisoes: RescisaoResumo[] }>('/api/financeiro/rescisoes'),
        supabase
          .from('solicitacoes_financeiras')
          .select('id, beneficiario_id, valor, status, vencimento_dias, vencimento_em')
          .eq('tipo', 'distrato')
          .is('excluida_em', null),
      ])
      const porPessoa: Record<string, RescisaoResumo> = {}
      for (const r of resp.rescisoes ?? []) porPessoa[r.user_id] = r
      setRescisoes(porPessoa)

      const abertos: Record<string, DistratoResumo> = {}
      for (const d of (distratoRes.data ?? []) as DistratoResumo[]) {
        if (d.beneficiario_id != null) abertos[d.beneficiario_id] = d
      }
      setDistratos(abertos)
    } catch {
      /*
       * SILÊNCIO DE PROPÓSITO. Sem a rescisão o formulário do distrato abre em
       * branco e o RH digita o valor — o fluxo continua. Um erro vermelho no
       * topo da aba diria que o checklist falhou, que é o que ela faz de
       * verdade, e por um número que é só uma sugestão.
       */
    }
  }, [])

  useEffect(() => {
    void carregarFinanceiro()
  }, [carregarFinanceiro])

  const linhas = useMemo<LinhaDoOffboarding[]>(
    () =>
      desligados.map((p) => ({
        prestador: p,
        itens: itensPorPessoa[p.id] ?? [],
        equipamentos: equipamentosPorPessoa[p.id] ?? [],
      })),
    [desligados, itensPorPessoa, equipamentosPorPessoa],
  )
  const concluidas = useMemo(
    () => linhas.filter((l) => saidaConcluida(l.itens, l.equipamentos)),
    [linhas],
  )
  const emAndamento = useMemo(
    () => linhas.filter((l) => !saidaConcluida(l.itens, l.equipamentos)),
    [linhas],
  )
  const daVista = vista === 'andamento' ? emAndamento : concluidas

  const b = useBuscaNaColuna(COLUNAS_DO_OFFBOARDING)
  const lista = b.aplicar(daVista)
  const fatia = paginar(lista, pagina, POR_PAGINA)
  const exibidas = fatia.itens

  function trocarVista(nova: VistaDoOffboarding) {
    setVista(nova)
    setPagina(1)
  }

  async function abrir(id: string) {
    setErro('')
    setAbrindo(id)
    try {
      await apiFetch(`/api/saida/${id}/abrir`, { method: 'POST' })
      await recarregar()
      avisar('Checklist de saída aberto.')
      setConduzindo(id)
    } catch (e) {
      setErro(mensagem(e))
    } finally {
      setAbrindo(null)
    }
  }

  const pessoaConduzida = desligados.find((p) => p.id === conduzindo) ?? null

  return (
    <>
      <Block
        number={<LogOut size={15} />}
        title="Offboarding"
        subtitle="Saída dos prestadores: checklist, devolução de equipamentos e o próximo passo"
        headerRight={
          <>
            <Tag>
              {b.filtrando ? `${lista.length} de ${daVista.length}` : `${desligados.length} saídas`}
            </Tag>
            {ehRh && (
              <Button variant="ghost" onClick={() => setEditandoModelo(true)}>
                <Settings2 size={14} /> Editar modelo do checklist
              </Button>
            )}
          </>
        }
      >
        <div className="off-topo">
          <div className="off-alternador" role="tablist" aria-label="Vista do offboarding">
            <span className="off-cursor" data-vista={vista} aria-hidden="true" />
            <button
              type="button"
              role="tab"
              aria-selected={vista === 'andamento'}
              className={`off-vista${vista === 'andamento' ? ' on' : ''}`}
              onClick={() => trocarVista('andamento')}
            >
              Em andamento
              <span className="off-vista-conta">{emAndamento.length}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={vista === 'concluidos'}
              className={`off-vista${vista === 'concluidos' ? ' on' : ''}`}
              onClick={() => trocarVista('concluidos')}
            >
              Concluídos
              <span className="off-vista-conta">{concluidas.length}</span>
            </button>
          </div>
          <BuscaNaColuna
            {...b.props}
            aoBuscar={(v) => {
              b.setBusca(v)
              setPagina(1)
            }}
            aoTrocarColuna={(c) => {
              b.setColuna(c)
              setPagina(1)
            }}
          />
        </div>

        {erro && <p className="login-err">{erro}</p>}

        <div className="off-tabela">
          <Table>
            <thead className="th-ordenavel">
              <CabecalhoOrdenavel {...b.cabecalho} extras={<th>Ação</th>} />
            </thead>
            <tbody>
              {daVista.length === 0 && (
                <tr>
                  <td colSpan={4} style={{ textAlign: 'center', padding: 18, color: 'var(--muted)' }}>
                    {vista === 'andamento'
                      ? 'Nenhuma saída em andamento.'
                      : 'Ninguém concluiu o checklist e devolveu tudo ainda.'}
                  </td>
                </tr>
              )}
              {daVista.length > 0 && lista.length === 0 && (
                <tr>
                  <td colSpan={4} style={{ textAlign: 'center', padding: 18, color: 'var(--muted)' }}>
                    Nenhum prestador encontrado com essa busca.{' '}
                    <Button variant="ghost" onClick={b.limparFiltros}>
                      Limpar filtros
                    </Button>
                  </td>
                </tr>
              )}
              {exibidas.map(({ prestador: p, itens, equipamentos }) => {
                const progresso = progressoDaSaida(itens)
                const emAberto = equipamentosEmAberto(equipamentos)
                return (
                  <tr key={p.id}>
                    <td>
                      <span className="off-nome">{p.nome ?? '—'}</span>
                      <div style={{ fontSize: 11, color: 'var(--muted)' }}>{p.cargo ?? '—'}</div>
                    </td>
                    <td>
                      {itens.length === 0 ? (
                        <span style={{ color: 'var(--muted)' }}>Não aberto</span>
                      ) : progresso.concluida ? (
                        <Pill variant="ok">{`${progresso.resolvidos}/${progresso.total} concluídas`}</Pill>
                      ) : (
                        <Pill variant="rev">{`${progresso.resolvidos}/${progresso.total} etapas`}</Pill>
                      )}
                    </td>
                    <td>
                      <div className="off-devolucao">
                        {emAberto.length === 0 ? (
                          <span style={{ color: 'var(--muted)' }}>Nada em aberto</span>
                        ) : (
                          <Pill variant="bad">{`${emAberto.length} em aberto`}</Pill>
                        )}
                        {equipamentos.length > 0 && (
                          <div className="off-chips">
                            {equipamentos.map((e) => (
                              <span
                                key={e.id}
                                className={`off-chip ${TOM_DO_EQUIPAMENTO[e.status]}`}
                                title={STATUS_EQUIPAMENTO_LABEL[e.status]}
                              >
                                {e.descricao}
                                <b>×{e.quantidade}</b>
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    </td>
                    <td>
                      <div className="act">
                        {itens.length === 0 && ehRh ? (
                          <SmallButton
                            tone="approve"
                            disabled={abrindo === p.id}
                            onClick={() => abrir(p.id)}
                          >
                            {abrindo === p.id ? 'Abrindo...' : 'Abrir checklist'}
                          </SmallButton>
                        ) : (
                          <SmallButton tone="neutral" onClick={() => setConduzindo(p.id)}>
                            Conduzir
                          </SmallButton>
                        )}
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </Table>
        </div>

        <Paginacao
          pagina={fatia.pagina}
          totalPaginas={fatia.totalPaginas}
          total={lista.length}
          porPagina={POR_PAGINA}
          aoIrPara={setPagina}
        />
      </Block>

      <ProximoPasso
        emAndamento={emAndamento.length}
        concluidas={concluidas.length}
        ehRh={ehRh}
      />

      {pessoaConduzida && (
        <PainelDaSaida
          prestador={pessoaConduzida}
          desligamento={desligamentos[pessoaConduzida.id]}
          itens={itensPorPessoa[pessoaConduzida.id] ?? []}
          equipamentos={equipamentosPorPessoa[pessoaConduzida.id] ?? []}
          rescisao={rescisoes[pessoaConduzida.id] ?? null}
          distrato={distratos[pessoaConduzida.id] ?? null}
          ehRh={ehRh}
          recarregar={recarregar}
          recarregarFinanceiro={carregarFinanceiro}
          avisar={avisar}
          aoFechar={() => setConduzindo(null)}
        />
      )}

      {editandoModelo && (
        <ModalModelo avisar={avisar} aoFechar={() => setEditandoModelo(false)} />
      )}
    </>
  )
}

/* ──────────────────── O painel de uma saída (RH conduz) ─────────────────── */

function PainelDaSaida({
  prestador,
  desligamento,
  itens,
  equipamentos,
  rescisao,
  distrato,
  ehRh,
  recarregar,
  recarregarFinanceiro,
  avisar,
  aoFechar,
}: {
  prestador: Prestador
  desligamento: Desligamento | undefined
  itens: ItemSaida[]
  equipamentos: EquipamentoSaida[]
  rescisao: RescisaoResumo | null
  distrato: DistratoResumo | null
  ehRh: boolean
  recarregar: () => Promise<void>
  recarregarFinanceiro: () => Promise<void>
  avisar: (texto: string) => void
  aoFechar: () => void
}) {
  const [erro, setErro] = useState('')
  const [salvando, setSalvando] = useState(false)
  const [novoEquipamento, setNovoEquipamento] = useState('')
  const [quantidade, setQuantidade] = useState('1')

  const progresso = progressoDaSaida(itens)
  const emAberto = equipamentosEmAberto(equipamentos)

  /** Toda escrita desta tela: manda, recarrega, e mostra o erro na tela. */
  const enviar = useCallback(
    async (rota: string, options: RequestInit, sucesso: string) => {
      setErro('')
      setSalvando(true)
      try {
        await apiFetch(rota, options)
        await recarregar()
        avisar(sucesso)
      } catch (e) {
        setErro(mensagem(e))
      } finally {
        setSalvando(false)
      }
    },
    [recarregar, avisar],
  )

  async function acrescentar() {
    const descricao = novoEquipamento.trim()
    if (descricao === '') {
      setErro('Descreva o equipamento a devolver.')
      return
    }
    // A rota do Controle de equipamentos (0109): o item entra na tabela única,
    // sem data de entrega — "não registrado na entrada".
    await enviar(
      '/api/equipamentos',
      {
        method: 'POST',
        body: JSON.stringify({
          user_id: prestador.id,
          descricao,
          quantidade: Number(quantidade) || 1,
        }),
      },
      'Equipamento acrescentado.',
    )
    setNovoEquipamento('')
    setQuantidade('1')
  }

  return (
    <Modal
      open
      title={`Saída — ${prestador.nome ?? 'prestador'}`}
      subtitle={
        desligamento
          ? `Desligado em ${formatarData(desligamento.data)} · ${progresso.resolvidos} de ${progresso.total} etapas`
          : undefined
      }
      onClose={aoFechar}
    >
      {erro && <p className="login-err">{erro}</p>}

      {/* Aviso antes de qualquer coisa: é o que o financeiro vai perguntar. */}
      {emAberto.length > 0 && (
        <p style={{ margin: '0 0 14px', fontSize: 12.5, color: 'var(--bad, #b42318)' }}>
          {emAberto.length === 1
            ? '1 equipamento ainda está com quem saiu.'
            : `${emAberto.length} equipamentos ainda estão com quem saiu.`}
        </p>
      )}

      <Block number={<LogOut size={15} />} title="Checklist de saída" subtitle="Etapas do offboarding">
        {itens.length === 0 ? (
          <p style={{ color: 'var(--muted)', margin: 0 }}>
            O checklist desta saída ainda não foi aberto.
          </p>
        ) : (
          <Table>
            <thead>
              <tr>
                <th>Etapa</th>
                <th>Responsável</th>
                <th>Status</th>
                <th>Observação</th>
              </tr>
            </thead>
            <tbody>
              {itens.map((item) => (
                <tr key={item.id}>
                  <td>
                    {item.titulo}
                    {item.obrigatorio && <span className="req"> *</span>}
                    {item.descricao && (
                      <div style={{ fontSize: 11, color: 'var(--muted)' }}>{item.descricao}</div>
                    )}
                  </td>
                  <td>{item.responsavel ? RESPONSAVEL_LABEL[item.responsavel] : '—'}</td>
                  <td>
                    {ehRh ? (
                      <select
                        aria-label={`Status da etapa ${item.titulo}`}
                        value={item.status}
                        disabled={salvando}
                        onChange={(e) =>
                          enviar(
                            `/api/saida/itens/${item.id}`,
                            {
                              method: 'PATCH',
                              body: JSON.stringify({ status: e.target.value as StatusItemSaida }),
                            },
                            'Etapa atualizada.',
                          )
                        }
                      >
                        {STATUS_ITEM_SAIDA.map((s) => (
                          <option key={s} value={s}>
                            {STATUS_ITEM_LABEL[s]}
                          </option>
                        ))}
                      </select>
                    ) : (
                      STATUS_ITEM_LABEL[item.status]
                    )}
                  </td>
                  <td style={{ fontSize: 11.5, color: 'var(--muted)' }}>
                    {item.observacao ?? '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Block>

      <Block
        number={<Laptop size={15} />}
        title="Equipamentos a devolver"
        subtitle="O que foi entregue na entrada, e o que se acrescentar aqui — o mesmo registro do Controle de equipamentos"
        className="mt-4"
      >
        <Table>
          <thead>
            <tr>
              <th>Item</th>
              <th>Qtd.</th>
              <th>Entregue em</th>
              <th>Status</th>
              {ehRh && <th>Ação</th>}
            </tr>
          </thead>
          <tbody>
            {equipamentos.length === 0 && (
              <tr>
                <td
                  colSpan={ehRh ? 5 : 4}
                  style={{ textAlign: 'center', padding: 14, color: 'var(--muted)' }}
                >
                  Nenhum equipamento registrado para esta pessoa.
                </td>
              </tr>
            )}
            {equipamentos.map((eq) => (
              <tr key={eq.id}>
                <td>
                  {eq.descricao}
                  {eq.numero_serie && (
                    <div style={{ fontSize: 11, color: 'var(--muted)' }}>{`Nº ${eq.numero_serie}`}</div>
                  )}
                </td>
                <td className="num">{eq.quantidade}</td>
                <td>
                  {eq.entregue_em == null ? (
                    <span style={{ fontSize: 11.5, color: 'var(--muted)' }}>Não registrado na entrada</span>
                  ) : (
                    <span className="num">{formatarData(eq.entregue_em)}</span>
                  )}
                </td>
                <td>
                  {ehRh ? (
                    <select
                      aria-label={`Status do equipamento ${eq.descricao}`}
                      value={eq.status}
                      disabled={salvando}
                      onChange={(e) =>
                        enviar(
                          `/api/equipamentos/${eq.id}`,
                          {
                            method: 'PATCH',
                            body: JSON.stringify({ status: e.target.value as StatusEquipamento }),
                          },
                          'Equipamento atualizado.',
                        )
                      }
                    >
                      {STATUS_EQUIPAMENTO.map((s) => (
                        <option key={s} value={s}>
                          {STATUS_EQUIPAMENTO_LABEL[s]}
                        </option>
                      ))}
                    </select>
                  ) : (
                    STATUS_EQUIPAMENTO_LABEL[eq.status]
                  )}
                </td>
                {ehRh && (
                  <td>
                    <SmallButton
                      tone="reject"
                      disabled={salvando}
                      aria-label={`Excluir ${eq.descricao}`}
                      onClick={() =>
                        enviar(
                          `/api/equipamentos/${eq.id}`,
                          { method: 'DELETE' },
                          'Equipamento removido.',
                        )
                      }
                    >
                      <Trash2 size={13} />
                    </SmallButton>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </Table>

        {ehRh && (
          <div className="cad-filtros" style={{ marginTop: 12 }}>
            <Field label="Equipamento" htmlFor="novo-equipamento">
              <input
                id="novo-equipamento"
                value={novoEquipamento}
                onChange={(e) => setNovoEquipamento(e.target.value)}
                placeholder="Notebook Dell, crachá, chip..."
              />
            </Field>
            <Field label="Qtd." htmlFor="qtd-equipamento">
              <input
                id="qtd-equipamento"
                type="number"
                min={1}
                value={quantidade}
                onChange={(e) => setQuantidade(e.target.value)}
              />
            </Field>
            <Button variant="pri" disabled={salvando} onClick={acrescentar}>
              <Plus size={14} /> Acrescentar
            </Button>
          </div>
        )}
      </Block>

      <BlocoDoDistrato
        prestador={prestador}
        desligamento={desligamento}
        rescisao={rescisao}
        distrato={distrato}
        equipamentosEmAberto={emAberto.length}
        ehRh={ehRh}
        recarregarFinanceiro={recarregarFinanceiro}
        avisar={avisar}
      />
    </Modal>
  )
}

/* ─────────────── O distrato: valor, vencimento e a mesa do CFO ──────────── */

/**
 * O ACERTO DA SAÍDA VIRANDO PEDIDO.
 *
 * O valor abre com o total da rescisão já calculado — dias trabalhados mais o
 * que ficou em aberto, menos o adiantado e as faltas — e é EDITÁVEL: o acerto
 * final é negociado, e travar o número obrigaria a corrigir a data de saída
 * para mudar um centavo. O servidor grava o que vier daqui; o que ele NÃO
 * aceita do corpo é a data da saída e o motivo, que ele lê de `desligamentos`.
 */
function BlocoDoDistrato({
  prestador,
  desligamento,
  rescisao,
  distrato,
  equipamentosEmAberto: emAberto,
  ehRh,
  recarregarFinanceiro,
  avisar,
}: {
  prestador: Prestador
  desligamento: Desligamento | undefined
  rescisao: RescisaoResumo | null
  distrato: DistratoResumo | null
  equipamentosEmAberto: number
  ehRh: boolean
  recarregarFinanceiro: () => Promise<void>
  avisar: (texto: string) => void
}) {
  const [valor, setValor] = useState('')
  const [dias, setDias] = useState(String(VENCIMENTO_PADRAO_DIAS))
  const [observacao, setObservacao] = useState('')
  const [erro, setErro] = useState('')
  const [enviando, setEnviando] = useState(false)

  /*
   * O PRÉ-PREENCHIMENTO ACONTECE UMA VEZ, quando a rescisão chega.
   *
   * Sem a dependência em `rescisao`, o campo nasceria vazio (ela é carregada
   * depois da montagem); com o `valor` na lista, cada tecla digitada seria
   * sobrescrita de volta pelo total calculado.
   */
  useEffect(() => {
    if (rescisao != null) setValor(String(rescisao.total))
  }, [rescisao])

  /** 'pendente' não é motivo: é a saída importada cujo porquê ninguém levantou. */
  const motivoPendente = desligamento?.motivo === 'pendente'

  const diasNumero = Number(dias)
  const venceEm =
    desligamento != null && Number.isInteger(diasNumero) && diasNumero > 0
      ? somarDiasCorridos(desligamento.data, diasNumero)
      : null

  async function enviar() {
    setErro('')
    setEnviando(true)
    try {
      await apiFetch('/api/solicitacoes/distratos', {
        method: 'POST',
        body: JSON.stringify({
          beneficiario_id: prestador.id,
          valor: Number(valor),
          vencimento_dias: diasNumero,
          observacao,
          // `data_ocorrencia` e `motivo` NÃO vão daqui: o servidor os lê de
          // `desligamentos`. Mandá-los deixaria a tela empurrar o vencimento
          // para frente por um campo que ninguém confere.
        }),
      })
      await recarregarFinanceiro()
      avisar('Distrato enviado ao CFO.')
    } catch (e) {
      setErro(mensagem(e))
    } finally {
      setEnviando(false)
    }
  }

  return (
    <Block
      number={<FileSignature size={15} />}
      title="Distrato"
      subtitle="Valor, vencimento em dias corridos e assinatura do CFO"
      className="mt-4"
    >
      {distrato != null ? (
        <p style={{ margin: 0 }}>
          {formatarBRL(distrato.valor)} · {rotuloDoStatus(distrato.status, 'distrato')}
          {distrato.vencimento_em != null && ` · vence em ${formatarData(distrato.vencimento_em)}`}
        </p>
      ) : !ehRh ? (
        <p style={{ margin: 0, color: 'var(--muted)' }}>
          Nenhum distrato aberto para esta saída.
        </p>
      ) : motivoPendente ? (
        /*
         * A MESMA BARREIRA EXISTE NO SERVIDOR, e é lá que ela vale. Aqui o que
         * importa é dizer POR QUE não dá e para onde ir — um botão desabilitado
         * sem explicação mandaria o RH procurar o problema no formulário.
         */
        <p style={{ margin: 0 }}>
          A saída está com o motivo <strong>{MOTIVO_LABEL.pendente}</strong>. Defina o motivo
          real na aba Desligados antes de mandar o distrato ao CFO.
        </p>
      ) : (
        <>
          {rescisao != null && (
            <p style={{ margin: '0 0 12px', fontSize: 12.5, color: 'var(--muted)' }}>
              O acerto calculado é de <strong>{formatarBRL(rescisao.total)}</strong>
              {rescisao.a_favor_da_empresa && ' — a favor da empresa'}. Ajuste se o acordo for
              outro.
            </p>
          )}
          {emAberto > 0 && (
            <p style={{ margin: '0 0 12px', fontSize: 12.5 }}>
              Atenção: {emAberto === 1 ? 'há 1 equipamento' : `há ${emAberto} equipamentos`} em
              aberto nesta saída.
            </p>
          )}

          <div className="grid">
            <Field label="Valor do distrato" required htmlFor="valor-distrato">
              <input
                id="valor-distrato"
                type="number"
                step="0.01"
                value={valor}
                onChange={(e) => setValor(e.target.value)}
              />
            </Field>
            <Field
              label="Vencimento"
              required
              htmlFor="dias-distrato"
              hint="dias corridos após a saída"
            >
              <input
                id="dias-distrato"
                type="number"
                min={1}
                value={dias}
                onChange={(e) => setDias(e.target.value)}
              />
            </Field>
          </div>

          {venceEm != null && (
            <p style={{ margin: '0 0 12px', fontSize: 12.5, color: 'var(--muted)' }}>
              Vence em <strong>{formatarData(venceEm)}</strong> — {dias} dias corridos após a
              saída, sem pular fim de semana.
            </p>
          )}

          <Field label="O que está sendo acertado" required htmlFor="obs-distrato">
            <textarea
              id="obs-distrato"
              rows={3}
              value={observacao}
              onChange={(e) => setObservacao(e.target.value)}
              placeholder="Dias trabalhados em setembro, reembolso de 12/09, desconto do notebook..."
            />
          </Field>

          {erro && <p className="login-err">{erro}</p>}

          <Button variant="pri" disabled={enviando} onClick={enviar}>
            <Send size={16} /> {enviando ? 'Enviando...' : 'Enviar ao CFO'}
          </Button>
        </>
      )}
    </Block>
  )
}

/* ───────────────────── O modelo do checklist (só o RH) ──────────────────── */

function ModalModelo({
  avisar,
  aoFechar,
}: {
  avisar: (texto: string) => void
  aoFechar: () => void
}) {
  const [itens, setItens] = useState<ItemModeloSaida[]>([])
  const [titulo, setTitulo] = useState('')
  const [responsavel, setResponsavel] = useState<ResponsavelSaida | ''>('')
  const [obrigatorio, setObrigatorio] = useState(true)
  const [erro, setErro] = useState('')
  const [salvando, setSalvando] = useState(false)

  /*
   * A LEITURA VAI DIRETO AO SUPABASE, como todas as leituras do portal — o RLS
   * da 0079 libera o modelo a RH e C-Level. Só as ESCRITAS passam pelo backend.
   */
  const carregar = useCallback(async () => {
    const { data } = await supabase
      .from('saida_itens_modelo')
      .select('*')
      .eq('ativo', true)
      .order('ordem', { ascending: true })
      .order('created_at', { ascending: true })
    setItens((data ?? []) as ItemModeloSaida[])
  }, [])

  useEffect(() => {
    void carregar()
  }, [carregar])

  async function acrescentar() {
    const limpo = titulo.trim()
    if (limpo === '') {
      setErro('A etapa precisa de um título.')
      return
    }
    setErro('')
    setSalvando(true)
    try {
      await apiFetch('/api/saida/modelo', {
        method: 'POST',
        body: JSON.stringify({
          titulo: limpo,
          responsavel: responsavel === '' ? null : responsavel,
          obrigatorio,
          // No fim da lista. A ordem fina é assunto de arrastar, que esta
          // versão não tem — e um número grande evita empatar com os do seed.
          ordem: (itens.at(-1)?.ordem ?? 0) + 10,
        }),
      })
      await carregar()
      setTitulo('')
      setResponsavel('')
      avisar('Etapa acrescentada ao modelo.')
    } catch (e) {
      setErro(mensagem(e))
    } finally {
      setSalvando(false)
    }
  }

  async function remover(id: string) {
    setErro('')
    setSalvando(true)
    try {
      await apiFetch(`/api/saida/modelo/${id}`, { method: 'DELETE' })
      await carregar()
      avisar('Etapa retirada do modelo.')
    } catch (e) {
      setErro(mensagem(e))
    } finally {
      setSalvando(false)
    }
  }

  return (
    <Modal
      open
      title="Modelo do checklist de saída"
      subtitle="Vale para as PRÓXIMAS saídas — as já abertas ficam como estão"
      onClose={aoFechar}
    >
      {/*
        Não é um detalhe de implementação escapando para a tela: quem edita
        precisa saber que não está reescrevendo o passado. A cópia do título na
        abertura da saída (0079) é justamente o que garante isso.
      */}
      {erro && <p className="login-err">{erro}</p>}

      <Table>
        <thead>
          <tr>
            <th>Etapa</th>
            <th>Responsável</th>
            <th>Obrigatória</th>
            <th>Ação</th>
          </tr>
        </thead>
        <tbody>
          {itens.length === 0 && (
            <tr>
              <td colSpan={4} style={{ textAlign: 'center', padding: 14, color: 'var(--muted)' }}>
                Nenhuma etapa no modelo.
              </td>
            </tr>
          )}
          {itens.map((item) => (
            <tr key={item.id}>
              <td>{item.titulo}</td>
              <td>{item.responsavel ? RESPONSAVEL_LABEL[item.responsavel] : '—'}</td>
              <td>{item.obrigatorio ? 'Sim' : 'Não'}</td>
              <td>
                <SmallButton
                  tone="reject"
                  disabled={salvando}
                  aria-label={`Retirar ${item.titulo} do modelo`}
                  onClick={() => remover(item.id)}
                >
                  <Trash2 size={13} />
                </SmallButton>
              </td>
            </tr>
          ))}
        </tbody>
      </Table>

      <div className="cad-filtros" style={{ marginTop: 12 }}>
        <Field label="Nova etapa" htmlFor="nova-etapa">
          <input
            id="nova-etapa"
            value={titulo}
            onChange={(e) => setTitulo(e.target.value)}
            placeholder="Ex.: devolver o cartão corporativo"
          />
        </Field>
        <Field label="Responsável" htmlFor="responsavel-etapa">
          <select
            id="responsavel-etapa"
            value={responsavel}
            onChange={(e) => setResponsavel(e.target.value as ResponsavelSaida | '')}
          >
            <option value="">Sem responsável</option>
            {RESPONSAVEIS_SAIDA.map((r) => (
              <option key={r} value={r}>
                {RESPONSAVEL_LABEL[r]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Obrigatória" htmlFor="obrigatoria-etapa">
          <select
            id="obrigatoria-etapa"
            value={obrigatorio ? 'sim' : 'nao'}
            onChange={(e) => setObrigatorio(e.target.value === 'sim')}
          >
            <option value="sim">Sim</option>
            <option value="nao">Não</option>
          </select>
        </Field>
        <Button variant="pri" disabled={salvando} onClick={acrescentar}>
          <Plus size={14} /> Acrescentar
        </Button>
      </div>
    </Modal>
  )
}
