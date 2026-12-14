import { useEffect, useMemo, useRef, useState } from 'react'
import {
  CalendarCheck,
  ChevronDown,
  ChevronUp,
  Pencil,
  Plus,
  Search,
  Trash2,
  TriangleAlert,
  UserCheck,
} from 'lucide-react'
import { ITENS_POR_PAGINA, PaginacaoLista } from '@/components/horas/PaginacaoLista'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { useToast } from '@/hooks/use-toast'
import { traduzirErro } from '@/lib/erros'
import { normalizarBuscaNome } from '@/lib/busca-horas'
import { formatarPercentual } from '@/lib/formatar'
import {
  contarVisitasPorCliente,
  contratoDeVisitasDoCliente,
  contrastarVisitas,
} from '@/lib/contrato-visitas'
import type { FieldTechnician } from '@/services/field-tecnicos'
import type { NivelAlertaVisitas } from '@/lib/contrato-visitas'
import { deleteClientVisitContract, upsertClientVisitContract } from '@/services/contratos-visitas'
import type { ClientVisitContract } from '@/services/contratos-visitas'
import type { SupportRecord } from '@/types/support'

/**
 * Painel de contratos de visitas por cliente (somente admin edita; leitura
 * para todos). Espelha o painel de contratos de horas: lista com o uso no
 * período, conta detalhada ("3 de 3 fixas + 1 de 2 se necessário"), cores de
 * alerta verde/amarelo/vermelho e resumo de clientes em risco.
 *
 * RÉGUA de contagem: chamado do departamento "Campo" com técnico na lista de
 * Técnicos de Campo (field_technicians) — não é "visita" no tipo do chamado.
 *
 * Campos extras (aprovados com o usuário):
 * - "Visitas por ano?": fixas/se necessário são anuais (12/ano = 1/mês na
 *   régua de contraste); o número cadastrado fica como está, com a marcação
 *   "por ano" no painel.
 * - "Alocado": cliente com técnico alocado — visitas em branco e FORA da
 *   contagem e dos alertas de visitas.
 */

const CORES_NIVEL: Record<NivelAlertaVisitas, { badge: string; borda: string; rotulo: string }> = {
  verde: {
    badge: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    borda: 'border-emerald-200 bg-emerald-50/40',
    rotulo: 'Dentro das fixas',
  },
  amarelo: {
    badge: 'bg-amber-50 text-amber-700 border-amber-200',
    borda: 'border-amber-200 bg-amber-50/60',
    rotulo: 'Demandou além das fixas',
  },
  vermelho: {
    badge: 'bg-red-50 text-red-700 border-red-200',
    borda: 'border-red-200 bg-red-50/60',
    rotulo: 'Estourou o limite total',
  },
}

interface ContratosVisitasPanelProps {
  contratos: ClientVisitContract[]
  /** Chamados já filtrados pelo período/departamento da tela. */
  records: SupportRecord[]
  /** Lista salva de Técnicos de Campo (field_technicians) — alimenta a régua. */
  tecnicosCampo: string[]
  onRecarregar: () => Promise<void> | void
  /** Nomes de clientes dos chamados — alimenta o autocomplete. */
  clientesSugeridos?: string[]
  /** false em /contratos (gerenciar); true mostra só o consumo (selo de /horas). */
  somenteResumo?: boolean
}

interface FormState {
  id: string | null
  cliente: string
  fixas: string
  seNecessario: string
  porAno: boolean
  alocado: boolean
}

const FORM_VAZIO: FormState = {
  id: null,
  cliente: '',
  fixas: '',
  seNecessario: '',
  porAno: false,
  alocado: false,
}

