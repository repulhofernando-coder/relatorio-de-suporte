import { useCallback, useEffect, useMemo, useState } from 'react'

interface PaginacaoRanking<T> {
  /** Página atual, sempre dentro de 1..totalPaginas. */
  pagina: number
  totalPaginas: number
  /** Fatiamento da página atual — use para renderizar. */
  itensDaPagina: T[]
  /** Navegação (números clicáveis, Anterior/Próximo) do PaginacaoLista. */
  mudarPagina: (nova: number) => void
  /** Volta à página 1 ao trocar de ranking (setor, período, busca). */
  resetar: () => void
}

/**
 * Paginação genérica de ranking (v0.0.139): fatia a lista ordenada de fora em
 * páginas de N itens e reseta para a página 1 quando a lista muda por FONTE
 * EXTERNA (setor, período, busca — resetar chamado no efeito correspondente).
 * Paginar NÃO recalcula nada: só o fatiamento depende da página.
 */
export function usePaginacaoRanking<T>(
  lista: T[],
  itensPorPagina: number,
  chaveReset?: string,
): PaginacaoRanking<T> {
  const [pagina, setPagina] = useState(1)

  // Troca de ranking (setor/período/busca): recomeça do topo.
  useEffect(() => {
    setPagina(1)
  }, [chaveReset])

  const totalPaginas = Math.max(1, Math.ceil(lista.length / itensPorPagina))
  const paginaSegura = Math.min(pagina, totalPaginas)

  const itensDaPagina = useMemo(
    () => lista.slice((paginaSegura - 1) * itensPorPagina, paginaSegura * itensPorPagina),
    [lista, paginaSegura, itensPorPagina],
  )

  const mudarPagina = useCallback(
    (nova: number) => setPagina(Math.min(Math.max(1, nova), totalPaginas)),
    [totalPaginas],
  )

  const resetar = useCallback(() => setPagina(1), [])

  return { pagina: paginaSegura, totalPaginas, itensDaPagina, mudarPagina, resetar }
}
