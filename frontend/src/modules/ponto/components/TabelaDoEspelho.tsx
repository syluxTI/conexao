import type { ReactNode } from 'react'
import { Pill, Table } from '../../../shared/components'
import {
  DIAS_SEMANA,
  ehDiaUtil,
  faltaNoDia,
  formatarDiaCurto,
  formatarMinutos,
  formatarSaldo,
  marcacaoImpar,
  minutosDosPares,
  papelDaMarcacao,
  saldoDasMarcacoes,
} from '../lib'
import type { DiaDoEspelho, LinhaDoEspelho, PontoConfig } from '../lib'

/**
 * As marcações de um dia, em ordem. Entrada e saída se alternam; a incluída
 * por ajuste ganha marca própria, e a desconsiderada aparece riscada no fim —
 * ela não some do espelho, só para de contar.
 */
export function MarcacoesDoDia({ registro }: { registro: DiaDoEspelho }) {
  if (registro.marcacoes.length === 0 && registro.desconsideradas.length === 0) {
    return <span className="pt-vazio">—</span>
  }
  return (
    <span className="pt-marcas">
      {registro.marcacoes.map((m, i) => {
        const nota =
          m.origem === 'ajuste' ? ' · incluída por ajuste' : m.origem === 'legado' ? ' · lançada pelo RH na folha' : ''
        return (
          <span
            key={m.id ?? `${m.hora}-${i}`}
            className={`pt-marca ${i % 2 === 0 ? 'ent' : 'sai'}${m.origem === 'ajuste' ? ' ajuste' : ''}`}
            title={`${papelDaMarcacao(i)}${nota}`}
          >
            {m.hora}
          </span>
        )
      })}
      {registro.desconsideradas.map((m) => (
        <s key={m.id ?? m.hora} className="pt-marca desc" title="Desconsiderada por ajuste aprovado">
          {m.hora}
        </s>
      ))}
    </span>
  )
}

/** A situação do dia, em pílulas: o que o RH e o colaborador procuram de relance. */
function Situacao({
  linha,
  cfg,
  hojeIso,
}: {
  linha: LinhaDoEspelho
  cfg: Pick<PontoConfig, 'dias_trabalho'>
  hojeIso: string
}) {
  const { registro, horas, iso, feriado } = linha
  const pendente = registro.ajustes.some((a) => a.status === 'pendente')
  const ajustado = registro.marcacoes.some((m) => m.origem === 'ajuste') || registro.desconsideradas.length > 0
  return (
    <span className="pt-situacao">
      {faltaNoDia(horas, cfg.dias_trabalho, iso, hojeIso, feriado) && <Pill variant="bad">Falta</Pill>}
      {marcacaoImpar(horas, iso, hojeIso) && <Pill variant="rev">Sem saída</Pill>}
      {pendente && <Pill variant="info">Ajuste pendente</Pill>}
      {ajustado && <Pill variant="ok">Ajustado</Pill>}
      {feriado != null && <Pill variant="draft">Feriado · {feriado}</Pill>}
      {feriado == null && !ehDiaUtil(iso, cfg.dias_trabalho) && horas.length === 0 && (
        <Pill variant="draft">Folga</Pill>
      )}
    </span>
  )
}

/**
 * O espelho do mês, um dia por linha.
 *
 * `scroll`: é tabela de COMPARAÇÃO — a leitura é um dia contra o outro. Em
 * cartões no celular viram seis linhas por dia, 30 dias, e ninguém acha mais o
 * saldo.
 */
export function TabelaDoEspelho({
  linhas,
  cfg,
  hojeIso,
  acao,
}: {
  linhas: LinhaDoEspelho[]
  cfg: Pick<PontoConfig, 'horas_semana' | 'dias_trabalho'>
  hojeIso: string
  /** A célula de ação de cada dia (pedir ajuste, lançar ajuste). */
  acao?: (linha: LinhaDoEspelho) => ReactNode
}) {
  return (
    <Table scroll>
      <thead>
        <tr>
          <th>Dia</th>
          <th>Marcações</th>
          <th>Trabalhado</th>
          <th>Saldo</th>
          <th>Situação</th>
          {acao != null && <th>Ajuste</th>}
        </tr>
      </thead>
      <tbody>
        {linhas.map((l) => {
          const saldo = saldoDasMarcacoes(l.horas, cfg, l.iso, hojeIso, l.feriado)
          return (
            <tr key={l.iso} className={l.iso === hojeIso ? 'pt-hoje' : undefined}>
              <td className="num">
                {formatarDiaCurto(l.iso)}{' '}
                <span style={{ color: 'var(--muted)' }}>· {DIAS_SEMANA[l.diaSemana]}</span>
              </td>
              <td>
                <MarcacoesDoDia registro={l.registro} />
              </td>
              <td className="num">{formatarMinutos(minutosDosPares(l.horas))}</td>
              <td className="num">
                {saldo != null ? (
                  <span className={saldo < 0 ? 'ponto-saldo-neg' : 'ponto-saldo-pos'}>{formatarSaldo(saldo)}</span>
                ) : (
                  '—'
                )}
              </td>
              <td>
                <Situacao linha={l} cfg={cfg} hojeIso={hojeIso} />
              </td>
              {acao != null && <td>{acao(l)}</td>}
            </tr>
          )
        })}
      </tbody>
    </Table>
  )
}