export function ContratosVisitasPanel({
  contratos,
  records,
  tecnicosCampo,
  onRecarregar,
  clientesSugeridos = [],
  somenteResumo = false,
}: ContratosVisitasPanelProps) {
  const { toast } = useToast()
  const [busca, setBusca] = useState('')
  const [form, setForm] = useState<FormState>(FORM_VAZIO)
  const [modalAberto, setModalAberto] = useState(false)
  const [salvando, setSalvando] = useState(false)
  const [excluindo, setExcluindo] = useState<string | null>(null)
  const [showConfirmDelete, setShowConfirmDelete] = useState<ClientVisitContract | null>(null)
  const [emRiscoAberto, setEmRiscoAberto] = useState(true)

  // Uso de visitas por cliente no período (nome exato de support_records) —
  // régua: chamado de Campo com técnico da lista de Técnicos de Campo.
  const visitasPorCliente = useMemo(
    () => contarVisitasPorCliente(records, tecnicosCampo),
    [records, tecnicosCampo],
  )

  const linhas = useMemo(() => {
    return contratos
      .map((contrato) => {
        const usadas = visitasPorCliente.get(contrato.cliente) ?? 0
        const contraste = contrastarVisitas(usadas, contrato)
        return { contrato, usadas, contraste }
      })
      .sort((a, b) => {
        // Alocado por último; depois pior alerta, depois uso proporcional.
        if (a.contrato.alocado !== b.contrato.alocado) return a.contrato.alocado ? 1 : -1
        const peso: Record<NivelAlertaVisitas, number> = { vermelho: 0, amarelo: 1, verde: 2 }
        if (a.contraste && b.contraste && peso[a.contraste.nivel] !== peso[b.contraste.nivel]) {
          return peso[a.contraste.nivel] - peso[b.contraste.nivel]
        }
        const propA = a.contraste ? a.contraste.totalUsadas / a.contraste.totalContratadas : 0
        const propB = b.contraste ? b.contraste.totalUsadas / b.contraste.totalContratadas : 0
        return propB - propA
      })
  }, [contratos, visitasPorCliente])

  // Lista de gestao: TODOS os clientes cadastrados, ordem alfabetica estavel
  // (paginação de 10 em 10). Na /horas (somenteResumo) mantém o agrupamento
  // por risco, que fica na frente do resumo de clientes em risco.
  const linhasGestao = useMemo(
    () =>
      [...linhas].sort((a, b) =>
        a.contrato.cliente.localeCompare(b.contrato.cliente, 'pt-BR', { sensitivity: 'base' }),
      ),
    [linhas],
  )
  const fonteLista = somenteResumo ? linhas : linhasGestao

  const emRisco = useMemo(
    () =>
      linhas.filter(
        (l) => l.contraste && (l.contraste.nivel === 'amarelo' || l.contraste.nivel === 'vermelho'),
      ),
    [linhas],
  )

  const totalVisitasPeriodo = useMemo(
    () => Array.from(visitasPorCliente.values()).reduce((acc, v) => acc + v, 0),
    [visitasPorCliente],
  )

  const filtrados = useMemo(() => {
    const termo = normalizarBuscaNome(busca)
    // A busca filtra sobre TODOS os registros (não só da página atual).
    if (!termo) return fonteLista
    return fonteLista.filter((l) => normalizarBuscaNome(l.contrato.cliente).includes(termo))
  }, [fonteLista, busca])

  // Paginação de 10 em 10 (mesma régua do painel de contratos de horas): a
  // busca filtra sobre a lista inteira e recomeça na página 1; ao trocar de
  // página a lista rola de volta ao topo.
  const [pagina, setPagina] = useState(1)
  const listaRef = useRef<HTMLDivElement | null>(null)
  useEffect(() => {
    setPagina(1)
  }, [busca])
  const totalPaginas = Math.max(1, Math.ceil(filtrados.length / ITENS_POR_PAGINA))
  const paginaAtual = Math.min(pagina, totalPaginas)
  const inicio = (paginaAtual - 1) * ITENS_POR_PAGINA
  const paginaDeLinhas = filtrados.slice(inicio, inicio + ITENS_POR_PAGINA)

  const mudarPagina = (nova: number) => {
    setPagina(nova)
    listaRef.current?.scrollIntoView({ block: 'start' })
  }

  // Autocomplete: nomes dos chamados que batem com o que está digitado
  const [focoCliente, setFocoCliente] = useState(false)
  const sugestoes = useMemo(() => {
    const termo = normalizarBuscaNome(form.cliente)
    const fonte = clientesSugeridos.filter(
      (nome) =>
        !contratos.some((c) => normalizarBuscaNome(c.cliente) === normalizarBuscaNome(nome)),
    )
    if (!termo) return fonte.slice(0, 6)
    return fonte.filter((nome) => normalizarBuscaNome(nome).includes(termo)).slice(0, 6)
  }, [form.cliente, clientesSugeridos, contratos])

  const abrirNovo = () => {
    setForm(FORM_VAZIO)
    setModalAberto(true)
  }

  const abrirEdicao = (c: ClientVisitContract) => {
    setForm({
      id: c.id,
      cliente: c.cliente,
      fixas: c.visitas_fixas_mes > 0 ? String(c.visitas_fixas_mes) : '',
      seNecessario: c.visitas_se_necessario_mes > 0 ? String(c.visitas_se_necessario_mes) : '',
      porAno: c.visitas_por_ano ?? false,
      alocado: c.alocado ?? false,
    })
    setModalAberto(true)
  }

  const salvar = async () => {
    const cliente = form.cliente.trim()
    if (!cliente) {
      toast({ title: 'Informe o cliente', description: 'O nome do cliente é obrigatório.' })
      return
    }
    const fixas = form.fixas.trim() === '' ? 0 : parseInt(form.fixas, 10)
    const seNecessario = form.seNecessario.trim() === '' ? 0 : parseInt(form.seNecessario, 10)
    if (
      !Number.isFinite(fixas) ||
      fixas < 0 ||
      !Number.isFinite(seNecessario) ||
      seNecessario < 0
    ) {
      toast({
        title: 'Quantidades inválidas',
        description: 'Informe números inteiros: 0 = este tipo de visita não existe no contrato.',
      })
      return
    }
    if (form.alocado && (fixas > 0 || seNecessario > 0)) {
      toast({
        title: 'Cliente alocado: deixe as visitas em branco',
        description:
          'Com "Alocado" marcado o cliente fica fora da contagem e dos alertas de visitas — preencha os campos de visitas somente para clientes não alocados.',
      })
      return
    }
    if (!form.alocado && fixas + seNecessario <= 0) {
      toast({
        title: 'Informe pelo menos um tipo de visita',
        description:
          'Preencha visitas fixas e/ou visitas "se necessário" (marque "Alocado" para cliente com técnico alocado, sem visitas previstas).',
      })
      return
    }

    setSalvando(true)
    try {
      await upsertClientVisitContract({
        cliente,
        visitas_fixas_mes: fixas,
        visitas_se_necessario_mes: seNecessario,
        visitas_por_ano: form.porAno,
        alocado: form.alocado,
      })
      toast({
        title: 'Contrato de visitas salvo',
        description: form.alocado
          ? `${cliente} — cliente com técnico alocado (fora da contagem de visitas).`
          : `${cliente} — ${form.porAno ? 'visitas por ano' : 'visitas por mês'}: ` +
            `${fixas} fixa${fixas === 1 ? '' : 's'} + ${seNecessario} "se necessário".`,
      })
      setModalAberto(false)
      await onRecarregar()
    } catch (err) {
      console.error('Erro ao salvar contrato de visitas:', err)
      toast({ title: 'Erro ao salvar contrato de visitas', description: traduzirErro(err) })
    } finally {
      setSalvando(false)
    }
  }

  const excluir = async (c: ClientVisitContract) => {
    setExcluindo(c.id)
    try {
      await deleteClientVisitContract(c.id)
      toast({
        title: 'Contrato excluído',
        description: `${c.cliente} não tem mais contrato de visitas.`,
      })
      setShowConfirmDelete(null)
      await onRecarregar()
    } catch (err) {
      console.error('Erro ao excluir contrato de visitas:', err)
      toast({ title: 'Erro ao excluir contrato de visitas', description: traduzirErro(err) })
    } finally {
      setExcluindo(null)
    }
  }

  const exibirTextoContrato = (contrato: ClientVisitContract): string => {
    if (contrato.alocado) return 'Técnico alocado do cliente — fora da contagem de visitas'
    const sufixo = contrato.visitas_por_ano ? '/ano' : '/mês'
    const partes: string[] = []
    if (contrato.visitas_fixas_mes > 0) {
      partes.push(
        `${contrato.visitas_fixas_mes} fixa${contrato.visitas_fixas_mes === 1 ? '' : 's'}${sufixo}`,
      )
    }
    if (contrato.visitas_se_necessario_mes > 0) {
      partes.push(`${contrato.visitas_se_necessario_mes} "se necessário"${sufixo}`)
    }
    return partes.length > 0 ? partes.join(' + ') : 'Sem visitas previstas'
  }

  return (
    <div className="bg-white rounded-2xl p-5 sm:p-6 shadow-sm border border-slate-200/80 print:hidden">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4">
        <div>
          <h2 className="text-sm font-bold text-slate-800 uppercase tracking-wider flex items-center gap-2">
            <CalendarCheck className="w-4 h-4 text-teal-600" />
            Contratos de visitas por cliente
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Visitas fixas + "se necessário" (por mês ou por ano). Conta chamado da fila Campo com
            técnico de campo cadastrado ({totalVisitasPeriodo} no período). Clientes "Alocado" e
            contratos "por ano" entram na régua conforme marcado.
          </p>
        </div>
        {!somenteResumo && (
          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
              <Input
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="Buscar contrato"
                className="h-9 pl-9 w-44 text-xs rounded-xl border-slate-200 focus:border-teal-500"
              />
            </div>
            <Button
              size="sm"
              onClick={abrirNovo}
              className="h-9 rounded-xl bg-teal-600 hover:bg-teal-700 text-white gap-2 text-xs px-4"
            >
              <Plus className="w-3.5 h-3.5" />
              Novo contrato
            </Button>
          </div>
        )}
      </div>

      {/* RESUMO DE CLIENTES EM RISCO (amarelo/vermelho) */}
      {emRisco.length > 0 && (
        <div className="mb-4 rounded-xl border border-amber-200/80 bg-amber-50/70 overflow-hidden">
          <button
            type="button"
            onClick={() => setEmRiscoAberto((v) => !v)}
            className="w-full flex items-center gap-2 px-4 py-2.5 text-left"
            aria-expanded={emRiscoAberto}
          >
            <TriangleAlert className="w-4 h-4 text-amber-600 shrink-0" />
            <span className="text-xs font-bold text-amber-900">
              {emRisco.length} cliente(s) em risco — demandaram além das fixas ou estouraram o
              limite total
            </span>
            <Badge className="bg-amber-100 text-amber-800 border border-amber-300 text-[11px] ml-auto mr-2">
              {emRisco.filter((l) => l.contraste!.nivel === 'vermelho').length} estourado(s)
            </Badge>
            {emRiscoAberto ? (
              <ChevronUp className="w-4 h-4 text-amber-600 shrink-0" />
            ) : (
              <ChevronDown className="w-4 h-4 text-amber-600 shrink-0" />
            )}
          </button>
          {emRiscoAberto && (
            <div className="space-y-1.5 px-4 pb-3">
              {emRisco.map((l) => (
                <p key={l.contrato.id} className="text-xs text-amber-900">
                  <span className="font-bold">{l.contrato.cliente}</span> — {l.contraste!.texto} (
                  {CORES_NIVEL[l.contraste!.nivel].rotulo.toLowerCase()})
                </p>
              ))}
            </div>
          )}
        </div>
      )}

      {contratos.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/50 p-5 text-center">
          <CalendarCheck className="w-7 h-7 text-slate-300 mx-auto mb-2" />
          <p className="text-xs font-semibold text-slate-600">
            Nenhum contrato de visitas cadastrado
          </p>
          <p className="text-[11px] text-slate-400 mt-1">
            Cadastre as visitas fixas e "se necessário" de cada cliente. Clientes sem visita
            prevista em contrato não aparecem no painel.
          </p>
        </div>
      ) : (
        <div className="space-y-2" ref={listaRef}>
          {paginaDeLinhas.map(({ contrato, usadas, contraste }) => {
            const nivel = contraste?.nivel ?? 'verde'
            const cores = CORES_NIVEL[nivel]
            const proporcao =
              contraste && contraste.totalContratadas > 0
                ? Math.min(100, (contraste.totalUsadas / contraste.totalContratadas) * 100)
                : 0
            return (
              <div key={contrato.id} className={`rounded-xl border px-4 py-3 ${cores.borda}`}>
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p
                      className="text-xs font-bold text-slate-800 truncate flex items-center gap-2"
                      title={contrato.cliente}
                    >
                      <span className="truncate">{contrato.cliente}</span>
                      {contrato.visitas_por_ano && (
                        <Badge className="bg-sky-50 text-sky-700 border border-sky-200 text-[10px] whitespace-nowrap">
                          por ano
                        </Badge>
                      )}
                      {contrato.alocado && (
                        <Badge className="bg-violet-50 text-violet-700 border border-violet-200 text-[10px] whitespace-nowrap gap-1">
                          <UserCheck className="w-3 h-3" /> Alocado
                        </Badge>
                      )}
                    </p>
                    <p className="text-[11px] text-slate-600 mt-0.5">
                      Contrato: {exibirTextoContrato(contrato)} ·{' '}
                      {contrato.alocado
                        ? 'fora da contagem'
                        : `${formatarPercentual(proporcao)}% do limite usado`}
                    </p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <span
                      className={`inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-bold border whitespace-nowrap ${cores.badge}`}
                      title={cores.rotulo}
                    >
                      {contrato.alocado
                        ? 'Fora da contagem (alocado)'
                        : (contraste?.texto ?? 'Sem uso no período')}
                    </span>
                    {!somenteResumo && (
                      <>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => abrirEdicao(contrato)}
                          aria-label={`Editar contrato de visitas de ${contrato.cliente}`}
                          className="h-7 w-7 p-0 text-slate-400 hover:text-teal-700"
                          title="Editar contrato de visitas"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setShowConfirmDelete(contrato)}
                          aria-label={`Excluir contrato de visitas de ${contrato.cliente}`}
                          className="h-7 w-7 p-0 text-slate-400 hover:text-red-600"
                          title="Excluir contrato de visitas"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      </>
                    )}
                  </div>
                </div>
                {contrato.alocado ? (
                  <div className="mt-2 h-1.5 rounded-full bg-white/70 border border-slate-200/60" />
                ) : (
                  <>
                    <div className="mt-2 h-1.5 rounded-full bg-white/70 border border-slate-200/60 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${
                          nivel === 'vermelho'
                            ? 'bg-red-500'
                            : nivel === 'amarelo'
                              ? 'bg-amber-500'
                              : 'bg-emerald-500'
                        }`}
                        style={{ width: `${Math.max(2, proporcao)}%` }}
                      />
                    </div>
                    <p className="text-[10px] text-slate-400 mt-1">
                      {usadas} visita{usadas === 1 ? '' : 's'} no período · total contratado{' '}
                      {contraste?.totalContratadas ?? 0}
                      {contrato.visitas_por_ano ? ' (equivalente mensal de contrato por ano)' : ''}
                    </p>
                  </>
                )}
              </div>
            )
          })}
          {filtrados.length === 0 && (
            <p className="text-xs text-slate-400 py-2">Nenhum contrato encontrado na busca.</p>
          )}
          {!somenteResumo && (
            <PaginacaoLista
              pagina={paginaAtual}
              totalPaginas={totalPaginas}
              onMudarPagina={mudarPagina}
            />
          )}
        </div>
      )}

      {/* MODAL CADASTRO/EDIÇÃO */}
      <Dialog open={modalAberto} onOpenChange={setModalAberto}>
        <DialogContent className="sm:max-w-md rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-slate-900">
              {form.id ? 'Editar contrato de visitas' : 'Novo contrato de visitas'}
            </DialogTitle>
            <DialogDescription>
              Defina as visitas fixas e as visitas "se necessário" — por mês ou, marcando "por ano",
              anuais (ex.: 12/ano = 1/mês). Marque "Alocado" para cliente com técnico alocado, sem
              visitas previstas.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-1">
            <div className="space-y-1.5 relative">
              <Label htmlFor="visitas-cliente" className="text-xs font-semibold text-slate-700">
                Cliente
              </Label>
              <Input
                id="visitas-cliente"
                value={form.cliente}
                onChange={(e) => setForm((f) => ({ ...f, cliente: e.target.value }))}
                onFocus={() => setFocoCliente(true)}
                onBlur={() => setTimeout(() => setFocoCliente(false), 150)}
                placeholder="Nome do cliente"
                autoComplete="off"
                className="h-9 text-xs rounded-xl border-slate-200 focus:border-teal-500"
              />
              {focoCliente && sugestoes.length > 0 && (
                <div className="absolute z-20 left-0 right-0 top-full mt-1 bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden">
                  {sugestoes.map((nome) => (
                    <button
                      key={nome}
                      type="button"
                      className="w-full text-left px-3 py-2 text-xs text-slate-700 hover:bg-teal-50 truncate"
                      onMouseDown={() => setForm((f) => ({ ...f, cliente: nome }))}
                    >
                      {nome}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="visitas-fixas" className="text-xs font-semibold text-slate-700">
                Visitas fixas ({form.porAno ? 'por ano' : 'por mês'})
              </Label>
              <Input
                id="visitas-fixas"
                type="number"
                inputMode="numeric"
                min={0}
                step={1}
                value={form.fixas}
                onChange={(e) => setForm((f) => ({ ...f, fixas: e.target.value }))}
                placeholder={form.porAno ? 'Ex.: 12 (anual)' : 'Ex.: 4 (Pelog)'}
                className="h-9 text-xs rounded-xl border-slate-200 focus:border-teal-500"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="visitas-sn" className="text-xs font-semibold text-slate-700">
                Visitas "se necessário" ({form.porAno ? 'por ano' : 'por mês'})
              </Label>
              <Input
                id="visitas-sn"
                type="number"
                inputMode="numeric"
                min={0}
                step={1}
                value={form.seNecessario}
                onChange={(e) => setForm((f) => ({ ...f, seNecessario: e.target.value }))}
                placeholder={form.porAno ? 'Ex.: 3 (anual)' : 'Ex.: 2'}
                className="h-9 text-xs rounded-xl border-slate-200 focus:border-teal-500"
              />
              <p className="text-[11px] text-slate-400">
                Limite total do contrato = fixas + "se necessário". 0 ou vazio = este tipo não
                existe no contrato.
              </p>
            </div>

            <div className="rounded-xl border border-sky-200/80 bg-sky-50/60 p-3">
              <div className="flex items-start gap-2">
                <Checkbox
                  id="visitas-por-ano"
                  checked={form.porAno}
                  onCheckedChange={(v) => setForm((f) => ({ ...f, porAno: v === true }))}
                  className="mt-0.5"
                />
                <div className="space-y-0.5">
                  <Label
                    htmlFor="visitas-por-ano"
                    className="text-xs font-semibold text-slate-800 cursor-pointer"
                  >
                    Visitas por ano?
                  </Label>
                  <p className="text-[11px] text-slate-500">
                    Marque quando o número é ANUAL (ex.: 12/ano = 1/mês; 3/ano = 0,25/mês). Deixe
                    desmarcado para contratos mensais (padrão).
                  </p>
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-violet-200/80 bg-violet-50/60 p-3">
              <div className="flex items-start gap-2">
                <Checkbox
                  id="visitas-alocado"
                  checked={form.alocado}
                  onCheckedChange={(v) =>
                    setForm((f) => ({
                      ...f,
                      alocado: v === true,
                      fixas: v === true ? '' : f.fixas,
                      seNecessario: v === true ? '' : f.seNecessario,
                    }))
                  }
                  className="mt-0.5"
                />
                <div className="space-y-0.5">
                  <Label
                    htmlFor="visitas-alocado"
                    className="text-xs font-semibold text-slate-800 cursor-pointer"
                  >
                    Alocado (técnico do cliente)
                  </Label>
                  <p className="text-[11px] text-slate-500">
                    Marque quando o cliente tem técnico alocado: deixe as visitas em branco — ele
                    fica FORA da contagem e dos alertas de visitas.
                  </p>
                </div>
              </div>
            </div>
          </div>

          <DialogFooter className="gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setModalAberto(false)}
              className="h-9 rounded-xl border-slate-200 text-slate-700"
            >
              Cancelar
            </Button>
            <Button
              size="sm"
              onClick={salvar}
              disabled={salvando}
              className="h-9 rounded-xl bg-teal-600 hover:bg-teal-700 text-white"
            >
              {salvando ? 'Salvando…' : form.id ? 'Salvar alterações' : 'Cadastrar contrato'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* CONFIRMAÇÃO DE EXCLUSÃO */}
      <Dialog
        open={showConfirmDelete !== null}
        onOpenChange={(o) => !o && setShowConfirmDelete(null)}
      >
        <DialogContent className="sm:max-w-sm rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-slate-900 flex items-center gap-2">
              <TriangleAlert className="w-4 h-4 text-red-500" />
              Excluir contrato de visitas
            </DialogTitle>
            <DialogDescription>
              Remover o contrato de visitas de{' '}
              <span className="font-semibold text-slate-700">{showConfirmDelete?.cliente}</span>? O
              acompanhamento de visitas para de ser exibido para esse cliente.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setShowConfirmDelete(null)}
              className="h-9 rounded-xl border-slate-200 text-slate-700"
            >
              Cancelar
            </Button>
            <Button
              size="sm"
              onClick={() => showConfirmDelete && excluir(showConfirmDelete)}
              disabled={excluindo !== null}
              className="h-9 rounded-xl bg-red-600 hover:bg-red-700 text-white"
            >
              {excluindo ? 'Excluindo…' : 'Excluir'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
