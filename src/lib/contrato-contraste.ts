import { normalizarBuscaNome } from '@/lib/busca-horas'
import { formatarHorasDecimaisLegivel } from '@/lib/duracao'
import type { ClientContract } from '@/services/contratos'

/**
 * Contraste entre o consumo do cliente e o contrato cadastrado (client_contracts).
 *
 * NÃO cumulativo: compara a média mensal do período com as horas contratadas
 * POR MÊS — regra anterior, sem mudança.
 *
 * CUMULATIVO (BANCO DE HORAS — decisão do usuário): as horas contratadas são
 * POR MÊS e as horas não usadas de um mês viram SALDO que acumula dentro da
 * janela (periodo_meses, contada do mês atual para trás). O alerta compara o
 * CONSUMO ACUMULADO da janela com o CONTRATADO ACUMULADO (horas/mês × meses da
 * janela): estouro somente quando o consumo acumulado passa do contratado
 * acumulado (saldo final negativo). O valor gravado na tabela é sempre o
 * crédito mensal — nunca mais dividido pelo tamanho da janela.
 */

export interface ContrasteContrato {
  /** true quando o consumo passa do contratado (mensal ou acumulado, conforme o contrato). */
  estourou: boolean
  /** Texto exibido, ex.: "Média 26,3h/mês vs contrato 20h/mês — acima do contratado". */
  texto: string
  /** Somente cumulativos: saldo do banco de horas no fim da janela (horas). */
  saldoAcumulado?: number
  /** Somente cumulativos: consumo somado dentro da janela (horas). */
  consumoAcumulado?: number
  /** Somente cumulativos: crédito mensal × meses da janela (horas). */
  contratadoAcumulado?: number
}

export interface BancoDeHoras {
  estourou: boolean
  /** Saldo final do banco (positivo = horas não usadas disponíveis). */
  saldoAcumulado: number
  /** Consumo somado dentro da janela. */
  consumoAcumulado: number
  /** Crédito mensal × meses da janela. */
  contratadoAcumulado: number
  /** Meses "YYYY-MM" da janela, do mais antigo ao mês atual. */
  janela: string[]
}

/** Encontra o contrato do cliente casando o nome de forma tolerante (sem acentos/minúsculas). */
export function contratoDoCliente(
  cliente: string,
  contratos: ClientContract[],
): ClientContract | null {
  const alvo = normalizarBuscaNome(cliente)
  if (!alvo) return null
  return (
    contratos.find((c) => {
      const nome = normalizarBuscaNome(c.cliente)
      return nome !== '' && (nome === alvo || nome.includes(alvo) || alvo.includes(nome))
    }) ?? null
  )
}

/**
 * Horas contratadas POR MÊS. O valor gravado na tabela é sempre mensal —
 * inclusive nos cumulativos (a divisão antiga por periodo_meses interpretava o
 * valor como total da janela — ex.: 15h/mês × 12 virava 1,25h/mês — e
 * disparava falso estouro; corrigido pelo modelo banco de horas).
 */
export function contratadoMensal(contrato: ClientContract): number {
  return contrato.horas_contratadas
}

const arred2 = (v: number) => Math.round(v * 100) / 100

