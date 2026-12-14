import { useEffect, useState } from 'react'
import { CalendarCheck, TriangleAlert } from 'lucide-react'
import { supabase } from '@/lib/supabase/client'
import {
  contarVisitasPorCliente,
  contratoDeVisitasDoCliente,
  contrastarVisitas,
} from '@/lib/contrato-visitas'
import { fetchClientVisitContracts } from '@/services/contratos-visitas'
import { fetchFieldTechnicians } from '@/services/field-tecnicos'
import type { ClientVisitContract } from '@/services/contratos-visitas'
import type { SupportRecord } from '@/types/support'

/**
 * Selo de contratos de VISITAS estourados no período (mesma estética do selo
 * de estouro de horas em /horas, ContratosResumoEstouro): carrega os contratos
 * de visitas e os chamados do período e lista os clientes em risco.
 */

interface SeloVisitasProps {
  startDate?: string // YYYY-MM-DD
  endDate?: string // YYYY-MM-DD
}

interface LinhaRisco {
  cliente: string
  texto: string
  nivel: 'amarelo' | 'vermelho'
}

export function SeloVisitasEstouro({ startDate, endDate }: SeloVisitasProps) {
  const [contratos, setContratos] = useState<ClientVisitContract[] | null>(null)
  const [linhas, setLinhas] = useState<LinhaRisco[]>([])
  const [erro, setErro] = useState<string | null>(null)

  useEffect(() => {
    let vivo = true
    const carregar = async () => {
      setErro(null)
      try {
        const [lista, tecnicosCampo] = await Promise.all([
          fetchClientVisitContracts(),
          fetchFieldTechnicians(),
        ])
        if (!vivo) return
        setContratos(lista)

        // Régua de visitas NOVA: só chamados do departamento "Campo" com
        // técnico na lista salva — o servidor já pode filtrar por departamento.
        const nomesCampo = tecnicosCampo.filter((t) => t.ativo !== false).map((t) => t.tecnico)

        // PostgREST corta em 1.000 linhas: busca em lotes como o fetchSupportRecords.
        // A query é RECONSTRUÍDA a cada lote: o builder do supabase-js é mutável
        // (issue supabase-js #767) e reusá-lo entre awaits acumula filtros/range
        // de forma imprevisível — isso fazia o selo ignorar o período.
        const all: SupportRecord[] = []
        const PAGE = 1000
        for (let from = 0; ; from += PAGE) {
          let query = supabase
            .from('support_records')
            .select('cliente, departamento, tecnico, data_chamado')
            .ilike('departamento', 'Campo')
          if (startDate) query = query.gte('data_chamado', startDate)
          if (endDate) query = query.lte('data_chamado', endDate)
          const { data, error } = await query.range(from, from + PAGE - 1)
          if (error) throw error
          const rows = (data ?? []) as SupportRecord[]
          all.push(...rows)
          if (rows.length < PAGE) break
        }
        if (!vivo) return

        // Recorte de período em memória, MESMA régua de comparação de strings
        // do dashboard de horas (carregarHorasDashboard) — garante que o selo
        // nunca conte linha fora do range, mesmo com a paginação em lote.
        const noPeriodo = all.filter((r) => {
          const data = (r.data_chamado ?? '').slice(0, 10)
          if (startDate && (!data || data < startDate)) return false
          if (endDate && (!data || data > endDate)) return false
          return true
        })
        const contagem = contarVisitasPorCliente(noPeriodo, nomesCampo)
        const risco: LinhaRisco[] = []
        for (const [cliente, usadas] of contagem) {
          const contrato = contratoDeVisitasDoCliente(cliente, lista)
          if (!contrato) continue // sem contrato de visitas não entra no selo
          const contraste = contrastarVisitas(usadas, contrato)
          if (contraste && (contraste.nivel === 'amarelo' || contraste.nivel === 'vermelho')) {
            risco.push({
              cliente: contrato.cliente,
              texto: contraste.texto,
              nivel: contraste.nivel,
            })
          }
        }
        risco.sort((a, b) =>
          a.nivel === b.nivel
            ? a.cliente.localeCompare(b.cliente, 'pt-BR')
            : a.nivel === 'vermelho'
              ? -1
              : 1,
        )
        setLinhas(risco)
      } catch (err) {
        console.error('Erro ao carregar contratos de visitas (selo /horas):', err)
        if (vivo) setErro('Não foi possível carregar os contratos de visitas.')
      }
    }
    carregar()
    return () => {
      vivo = false
    }
  }, [startDate, endDate])

  if (erro) {
    return (
      <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm flex items-start gap-2.5 print:hidden">
        <TriangleAlert className="w-5 h-5 shrink-0 text-red-500 mt-0.5" />
        <p className="text-xs font-semibold">{erro}</p>
      </div>
    )
  }

  if (contratos === null || linhas.length === 0) return null

  const estourados = linhas.filter((l) => l.nivel === 'vermelho').length

  return (
    <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-sm flex items-start gap-2.5 print:hidden">
      <CalendarCheck className="w-5 h-5 shrink-0 text-amber-600 mt-0.5" />
      <div className="min-w-0">
        <p className="font-bold text-xs uppercase tracking-wide">
          Contratos de visitas no período — {linhas.length} cliente(s) em risco
          {estourados > 0 ? ` · ${estourados} estourado(s)` : ''}
        </p>
        <ul className="mt-1 space-y-0.5">
          {linhas.map((l) => (
            <li key={l.cliente} className="text-xs">
              <span className="font-bold">{l.cliente}</span> — {l.texto}
              {l.nivel === 'vermelho'
                ? ' (estourou o limite total)'
                : ' (entrou nas "se necessário")'}
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}
