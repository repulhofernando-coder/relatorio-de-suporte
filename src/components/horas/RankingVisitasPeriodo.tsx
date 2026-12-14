import { useEffect, useMemo, useState } from 'react'
import { CalendarCheck, SearchX, TriangleAlert } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { supabase } from '@/lib/supabase/client'
import {
  contarVisitasPorCliente,
  contratoDeVisitasDoCliente,
  contrastarVisitas,
} from '@/lib/contrato-visitas'
import { fetchClientVisitContracts } from '@/services/contratos-visitas'
import type { ClientVisitContract } from '@/services/contratos-visitas'
import { fetchFieldTechnicians } from '@/services/field-tecnicos'
import { normalizarBuscaNome } from '@/lib/busca-horas'
import type { SupportRecord } from '@/types/support'

/**
 * Ranking de VISITAS realizadas no período (/horas) — mesma estética do quadro
 * "Ranking de clientes por horas" da mesma tela: nome do cliente + quantidade
 * de visitas, ordenado do maior para o menor.
 *
 * Contagem: MESMA RÉGUA dos contratos de visitas (v0.0.114+,
 * src/lib/contrato-visitas.ts) — visita = chamado do departamento "Campo" cujo
 * técnico está na lista de Técnicos de Campo (field_technicians, ativos).
 * Clientes sem visitas no período não aparecem. Se o cliente tiver contrato de
 * visitas cadastrado, exibe a meta ao lado (ex.: "4 de 4 fixas/mês").
 *
 * Respeita o período da tela (preset mês/ano ou datas personalizadas) e as
 * buscas de cliente/técnico aplicados aos chamados já carregados (sem nova
 * query). Fonte: support_records (como o selo de visitas e o painel /contratos).
 *
 * v0.0.124: mantém a correção v0.0.122 (query reconstruída a cada lote +
 * recorte de período em memória) e imprime a versão do bundle no console ao
 * montar — serve de prova visível de que o browser está rodando ESTE build
 * (o preview já serviu bundle antigo v0.0.121 com os valores acumulados).
 */

interface RankingVisitasProps {
  startDate?: string // YYYY-MM-DD
  endDate?: string // YYYY-MM-DD
  periodoLabel: string
  buscaCliente?: string
  buscaTecnico?: string
  aoAbrirCliente?: (cliente: string) => void
}

interface LinhaVisitas {
  cliente: string
  visitas: number
  /** Badge de contrato: texto (ex.: "4 de 4 fixas/mês") + nível de alerta. */
  textoContrato: string | null
  nivelContrato: 'verde' | 'amarelo' | 'vermelho'
}

