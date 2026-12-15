import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Building2 } from 'lucide-react'
import { MapPin, RefreshCw, Search } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { SeloVisitasEstouro } from '@/components/horas/SeloVisitasEstouro'
import { RankingVisitasPeriodo } from '@/components/horas/RankingVisitasPeriodo'
import { ResumoVisitasCards } from '@/components/horas/ResumoVisitasCards'

/**
 * Página VISITAS (v0.0.137) — separada da /horas: só o que é de visitas de
 * campo (selo de contratos, 4 caixinhas de resumo e ranking do período). O
 * filtro de setor/departamento NÃO existe aqui de propósito: a régua de
 * visitas (v0.0.113) já é fixa — chamados do departamento "Campo" cujo
 * técnico está em field_technicians — e desacoplar a filtragem é o que tira
 * o recálculo de visitas da troca de setor em /horas (e vice-versa).
 *
 * Componentes REUSADOS sem mudança de régua: ResumoVisitasCards,
 * RankingVisitasPeriodo e SeloVisitasEstouro (mesma base do hook
 * useVisitasBase, agrupamento pelo cliente do CONTRATO — v0.0.128, e recorte
 * do período no banco + em memória). Os números são os mesmos que eram
 * exibidos em /horas (dez. → Pelog 1; mês passado → Pelog 4).
 *
 * v0.0.140 — FILTRO DE CLIENTE + LINK PARA /CHAMADOS: ao lado do filtro de
 * técnico há agora um campo "Buscar por cliente", com o MESMO padrão — texto
 * aplicado em memória sobre a base já carregada (sem nova query), afetando os
 * três blocos (selo, cards e ranking) e combinável com o filtro de técnico.
 * O nome do cliente no ranking fica clicável (mesmo comportamento do ranking
 * de clientes por horas da /horas) e leva para /chamados filtrado por esse
 * cliente, mantendo o período ativo — os chamados das visitas dele.
 */

type PeriodPreset =
  | 'este-mes'
  | 'mes-passado'
  | 'ultimos-3-meses'
  | 'este-ano'
  | 'tudo'
  | 'personalizado'

function getPresetDates(preset: PeriodPreset): {
  startDate?: string
  endDate?: string
  label: string
} {
  const now = new Date()
  const y = now.getFullYear()
  const m = now.getMonth() // 0-based

  const fmt = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

  switch (preset) {
    case 'este-mes':
      return {
        startDate: fmt(new Date(y, m, 1)),
        endDate: fmt(new Date(y, m + 1, 0)),
        label: 'Este mês',
      }
    case 'mes-passado':
      return {
        startDate: fmt(new Date(y, m - 1, 1)),
        endDate: fmt(new Date(y, m, 0)),
        label: 'Mês passado',
      }
    case 'ultimos-3-meses':
      return {
        startDate: fmt(new Date(y, m - 2, 1)),
        endDate: fmt(new Date(y, m + 1, 0)),
        label: 'Últimos 3 meses',
      }
    case 'este-ano':
      return { startDate: `${y}-01-01`, endDate: `${y}-12-31`, label: 'Este ano' }
    case 'tudo':
    default:
      return { label: 'Tudo' }
  }
}

const PRESETS: { id: PeriodPreset; label: string }[] = [
  { id: 'este-mes', label: 'Este mês' },
  { id: 'mes-passado', label: 'Mês passado' },
  { id: 'ultimos-3-meses', label: 'Últimos 3 meses' },
  { id: 'este-ano', label: 'Este ano' },
  { id: 'tudo', label: 'Tudo' },
  { id: 'personalizado', label: 'Personalizado' },
]

