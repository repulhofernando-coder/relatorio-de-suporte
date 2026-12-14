import { useEffect, useMemo, useState } from 'react'
import { MapPin, CalendarDays, Users, UserRound } from 'lucide-react'
import { supabase } from '@/lib/supabase/client'
import {
  contarVisitasPorCliente,
  contratoDeVisitasDoCliente,
  tecnicoPertenceAoCampo,
} from '@/lib/contrato-visitas'
import { fetchClientVisitContracts } from '@/services/contratos-visitas'
import type { ClientVisitContract } from '@/services/contratos-visitas'
import { fetchFieldTechnicians } from '@/services/field-tecnicos'
import { normalizarBuscaNome } from '@/lib/busca-horas'
import { countBusinessDays } from '@/lib/business-days'
import { CountUp } from '@/components/dashboard/CountUp'
import type { SupportRecord } from '@/types/support'

/**
 * Caixinhas de resumo de VISITAS (/horas) — mesmo estilo visual dos cards de
 * horas da própria tela (brancos, borda arredondada, ícone à esquerda, rótulo
 * em maiúsculas e valor grande). Aparecem logo acima do "Ranking de visitas
 * no período".
 *
 * MESMA RÉGUA dos contratos de visitas (src/lib/contrato-visitas.ts): visita
 * = chamado do departamento "Campo" cujo técnico está na lista de Técnicos de
 * Campo (field_technicians, ativos). MESMO AGRUPAMENTO do ranking (v0.0.128):
 * a chave do cliente é o cliente do CONTRATO quando ele existe, então
 * variantes de grafia ("Pelog" / "Pelog, Mundo Open Tecnologia") somam numa
 * linha só.
 *
 * v0.0.132 — MESMA BASE ÚNICA e MESMO RECORTE DE PERÍODO EM MEMÓRIA do
 * ranking (correção v0.0.126): a base de chamados de Campo é carregada UMA
 * ÚNICA VEZ por montagem, SEM filtro de data no servidor, e o período
 * (startDate/endDate do range ativo) é aplicado DEPOIS, em memória, num
 * ÚNICO useMemo que alimenta os 4 cards. Impossível o card mostrar acumulado
 * quando o filtro é de mês (bug antigo das "49 visitas da Pelog").
 *
 * Cards:
 * 1. Visitas no período — total no recorte (soma das contagens por cliente);
 * 2. Média por dia útil — total ÷ dias úteis do recorte (seg–sex, sem
 *    feriados), 1 casa decimal;
 * 3. Clientes atendidos — clientes DISTINTOS com ao menos 1 visita;
 * 4. Técnico mais ativo — técnico de campo com mais visitas ("Nome · N"),
 *    empate resolvido pelo primeiro em ordem alfabética; sem visitas = "—".
 */

interface ResumoVisitasCardsProps {
  startDate?: string // YYYY-MM-DD
  endDate?: string // YYYY-MM-DD
  buscaCliente?: string
  buscaTecnico?: string
}

export interface ResumoVisitas {
  /** Total de visitas no recorte (soma das contagens por cliente). */
  totalVisitas: number
  /** Média de visitas por dia útil do recorte (1 casa decimal). */
  mediaPorDiaUtil: number | null
  /** Dias úteis considerados no divisor (seg–sex, sem feriados). */
  diasUteis: number
  /** Clientes distintos (chave de contrato) com ao menos 1 visita. */
  clientesAtendidos: number
  /** Técnico de campo com mais visitas + quantidade; null se sem visitas. */
  tecnicoMaisAtivo: { nome: string; visitas: number } | null
}

