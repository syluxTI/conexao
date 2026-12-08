import { ChevronLeft, ChevronRight } from 'lucide-react'

interface PaginacaoProps {
  pagina: number
  totalPaginas: number
  total: number
  porPagina: number
  aoIrPara: (pagina: number) => void
}

const VISIVEIS = 5

function janela(atual: number, paginas: number): number[] {
  if (paginas <= VISIVEIS) return Array.from({ length: paginas }, (_, i) => i + 1)
  const meio = Math.floor(VISIVEIS / 2)
  const inicio = Math.min(Math.max(atual - meio, 1), paginas - VISIVEIS + 1)
  return Array.from({ length: VISIVEIS }, (_, i) => inicio + i)
}

export function Paginacao({ pagina, totalPaginas, total, porPagina, aoIrPara }: PaginacaoProps) {
  if (total === 0) return null
  const de = (pagina - 1) * porPagina + 1
  const ate = Math.min(total, pagina * porPagina)

  return (
    <nav className="paginacao" aria-label="Paginação">
      <span className="paginacao-resumo">
        {de}–{ate} de {total}
      </span>
      {totalPaginas > 1 && (
        <div className="paginacao-botoes">
          <button
            type="button"
            className="paginacao-seta"
            aria-label="Página anterior"
            disabled={pagina <= 1}
            onClick={() => aoIrPara(pagina - 1)}
          >
            <ChevronLeft size={15} />
          </button>
          {janela(pagina, totalPaginas).map((p) => (
            <button
              key={p}
              type="button"
              className={`paginacao-pagina${p === pagina ? ' on' : ''}`}
              aria-label={`Página ${p}`}
              aria-current={p === pagina ? 'page' : undefined}
              onClick={() => aoIrPara(p)}
            >
              {p}
            </button>
          ))}
          <button
            type="button"
            className="paginacao-seta"
            aria-label="Próxima página"
            disabled={pagina >= totalPaginas}
            onClick={() => aoIrPara(pagina + 1)}
          >
            <ChevronRight size={15} />
          </button>
        </div>
      )}
    </nav>
  )
}
