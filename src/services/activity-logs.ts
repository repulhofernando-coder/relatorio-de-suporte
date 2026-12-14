import { supabase } from '@/lib/supabase/client'

/**
 * Logs de atividade do sistema (auditoria de acesso) — tabela activity_logs.
 *
 * Eventos gravados pelo próprio app (client-side):
 * - 'login'        → login com sucesso
 * - 'login_falha'  → tentativa de login com e-mail/senha inválidos
 * - 'logout'       → saída do sistema
 * - 'importacao'   → importação de planilha concluída (arquivo + nº de registros)
 *
 * RLS: SELECT somente para admin (user_profiles.role = 'admin'); INSERT para
 * qualquer cliente do app (anon ou authenticated) — a tentativa falha de login
 * acontece SEM sessão (token anônimo) e precisa ser gravada do mesmo jeito.
 * Nunca há exclusão — o painel em /usuarios é somente leitura.
 */

export type ActivityLogTipo = 'login' | 'login_falha' | 'logout' | 'importacao'

export interface ActivityLog {
  id: string
  created_at: string
  user_id: string | null
  user_email: string | null
  tipo: ActivityLogTipo
  detalhes: string | null
}

/** Rótulo de cada tipo de log (badge colorido no painel de /usuarios). */
export const TIPO_LOG_LABEL: Record<ActivityLogTipo, string> = {
  login: 'Login',
  login_falha: 'Tentativa falha',
  logout: 'Logout',
  importacao: 'Importação',
}

/** Tipos de evento, na ordem exibida no filtro do painel. */
export const TIPOS_LOG: ActivityLogTipo[] = ['login', 'login_falha', 'logout', 'importacao']

/**
 * Grava um evento de auditoria. Best-effort de verdade: dispara a inserção em
 * background (fire-and-forget) e engole QUALQUER falha — rede, RLS, fetch
 * abortado — sem lançar, sem propagar e sem exibir nada na UI. A tela de login
 * NUNCA pode quebrar por causa de um log.
 */
export function registrarLogAtividade(
  tipo: ActivityLogTipo,
  opcoes?: {
    userEmail?: string | null
    userId?: string | null
    detalhes?: string | null
  },
): void {
  try {
    const payload = {
      tipo,
      user_email: opcoes?.userEmail?.trim() || null,
      user_id: opcoes?.userId || null,
      detalhes: opcoes?.detalhes?.trim() || null,
    }

    void (async () => {
      try {
        const { error } = await supabase.from('activity_logs').insert(payload)
        if (error) {
          console.error('Falha ao gravar log de atividade:', error.message)
        }
      } catch (err) {
        console.error('Falha ao gravar log de atividade:', err)
      }
    })()
  } catch (err) {
    console.error('Falha ao gravar log de atividade:', err)
  }
}

export interface BuscarLogsParams {
  /** Filtro por tipo ("todos" quando sem filtro). */
  tipo: ActivityLogTipo | 'todos'
  /** Busca por parte do e-mail (case-insensitive), sem trim. */
  buscaEmail: string | null
  /** Página a partir de 0. */
  page: number
  /** Registros por página. */
  pageSize: number
}

export interface ResultadoLogs {
  logs: ActivityLog[]
  total: number
}

/**
 * Busca os logs mais recentes primeiro, com filtro por tipo e por e-mail e
 * paginação (contagem total para montar a paginação).
 */
export async function fetchActivityLogs(params: BuscarLogsParams): Promise<ResultadoLogs> {
  let query = supabase
    .from('activity_logs')
    .select('id, created_at, user_id, user_email, tipo, detalhes', { count: 'exact' })
    .order('created_at', { ascending: false })
    .range(params.page * params.pageSize, (params.page + 1) * params.pageSize - 1)

  if (params.tipo !== 'todos') {
    query = query.eq('tipo', params.tipo)
  }
  if (params.buscaEmail) {
    query = query.ilike('user_email', `%${params.buscaEmail}%`)
  }

  const { data, error, count } = await query
  if (error) throw new Error(error.message)

  return {
    logs: (data ?? []) as unknown as ActivityLog[],
    total: count ?? 0,
  }
}
