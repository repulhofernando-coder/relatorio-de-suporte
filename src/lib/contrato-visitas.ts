import { normalizarBuscaNome } from '@/lib/busca-horas'
import type { ClientVisitContract } from '@/services/contratos-visitas'

/**
 * Contraste do consumo de visitas do cliente no período com o contrato de
 * visitas (tabela client_visit_contracts). A contagem considera QUALQUER
 * chamado cujo TIPO contenha "visita" (case/acento-insensível) — grafias reais
 * do banco como "Visitas Fixas" e "Visita Infraestrutura." todas casam.
 *
 * Regra de alerta (aprovada), igual aos contratos de horas:
 * - verde: dentro das visitas fixas;
 * - amarelo: consumiu TODAS as fixas e/ou entrou nas "se necessário" — sinal
 *   de demanda recorrente disfarçada;
 * - vermelho: estourou o limite total (fixas + se necessário).
 *
 * Fonte única de contagem: support_records (chamados). O tipo de chamado não
 * existe em time_logs (a tabela de horas não tem tipo), então não há dupla
 * contagem possível — mesma régua do painel de horas, que cruza chamados em
 * support_records com lançamentos em time_logs.
 */

export type NivelAlertaVisitas = 'verde' | 'amarelo' | 'vermelho'

export interface ContrasteVisitas {
  nivel: NivelAlertaVisitas
  fixasUsadas: number
  fixasContratadas: number
  /** Visitas do período além das fixas (caem nas "se necessário"). */
  seNecessarioUsadas: number
  seNecessarioContratadas: number
  totalUsadas: number
  totalContratadas: number
  /** Conta detalhada, ex.: "3 de 3 fixas + 1 de 2 se necessário". */
  texto: string
}

/** true quando o tipo do chamado é uma visita (contém "visita", sem acentos). */
export function ehChamadoDeVisita(tipoChamado: string | null | undefined): boolean {
  const tipo = normalizarBuscaNome(tipoChamado)
  return tipo.includes('visita')
}

/**
 * Casamento tolerante de cliente, MESMA régua de contratoDoCliente (contratos
 * de horas): igual sem acentos/caixa ou contido de um lado para o outro.
 */
export function contratoDeVisitasDoCliente(
  cliente: string,
  contratos: ClientVisitContract[],
): ClientVisitContract | null {
  const alvo = normalizarBuscaNome(cliente)
  if (!alvo) return null
  return (
    contratos.find((c) => {
      const nome = normalizarBuscaNome(c.cliente)
      return nome !== '' && (nome === alvo || nome.includes(alvo) || alvo.includes(nome))
    }) ?? null
  )
}

export function contrastarVisitas(
  visitasUsadas: number,
  contrato: ClientVisitContract | null | undefined,
): ContrasteVisitas | null {
  if (!contrato) return null
  const fixasContratadas = Math.max(0, contrato.visitas_fixas_mes ?? 0)
  const seNecessarioContratadas = Math.max(0, contrato.visitas_se_necessario_mes ?? 0)
  if (fixasContratadas + seNecessarioContratadas <= 0) return null

  const usadas = Math.max(0, visitasUsadas ?? 0)
  const fixasUsadas = Math.min(usadas, fixasContratadas)
  const seNecessarioUsadas = Math.max(0, usadas - fixasContratadas)
  const totalContratadas = fixasContratadas + seNecessarioContratadas

  let nivel: NivelAlertaVisitas
  if (usadas > totalContratadas) {
    nivel = 'vermelho' // estourou o limite total
  } else if (seNecessarioUsadas > 0 || usadas >= fixasContratadas) {
    nivel = 'amarelo' // consumiu todas as fixas e/ou entrou nas "se necessário"
  } else {
    nivel = 'verde' // dentro das fixas
  }

  const partes: string[] = []
  if (fixasContratadas > 0) partes.push(`${fixasUsadas} de ${fixasContratadas} fixas`)
  if (seNecessarioContratadas > 0) {
    partes.push(`${seNecessarioUsadas} de ${seNecessarioContratadas} se necessário`)
  }
  const texto = partes.length > 0 ? partes.join(' + ') : `${usadas} de 0`

  return {
    nivel,
    fixasUsadas,
    fixasContratadas,
    seNecessarioUsadas,
    seNecessarioContratadas,
    totalUsadas: usadas,
    totalContratadas,
    texto,
  }
}

/**
 * Conta as visitas por cliente no período: agrupa os registros de suporte
 * (já filtrados pela tela) cujo tipo contém "visita". A chave do mapa é o
 * nome EXATO do cliente em support_records, para casar com a exibição.
 */
export function contarVisitasPorCliente<T extends { cliente: string; tipo_chamado: string | null }>(
  records: T[],
): Map<string, number> {
  const contagem = new Map<string, number>()
  for (const r of records) {
    if (!ehChamadoDeVisita(r.tipo_chamado)) continue
    const cliente = r.cliente?.trim()
    if (!cliente) continue
    contagem.set(cliente, (contagem.get(cliente) ?? 0) + 1)
  }
  return contagem
}
