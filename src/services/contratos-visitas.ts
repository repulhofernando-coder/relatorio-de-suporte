import { supabase } from '@/lib/supabase/client'
import { traduzirErro } from '@/lib/erros'
import { normalizarBuscaNome } from '@/lib/busca-horas'

/**
 * Contratos de visitas por cliente (tabela client_visit_contracts).
 * Dois tipos de visita: fixas/mês e "se necessário"/mês — o limite total é a
 * soma das duas. Leitura para todos os autenticados; escrita somente admin
 * (RLS), igual aos contratos de horas.
 *
 * Campos extras (aprovados com o usuário):
 * - visitas_por_ano: quando true, fixas/se necessário são ANUAIS (12/ano =
 *   1/mês equivalente na régua de contraste). O número cadastrado fica como
 *   está.
 * - alocado: quando true, o cliente tem técnico alocado — visitas ficam em
 *   branco (0) e ele fica FORA da contagem e dos alertas de visitas.
 */

export interface ClientVisitContract {
  id: string
  cliente: string
  /** Visitas fixas contratadas por mês (0 = não tem). */
  visitas_fixas_mes: number
  /** Visitas "se necessário" contratadas por mês (0 = não tem). */
  visitas_se_necessario_mes: number
  /** Visitas fixas/se necessário são ANUAIS (não mensais). */
  visitas_por_ano: boolean
  /** Cliente com técnico alocado: fica fora da contagem e dos alertas. */
  alocado: boolean
  created_at: string
  updated_at: string
}

export interface ClientVisitContractInsert {
  cliente: string
  /** Visitas fixas contratadas por mês (ou por ano, se visitas_por_ano). */
  visitas_fixas_mes: number
  /** Visitas "se necessário" contratadas por mês (ou por ano). */
  visitas_se_necessario_mes: number
  /** Visitas fixas/se necessário são ANUAIS (não mensais). */
  visitas_por_ano?: boolean
  /** Cliente com técnico alocado: fica fora da contagem e dos alertas. */
  alocado?: boolean
}

/** Limite total do contrato: fixas + "se necessário". */
export function totalVisitasContratadas(
  contrato: Pick<
    ClientVisitContract,
    'visitas_fixas_mes' | 'visitas_se_necessario_mes' | 'alocado'
  >,
): number {
  if (contrato.alocado) return 0
  return (contrato.visitas_fixas_mes ?? 0) + (contrato.visitas_se_necessario_mes ?? 0)
}

export async function fetchClientVisitContracts(): Promise<ClientVisitContract[]> {
  const { data, error } = await supabase
    .from('client_visit_contracts')
    .select(
      'id, cliente, visitas_fixas_mes, visitas_se_necessario_mes, visitas_por_ano, alocado, created_at, updated_at',
    )
    .order('cliente', { ascending: true })
  if (error) throw traduzirErro(error)
  return (data ?? []) as ClientVisitContract[]
}

/**
 * Cadastra ou atualiza o contrato de visitas de um cliente (um por cliente).
 * A unicidade no banco é um índice único sobre a expressão
 * `lower(trim(cliente))` — o PostgREST não aceita esse alvo no `onConflict`,
 * então buscamos o contrato existente antes e casamos o nome pela MESMA
 * normalização dos contratos de horas (normalizarBuscaNome): se houver,
 * atualiza; se não, insere.
 *
 * Regras:
 * - Alocado: visitas fixas/se necessário ficam em branco (0) — só a marcação
 *   "alocado" é salva.
 * - Sem alocado: exige pelo menos uma visita (fixa ou "se necessário").
 */
export async function upsertClientVisitContract(record: ClientVisitContractInsert): Promise<void> {
  const cliente = record.cliente.trim()
  const chave = normalizarBuscaNome(cliente)
  if (!chave) throw new Error('Informe o nome do cliente.')

  const alocado = record.alocado ?? false
  const fixas = Math.max(0, Math.floor(record.visitas_fixas_mes ?? 0))
  const seNecessario = Math.max(0, Math.floor(record.visitas_se_necessario_mes ?? 0))
  if (alocado) {
    // Cliente com técnico alocado: visitas em branco — só a marcação salva.
    if (fixas + seNecessario > 0) {
      throw new Error(
        'Cliente alocado: deixe as visitas em branco (o acompanhamento de visitas fica desativado para ele).',
      )
    }
  } else if (fixas + seNecessario <= 0) {
    throw new Error('Informe pelo menos uma visita fixa ou "se necessário" por mês.')
  }

  // A tabela tem poucos contratos: busca todos e casa o nome normalizado.
  const { data: contratos, error: erroBusca } = await supabase
    .from('client_visit_contracts')
    .select('id, cliente')
  if (erroBusca) throw traduzirErro(erroBusca)

  const existente = (contratos ?? []).find((c) => normalizarBuscaNome(c.cliente) === chave)

  const payload = {
    cliente,
    visitas_fixas_mes: fixas,
    visitas_se_necessario_mes: seNecessario,
    visitas_por_ano: record.visitas_por_ano ?? false,
    alocado,
    updated_at: new Date().toISOString(),
  }

  if (existente) {
    const { error } = await supabase
      .from('client_visit_contracts')
      .update(payload)
      .eq('id', existente.id)
    if (error) throw traduzirErro(error)
    return
  }

  const { error: erroInsert } = await supabase.from('client_visit_contracts').insert(payload)
  if (erroInsert) throw traduzirErro(erroInsert)
}

export async function deleteClientVisitContract(id: string): Promise<void> {
  const { error } = await supabase.from('client_visit_contracts').delete().eq('id', id)
  if (error) throw traduzirErro(error)
}
