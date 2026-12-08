import { supabase } from '@/lib/supabase/client'
import { traduzirErro } from '@/lib/erros'
import { normalizarBuscaNome } from '@/lib/busca-horas'

/**
 * Técnicos de campo (tabela field_technicians): nomes dos técnicos da fila
 * "Campo" cujos chamados contam como visita na régua de contratos de visitas.
 * Leitura para todos os autenticados; escrita somente admin (RLS), igual aos
 * contratos de horas/visitas. Não reutiliza department_capacity nem
 * client_contracts — é uma entidade própria.
 */

export interface FieldTechnician {
  id: string
  tecnico: string
  ativo: boolean
  created_at: string
  updated_at: string
}

export interface FieldTechnicianInsert {
  tecnico: string
  ativo?: boolean
}

export async function fetchFieldTechnicians(): Promise<FieldTechnician[]> {
  const { data, error } = await supabase
    .from('field_technicians')
    .select('id, tecnico, ativo, created_at, updated_at')
    .order('tecnico', { ascending: true })
  if (error) throw traduzirErro(error)
  return (data ?? []) as FieldTechnician[]
}

/**
 * Cadastra ou atualiza o técnico (um por nome). A unicidade no banco é um
 * índice único sobre a expressão `lower(trim(tecnico))` — o PostgREST não
 * aceita esse alvo no `onConflict`, então buscamos o registro existente antes
 * e casamos o nome pela MESMA normalização dos contratos (normalizarBuscaNome):
 * se houver, atualiza (reativando); se não, insere.
 */
export async function upsertFieldTechnician(record: FieldTechnicianInsert): Promise<void> {
  const tecnico = record.tecnico.trim()
  const chave = normalizarBuscaNome(tecnico)
  if (!chave) throw new Error('Informe o nome do técnico.')

  const { data: tecnicos, error: erroBusca } = await supabase
    .from('field_technicians')
    .select('id, tecnico')
  if (erroBusca) throw traduzirErro(erroBusca)

  const existente = (tecnicos ?? []).find((t) => normalizarBuscaNome(t.tecnico) === chave)

  const payload = {
    tecnico,
    ativo: record.ativo ?? true,
    updated_at: new Date().toISOString(),
  }

  if (existente) {
    const { error } = await supabase
      .from('field_technicians')
      .update(payload)
      .eq('id', existente.id)
    if (error) throw traduzirErro(error)
    return
  }

  const { error: erroInsert } = await supabase.from('field_technicians').insert(payload)
  if (erroInsert) throw traduzirErro(erroInsert)
}

export async function deleteFieldTechnician(id: string): Promise<void> {
  const { error } = await supabase.from('field_technicians').delete().eq('id', id)
  if (error) throw traduzirErro(error)
}