/** Últimos N meses ("YYYY-MM"), do mais antigo ao mês atual — janela do cumulativo. */
export function janelaCumulativa(periodoMeses: number, hoje: Date = new Date()): string[] {
  const n = Math.max(1, Math.floor(periodoMeses))
  const meses: string[] = []
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(hoje.getFullYear(), hoje.getMonth() - i, 1)
    meses.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`)
  }
  return meses
}

/**
 * Banco de horas: soma mês a mês (crédito mensal − consumo) dentro da janela.
 * Consumo só entra para meses DENTRO da janela (lançamentos mais antigos que
 * periodo_meses ficam de fora); mês da janela sem lançamento entra com 0 — o
 * crédito daquele mês permanece no saldo. Estouro = consumo acumulado >
 * contratado acumulado (saldo final negativo).
 */
export function bancoDeHoras(
  contrato: ClientContract,
  consumoPorMes: Record<string, number> | null | undefined,
  hoje: Date = new Date(),
): BancoDeHoras {
  const credito = contratadoMensal(contrato)
  const meses = contrato.cumulativo && contrato.periodo_meses ? contrato.periodo_meses : 1
  const janela = janelaCumulativa(meses, hoje)

  let saldo = 0
  let consumoAcumulado = 0
  for (const mes of janela) {
    const consumo = consumoPorMes?.[mes] ?? 0
    consumoAcumulado += consumo
    saldo += credito - consumo
  }

  const contratadoAcumulado = credito * janela.length
  return {
    // Tolerância de 0,005h (18s) para não estourar por arredondamento de centavos de hora.
    estourou: consumoAcumulado - contratadoAcumulado > 0.005,
    saldoAcumulado: arred2(saldo),
    consumoAcumulado: arred2(consumoAcumulado),
    contratadoAcumulado: arred2(contratadoAcumulado),
    janela,
  }
}

function textoJanela(meses: number): string {
  return `janela de ${meses} ${meses === 1 ? 'mês' : 'meses'}`
}

/** Minutos de um lançamento (aceita o campo opcional minutos_trabalhados da dedupe). */
function minutosDe(log: { minutos?: number | null; minutos_trabalhados?: number | null }): number {
  if (typeof log.minutos_trabalhados === 'number' && !isNaN(log.minutos_trabalhados)) {
    return log.minutos_trabalhados
  }
  return log.minutos || 0
}

/** "AAAA-MM" de data_lancamento ("2025-10-31" → "2025-10"); null sem data válida. */
function mesDeData(data: string | null | undefined): string | null {
  if (!data) return null
  const m = /^(\d{4})-(\d{2})/.exec(data)
  return m ? `${m[1]}-${m[2]}` : null
}

/**
 * Consumo em horas por mês ("AAAA-MM" → horas) por cliente, a partir dos
 * lançamentos JÁ DEDUPLICADOS. Alimenta o banco de horas dos cumulativos com o
 * histórico completo (a página /horas chama com todos os logs, sem filtro de
 * período) — lançamento sem data não tem mês e fica de fora.
 */
export function agregarConsumoPorMesPorCliente<
  T extends {
    cliente?: string | null
    data_lancamento?: string | null
    minutos?: number | null
    minutos_trabalhados?: number | null
  },
>(logs: T[]): Map<string, Record<string, number>> {
  const mapa = new Map<string, Map<string, number>>()
  for (const log of logs) {
    const cliente = log.cliente?.trim()
    const mes = mesDeData(log.data_lancamento)
    if (!cliente || !mes) continue
    const meses = mapa.get(cliente) || new Map<string, number>()
    meses.set(mes, (meses.get(mes) ?? 0) + minutosDe(log) / 60)
    mapa.set(cliente, meses)
  }
  const out = new Map<string, Record<string, number>>()
  for (const [cliente, meses] of mapa) {
    const rec: Record<string, number> = {}
    for (const [mes, horas] of meses) rec[mes] = Math.round(horas * 100) / 100
    out.set(cliente, rec)
  }
  return out
}

/**
 * Consumo por mês do cliente a partir do mapa agregado: tenta o nome exato e,
 * se não achar, casa de forma tolerante (sem acentos/minúsculas) — o nome
 * gravado no contrato pode variar do rótulo de time_logs.
 */
export function consumoPorMesDoCliente(
  cliente: string,
  mapa: Map<string, Record<string, number>> | undefined,
): Record<string, number> | null {
  const direto = mapa?.get(cliente)
  if (direto) return direto
  const alvo = normalizarBuscaNome(cliente)
  if (!alvo || !mapa) return null
  for (const [nome, consumo] of mapa) {
    const nomeNorm = normalizarBuscaNome(nome)
    if (nomeNorm && (nomeNorm === alvo || nomeNorm.includes(alvo) || alvo.includes(nomeNorm))) {
      return consumo
    }
  }
  return null
}

/**
 * Consumo a usar no contraste, conforme o contrato:
 * - CUMULATIVO: o histórico COMPLETO por mês (janela inteira, incluindo meses
 *   antes do período selecionado na tela — o banco de horas acumula saldo da
 *   janela toda). Sem histórico completo carregado, cai para o do período.
 * - NÃO cumulativo: o consumo do período da tela (regra mensal anterior).
 */
export function consumoParaContraste(
  contrato: ClientContract | null | undefined,
  consumoPeriodo: Record<string, number> | null | undefined,
  consumoCompleto: Record<string, number> | null | undefined,
): Record<string, number> | null {
  if (contrato?.cumulativo) {
    if (consumoCompleto && Object.keys(consumoCompleto).length > 0) return consumoCompleto
    return consumoPeriodo ?? null
  }
  return consumoPeriodo ?? null
}

export function contrastarComContrato(
  mediaHorasPorMes: number | null | undefined,
  contrato: ClientContract | null | undefined,
  consumoPorMes?: Record<string, number> | null,
  hoje: Date = new Date(),
): ContrasteContrato | null {
  if (!contrato || mediaHorasPorMes == null) return null

  if (contrato.cumulativo) {
    const credito = contratadoMensal(contrato)
    if (!(credito > 0)) return null

    // Com histórico mensal disponível: banco de horas completo.
    if (consumoPorMes && Object.keys(consumoPorMes).length > 0) {
      const b = bancoDeHoras(contrato, consumoPorMes, hoje)
      const consumoTexto = formatarHorasDecimaisLegivel(b.consumoAcumulado)
      const contratadoTexto = formatarHorasDecimaisLegivel(b.contratadoAcumulado)
      const base = `${consumoTexto} consumidos na ${textoJanela(b.janela.length)} vs ${contratadoTexto} contratados`
      if (b.estourou) {
        return {
          estourou: true,
          texto: `Banco de horas: ${base} — acima do acumulado`,
          saldoAcumulado: b.saldoAcumulado,
          consumoAcumulado: b.consumoAcumulado,
          contratadoAcumulado: b.contratadoAcumulado,
        }
      }
      return {
        estourou: false,
        texto: `Banco de horas: ${base} — saldo acumulado: ${formatarHorasDecimaisLegivel(b.saldoAcumulado)}`,
        saldoAcumulado: b.saldoAcumulado,
        consumoAcumulado: b.consumoAcumulado,
        contratadoAcumulado: b.contratadoAcumulado,
      }
    }

    // Sem histórico mensal (só a média do período): compara a média mensal com
    // o crédito mensal — aproximação do banco de horas quando a janela inteira
    // não está carregada na tela.
    const media = Math.round(mediaHorasPorMes * 10) / 10
    const estourou = mediaHorasPorMes > credito + 0.005
    const mediaTexto = formatarHorasDecimaisLegivel(media)
    const creditoTexto = formatarHorasDecimaisLegivel(credito)
    return {
      estourou,
      texto: estourou
        ? `Média ${mediaTexto}/mês vs contrato ${creditoTexto}/mês — acima do contratado`
        : `Média ${mediaTexto}/mês vs contrato ${creditoTexto}/mês — dentro do contratado`,
    }
  }

  // NÃO CUMULATIVO — regra anterior intacta: média mensal vs contratado/mês.
  const contratado = contratadoMensal(contrato)
  if (!(contratado > 0)) return null

  const media = Math.round(mediaHorasPorMes * 10) / 10
  const estourou = mediaHorasPorMes > contratado
  const mediaTexto = formatarHorasDecimaisLegivel(media)
  const contratoTexto = formatarHorasDecimaisLegivel(contratado)

  if (estourou) {
    return {
      estourou: true,
      texto: `Média ${mediaTexto}/mês vs contrato ${contratoTexto}/mês — acima do contratado`,
    }
  }
  return {
    estourou: false,
    texto: `Média ${mediaTexto}/mês vs contrato ${contratoTexto}/mês — dentro do contratado`,
  }
}
