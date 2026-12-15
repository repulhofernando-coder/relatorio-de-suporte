import { ChevronLeft, ChevronRight, MoreHorizontal } from 'lucide-react'
import { Button } from '@/components/ui/button'

/**
 * Controles de paginação de lista (10 por página): anterior/próximo, números
 * de página clicáveis em janela deslizante (sempre 1, a atual, a última e as
 * vizinhas, com "…" nos saltos) e indicador "Página X de Y". Usado nos painéis
 * de contratos de horas e de visitas em /contratos e nos rankings de clientes
 * por horas (/horas) e de visitas por cliente (/visitas).
 */
export const ITENS_POR_PAGINA = 10

/** Rankings de horas e de visitas: listagem quebrada de 5 em 5 (pedido v0.0.139). */
export const ITENS_POR_PAGINA_RANKING = 5

/** Quantas páginas são mostradas por inteiro antes de recorrer a elipses. */
const LIMITE_SEM_ELIPSE = 7

type ItemPaginacao = { tipo: 'pagina'; numero: number } | { tipo: 'elipse'; chave: string }

/** Janela deslizante: 1 … (p-1, p, p+1) … última, sem elipses quando cabem todas. */
export function itensDePaginacao(pagina: number, totalPaginas: number): ItemPaginacao[] {
  if (totalPaginas <= LIMITE_SEM_ELIPSE) {
    return Array.from({ length: totalPaginas }, (_, i) => ({
      tipo: 'pagina' as const,
      numero: i + 1,
    }))
  }

  const inicio = Math.max(2, pagina - 1)
  const fim = Math.min(totalPaginas - 1, pagina + 1)
  const itens: ItemPaginacao[] = [{ tipo: 'pagina', numero: 1 }]

  if (inicio > 2) itens.push({ tipo: 'elipse', chave: 'elipse-inicio' })
  for (let n = inicio; n <= fim; n++) itens.push({ tipo: 'pagina', numero: n })
  if (fim < totalPaginas - 1) itens.push({ tipo: 'elipse', chave: 'elipse-fim' })

  itens.push({ tipo: 'pagina', numero: totalPaginas })
  return itens
}

interface PaginacaoListaProps {
  pagina: number
  totalPaginas: number
  /** Callback ao trocar de página — o painel rola a lista de volta ao topo. */
  onMudarPagina: (nova: number) => void
}

export function PaginacaoLista({ pagina, totalPaginas, onMudarPagina }: PaginacaoListaProps) {
  if (totalPaginas <= 1) return null

  const classePagina =
    'h-8 min-w-8 rounded-xl border-slate-200 text-slate-700 bg-white text-xs px-2'

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
      <Button
        type="button"
        variant="outline"
        size="sm"
        className={`h-8 rounded-xl border-slate-200 text-slate-700 bg-white text-xs gap-1.5 ${classePagina}`}
        onClick={() => onMudarPagina(pagina - 1)}
        disabled={pagina <= 1}
        aria-label="Página anterior"
      >
        <ChevronLeft className="w-4 h-4" />
        Anterior
      </Button>

      <nav aria-label="Navegação de páginas" className="flex items-center gap-1">
        {itensDePaginacao(pagina, totalPaginas).map((item) =>
          item.tipo === 'elipse' ? (
            <span
              key={item.chave}
              className="flex h-8 min-w-8 items-center justify-center text-xs text-slate-400"
              aria-hidden="true"
            >
              <MoreHorizontal className="w-4 h-4" />
            </span>
          ) : (
            <Button
              key={item.numero}
              type="button"
              variant={item.numero === pagina ? 'default' : 'outline'}
              size="sm"
              className={`${classePagina} ${
                item.numero === pagina
                  ? 'rounded-xl border-slate-800 text-xs font-semibold pointer-events-none'
                  : ''
              }`}
              onClick={() => onMudarPagina(item.numero)}
              aria-label={`Ir para página ${item.numero}`}
              aria-current={item.numero === pagina ? 'page' : undefined}
            >
              {item.numero}
            </Button>
          ),
        )}
      </nav>

      <div className="flex items-center gap-2">
        <p className="text-xs text-slate-600 font-medium" aria-live="polite">
          Página {pagina} de {totalPaginas}
        </p>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className={`h-8 rounded-xl border-slate-200 text-slate-700 bg-white text-xs gap-1.5 ${classePagina}`}
          onClick={() => onMudarPagina(pagina + 1)}
          disabled={pagina >= totalPaginas}
          aria-label="Próxima página"
        >
          Próximo
          <ChevronRight className="w-4 h-4" />
        </Button>
      </div>
    </div>
  )
}
