import { useMemo } from 'react'
import { AlertTriangle, FileText } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import {
  contratoDoCliente,
  consumoParaContraste,
  contrastarComContrato,
} from '@/lib/contrato-contraste'
import type { ClientContract } from '@/services/contratos'

/**
 * Resumo compacto dos clientes cujo consumo está acima do contratado.
 * Cumulativos (banco de horas): consumo ACUMULADO da janela vs contratado
 * acumulado — o histórico completo alimenta o contraste. Não cumulativos:
 * média mensal do período vs contratado/mês (regra anterior intacta).
 * Visível para admin e colaborador, antes do ranking.
 */

interface ContratosResumoEstouroProps {
  contratos: ClientContract[]
  /** Média mensal e consumo por mês por cliente (nome exato de time_logs) da visão atual. */
  mediaMensalPorCliente: Map<
    string,
    { mediaHorasPorMes: number | null; consumoPorMes?: Record<string, number> }
  >
  /**
   * Consumo por mês ("AAAA-MM" → horas) por cliente do HISTÓRICO COMPLETO
   * (sem filtro de período) — necessário para o saldo acumulado do banco de
   * horas dos contratos cumulativos.
   */
  consumoCompletoPorCliente?: Map<string, Record<string, number>>
  /** Título do selo (default: "Contratos acima do contratado"). */
  titulo?: string
}

export function ContratosResumoEstouro({
  contratos,
  mediaMensalPorCliente,
  consumoCompletoPorCliente,
  titulo = 'Contratos acima do contratado',
}: ContratosResumoEstouroProps) {
  const estourados = useMemo(() => {
    const out: { cliente: string; texto: string }[] = []
    for (const [cliente, media] of mediaMensalPorCliente) {
      if (media?.mediaHorasPorMes == null) continue
      const contrato = contratoDoCliente(cliente, contratos)
      if (!contrato) continue
      const consumo = consumoParaContraste(
        contrato,
        media.consumoPorMes ?? null,
        consumoCompletoPorCliente?.get(cliente) ?? null,
      )
      const contraste = contrastarComContrato(media.mediaHorasPorMes, contrato, consumo)
      if (contraste?.estourou) out.push({ cliente, texto: contraste.texto })
    }
    // Maiores estouros primeiro (proporção consumo/contrato)
    return out.slice(0, 5)
  }, [contratos, mediaMensalPorCliente, consumoCompletoPorCliente])

  if (estourados.length === 0) return null

  return (
    <div className="bg-amber-50/70 border border-amber-200/80 rounded-2xl p-4 sm:p-5 print:hidden">
      <div className="flex items-center gap-2 mb-2">
        <AlertTriangle className="w-4 h-4 text-amber-600" />
        <h2 className="text-sm font-bold text-amber-900 uppercase tracking-wider">{titulo}</h2>
        <Badge className="bg-amber-100 text-amber-800 border border-amber-300 text-[11px] ml-auto">
          {estourados.length} cliente(s)
        </Badge>
      </div>
      <div className="space-y-1.5">
        {estourados.map((e) => (
          <div key={e.cliente} className="flex items-start gap-2 text-xs">
            <FileText className="w-3.5 h-3.5 text-amber-600 mt-0.5 shrink-0" />
            <p className="text-amber-900">
              <span className="font-bold">{e.cliente}</span> — {e.texto}
            </p>
          </div>
        ))}
      </div>
    </div>
  )
}
