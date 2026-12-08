import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react'
import { diasDoPeriodo } from '../lib/diarias'

interface SeletorDePeriodoProps {
  id?: string
  inicio: string
  fim: string
  onChange: (inicio: string, fim: string) => void
  disabled?: boolean
  rotulo?: string
  placeholder?: string
}

function formatarData(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split('-')
  return `${d}/${m}/${y}`
}

const FOLGA = 6
const BORDA = 12
const ALTURA = 372
const LARGURA = 312

const CABECALHO_DA_SEMANA = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S']

function partes(iso: string): { ano: number; mes: number; dia: number } | null {
  const [ano, mes, dia] = iso.slice(0, 10).split('-').map(Number)
  if (!Number.isFinite(ano) || !Number.isFinite(mes) || !Number.isFinite(dia)) return null
  return { ano, mes, dia }
}

function iso(ano: number, mes: number, dia: number): string {
  return new Date(Date.UTC(ano, mes - 1, dia)).toISOString().slice(0, 10)
}

function hojeIso(): string {
  const h = new Date()
  return iso(h.getFullYear(), h.getMonth() + 1, h.getDate())
}

function nomeDoMes(ano: number, mes: number): string {
  return new Date(Date.UTC(ano, mes - 1, 1)).toLocaleDateString('pt-BR', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  })
}

function nomeDoDia(data: string): string {
  const p = partes(data)
  if (p == null) return data
  const mes = new Date(Date.UTC(p.ano, p.mes - 1, 1)).toLocaleDateString('pt-BR', {
    month: 'long',
    timeZone: 'UTC',
  })
  return `${p.dia} de ${mes} de ${p.ano}`
}

function ehFimDeSemana(data: string): boolean {
  const p = partes(data)
  if (p == null) return false
  const semana = new Date(Date.UTC(p.ano, p.mes - 1, p.dia)).getUTCDay()
  return semana === 0 || semana === 6
}

function ondeCabe(r: DOMRect) {
  const abaixo = window.innerHeight - r.bottom - FOLGA - BORDA
  const paraCima = abaixo < ALTURA && r.top - FOLGA - BORDA > abaixo
  const left = Math.max(BORDA, Math.min(r.left, window.innerWidth - LARGURA - BORDA))
  return paraCima
    ? { left, bottom: window.innerHeight - r.top + FOLGA }
    : { left, top: r.bottom + FOLGA }
}

function rotuloDoPeriodo(inicio: string, fim: string): string {
  const dias = diasDoPeriodo(inicio, fim)
  if (dias.length === 0) return ''
  if (dias.length === 1) return formatarData(dias[0])
  return `${formatarData(dias[0])} a ${formatarData(dias[dias.length - 1])} · ${dias.length} dias`
}

