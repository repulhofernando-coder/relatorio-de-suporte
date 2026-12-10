import { normalizarBuscaNome } from '@/lib/busca-horas'
import { normalizeDepartamento } from '@/types/support'
import type { ClientVisitContract } from '@/services/contratos-visitas'

/**
 * Contraste do consumo de visitas do cliente no período com o contrato de
 * visitas (tabela client_visit_contracts).
 *
 * RÉGUA NOVA (aprovada com o usuário, substitui a régua por tipo_chamado):
 * um chamado conta como VISITA quando o DEPARTAMENTO do chamado é "Campo" E
 * o TÉCNICO do chamado está na lista de Técnicos de Campo cadastrada
 * (tabela field_technicians). Técnicos fora da lista não contam, mesmo que o
 * chamado seja da fila Campo. Não existe coluna de status na base (só
 * sla_status), então NÃO há filtro de status concluído — todo chamado de
 * Campo com técnico da lista conta.
 *
 * Regra de alerta (aprovada), igual aos contratos de horas:
 * - verde: dentro das visitas fixas;
 * - amarelo: consumiu TODAS as fixas e/ou entrou nas "se necessário" — sinal
 *   de demanda recorrente disfarçada;
 * - vermelho: estourou o limite total (fixas + se necessário).
 *
 * Fonte única de contagem: support_records (chamados). O tipo de chamado não
 * existe em time_logs (a tabela de horas não tem tipo), então não há dupla
 * contagem possível — NUNCA somar time_logs aqui.
 *
 * CAMPOS EXTRAS (aprovados com o usuário):
 * - visitas_por_ano: os números cadastrados são ANUAIS — a régua converte
 *   para o mensal equivalente (12/ano = 1/mês; 3/ano = 0,25/mês) no cálculo
 *   dos alertas. O número exibido no painel permanece o original, com a
 *   marcação "por ano".
 * - alocado: cliente com técnico alocado fica FORA da contagem e dos alertas
 *   (contraste = null), com visitas em branco (0).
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

/**
 * true quando o departamento do chamado é a fila "Campo" — MESMA normalização
 * de acento/caixa/prefixos ("04. Campo") usada no sistema inteiro
 * (normalizeDepartamento).
 */
export function ehChamadoDeCampo(departamento: string | null | undefined): boolean {
  return normalizeDepartamento(departamento) === 'Campo'
}

/**
 * true quando o técnico está na lista de Técnicos de Campo cadastrada
 * (casamento tolerante: igual sem acentos/caixa ou contido de um lado para o
 * outro, MESMA régua dos nomes de cliente).
 */
export function tecnicoPertenceAoCampo(
  tecnico: string | null | undefined,
  tecnicosCampo: readonly string[],
): boolean {
  const alvo = normalizarBuscaNome(tecnico)
  if (!alvo) return false
  return tecnicosCampo.some((t) => {
    const nome = normalizarBuscaNome(t)
    return nome !== '' && (nome === alvo || nome.includes(alvo) || alvo.includes(nome))
  })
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

/** Converte o número cadastrado (fixas ou "se necessário") em visitas/mês. */
function porMes(valor: number, porAno: boolean): number {
  if (!porAno) return valor
  return valor > 0 ? valor / 12 : 0
}

export function contrastarVisitas(
  visitasUsadas: number,
  contrato: ClientVisitContract | null | undefined,
): ContrasteVisitas | null {
  if (!contrato || contrato.alocado) return null // alocado: fora da contagem e dos alertas
  const porAno = contrato.visitas_por_ano ?? false
  // Números anuais são convertidos para o mensal equivalente (12/ano = 1/mês;
  // 3/ano = 0,25/mês) — o painel exibe o valor original com a marca "por ano".
  const fixasContratadas = Math.max(0, porMes(contrato.visitas_fixas_mes ?? 0, porAno))
  const seNecessarioContratadas = Math.max(
    0,
    porMes(contrato.visitas_se_necessario_mes ?? 0, porAno),
  )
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
  if (fixasContratadas > 0) {
    partes.push(
      `${formatarFracao(fixasUsadas)} de ${formatarFracao(fixasContratadas)} fixa${
        fixasContratadas === 1 ? '' : 's'
      }${porAno ? '/ano' : '/mês'}`,
    )
  }
  if (seNecessarioContratadas > 0) {
    partes.push(
      `${formatarFracao(seNecessarioUsadas)} de ${formatarFracao(
        seNecessarioContratadas,
      )} se necessário${porAno ? '/ano' : '/mês'}`,
    )
  }
  const texto = partes.length > 0 ? partes.join(' + ') : `${formatarFracao(usadas)} de 0`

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

/** Formata 0,25 como "0,25", 1 como "1", 1,5 como "1,5" (pt-BR). */
function formatarFracao(v: number): string {
  return Number.isInteger(v) ? String(v) : v.toFixed(2).replace('.', ',').replace(/0$/, '')
}

/**
 * Conta as visitas por cliente no período: agrupa os registros de suporte
 * (já filtrados pela tela) pela RÉGUA NOVA — departamento "Campo" E técnico
 * na lista de Técnicos de Campo salva. A chave do mapa é o nome EXATO do
 * cliente em support_records, para casar com a exibição.
 */
export function contarVisitasPorCliente<
  T extends { cliente: string; departamento: string | null; tecnico: string },
>(records: T[], tecnicosCampo: readonly string[]): Map<string, number> {
  const contagem = new Map<string, number>()
  for (const r of records) {
    if (!ehChamadoDeCampo(r.departamento)) continue
    if (!tecnicoPertenceAoCampo(r.tecnico, tecnicosCampo)) continue
    const cliente = r.cliente?.trim()
    if (!cliente) continue
    contagem.set(cliente, (contagem.get(cliente) ?? 0) + 1)
  }
  return contagem
}
