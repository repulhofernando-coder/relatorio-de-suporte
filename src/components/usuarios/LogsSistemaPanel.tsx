import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { RefreshCw, ScrollText, Loader2, ChevronLeft, ChevronRight, Search } from 'lucide-react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  fetchActivityLogs,
  ActivityLog,
  ActivityLogTipo,
  TIPO_LOG_LABEL,
  TIPOS_LOG,
} from '@/services/activity-logs'
import { traduzirErro } from '@/lib/erros'

const PAGE_SIZE = 50

const TIPO_BADGE_CLASSE: Record<string, string> = {
  login: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  login_falha: 'bg-rose-50 text-rose-700 border-rose-200',
  logout: 'bg-slate-100 text-slate-600 border-slate-200',
  importacao: 'bg-sky-50 text-sky-700 border-sky-200',
}

function formatarDataHora(iso: string): string {
  return new Date(iso).toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })
}

/**
 * Seção "Logs do sistema" da página /usuarios: auditoria de acesso e
 * importações (tabela activity_logs). Somente leitura — sem exclusão.
 * Filtros por tipo e busca por e-mail, 50 registros por página.
 */
export default function LogsSistemaPanel() {
  const [logs, setLogs] = useState<ActivityLog[] | null>(null)
  const [total, setTotal] = useState<number>(0)
  const [pagina, setPagina] = useState(0)
  const [tipo, setTipo] = useState<ActivityLogTipo | 'todos'>('todos')
  const [buscaEmail, setBuscaEmail] = useState('')
  const [buscaAplicada, setBuscaAplicada] = useState('')
  const [carregando, setCarregando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const buscaTimer = useRef<number | null>(null)

  const carregar = useCallback(async () => {
    setCarregando(true)
    setErro(null)
    try {
      const { logs: novos, total: novoTotal } = await fetchActivityLogs({
        page: pagina,
        pageSize: PAGE_SIZE,
        tipo,
        buscaEmail: buscaAplicada.trim() || null,
      })
      setLogs(novos)
      setTotal(novoTotal)
    } catch (err: unknown) {
      setLogs(null)
      setErro(traduzirErro(err))
    } finally {
      setCarregando(false)
    }
  }, [pagina, tipo, buscaAplicada])

  useEffect(() => {
    carregar()
  }, [carregar])

  // Busca por e-mail com debounce de 400 ms — reinicia para a 1ª página.
  const onBuscaEmailChange = (valor: string) => {
    setBuscaEmail(valor)
    if (buscaTimer.current) window.clearTimeout(buscaTimer.current)
    buscaTimer.current = window.setTimeout(() => {
      setBuscaAplicada(valor)
      setPagina(0)
    }, 400)
  }

  const trocarTipo = (novoTipo: ActivityLogTipo | 'todos') => {
    setTipo(novoTipo)
    setPagina(0)
  }

  const totalPaginas = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const faixa = useMemo(() => {
    if (total === 0) return null
    const de = pagina * PAGE_SIZE + 1
    const ate = Math.min((pagina + 1) * PAGE_SIZE, total)
    return `${de}–${ate} de ${total}`
  }, [pagina, total])

  return (
    <Card>
      <CardHeader className="pb-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <ScrollText className="w-5 h-5 text-teal-600" /> Logs do sistema
            </CardTitle>
            <CardDescription className="mt-1">
              Auditoria de acessos e importações: logins, tentativas falhas, logouts e importações
              de planilha (somente leitura).
            </CardDescription>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={carregar}
            disabled={carregando}
            className="gap-2"
          >
            {carregando ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <RefreshCw className="w-4 h-4" />
            )}
            Atualizar
          </Button>
        </div>

        <div className="flex flex-col sm:flex-row gap-3 mt-4">
          <div className="flex-1 space-y-1.5">
            <Label htmlFor="logs-busca-email" className="text-xs font-semibold text-slate-600">
              Buscar por e-mail
            </Label>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <Input
                id="logs-busca-email"
                value={buscaEmail}
                onChange={(e) => onBuscaEmailChange(e.target.value)}
                placeholder="ex.: maria@empresa.com.br"
                type="search"
                className="pl-9 h-9"
              />
            </div>
          </div>
          <div className="sm:w-56 space-y-1.5">
            <Label htmlFor="logs-filtro-tipo" className="text-xs font-semibold text-slate-600">
              Tipo de evento
            </Label>
            <Select value={tipo} onValueChange={trocarTipo}>
              <SelectTrigger id="logs-filtro-tipo" className="h-9">
                <SelectValue placeholder="Todos" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Todos os tipos</SelectItem>
                {TIPOS_LOG.map((t) => (
                  <SelectItem key={t} value={t}>
                    {TIPO_LOG_LABEL[t]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      </CardHeader>

      <CardContent className="pt-0">
        {erro && (
          <div className="bg-rose-50 border border-rose-200 text-rose-800 rounded-xl p-3.5 text-sm flex items-start gap-2">
            <Search className="w-4 h-4 mt-0.5 shrink-0" /> {erro}
          </div>
        )}

        {!erro && logs === null && (
          <div className="flex items-center justify-center gap-2 py-10 text-sm text-slate-500">
            <Loader2 className="w-4 h-4 animate-spin" /> Carregando logs…
          </div>
        )}

        {!erro && logs !== null && logs.length === 0 && (
          <div className="text-center py-10 text-sm text-slate-500">
            Nenhum registro encontrado com os filtros atuais.
          </div>
        )}

        {!erro && logs !== null && logs.length > 0 && (
          <>
            <div className="rounded-xl border border-slate-200 overflow-x-auto">
              <table className="w-full text-sm">
                <caption className="sr-only">Registros de auditoria do sistema</caption>
                <thead className="bg-slate-50">
                  <tr>
                    <th className="text-left px-3 py-2.5 font-semibold text-slate-600 whitespace-nowrap">
                      Data e hora
                    </th>
                    <th className="text-left px-3 py-2.5 font-semibold text-slate-600 whitespace-nowrap">
                      Usuário
                    </th>
                    <th className="text-left px-3 py-2.5 font-semibold text-slate-600 whitespace-nowrap">
                      Tipo
                    </th>
                    <th className="text-left px-3 py-2.5 font-semibold text-slate-600">Detalhes</th>
                  </tr>
                </thead>
                <tbody>
                  {logs.map((log) => (
                    <tr key={log.id} className="border-t border-slate-100">
                      <td className="px-3 py-2.5 text-slate-700 whitespace-nowrap">
                        {formatarDataHora(log.created_at)}
                      </td>
                      <td className="px-3 py-2.5 text-slate-700 break-all">
                        {log.user_email ?? '—'}
                      </td>
                      <td className="px-3 py-2.5">
                        <Badge
                          variant="outline"
                          className={`whitespace-nowrap ${TIPO_BADGE_CLASSE[log.tipo] ?? ''}`}
                        >
                          {TIPO_LOG_LABEL[log.tipo] ?? log.tipo}
                        </Badge>
                      </td>
                      <td className="px-3 py-2.5 text-slate-600">{log.detalhes ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 mt-4">
              <p className="text-xs text-slate-500">
                {faixa ? `${faixa} registro(s)` : 'Nenhum registro'} · página {pagina + 1} de{' '}
                {totalPaginas}
              </p>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setPagina((p) => Math.max(0, p - 1))}
                  disabled={pagina === 0 || carregando}
                  className="gap-1"
                >
                  <ChevronLeft className="w-4 h-4" /> Anterior
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setPagina((p) => Math.min(totalPaginas - 1, p + 1))}
                  disabled={pagina >= totalPaginas - 1 || carregando}
                  className="gap-1"
                >
                  Próxima <ChevronRight className="w-4 h-4" />
                </Button>
              </div>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  )
}
