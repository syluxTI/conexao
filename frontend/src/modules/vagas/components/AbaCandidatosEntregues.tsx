import { useEffect, useMemo, useState } from 'react'
import { Check, Plus, UserCheck, X } from 'lucide-react'
import {
  Block,
  Button,
  EsqueletoDeTabela,
  SmallButton,
  Table,
} from '../../../shared/components'
import { apiFetch } from '../../../shared/services/api'
import { supabase } from '../../../shared/services/supabaseClient'
import { formatarData } from '../lib'

/**
 * Aba "Candidatos entregues": o que o RH entregou e o que a área respondeu.
 *
 * Leitura direta no Supabase (a policy da 0063 restringe a RH/C-Level);
 * escrita pelo backend, que é quem carimba autor e data da decisão.
 */

export interface CandidatoEntregue {
  id: string
  nome: string
  cargo: string | null
  data_entrega: string
  status: 'pendente' | 'aprovado' | 'reprovado'
  motivo_reprovacao: string | null
  registrado_por: string | null
  decidido_por: string | null
  decidido_em: string | null
  created_at: string
}

const SELO: Record<CandidatoEntregue['status'], { classe: string; texto: string }> = {
  pendente: { classe: 'pend', texto: 'Pendente' },
  aprovado: { classe: 'apr', texto: 'Aprovado' },
  reprovado: { classe: 'rep', texto: 'Reprovado' },
}

interface Props {
  podeGerir: boolean
  avisar: (msg: string) => void
  /** Cargos das vagas abertas, para sugerir no campo sem obrigar. */
  cargosSugeridos: string[]
  aoMudarTotal: (total: number) => void
}