export function resumirVisitasNoPeriodo(
  base: SupportRecord[],
  tecnicosCampo: readonly string[],
  contratos: ClientVisitContract[],
  startDate?: string,
  endDate?: string,
  buscaCliente = '',
  buscaTecnico = '',
): ResumoVisitas {
  // Recorte de período em memória (strings ISO, MESMA régua do ranking).
  const noPeriodo = base.filter((r) => {
    const data = (r.data_chamado ?? '').slice(0, 10)
    if (startDate && (!data || data < startDate)) return false
    if (endDate && (!data || data > endDate)) return false
    return true
  })

  // Busca local de cliente/técnico — mesma régua do ranking (normalizada,
  // substring), aplicada sobre o recorte, sem nova query.
  const termoCliente = normalizarBuscaNome(buscaCliente)
  const termoTecnico = normalizarBuscaNome(buscaTecnico)
  const filtrados = noPeriodo.filter((r) => {
    if (termoCliente && !normalizarBuscaNome(r.cliente).includes(termoCliente)) return false
    if (termoTecnico && !normalizarBuscaNome(r.tecnico).includes(termoTecnico)) return false
    return true
  })

  // Chave de agrupamento = cliente do CONTRATO quando existe (v0.0.128),
  // senão o nome do registro — idêntico ao ranking.
  const visitasPorChave = new Map<string, number>()
  for (const [cliente, visitas] of contarVisitasPorCliente(filtrados, tecnicosCampo)) {
    if (visitas <= 0) continue
    const contrato = contratoDeVisitasDoCliente(cliente, contratos)
    const chave = normalizarBuscaNome(contrato ? contrato.cliente : cliente)
    if (!chave) continue
    visitasPorChave.set(chave, (visitasPorChave.get(chave) ?? 0) + visitas)
  }

  const totalVisitas = [...visitasPorChave.values()].reduce((acc, v) => acc + v, 0)
  const clientesAtendidos = visitasPorChave.size

  // Dias úteis do recorte (seg–sex, sem feriados): quando o range tem as duas
  // pontas usa as datas do filtro; no "Tudo" (sem pontas) usa a extensão real
  // dos chamados no recorte.
  let diasUteis = 0
  if (startDate && endDate) {
    diasUteis = countBusinessDays(startDate, endDate)
  } else {
    let min: string | undefined
    let max: string | undefined
    for (const r of noPeriodo) {
      const data = (r.data_chamado ?? '').slice(0, 10)
      if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) continue
      if (!min || data < min) min = data
      if (!max || data > max) max = data
    }
    if (min && max) diasUteis = countBusinessDays(min, max)
  }

  // Técnico mais ativo: mais visitas no recorte; empate = primeiro alfabético;
  // sem visitas = "—" (null).
  const visitasPorTecnico = new Map<string, number>()
  for (const r of filtrados) {
    if (!tecnicoPertenceAoCampo(r.tecnico, tecnicosCampo)) continue
    const nome = r.tecnico?.trim()
    if (!nome) continue
    visitasPorTecnico.set(nome, (visitasPorTecnico.get(nome) ?? 0) + 1)
  }
  let tecnicoMaisAtivo: ResumoVisitas['tecnicoMaisAtivo'] = null
  for (const [nome, visitas] of visitasPorTecnico) {
    if (
      !tecnicoMaisAtivo ||
      visitas > tecnicoMaisAtivo.visitas ||
      (visitas === tecnicoMaisAtivo.visitas &&
        nome.localeCompare(tecnicoMaisAtivo.nome, 'pt-BR') < 0)
    ) {
      tecnicoMaisAtivo = { nome, visitas }
    }
  }

  return {
    totalVisitas,
    mediaPorDiaUtil: diasUteis > 0 ? totalVisitas / diasUteis : null,
    diasUteis,
    clientesAtendidos,
    tecnicoMaisAtivo,
  }
}