export function SeletorDePeriodo({
  id,
  inicio,
  fim,
  onChange,
  disabled = false,
  rotulo = 'Calendário',
  placeholder = 'Escolha no calendário…',
}: SeletorDePeriodoProps) {
  const [aberto, setAberto] = useState(false)
  const [medida, setMedida] = useState<ReturnType<typeof ondeCabe> | null>(null)
  const [emModal, setEmModal] = useState(false)
  const [visto, setVisto] = useState(() => {
    const p = partes(inicio) ?? partes(hojeIso())
    return { ano: p?.ano ?? 2026, mes: p?.mes ?? 1 }
  })
  const gatilho = useRef<HTMLButtonElement>(null)
  const painel = useRef<HTMLDivElement>(null)

  const dias = diasDoPeriodo(inicio, fim)
  const primeiro = dias[0] ?? ''
  const ultimo = dias[dias.length - 1] ?? ''
  const esperandoFim = inicio !== '' && fim === inicio
  const hoje = hojeIso()

  function abrir() {
    const r = gatilho.current?.getBoundingClientRect()
    if (r != null) setMedida(ondeCabe(r))
    setEmModal(gatilho.current?.closest('.modal') != null)
    const p = partes(inicio)
    if (p != null) setVisto({ ano: p.ano, mes: p.mes })
    setAberto(true)
  }

  function escolher(data: string) {
    if (inicio === '' || !esperandoFim) {
      onChange(data, data)
      return
    }
    if (data === inicio) return
    onChange(inicio, data)
  }

  function mudarMes(delta: number) {
    setVisto((v) => {
      const d = new Date(Date.UTC(v.ano, v.mes - 1 + delta, 1))
      return { ano: d.getUTCFullYear(), mes: d.getUTCMonth() + 1 }
    })
  }

  useEffect(() => {
    if (!aberto) return
    function noDocumento(e: MouseEvent) {
      const alvo = e.target as Node
      if (gatilho.current?.contains(alvo) === true) return
      if (painel.current?.contains(alvo) === true) return
      setAberto(false)
    }
    function naTecla(e: KeyboardEvent) {
      if (e.key === 'Escape') setAberto(false)
    }
    function aoRolar(e: Event) {
      if (painel.current?.contains(e.target as Node) === true) return
      setAberto(false)
    }
    document.addEventListener('mousedown', noDocumento)
    document.addEventListener('keydown', naTecla)
    window.addEventListener('scroll', aoRolar, true)
    window.addEventListener('resize', aoRolar)
    return () => {
      document.removeEventListener('mousedown', noDocumento)
      document.removeEventListener('keydown', naTecla)
      window.removeEventListener('scroll', aoRolar, true)
      window.removeEventListener('resize', aoRolar)
    }
  }, [aberto])

  const primeiroDiaDaSemana = new Date(Date.UTC(visto.ano, visto.mes - 1, 1)).getUTCDay()
  const diasNoMes = new Date(Date.UTC(visto.ano, visto.mes, 0)).getUTCDate()
  const celulas: (string | null)[] = [
    ...Array.from({ length: primeiroDiaDaSemana }, () => null),
    ...Array.from({ length: diasNoMes }, (_, i) => iso(visto.ano, visto.mes, i + 1)),
  ]
  while (celulas.length % 7 !== 0) celulas.push(null)

  const textoDoPeriodo = rotuloDoPeriodo(inicio, fim)

  return (
    <div className="periodo">
      <button
        ref={gatilho}
        id={id}
        type="button"
        className={`periodo-gatilho${aberto ? ' aberto' : ''}`}
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={aberto}
        onClick={() => (aberto ? setAberto(false) : abrir())}
      >
        <CalendarDays size={16} aria-hidden="true" />
        <span className={textoDoPeriodo === '' ? 'periodo-vazio' : undefined}>
          {textoDoPeriodo === '' ? placeholder : textoDoPeriodo}
        </span>
      </button>

      {aberto &&
        medida != null &&
        createPortal(
          <div
            ref={painel}
            role="dialog"
            aria-label={rotulo}
            className={emModal ? 'cal-pop cal-pop-em-modal' : 'cal-pop'}
            style={{
              top: 'top' in medida ? medida.top : undefined,
              bottom: 'bottom' in medida ? medida.bottom : undefined,
              left: medida.left,
            }}
          >
            <div className="cal-cab">
              <button type="button" className="cal-nav" aria-label="Mês anterior" onClick={() => mudarMes(-1)}>
                <ChevronLeft size={16} aria-hidden="true" />
              </button>
              <h3 className="cal-mes" aria-live="polite">
                {nomeDoMes(visto.ano, visto.mes)}
              </h3>
              <button type="button" className="cal-nav" aria-label="Próximo mês" onClick={() => mudarMes(1)}>
                <ChevronRight size={16} aria-hidden="true" />
              </button>
            </div>
            <div className="cal-grade">
              {CABECALHO_DA_SEMANA.map((d, i) => (
                <span key={`${d}-${i}`} className="cal-semana" aria-hidden="true">
                  {d}
                </span>
              ))}
              {celulas.map((data, i) =>
                data == null ? (
                  <span key={`vazio-${i}`} className="cal-vazio" aria-hidden="true" />
                ) : (
                  <button
                    key={data}
                    type="button"
                    className={[
                      'cal-dia',
                      ehFimDeSemana(data) ? 'fds' : '',
                      data === hoje ? 'hoje' : '',
                      data === primeiro ? 'inicio' : '',
                      data === ultimo ? 'fim' : '',
                      data > primeiro && data < ultimo ? 'meio' : '',
                    ]
                      .filter(Boolean)
                      .join(' ')}
                    aria-label={nomeDoDia(data)}
                    aria-pressed={dias.includes(data)}
                    onClick={() => escolher(data)}
                  >
                    {Number(data.slice(8, 10))}
                  </button>
                ),
              )}
            </div>
            <div className="cal-rodape">
              <span className="cal-dica">
                {dias.length === 0
                  ? 'Clique no primeiro dia e depois no último'
                  : esperandoFim
                    ? 'Agora clique no último dia — ou feche para um dia só'
                    : textoDoPeriodo}
              </span>
              {dias.length > 0 && (
                <button type="button" className="cal-limpar" onClick={() => onChange('', '')}>
                  Limpar
                </button>
              )}
            </div>
          </div>,
          document.body,
        )}
    </div>
  )
}
