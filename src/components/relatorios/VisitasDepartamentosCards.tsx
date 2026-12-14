import { useEffect, useMemo, useState } from 'react'
import { CalendarCheck, Inbox, Layers } from 'lucide-react'
import type { SupportRecord } from '@/types/support'
import { normalizeDepartamento } from '@/types/support'
import {
  contarVisitasPorCliente,
  contratoDeVisitasDoCliente,
  contrastarVisitas,
  type NivelAlertaVisitas,
} from '@/lib/contrato-visitas'
import { fetchClientVisitContracts } from '@/services/contratos-visitas'
import type { ClientVisitContract } from '@/services/contratos-visitas'
import { fetchFieldTechnicians } from '@/services/field-tecnicos'

/**
 * Dois cartões do relatório de cliente:
 * - "Visitas no período": MESMA régua do /contratos e do selo de /horas
 *   (departamento Campo + técnico na lista de Técnicos de Campo), com o
 *   contexto do contrato de visitas quando o cliente tem um.
 * - "Departamentos que atenderam": departamentos distintos dos chamados do
 *   período, com a quantidade de chamados de cada um.
 *
 * Recebe os chamados JÁ recortados pelo período (e pelo técnico, se houver)
 * pelo relatório — não faz recorte próprio.
 */

interface VisitasDepartamentosProps {
  cliente: string
  /** Chamados do cliente no período (já filtrados pelo relatório). */
  records: SupportRecord[]
  /** Chamados ainda carregando — cartões ficam em placeholder. */
  loading: boolean
}

const BADGE_NIVEL: Record<NivelAlertaVisitas, string> = {
  verde: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  amarelo: 'bg-amber-50 text-amber-700 border-amber-200',
  vermelho: 'bg-red-50 text-red-700 border-red-200',
}

export function VisitasDepartamentosCards({
  cliente,
  records,
  loading,
}: VisitasDepartamentosProps) {
  const [contratos, setContratos] = useState<ClientVisitContract[] | null>(null)
  const [tecnicosCampo, setTecnicosCampo] = useState<string[] | null>(null)
  const [erro, setErro] = useState(false)

  // Contratos e técnicos de Campo: carregados uma vez por montagem do relatório.
  useEffect(() => {
    let vivo = true
    Promise.all([fetchClientVisitContracts(), fetchFieldTechnicians()])
      .then(([lista, techs]) => {
        if (!vivo) return
        setContratos(lista)
        setTecnicosCampo(techs.filter((t) => t.ativo !== false).map((t) => t.tecnico))
      })
      .catch((err) => {
        console.error('Erro ao carregar contratos de visitas (relatório de cliente):', err)
        if (vivo) setErro(true)
      })
    return () => {
      vivo = false
    }
  }, [])

  const contrato = useMemo(
    () => (contratos ? contratoDeVisitasDoCliente(cliente, contratos) : null),
    [cliente, contratos],
  )

  // Visitas = chamados de Campo com técnico da lista (régua única do sistema).
  const visitas = useMemo(() => {
    if (!tecnicosCampo) return 0
    const contagem = contarVisitasPorCliente(records, tecnicosCampo)
    let total = 0
    for (const n of contagem.values()) total += n
    return total
  }, [records, tecnicosCampo])

  const contraste = useMemo(() => contrastarVisitas(visitas, contrato), [visitas, contrato])

  const departamentos = useMemo(() => {
    const mapa = new Map<string, number>()
    for (const r of records) {
      const nome = normalizeDepartamento(r.departamento) ?? 'Sem departamento'
      mapa.set(nome, (mapa.get(nome) ?? 0) + 1)
    }
    return Array.from(mapa.entries())
      .map(([nome, chamados]) => ({ nome, chamados }))
      .sort((a, b) => b.chamados - a.chamados || a.nome.localeCompare(b.nome, 'pt-BR'))
  }, [records])

  const totalChamados = records.length
  const carregandoVisitas = !erro && (contratos === null || tecnicosCampo === null)

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      {/* VISITAS NO PERÍODO */}
      <div className="bg-white rounded-2xl p-5 sm:p-6 shadow-sm border border-slate-200/80">
        <div className="flex items-start gap-3 mb-4">
          <div className="w-9 h-9 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center shrink-0">
            <CalendarCheck className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h3 className="text-base font-bold text-slate-900">Visitas no período</h3>
            <p className="text-xs text-slate-500">Chamados de Campo feitos por técnicos de campo</p>
          </div>
        </div>
        {loading || carregandoVisitas ? (
          <div className="h-24 bg-slate-50 rounded-xl animate-pulse" />
        ) : erro ? (
          <p className="text-xs text-red-600 font-semibold">
            Não foi possível carregar as visitas.
          </p>
        ) : (
          <div className="space-y-2">
            <p className="text-3xl font-extrabold text-slate-900 tabular-nums">{visitas}</p>
            {!contrato && (
              <p className="text-xs text-slate-500">Sem contrato de visitas cadastrado</p>
            )}
            {contrato && contrato.alocado && (
              <p className="text-xs text-slate-500">
                Cliente com técnico alocado — fora da contagem de contrato
              </p>
            )}
            {contrato && !contrato.alocado && contraste && (
              <div className="flex items-center gap-2 flex-wrap">
                <span
                  className={`text-xs font-semibold px-2 py-1 rounded-lg border ${BADGE_NIVEL[contraste.nivel]}`}
                >
                  {contraste.texto}
                </span>
              </div>
            )}
            {contrato && !contrato.alocado && !contraste && (
              <p className="text-xs text-slate-500">Contrato de visitas sem visitas contratadas</p>
            )}
          </div>
        )}
      </div>

      {/* DEPARTAMENTOS QUE ATENDERAM */}
      <div className="bg-white rounded-2xl p-5 sm:p-6 shadow-sm border border-slate-200/80">
        <div className="flex items-start gap-3 mb-4">
          <div className="w-9 h-9 rounded-xl bg-violet-50 text-violet-600 flex items-center justify-center shrink-0">
            <Layers className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h3 className="text-base font-bold text-slate-900">Departamentos que atenderam</h3>
            <p className="text-xs text-slate-500">Chamados do período por departamento</p>
          </div>
        </div>
        {loading ? (
          <div className="h-24 bg-slate-50 rounded-xl animate-pulse" />
        ) : departamentos.length === 0 ? (
          <div className="h-24 flex flex-col items-center justify-center text-slate-400">
            <Inbox className="w-8 h-8 mb-1 stroke-1" />
            <p className="text-xs">Nenhum departamento no período</p>
          </div>
        ) : (
          <ul className="space-y-3">
            {departamentos.map((d) => {
              const pct = totalChamados > 0 ? Math.round((d.chamados / totalChamados) * 100) : 0
              return (
                <li key={d.nome} className="space-y-1">
                  <div className="flex items-center justify-between gap-3 text-xs">
                    <span className="font-semibold text-slate-800 truncate">{d.nome}</span>
                    <span className="font-bold text-slate-900 tabular-nums shrink-0">
                      {d.chamados} {d.chamados === 1 ? 'chamado' : 'chamados'}
                      <span className="font-medium text-slate-400"> · {pct}%</span>
                    </span>
                  </div>
                  <div
                    className="h-1.5 rounded-full bg-slate-100 overflow-hidden"
                    aria-hidden="true"
                  >
                    <div
                      className="h-full rounded-full bg-violet-500"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </div>
  )
}
