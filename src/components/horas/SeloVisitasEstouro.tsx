import { useMemo } from 'react'
import { CalendarCheck, TriangleAlert } from 'lucide-react'
import { useVisitasBase } from '@/hooks/use-visitas-base'
import {
  contarVisitasPorCliente,
  contratoDeVisitasDoCliente,
  contrastarVisitas,
} from '@/lib/contrato-visitas'
import { fetchClientVisitContracts } from '@/services/contratos-visitas'
import { fetchFieldTechnicians } from '@/services/field-tecnicos'
import { normalizarBuscaNome } from '@/lib/busca-horas'
import type { ClientVisitContract } from '@/services/contratos-visitas'
import type { SupportRecord } from '@/types/support'

/**
 * Selo de contratos de VISITAS estourados no período (mesma estética do selo
 * de estouro de horas em /horas, ContratosResumoEstouro): carrega os contratos
 * de visitas e os chamados de Campo e lista os clientes em risco.
 *
 * v0.0.136 — BASE COMPARTILHADA (hook useVisitasBase): contratos de visitas,
 * técnicos de campo e chamados de Campo com o período recortado NO BANCO
 * (gte/lte em data_chamado, índices da v0.0.134), reconstruindo a query a cada
 * lote (issue #767). O recorte em memória abaixo é a SEGUNDA CAMADA (régua
 * v0.0.126 preservada).
 *
 * v0.0.128 — FIM DAS DUPLICATE KEYS: a chave do agrupamento é o cliente do
 * CONTRATO quando ele existe. Variantes em support_records que resolvem para
 * o mesmo contrato ("Pelog" e "Pelog, Mundo Open Tecnologia") somam numa
 * única linha — antes ficavam em duas linhas com o mesmo nome exibido
 * (contrato.cliente), gerando avisos de React key duplicada no console.
 */

interface SeloVisitasProps {
  startDate?: string // YYYY-MM-DD
  endDate?: string // YYYY-MM-DD
  /** Filtro de cliente em memória (mesma régua do ranking — substring). */
  buscaCliente?: string
}

interface LinhaRisco {
  cliente: string
  texto: string
  nivel: 'amarelo' | 'vermelho'
}

export function SeloVisitasEstouro({ startDate, endDate, buscaCliente = '' }: SeloVisitasProps) {
  // Base compartilhada do hook: contratos + técnicos de campo + chamados de
  // Campo com o período recortado NO BANCO (mesma base do ranking e do resumo).
  // SEM filtro de técnico aqui: a régua de CONTRATO conta o cliente inteiro
  // (comportamento da /horas preservado — nada muda de régua).
  const { contratos, tecnicosCampo, base, erro } = useVisitasBase({
    startDate,
    endDate,
    origem: 'selo',
    mensagemErro: 'Não foi possível carregar os contratos de visitas.',
  })

  // Recorte de período em memória — ÚNICO recorte, comparando strings ISO
  // (data_chamado.slice(0, 10) vs YYYY-MM-DD), mesma régua do dashboard.
  // (data_chamado é DATE no banco — já vem 'YYYY-MM-DD'; o slice é guarda.)
  const noPeriodo = useMemo(() => {
    if (!base) return null
    return base.filter((r) => {
      const data = (r.data_chamado ?? '').slice(0, 10)
      if (startDate && (!data || data < startDate)) return false
      if (endDate && (!data || data > endDate)) return false
      return true
    })
  }, [base, startDate, endDate])

  const linhas = useMemo<LinhaRisco[]>(() => {
    if (!noPeriodo || !tecnicosCampo || !contratos) return []

    // Filtro de cliente em memória — MESMA régua do ranking e dos cards
    // (normalizado, substring, sobre os chamados já recortados, sem query).
    const termoCliente = normalizarBuscaNome(buscaCliente)
    const filtrados = termoCliente
      ? noPeriodo.filter((r) => normalizarBuscaNome(r.cliente).includes(termoCliente))
      : noPeriodo

    const contagem = contarVisitasPorCliente(filtrados, tecnicosCampo)

    // AGRUPAMENTO POR CONTRATO: a chave de cada linha é o cliente do CONTRATO
    // quando ele existe (senão o nome normalizado do registro). Assim variantes
    // de nome em support_records que resolvem para o mesmo contrato ("Pelog" e
    // "Pelog, Mundo Open Tecnologia") somam numa ÚNICA linha — antes cada
    // variante virava uma linha com o mesmo nome exibido (contrato.cliente),
    // o que gerava React duplicate keys ('Pel', 'Amb', 'Sid Store'...).
    const visitasPorChave = new Map<string, number>()
    const nomePorChave = new Map<string, string>()
    for (const [cliente, usadas] of contagem) {
      const contrato = contratoDeVisitasDoCliente(cliente, contratos)
      const chave = contrato ? normalizarBuscaNome(contrato.cliente) : normalizarBuscaNome(cliente)
      if (!chave) continue
      visitasPorChave.set(chave, (visitasPorChave.get(chave) ?? 0) + usadas)
      const nomeAtual = nomePorChave.get(chave)
      // Nome exibido: o contrato tem precedência; sem contrato, o mais completo.
      if (contrato) nomePorChave.set(chave, contrato.cliente)
      else if (!nomeAtual || cliente.length > nomeAtual.length) nomePorChave.set(chave, cliente)
    }

    const risco: LinhaRisco[] = []
    for (const [chave, usadas] of visitasPorChave) {
      const cliente = nomePorChave.get(chave) ?? chave
      const contrato = contratoDeVisitasDoCliente(cliente, contratos)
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
    return risco
  }, [noPeriodo, tecnicosCampo, contratos, buscaCliente])

  if (erro) {
    return (
      <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm flex items-start gap-2.5 print:hidden">
        <TriangleAlert className="w-5 h-5 shrink-0 text-red-500 mt-0.5" />
        <p className="text-xs font-semibold">{erro}</p>
      </div>
    )
  }

  if (contratos === null || tecnicosCampo === null || base === null || linhas.length === 0)
    return null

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
