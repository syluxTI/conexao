import { useState } from 'react'
import {
  Button,
  EsqueletoDeTabela,
  Field,
  Modal,
  Pill,
  SmallButton,
  Table,
} from '../../../shared/components'
import { apiFetch } from '../../../shared/services/api'
import { PILULA_DO_STATUS, ROTULO_DO_STATUS, formatarDiaCurto } from '../lib'
import type { AjustePonto } from '../lib'

/** "Incluir 07:50 · Desconsiderar 17:01" — o que o pedido muda no dia. */
export function DescricaoDoPedido({ ajuste }: { ajuste: AjustePonto }) {
  return (
    <span className="pt-pedido">
      {ajuste.incluir.length > 0 && (
        <span>
          Incluir <b>{ajuste.incluir.join(', ')}</b>
        </span>
      )}
      {ajuste.desconsiderar.length > 0 && (
        <span>
          Desconsiderar <b>{ajuste.desconsiderar.map((d) => d.hora ?? '?').join(', ')}</b>
        </span>
      )}
    </span>
  )
}

/** A data do pedido com o ano — a lista atravessa meses. */
function diaComAno(iso: string): string {
  return `${formatarDiaCurto(iso)}/${iso.slice(0, 4)}`
}

/**
 * OS PEDIDOS DE QUEM ESTÁ LOGADO. Mostra a resposta do RH e deixa cancelar o
 * que ainda está pendente — um pedido em aberto trava o dia para um novo.
 */
