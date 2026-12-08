import { useState } from 'react'
import { Download, FileSpreadsheet, Send } from 'lucide-react'
import { Block, Button, CampoArquivo, Pill, Table, Tag, LINHAS_ANTES_DE_ROLAR } from '../../../shared/components'
import { apiFetch } from '../../../shared/services/api'
import { MOTIVOS_DIARIA, rotuloDoContexto, rotuloDoMotivo } from '../../../shared/lib/diarias'
import type { Premiacao } from '../../../shared/lib/premiacoes'
import { formatarBRL, formatarData } from '../lib'
import type { PerfilResumo } from '../lib'
import {
  CABECALHO_DO_MODELO,
  MAX_LINHAS,
  lerArquivoDePlanilha,
  lerComissoes,
  lerDiarias,
} from '../planilhaDeLancamentos'
import type { LinhaDeComissao, LinhaDeDiaria, TipoDePlanilha } from '../planilhaDeLancamentos'

/**
 * LANÇAR POR PLANILHA — o bloco irmão do lançamento manual, em Comissões e em
 * Diárias.
 *
 * Três tempos, e o do meio é o que importa: escolher o arquivo, CONFERIR, e só
 * então lançar. A conferência mostra cada linha com a pessoa casada pelo nome e
 * o motivo de a linha não subir; nada sai da tela antes do clique em "Lançar".
 *
 * Cada linha pronta vira o mesmo POST do formulário manual, uma por vez. Não é
 * atômico, e não precisa ser: a linha que o servidor recusar fica marcada com a
 * mensagem dele, e as outras seguem — exatamente o que aconteceria se alguém as
 * digitasse uma a uma. Relançar a mesma planilha não duplica as que subiram: a
 * leitura barra o que já existe (ver `planilhaDeLancamentos.ts`).
 */

const NOME: Record<TipoDePlanilha, { singular: string; plural: string }> = {
  comissao: { singular: 'comissão', plural: 'comissões' },
  diaria: { singular: 'diária', plural: 'diárias' },
}

type Linha = LinhaDeComissao | LinhaDeDiaria
/** Por linha da planilha: 'ok' quando subiu, ou a mensagem do servidor. */
type Resultado = Record<number, 'ok' | string>

