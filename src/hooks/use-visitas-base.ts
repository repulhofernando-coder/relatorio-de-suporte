import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase/client'
import { fetchClientVisitContracts } from '@/services/contratos-visitas'
import type { ClientVisitContract } from '@/services/contratos-visitas'
import { fetchFieldTechnicians } from '@/services/field-tecnicos'
import type { SupportRecord } from '@/types/support'

/**
 * Base compartilhada dos painéis de VISITAS da /horas (ranking, cards de
 * resumo e selo de estouro): contratos de visitas + técnicos de campo ativos +
 * chamados da fila Campo — antes cada painel baixava a própria cópia.
 *
 * v0.0.135 — RECORTE DE PERÍODO NO BANCO: com o período filtrado, a query pede
 * só as linhas do intervalo (.gte/.lte em data_chamado — índices aplicados na
 * v0.0.134), RECONSTRUÍDA a cada lote da paginação (o builder do supabase-js é
 * mutável — issue #767; bug histórico das "49 visitas", v0.0.121→128). O
 * recorte em memória nos componentes continua como SEGUNDA CAMADA de proteção
 * (mesma régua de strings ISO). Trocar o período refaz a query: a base
 * anterior é descartada e o painel mostra skeleton até o novo recorte chegar.
 */
export interface VisitasBase {
  contratos: ClientVisitContract[] | null
  tecnicosCampo: string[] | null
  base: SupportRecord[] | null
  erro: string | null
}

export function useVisitasBase(opts: {
  startDate?: string // YYYY-MM-DD
  endDate?: string // YYYY-MM-DD
  /** Rótulo curto para o console.error (ex.: "ranking", "resumo", "selo"). */
  origem: string
  /** Mensagem exibida no painel quando a carga falha. */
  mensagemErro: string
}): VisitasBase {
  const { startDate, endDate, origem, mensagemErro } = opts
  const [contratos, setContratos] = useState<ClientVisitContract[] | null>(null)
  const [tecnicosCampo, setTecnicosCampo] = useState<string[] | null>(null)
  const [base, setBase] = useState<SupportRecord[] | null>(null)
  const [erro, setErro] = useState<string | null>(null)

  useEffect(() => {
    let vivo = true
    setErro(null)
    setBase(null)
    const carregar = async () => {
      try {
        const [lista, tecnicos] = await Promise.all([
          fetchClientVisitContracts(),
          fetchFieldTechnicians(),
        ])
        if (!vivo) return
        setContratos(lista)
        setTecnicosCampo(tecnicos.filter((t) => t.ativo !== false).map((t) => t.tecnico))

        // PostgREST corta em 1.000 linhas: busca em lotes. Query RECONSTRUÍDA
        // a cada lote (issue #767) e recorte do período NO SERVIDOR — o recorte
        // em memória nos componentes é a segunda camada.
        const all: SupportRecord[] = []
        const PAGE = 1000
        for (let from = 0; ; from += PAGE) {
          let query = supabase
            .from('support_records')
            .select('cliente, departamento, tecnico, data_chamado')
            .ilike('departamento', 'Campo')
            .range(from, from + PAGE - 1)
          if (startDate) query = query.gte('data_chamado', startDate)
          if (endDate) query = query.lte('data_chamado', endDate)
          const { data, error } = await query
          if (error) throw error
          const rows = (data ?? []) as SupportRecord[]
          all.push(...rows)
          if (rows.length < PAGE) break
        }
        if (!vivo) return
        setBase(all)
      } catch (err) {
        console.error(`Erro ao carregar a base de visitas (${origem}):`, err)
        if (vivo) setErro(mensagemErro)
      }
    }
    carregar()
    return () => {
      vivo = false
    }
  }, [startDate, endDate, origem, mensagemErro])

  return { contratos, tecnicosCampo, base, erro }
}