export function MeusPedidos({
  ajustes,
  aoMudar,
  avisar,
}: {
  ajustes: AjustePonto[]
  aoMudar: () => void
  avisar: (msg: string) => void
}) {
  const [erro, setErro] = useState('')
  const [agindo, setAgindo] = useState<string | null>(null)

  async function cancelar(id: string) {
    setErro('')
    setAgindo(id)
    try {
      await apiFetch(`/api/ponto/ajustes/${id}/cancelar`, { method: 'POST' })
      avisar('Pedido cancelado.')
      aoMudar()
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível cancelar o pedido.')
    } finally {
      setAgindo(null)
    }
  }

  if (ajustes.length === 0) {
    return <p className="flow-note" style={{ margin: 0 }}>Você ainda não pediu nenhum ajuste.</p>
  }
  return (
    <>
      {erro !== '' && <p className="login-err">{erro}</p>}
      <Table>
        <thead>
          <tr>
            <th>Dia</th>
            <th>Pedido</th>
            <th>Justificativa</th>
            <th>Situação</th>
            <th>Ação</th>
          </tr>
        </thead>
        <tbody>
          {ajustes.map((a) => (
            <tr key={a.id}>
              <td className="num">{diaComAno(a.data)}</td>
              <td>
                <DescricaoDoPedido ajuste={a} />
                {a.lancadoPeloRh && <small className="pt-quem">Lançado pelo RH</small>}
              </td>
              <td>{a.justificativa}</td>
              <td>
                <Pill variant={PILULA_DO_STATUS[a.status]}>{ROTULO_DO_STATUS[a.status]}</Pill>
                {a.resposta != null && <p className="pt-resposta">“{a.resposta}”</p>}
              </td>
              <td>
                {a.status === 'pendente' ? (
                  <SmallButton tone="neutral" disabled={agindo === a.id} onClick={() => void cancelar(a.id)}>
                    Cancelar
                  </SmallButton>
                ) : (
                  '—'
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </Table>
    </>
  )
}

/**
 * OS PEDIDOS PENDENTES, PARA O RH DECIDIR. Cada um mostra como o dia está e o
 * que o pedido muda. Aprovar não pede texto; recusar pede o motivo, porque é a
 * única explicação que o colaborador vai ler. O C-Level vê, mas não decide.
 */
export function PedidosParaDecidir({
  carregando,
  ajustes,
  podeDecidir,
  aoMudar,
  avisar,
}: {
  /** A leitura dos pendentes ainda está em voo — desenha esqueleto. */
  carregando: boolean
  ajustes: AjustePonto[]
  podeDecidir: boolean
  aoMudar: () => void
  avisar: (msg: string) => void
}) {
  const [erro, setErro] = useState('')
  const [agindo, setAgindo] = useState<string | null>(null)
  const [recusando, setRecusando] = useState<AjustePonto | null>(null)
  const [motivo, setMotivo] = useState('')

  async function decidir(a: AjustePonto, decisao: 'aprovado' | 'recusado', resposta?: string) {
    setErro('')
    setAgindo(a.id)
    try {
      await apiFetch(`/api/ponto/ajustes/${a.id}/decidir`, {
        method: 'POST',
        body: JSON.stringify({ decisao, resposta }),
      })
      avisar(decisao === 'aprovado' ? `Ajuste de ${a.nome ?? 'colaborador'} aprovado.` : 'Pedido recusado.')
      setRecusando(null)
      setMotivo('')
      aoMudar()
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível decidir o pedido.')
    } finally {
      setAgindo(null)
    }
  }

  /* O esqueleto vem ANTES do "nenhum pedido": uma fila que está chegando e uma
     fila vazia são respostas opostas para quem decide. */
  if (carregando) {
    return (
      <Table>
        <tbody>
          <EsqueletoDeTabela
            colunas={podeDecidir ? 6 : 5}
            linhas={3}
            rotulo="Carregando os pedidos de ajuste…"
          />
        </tbody>
      </Table>
    )
  }
  if (ajustes.length === 0) {
    return <p className="flow-note" style={{ margin: 0 }}>Nenhum pedido de ajuste esperando decisão.</p>
  }
  return (
    <>
      {erro !== '' && recusando == null && <p className="login-err">{erro}</p>}
      <Table>
        <thead>
          <tr>
            <th>Colaborador</th>
            <th>Dia</th>
            <th>Como está</th>
            <th>Pedido</th>
            <th>Justificativa</th>
            {podeDecidir && <th>Decisão</th>}
          </tr>
        </thead>
        <tbody>
          {ajustes.map((a) => (
            <tr key={a.id}>
              <td>{a.nome ?? '—'}</td>
              <td className="num">{diaComAno(a.data)}</td>
              <td className="num">
                {a.marcacoesAtuais == null || a.marcacoesAtuais.length === 0 ? '—' : a.marcacoesAtuais.join(' · ')}
              </td>
              <td>
                <DescricaoDoPedido ajuste={a} />
              </td>
              <td>{a.justificativa}</td>
              {podeDecidir && (
                <td>
                  <span className="pt-decidir">
                    <SmallButton tone="approve" disabled={agindo === a.id} onClick={() => void decidir(a, 'aprovado')}>
                      Aprovar
                    </SmallButton>
                    <SmallButton
                      tone="reject"
                      disabled={agindo === a.id}
                      onClick={() => {
                        setErro('')
                        setMotivo('')
                        setRecusando(a)
                      }}
                    >
                      Recusar
                    </SmallButton>
                  </span>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </Table>

      {recusando != null && (
        <Modal
          open
          title="Recusar pedido de ajuste"
          subtitle={`${recusando.nome ?? 'Colaborador'} · ${diaComAno(recusando.data)}`}
          onClose={() => setRecusando(null)}
        >
          <p className="flow-note" style={{ marginTop: 0 }}>
            O motivo aparece para o colaborador junto com o pedido.
          </p>
          <Field label="Motivo da recusa" htmlFor="pt-motivo" required>
            <textarea
              id="pt-motivo"
              maxLength={1000}
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
            />
          </Field>
          {erro !== '' && <p className="login-err">{erro}</p>}
          <div style={{ marginTop: 18, display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
            <Button variant="sec" onClick={() => setRecusando(null)}>
              Voltar
            </Button>
            <Button
              variant="pri"
              disabled={motivo.trim() === '' || agindo === recusando.id}
              onClick={() => void decidir(recusando, 'recusado', motivo)}
            >
              Recusar pedido
            </Button>
          </div>
        </Modal>
      )}
    </>
  )
}