export function LancarPorPlanilha({
  tipo,
  pessoas,
  existentes,
  recarregar,
  avisar,
}: {
  tipo: TipoDePlanilha
  /** Quem pode receber, já recortado como no seletor do formulário manual. */
  pessoas: readonly PerfilResumo[]
  existentes: readonly Premiacao[]
  recarregar: () => Promise<void>
  avisar: (msg: string) => void
}) {
  const [arquivo, setArquivo] = useState<File | null>(null)
  const [lendo, setLendo] = useState(false)
  const [erroGeral, setErroGeral] = useState('')
  /*
   * As linhas ficam CONGELADAS na leitura, e não derivadas de `existentes`: depois
   * do lançamento a lista recarrega, e a linha que acabou de subir passaria a
   * dizer "já existe uma igual" no lugar de "Lançada".
   */
  const [linhas, setLinhas] = useState<Linha[]>([])
  const [resultado, setResultado] = useState<Resultado>({})
  const [enviando, setEnviando] = useState(false)
  const [feitas, setFeitas] = useState(0)
  /** O tamanho da fila no clique — `prontas` encolhe enquanto ela anda. */
  const [total, setTotal] = useState(0)

  const nome = NOME[tipo]
  const prontas = linhas.filter((l) => l.problema == null && resultado[l.linha] !== 'ok')
  const comProblema = linhas.filter((l) => l.problema != null).length
  const lancadas = Object.values(resultado).filter((r) => r === 'ok').length

  async function escolher(novo: File | null) {
    setArquivo(novo)
    setErroGeral('')
    setLinhas([])
    setResultado({})
    if (novo == null) return
    setLendo(true)
    try {
      const matriz = await lerArquivoDePlanilha(novo)
      const ctx = { pessoas, existentes }
      const leitura = tipo === 'comissao' ? lerComissoes(matriz, ctx) : lerDiarias(matriz, ctx)
      setErroGeral(leitura.erroGeral ?? '')
      setLinhas(leitura.linhas)
    } catch {
      setErroGeral('Não consegui abrir este arquivo. Use uma planilha .xlsx, .xls ou .csv.')
    } finally {
      setLendo(false)
    }
  }

  function corpo(l: Linha): Record<string, unknown> {
    if (tipo === 'comissao') {
      const c = l as LinhaDeComissao
      return {
        beneficiario_id: c.beneficiarioId,
        valor: c.valor,
        data_ocorrencia: c.data,
        observacao: c.observacao,
      }
    }
    // Sem `valor`, como no formulário: quem fixa o valor da diária é o servidor.
    const d = l as LinhaDeDiaria
    return {
      beneficiario_id: d.beneficiarioId,
      categoria: d.categoria,
      contexto: d.contexto,
      motivo: d.motivo,
      data_ocorrencia: d.data,
      observacao: d.observacao,
      evento: d.evento,
    }
  }

  async function lancar() {
    const fila = prontas
    if (fila.length === 0) return
    setEnviando(true)
    setFeitas(0)
    setTotal(fila.length)
    let ok = 0
    for (const l of fila) {
      try {
        await apiFetch(`/api/solicitacoes/${tipo === 'comissao' ? 'comissoes' : 'diarias'}`, {
          method: 'POST',
          body: JSON.stringify(corpo(l)),
        })
        ok++
        setResultado((r) => ({ ...r, [l.linha]: 'ok' }))
      } catch (e) {
        const msg = e instanceof Error ? e.message : 'o servidor recusou'
        setResultado((r) => ({ ...r, [l.linha]: msg }))
      }
      setFeitas((n) => n + 1)
    }
    setEnviando(false)
    await recarregar()
    const falhas = fila.length - ok
    avisar(
      `${ok} ${ok === 1 ? nome.singular : nome.plural} lançada${ok === 1 ? '' : 's'} pela planilha` +
        (falhas > 0 ? ` · ${falhas} recusada${falhas === 1 ? '' : 's'} pelo servidor (ver a conferência).` : '.'),
    )
  }

  async function baixarModelo() {
    const { default: writeXlsxFile } = await import('write-excel-file/browser')
    const cabecalho = CABECALHO_DO_MODELO[tipo].map((value) => ({
      value,
      fontWeight: 'bold' as const,
      backgroundColor: '#EEF2F8',
    }))
    const arquivoModelo = writeXlsxFile([cabecalho], {
      columns: CABECALHO_DO_MODELO[tipo].map((c) => ({ width: c === 'Colaborador' ? 36 : c === 'Contexto' ? 30 : 16 })),
      sheet: tipo === 'comissao' ? 'Comissões' : 'Diárias',
    })
    await arquivoModelo.toFile(tipo === 'comissao' ? 'modelo-comissoes.xlsx' : 'modelo-diarias.xlsx')
  }

  function situacao(l: Linha) {
    const r = resultado[l.linha]
    if (r === 'ok') return <Pill variant="ok">Lançada</Pill>
    const problema = r ?? l.problema
    if (problema == null) return <Pill variant="info">Pronta</Pill>
    return (
      <>
        <Pill variant="bad">{r != null ? 'Recusada' : 'Não sobe'}</Pill>
        <div style={{ fontSize: 11.5, color: 'var(--erro-ink)', marginTop: 4 }}>{problema}</div>
      </>
    )
  }

  return (
    <Block
      number={<FileSpreadsheet size={15} />}
      title="Lançar por planilha"
      subtitle={`Várias ${nome.plural} de uma vez — cada linha é conferida antes de enviar`}
      className="mt-4"
      headerRight={linhas.length > 0 ? <Tag>{`${linhas.length} linhas`}</Tag> : undefined}
    >
      <p className="priv-note" style={{ marginTop: 0 }}>
        {tipo === 'comissao'
          ? 'Colunas: Colaborador (o nome como está no cadastro), Valor, Data (dd/mm/aaaa) e Observação (opcional).'
          : 'Colunas: Colaborador (o nome como está no cadastro), Data (dd/mm/aaaa), Contexto (interno, externo/fim de semana ou viagem), ' +
            `Motivo (${MOTIVOS_DIARIA.map((m) => m.label).join(', ')}), Evento (Sim/Não) e Observação. O valor sai da tabela, como no formulário.`}{' '}
        Cada linha vira {tipo === 'comissao' ? 'uma comissão' : 'uma diária'} que passa pela aprovação de sempre. Até{' '}
        {MAX_LINHAS} linhas por arquivo.
      </p>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', marginTop: 12 }}>
        <Button onClick={() => void baixarModelo()}>
          <Download size={16} /> Baixar modelo
        </Button>
        <div style={{ flex: '1 1 260px' }}>
          <CampoArquivo
            id={`planilha-${tipo}`}
            accept=".xlsx,.xls,.csv"
            arquivo={arquivo}
            onEscolher={(f) => void escolher(f)}
            rotulo="Escolher planilha"
            vazio="Nenhuma planilha escolhida"
            disabled={lendo || enviando}
          />
        </div>
      </div>

      {lendo && <p className="priv-note">Lendo a planilha…</p>}
      {erroGeral !== '' && <p className="login-err">{erroGeral}</p>}

      {linhas.length > 0 && (
        <>
          <p className="priv-note">
            {lancadas > 0 && `${lancadas} lançada${lancadas === 1 ? '' : 's'} · `}
            {prontas.length} pronta{prontas.length === 1 ? '' : 's'} para lançar
            {comProblema > 0 && ` · ${comProblema} com problema (não sobe${comProblema === 1 ? '' : 'm'})`}
          </p>
          <Table rolar={linhas.length > LINHAS_ANTES_DE_ROLAR}>
            <thead>
              <tr>
                <th>Linha</th>
                <th>Colaborador</th>
                {tipo === 'comissao' ? (
                  <>
                    <th>Valor</th>
                    <th>Data</th>
                    <th>Observação</th>
                  </>
                ) : (
                  <>
                    <th>Data</th>
                    <th>Contexto</th>
                    <th>Motivo</th>
                    <th>Evento</th>
                    <th>Valor</th>
                  </>
                )}
                <th>Situação</th>
              </tr>
            </thead>
            <tbody>
              {linhas.map((l) => (
                <tr key={l.linha}>
                  <td className="num">{l.linha}</td>
                  <td>{l.nome || '—'}</td>
                  {tipo === 'comissao' ? (
                    <>
                      <td className="num">{formatarBRL(l.valor)}</td>
                      <td className="num">{formatarData(l.data)}</td>
                      <td>{l.observacao ?? '—'}</td>
                    </>
                  ) : (
                    <>
                      <td className="num">{formatarData(l.data)}</td>
                      <td>{(l as LinhaDeDiaria).contexto ? rotuloDoContexto((l as LinhaDeDiaria).contexto as string) : '—'}</td>
                      <td>
                        {(l as LinhaDeDiaria).motivo
                          ? rotuloDoMotivo(MOTIVOS_DIARIA, (l as LinhaDeDiaria).motivo as string)
                          : '—'}
                      </td>
                      <td>{(l as LinhaDeDiaria).evento ? 'Sim' : 'Não'}</td>
                      <td className="num">{formatarBRL(l.valor)}</td>
                    </>
                  )}
                  <td>{situacao(l)}</td>
                </tr>
              ))}
            </tbody>
          </Table>

          <div style={{ marginTop: 14, display: 'flex', justifyContent: 'flex-end' }}>
            <Button variant="pri" onClick={() => void lancar()} disabled={enviando || prontas.length === 0}>
              <Send size={16} />{' '}
              {enviando
                ? `Lançando ${Math.min(feitas + 1, total)} de ${total}…`
                : prontas.length === 0
                  ? 'Nada a lançar'
                  : `Lançar ${prontas.length} ${prontas.length === 1 ? nome.singular : nome.plural}`}
            </Button>
          </div>
        </>
      )}
    </Block>
  )
}