export default function Visitas() {
  const navigate = useNavigate()
  const [preset, setPreset] = useState<PeriodPreset>('tudo')
  const [customStart, setCustomStart] = useState('')
  const [customEnd, setCustomEnd] = useState('')
  const [range, setRange] = useState<{ startDate?: string; endDate?: string; label: string }>(() =>
    getPresetDates('tudo'),
  )
  // Filtro de TÉCNICO em memória (sem nova query): o hook devolve a base
  // recortada pelo período no banco; trocar o técnico refiltra essa base.
  const [buscaTecnico, setBuscaTecnico] = useState('')
  // Filtro de CLIENTE em memória — MESMO padrão do técnico: texto aplicado
  // sobre a base já carregada (normalizado, substring), afeta selo + cards +
  // ranking e combina com o filtro de técnico.
  const [buscaCliente, setBuscaCliente] = useState('')
  // Chave de remontagem dos painéis (botão Atualizar refaz a query do período).
  const [chaveRefresh, setChaveRefresh] = useState(0)

  useEffect(() => {
    document.title = 'Visitas | Suporte Analytics'
  }, [])

  const handleSelectPreset = (p: PeriodPreset) => {
    if (p === 'personalizado') {
      setPreset('personalizado')
      return
    }
    setPreset(p)
    setRange(getPresetDates(p))
  }

  const handleApplyCustom = () => {
    if (!customStart || !customEnd) return
    setPreset('personalizado')
    setRange({ startDate: customStart, endDate: customEnd, label: `${customStart} → ${customEnd}` })
  }

  const handleAtualizar = () => {
    // Força re-download da base trocando a chave do bloco (novo mount dos
    // painéis → o hook refaz a query do período ativo).
    setRange((r) => ({ ...r }))
    setChaveRefresh((k) => k + 1)
  }

  // Link do ranking → /chamados: MESMO padrão do ranking de clientes por
  // horas da /horas — nome do cliente + período ativo; a régua de visitas é
  // fixa em Campo, então o filtro de departamento acompanha ("Campo").
  const navegarParaChamadosDoCliente = (cliente: string) => {
    const params = new URLSearchParams()
    params.set('cliente', cliente)
    if (preset !== 'personalizado') params.set('periodo', preset)
    if (range.startDate) params.set('startDate', range.startDate)
    if (range.endDate) params.set('endDate', range.endDate)
    params.set('departamento', 'Campo')
    navigate(`/chamados?${params.toString()}`)
  }

  return (
    <div className="space-y-6 pb-12">
      {/* HEADER */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
            Visitas
          </h1>
          <p className="text-sm text-slate-500 mt-0.5 font-medium">
            Visitas de campo realizadas por cliente e contratos de visitas — chamados do
            departamento Campo com técnico de campo
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={handleAtualizar}
            className="h-9 rounded-xl bg-white border-slate-200 text-slate-700 hover:bg-slate-50 gap-2 shadow-sm"
          >
            <RefreshCw className="w-3.5 h-3.5 text-teal-600" />
            <span className="hidden sm:inline">Atualizar</span>
          </Button>
        </div>
      </div>

      {/* FILTROS: período + técnico. SEM filtro de departamento — a régua de
          visitas já é fixa (Campo + técnico de campo) e desacoplar é o ponto
          da separação. */}
      <div className="bg-white rounded-2xl p-4 sm:p-5 shadow-sm border border-slate-200/80 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-center gap-2 overflow-x-auto pb-1 lg:pb-0 scrollbar-none">
            {PRESETS.map((item) => {
              const active = preset === item.id
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectPreset(item.id)}
                  aria-pressed={active}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 ${
                    active
                      ? 'bg-teal-600 text-white shadow-sm shadow-teal-600/30 ring-2 ring-teal-600/20'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200/80'
                  }`}
                >
                  {item.label}
                </button>
              )
            })}
          </div>

          {preset === 'personalizado' && (
            <div className="flex items-center gap-2">
              <Input
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                aria-label="Data inicial do período personalizado"
                className="h-9 w-auto text-xs rounded-xl border-slate-200 focus:border-teal-500"
              />
              <span className="text-slate-400 text-xs">até</span>
              <Input
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                aria-label="Data final do período personalizado"
                className="h-9 w-auto text-xs rounded-xl border-slate-200 focus:border-teal-500"
              />
              <Button
                size="sm"
                onClick={handleApplyCustom}
                className="h-9 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs px-4"
              >
                Aplicar
              </Button>
            </div>
          )}
        </div>

        {/* Busca por CLIENTE e TÉCNICO — mesmo padrão da /horas (nome
            normalizado, substring), aplicados em memória sobre a base já
            carregada: trocar um deles NÃO refaz o download (recorte de período
            no banco, filtros aqui) e os dois combinam entre si. */}
        <div className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1 max-w-md">
            <Building2 className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
            <Input
              value={buscaCliente}
              onChange={(e) => setBuscaCliente(e.target.value)}
              placeholder="Buscar por cliente"
              aria-label="Filtrar visitas por cliente"
              autoComplete="off"
              className="h-9 pl-9 text-xs rounded-xl border-slate-200 focus:border-teal-500"
            />
          </div>
          <div className="relative flex-1 max-w-md">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
            <Input
              value={buscaTecnico}
              onChange={(e) => setBuscaTecnico(e.target.value)}
              placeholder="Buscar por técnico"
              aria-label="Filtrar visitas por técnico"
              autoComplete="off"
              className="h-9 pl-9 text-xs rounded-xl border-slate-200 focus:border-teal-500"
            />
          </div>
        </div>
        <p className="text-xs text-slate-400">Período: {range.label}</p>
      </div>

      {/* CONTRATOS DE VISITAS: clientes que demandaram além das fixas / estouraram o total */}
      <SeloVisitasEstouro
        key={`selo-${chaveRefresh}`}
        startDate={range.startDate}
        endDate={range.endDate}
        buscaCliente={buscaCliente}
      />

      {/* RESUMO DO PERÍODO: 4 caixinhas — total de visitas, média por dia útil,
          clientes atendidos e técnico mais ativo (mesma base do ranking) */}
      <ResumoVisitasCards
        key={`resumo-${chaveRefresh}`}
        startDate={range.startDate}
        endDate={range.endDate}
        buscaCliente={buscaCliente}
        buscaTecnico={buscaTecnico}
      />

      {/* RANKING DE VISITAS DO PERÍODO: mesma régua dos contratos de visitas
          (Campo + técnico de campo), clientes com ao menos 1 visita */}
      <RankingVisitasPeriodo
        key={`ranking-${chaveRefresh}`}
        startDate={range.startDate}
        endDate={range.endDate}
        periodoLabel={range.label}
        buscaCliente={buscaCliente}
        buscaTecnico={buscaTecnico}
        aoAbrirCliente={navegarParaChamadosDoCliente}
      />
    </div>
  )
}
