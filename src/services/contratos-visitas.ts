import { supabase } from '@/lib/supabase/client'
import { traduzirErro } from '@/lib/erros'
import { normalizarBuscaNome } from '@/lib/busca-horas'

/**
 * Contratos de visitas por cliente (tabela client_visit_contracts).
 * Dois tipos de visita: fixas/mês e "se necessário"/mês — o limite total é a
 * soma das duas. Leitura para todos os autenticados; escrita somente admin
 * (RLS), igual aos contratos de horas.
 */

export interface ClientVisitContract {
  id: string
  cliente: string
  /** Visitas fixas contratadas por mês (0 = não tem). */
  visitas_fixas_mes: number
  /** Visitas "se necessário" contratadas por mês (0 = não tem). */
  visitas_se_necessario_mes: number
  created_at: string
  updated_at: string
}

export interface ClientVisitContractInsert {
  cliente: string
  visitas_fixas_mes: number
  visitas_se_necessario_mes: number
}

/** Limite total do contrato: fixas + "se necessário". */
export function totalVisitasContratadas(
  contrato: Pick<ClientVisitContract, 'visitas_fixas_mes' | 'visitas_se_necessario_mes'>,
): number {
  return (contrato.visitas_fixas_mes ?? 0) + (contrato.visitas_se_necessario_mes ?? 0)
}

export async function fetchClientVisitContracts(): Promise<ClientVisitContract[]> {
  const { data, error } = await supabase
    .from('client_visit_contracts')
    .select('id, cliente, visitas_fixas_mes, visitas_se_necessario_mes, created_at, updated_at')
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
 */
export async function upsertClientVisitContract(record: ClientVisitContractInsert): Promise<void> {
  const cliente = record.cliente.trim()
  const chave = normalizarBuscaNome(cliente)
  if (!chave) throw new Error('Informe o nome do cliente.')

  const fixas = Math.max(0, Math.floor(record.visitas_fixas_mes ?? 0))
  const seNecessario = Math.max(0, Math.floor(record.visitas_se_necessario_mes ?? 0))
  if (fixas + seNecessario <= 0) {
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
