import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Button } from '@/components/ui/button'

/**
 * Controles de paginação de lista (10 por página): anterior/próximo e
 * indicador "Página X de Y". Usado nos painéis de contratos de horas e de
 * visitas em /contratos — listas longas deixam de exigir rolagem enorme.
 */
export const ITENS_POR_PAGINA = 10

interface PaginacaoListaProps {
  pagina: number
  totalPaginas: number
  /** Callback ao trocar de página — o painel rola a lista de volta ao topo. */
  onMudarPagina: (nova: number) => void
}

export function PaginacaoLista({ pagina, totalPaginas, onMudarPagina }: PaginacaoListaProps) {
  if (totalPaginas <= 1) return null

  return (
    <div className="flex items-center justify-between gap-2 pt-1">
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="h-8 rounded-xl border-slate-200 text-slate-700 bg-white text-xs gap-1.5"
        onClick={() => onMudarPagina(pagina - 1)}
        disabled={pagina <= 1}
        aria-label="Página anterior"
      >
        <ChevronLeft className="w-4 h-4" />
        Anterior
      </Button>
      <p className="text-xs text-slate-600 font-medium" aria-live="polite">
        Página {pagina} de {totalPaginas}
      </p>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="h-8 rounded-xl border-slate-200 text-slate-700 bg-white text-xs gap-1.5"
        onClick={() => onMudarPagina(pagina + 1)}
        disabled={pagina >= totalPaginas}
        aria-label="Próxima página"
      >
        Próximo
        <ChevronRight className="w-4 h-4" />
      </Button>
    </div>
  )
}