export function ResumoVisitasCards({
  startDate,
  endDate,
  buscaCliente = '',
  buscaTecnico = '',
}: ResumoVisitasCardsProps) {
  const [contratos, setContratos] = useState<ClientVisitContract[] | null>(null)
  const [tecnicosCampo, setTecnicosCampo] = useState<string[] | null>(null)
  /** Base COMPLETA de chamados de Campo (todos os períodos), carregada 1 vez. */
  const [base, setBase] = useState<SupportRecord[] | null>(null)
  const [erro, setErro] = useState<string | null>(null)

  // Prova de bundle: se o console NÃO mostrar esta linha, o browser está
  // rodando um bundle antigo do preview.
  useEffect(() => {
    // eslint-disable-next-line no-console
    console.info('[Resumo de visitas] bundle v0.0.132 (mesma base e recorte do ranking de visitas)')
  }, [])

  // Base carregada UMA VEZ por montagem — trocar período/busca não refaz query.
  // Query RECONSTRUÍDA a cada lote (builder do supabase-js é mutável — issue
  // supabase-js #767). SEM filtro de data no servidor: o período é aplicado
  // em memória no useMemo abaixo, única fonte dos 4 cards.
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

        const all: SupportRecord[] = []
        const PAGE = 1000
        for (let from = 0; ; from += PAGE) {
          const query = supabase
            .from('support_records')
            .select('cliente, departamento, tecnico, data_chamado')
            .ilike('departamento', 'Campo')
            .range(from, from + PAGE - 1)
          const { data, error } = await query
          if (error) throw error
          const rows = (data ?? []) as SupportRecord[]
          all.push(...rows)
          if (rows.length < PAGE) break
        }
        if (!vivo) return
        setBase(all)
      } catch (err) {
        console.error('Erro ao carregar o resumo de visitas (/horas):', err)
        if (vivo) setErro('Não foi possível carregar o resumo de visitas.')
      }
    }
    carregar()
    return () => {
      vivo = false
    }
  }, [])

  const resumo = useMemo<ResumoVisitas | null>(() => {
    if (!base || !tecnicosCampo || !contratos) return null
    return resumirVisitasNoPeriodo(
      base,
      tecnicosCampo,
      contratos,
      startDate,
      endDate,
      buscaCliente,
      buscaTecnico,
    )
  }, [base, tecnicosCampo, contratos, startDate, endDate, buscaCliente, buscaTecnico])

  if (erro) {
    return (
      <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm flex items-start gap-2.5 print:hidden">
        <MapPin className="w-5 h-5 shrink-0 text-red-500 mt-0.5" />
        <p className="text-xs font-semibold">{erro}</p>
      </div>
    )
  }

  const carregando = base === null || tecnicosCampo === null || contratos === null

  if (carregando || !resumo) {
    return (
      <div
        className="grid grid-cols-2 lg:grid-cols-4 gap-4"
        aria-busy="true"
        aria-label="Carregando resumo de visitas"
      >
        {[0, 1, 2, 3].map((i) => (
          <div
            key={i}
            className="h-24 rounded-2xl bg-slate-100 border border-slate-200/80 animate-pulse"
          />
        ))}
      </div>
    )
  }

  const tecnicoTexto = resumo.tecnicoMaisAtivo
    ? `${resumo.tecnicoMaisAtivo.nome} · ${resumo.tecnicoMaisAtivo.visitas}`
    : '—'
  const mediaTexto =
    resumo.mediaPorDiaUtil !== null
      ? resumo.mediaPorDiaUtil.toLocaleString('pt-BR', {
          minimumFractionDigits: 1,
          maximumFractionDigits: 1,
        })
      : '—'

  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
      <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200/80">
        <div className="flex items-center gap-2 text-slate-400 text-[11px] font-semibold uppercase mb-2">
          <MapPin className="w-3.5 h-3.5" />
          Visitas no período
        </div>
        <p className="text-2xl font-bold text-slate-900">
          <CountUp value={resumo.totalVisitas} />
        </p>
        {resumo.diasUteis > 0 && (
          <p className="text-[11px] text-slate-400 mt-0.5">
            {resumo.diasUteis} dia(s) útil(is) no período
          </p>
        )}
      </div>
      <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200/80">
        <div className="flex items-center gap-2 text-slate-400 text-[11px] font-semibold uppercase mb-2">
          <CalendarDays className="w-3.5 h-3.5" />
          Média por dia útil
        </div>
        <p className="text-2xl font-bold text-slate-900">
          <CountUp
            value={resumo.mediaPorDiaUtil ?? 0}
            formatter={(v) => v.toFixed(1).replace('.', ',')}
          />
        </p>
        <p className="text-[11px] text-slate-400 mt-0.5">seg–sex, sem feriados</p>
      </div>
      <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200/80">
        <div className="flex items-center gap-2 text-slate-400 text-[11px] font-semibold uppercase mb-2">
          <Users className="w-3.5 h-3.5" />
          Clientes atendidos
        </div>
        <p className="text-2xl font-bold text-slate-900">
          <CountUp value={resumo.clientesAtendidos} />
        </p>
        <p className="text-[11px] text-slate-400 mt-0.5">com ao menos 1 visita no período</p>
      </div>
      <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200/80">
        <div className="flex items-center gap-2 text-slate-400 text-[11px] font-semibold uppercase mb-2">
          <UserRound className="w-3.5 h-3.5" />
          Técnico mais ativo
        </div>
        <p className="text-2xl font-bold text-slate-900 truncate" title={tecnicoTexto}>
          {tecnicoTexto}
        </p>
        <p className="text-[11px] text-slate-400 mt-0.5">técnico de campo com mais visitas</p>
      </div>
    </div>
  )
}