export function RankingVisitasPeriodo({
  startDate,
  endDate,
  periodoLabel,
  buscaCliente = '',
  buscaTecnico = '',
  aoAbrirCliente,
}: RankingVisitasProps) {
  const [contratos, setContratos] = useState<ClientVisitContract[] | null>(null)
  const [tecnicosCampo, setTecnicosCampo] = useState<string[] | null>(null)
  const [records, setRecords] = useState<SupportRecord[] | null>(null)
  const [erro, setErro] = useState<string | null>(null)

  // Prova de bundle: imprime a versão do build no console quando o quadro
  // monta. Se o console NÃO mostrar esta linha, o browser está rodando um
  // bundle antigo do preview (caso do bug 49 visitas em dezembro).
  useEffect(() => {
    // eslint-disable-next-line no-console
    console.info('[Ranking de visitas] bundle v0.0.124 (recorte por período ativo)')
  }, [])

  useEffect(() => {
    let vivo = true
    const carregar = async () => {
      setErro(null)
      try {
        const [lista, tecnicos] = await Promise.all([
          fetchClientVisitContracts(),
          fetchFieldTechnicians(),
        ])
        if (!vivo) return
        setContratos(lista)
        setTecnicosCampo(tecnicos.filter((t) => t.ativo !== false).map((t) => t.tecnico))

        // PostgREST corta em 1.000 linhas: busca em lotes como o fetchSupportRecords.
        // A query é RECONSTRUÍDA a cada lote: o builder do supabase-js é mutável
        // (issue supabase-js #767) e reusá-lo entre awaits acumula filtros/range
        // de forma imprevisível — era isso que fazia o ranking ignorar o período.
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
        // do dashboard de horas (carregarHorasDashboard) — garantia extra de
        // que a contagem respeita exatamente o período do resto da tela.
        const noPeriodo = all.filter((r) => {
          const data = (r.data_chamado ?? '').slice(0, 10)
          if (startDate && (!data || data < startDate)) return false
          if (endDate && (!data || data > endDate)) return false
          return true
        })
        setRecords(noPeriodo)
      } catch (err) {
        console.error('Erro ao carregar o ranking de visitas (/horas):', err)
        if (vivo) setErro('Não foi possível carregar o ranking de visitas.')
      }
    }
    carregar()
    return () => {
      vivo = false
    }
  }, [startDate, endDate])

  const linhas = useMemo<LinhaVisitas[]>(() => {
    if (!records || !tecnicosCampo || !contratos) return []

    // Busca local de cliente/técnico — MESMA régua da tela (normalizada,
    // substring), aplicada aos chamados já carregados, sem nova query.
    const termoCliente = normalizarBuscaNome(buscaCliente)
    const termoTecnico = normalizarBuscaNome(buscaTecnico)
    const filtrados = records.filter((r) => {
      if (termoCliente && !normalizarBuscaNome(r.cliente).includes(termoCliente)) return false
      if (termoTecnico && !normalizarBuscaNome(r.tecnico).includes(termoTecnico)) return false
      return true
    })

    const contagem = contarVisitasPorCliente(filtrados, tecnicosCampo)
    const lista: LinhaVisitas[] = []
    for (const [cliente, visitas] of contagem) {
      if (visitas <= 0) continue // cliente sem visitas não entra no ranking
      const contrato = contratoDeVisitasDoCliente(cliente, contratos)
      const contraste = contrastarVisitas(visitas, contrato)
      lista.push({
        cliente: contrato?.cliente ?? cliente,
        visitas,
        textoContrato: contraste?.texto ?? null,
        nivelContrato: contraste?.nivel ?? 'verde',
      })
    }
    lista.sort((a, b) =>
      b.visitas - a.visitas !== 0
        ? b.visitas - a.visitas
        : a.cliente.localeCompare(b.cliente, 'pt-BR'),
    )
    return lista
  }, [records, tecnicosCampo, contratos, buscaCliente, buscaTecnico])

  if (erro) {
    return (
      <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm flex items-start gap-2.5 print:hidden">
        <TriangleAlert className="w-5 h-5 shrink-0 text-red-500 mt-0.5" />
        <p className="text-xs font-semibold">{erro}</p>
      </div>
    )
  }

  const carregando = records === null || tecnicosCampo === null || contratos === null
  const maxVisitas = linhas.reduce((acc, l) => Math.max(acc, l.visitas), 0)

  return (
    <div className="bg-white rounded-2xl p-5 sm:p-6 shadow-sm border border-slate-200/80">
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-sm font-bold text-slate-800 uppercase tracking-wider flex items-center gap-2">
          <CalendarCheck className="w-4 h-4 text-teal-600" />
          Ranking de visitas no período
        </h2>
        {!carregando && (
          <Badge className="bg-teal-50 text-teal-700 border border-teal-200 text-[11px]">
            {linhas.length} cliente{linhas.length === 1 ? '' : 's'}
          </Badge>
        )}
      </div>
      <p className="text-xs text-slate-500 -mt-2 mb-4">
        Visitas realizadas por cliente em {periodoLabel} — chamados da fila Campo com técnico de
        campo. Passe o mouse ou toque no cliente para ver os chamados.
      </p>

      {carregando ? (
        <div className="space-y-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-10 rounded-lg bg-slate-100 animate-pulse" />
          ))}
        </div>
      ) : linhas.length === 0 ? (
        <div className="py-8 text-center">
          <SearchX className="w-8 h-8 text-slate-300 mx-auto mb-2" />
          <p className="text-sm font-semibold text-slate-700">Nenhuma visita no período</p>
          <p className="text-xs text-slate-400 mt-1">
            Nenhum chamado da fila Campo com técnico de campo cadastrado em {periodoLabel}
            {buscaCliente.trim() ? ` para o cliente "${buscaCliente.trim()}"` : ''}
            {buscaTecnico.trim() ? ` e o técnico "${buscaTecnico.trim()}"` : ''}.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {linhas.map((l, idx) => (
            <div
              key={l.cliente}
              className={`space-y-1.5 rounded-lg -mx-2 px-2 py-1 transition-colors ${
                aoAbrirCliente ? 'cursor-pointer group hover:bg-teal-50/60' : ''
              }`}
              onClick={() => aoAbrirCliente?.(l.cliente)}
              title={
                aoAbrirCliente
                  ? `Ver os chamados de ${l.cliente} em Chamados (período: ${periodoLabel} · Campo)`
                  : undefined
              }
            >
              <div className="flex items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-5 h-5 rounded-full bg-slate-100 text-slate-600 text-[10px] font-bold flex items-center justify-center shrink-0">
                    {idx + 1}
                  </span>
                  <span
                    className="font-semibold text-slate-800 truncate group-hover:text-teal-700"
                    title={l.cliente}
                  >
                    {l.cliente}
                  </span>
                </div>
                <div className="flex items-center gap-3 shrink-0 font-mono">
                  <span className="font-bold text-teal-700">
                    {l.visitas} visita{l.visitas === 1 ? '' : 's'}
                  </span>
                </div>
              </div>
              {l.textoContrato && (
                <div className="pl-7">
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[10px] font-semibold border whitespace-nowrap ${
                      l.nivelContrato === 'vermelho'
                        ? 'bg-red-50 text-red-700 border-red-200'
                        : l.nivelContrato === 'amarelo'
                          ? 'bg-amber-50 text-amber-700 border-amber-200'
                          : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    }`}
                    title={`Contrato de visitas: ${l.textoContrato}`}
                  >
                    {l.textoContrato}
                  </span>
                </div>
              )}
              <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                <div
                  className="h-full rounded-full bg-teal-500 transition-all duration-500"
                  style={{
                    width:
                      maxVisitas > 0 ? `${Math.max(2, (l.visitas / maxVisitas) * 100)}%` : '0%',
                  }}
                />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