export function AbaCandidatosEntregues({ podeGerir, avisar, cargosSugeridos, aoMudarTotal }: Props) {
  const [lista, setLista] = useState<CandidatoEntregue[]>([])
  /** A primeira leitura: sem ela, a aba abre dizendo que não há candidato. */
  const [carregando, setCarregando] = useState(true)
  const [nome, setNome] = useState('')
  const [cargo, setCargo] = useState('')
  const [data, setData] = useState('')
  const [busca, setBusca] = useState('')
  const [reprovando, setReprovando] = useState('')
  const [motivo, setMotivo] = useState('')
  const [ocupado, setOcupado] = useState(false)

  async function recarregar() {
    const { data: linhas } = await supabase
      .from('candidatos_entregues')
      .select('*')
      .order('data_entrega', { ascending: false })
      .order('created_at', { ascending: false })
    const atual = (linhas ?? []) as CandidatoEntregue[]
    setLista(atual)
    aoMudarTotal(atual.length)
  }

  useEffect(() => {
    void recarregar().finally(() => setCarregando(false))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const filtrados = useMemo(() => {
    const q = busca.trim().toLowerCase()
    if (q === '') return lista
    return lista.filter(
      (c) =>
        c.nome.toLowerCase().includes(q) || (c.cargo ?? '').toLowerCase().includes(q),
    )
  }, [lista, busca])

  async function registrar() {
    if (nome.trim() === '') return avisar('Informe o nome do candidato.')
    setOcupado(true)
    try {
      await apiFetch('/api/vagas/candidatos-entregues', {
        method: 'POST',
        body: JSON.stringify({ nome, cargo, data_entrega: data }),
      })
      setNome('')
      setCargo('')
      setData('')
      await recarregar()
      avisar(`Candidato registrado, ${nome.trim()}.`)
    } catch (e) {
      avisar(e instanceof Error ? e.message : 'Não foi possível registrar o candidato.')
    } finally {
      setOcupado(false)
    }
  }

  async function decidir(id: string, status: CandidatoEntregue['status'], motivoDaVez = '') {
    setOcupado(true)
    try {
      await apiFetch(`/api/vagas/candidatos-entregues/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status, motivo_reprovacao: motivoDaVez }),
      })
      setReprovando('')
      setMotivo('')
      await recarregar()
    } catch (e) {
      avisar(e instanceof Error ? e.message : 'Não foi possível registrar a decisão.')
    } finally {
      setOcupado(false)
    }
  }

  async function remover(id: string, quem: string) {
    setOcupado(true)
    try {
      await apiFetch(`/api/vagas/candidatos-entregues/${id}`, { method: 'DELETE' })
      await recarregar()
      avisar(`Candidato removido, ${quem}.`)
    } catch (e) {
      avisar(e instanceof Error ? e.message : 'Não foi possível remover o candidato.')
    } finally {
      setOcupado(false)
    }
  }

  return (
    <>
      <div className="ce-intro">
        <UserCheck size={22} />
        <div>
          Registro dos <b>candidatos entregues</b> pelo RH (nome, cargo almejado e data de
          entrega). Depois, sinalize se cada candidato foi <b>aprovado</b> ou <b>reprovado</b>; na
          reprovação, informe o motivo. Visível para RH e C-Level; o registro e a decisão são do RH.
        </div>
      </div>

      {podeGerir && (
        <div className="ce-addbar">
          <div className="ce-fields">
            <div>
              <label htmlFor="ce-nome">Nome do candidato</label>
              <input
                id="ce-nome"
                value={nome}
                onChange={(e) => setNome(e.target.value)}
                placeholder="Nome do candidato"
              />
            </div>
            <div>
              <label htmlFor="ce-cargo">Cargo almejado</label>
              <input
                id="ce-cargo"
                value={cargo}
                list="ce-cargos"
                onChange={(e) => setCargo(e.target.value)}
                placeholder="Cargo da vaga"
              />
              {/* Sugestão, não obrigação: o RH entrega candidato para posição
                  que ainda não virou vaga aberta no portal. */}
              <datalist id="ce-cargos">
                {cargosSugeridos.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </div>
            <div>
              <label htmlFor="ce-data">Data de entrega</label>
              <input
                id="ce-data"
                type="date"
                value={data}
                onChange={(e) => setData(e.target.value)}
              />
            </div>
            <Button variant="pri" onClick={() => void registrar()} disabled={ocupado}>
              <Plus size={16} /> Adicionar candidato
            </Button>
          </div>
        </div>
      )}

      <div className="ce-toolbar">
        <input
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          placeholder="Buscar por candidato ou cargo..."
          aria-label="Buscar por candidato ou cargo"
        />
        <span>
          {lista.length > 0
            ? `${filtrados.length} de ${lista.length} candidato${lista.length === 1 ? '' : 's'}`
            : ''}
        </span>
      </div>

      {carregando && (
        <Block number={<UserCheck size={15} />} title="Candidatos entregues">
          <Table>
            <tbody>
              <EsqueletoDeTabela colunas={5} rotulo="Carregando os candidatos…" />
            </tbody>
          </Table>
        </Block>
      )}

      {!carregando && lista.length === 0 && (
        <div className="ce-empty">
          Nenhum candidato entregue ainda.
          {podeGerir && ' Registre o primeiro na barra acima.'}
        </div>
      )}

      {lista.length > 0 && filtrados.length === 0 && (
        <div className="ce-empty">Nenhum candidato encontrado para a busca.</div>
      )}

      {filtrados.length > 0 && (
        <Block number={<UserCheck size={15} />} title="Candidatos entregues">
          <Table>
            <thead>
              <tr>
                <th>Candidato</th>
                <th>Cargo almejado</th>
                <th>Data de entrega</th>
                <th>Status</th>
                <th>Ações</th>
              </tr>
            </thead>
            <tbody>
              {filtrados.map((c) => (
                <tr key={c.id}>
                  <td>
                    <b>{c.nome}</b>
                  </td>
                  <td>{c.cargo ?? '—'}</td>
                  <td>{formatarData(c.data_entrega)}</td>
                  <td>
                    <span className={`ce-badge ${SELO[c.status].classe}`}>
                      {SELO[c.status].texto}
                    </span>
                    {c.status === 'reprovado' && c.motivo_reprovacao != null && (
                      <div className="ce-motivo">
                        <b>Motivo:</b> {c.motivo_reprovacao}
                      </div>
                    )}
                  </td>
                  <td>
                    {!podeGerir && <span className="ce-so-rh">Somente RH</span>}
                    {podeGerir && reprovando === c.id && (
                      <div className="ce-repbox">
                        <textarea
                          value={motivo}
                          onChange={(e) => setMotivo(e.target.value)}
                          placeholder="Motivo da reprovação..."
                          aria-label={`Motivo da reprovação de ${c.nome}`}
                        />
                        <div className="ce-repacts">
                          <SmallButton
                            tone="reject"
                            disabled={ocupado}
                            onClick={() => {
                              if (motivo.trim() === '') return avisar('Informe o motivo da reprovação.')
                              void decidir(c.id, 'reprovado', motivo)
                            }}
                          >
                            Confirmar reprovação
                          </SmallButton>
                          <SmallButton tone="neutral" onClick={() => setReprovando('')}>
                            Cancelar
                          </SmallButton>
                        </div>
                      </div>
                    )}
                    {podeGerir && reprovando !== c.id && (
                      <div className="v-act">
                        {c.status !== 'aprovado' && (
                          <SmallButton disabled={ocupado} onClick={() => void decidir(c.id, 'aprovado')}>
                            <Check size={13} /> Aprovar
                          </SmallButton>
                        )}
                        {c.status !== 'reprovado' && (
                          <SmallButton
                            tone="reject"
                            disabled={ocupado}
                            onClick={() => {
                              setReprovando(c.id)
                              setMotivo(c.motivo_reprovacao ?? '')
                            }}
                          >
                            <X size={13} /> Reprovar
                          </SmallButton>
                        )}
                        {c.status !== 'pendente' && (
                          <SmallButton
                            tone="neutral"
                            disabled={ocupado}
                            title="Voltar para pendente"
                            onClick={() => void decidir(c.id, 'pendente')}
                          >
                            Reverter
                          </SmallButton>
                        )}
                        <SmallButton
                          tone="neutral"
                          disabled={ocupado}
                          title={`Remover ${c.nome}`}
                          onClick={() => void remover(c.id, c.nome)}
                        >
                          ✕
                        </SmallButton>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        </Block>
      )}
    </>
  )
}
