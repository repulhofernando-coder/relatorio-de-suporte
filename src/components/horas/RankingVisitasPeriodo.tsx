import { useMemo, useState } from 'react'
import { CalendarCheck, SearchX } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import {
  contarVisitasPorCliente,
  contratoDeVisitasDoCliente,
  contrastarVisitas,
} from '@/lib/contrato-visitas'
import { normalizarBuscaNome } from '@/lib/busca-horas'
import { useVisitasBase } from '@/hooks/use-visitas-base'
import { usePaginacaoRanking } from '@/hooks/use-paginacao-ranking'
import { PaginacaoLista, ITENS_POR_PAGINA_RANKING } from '@/components/horas/PaginacaoLista'
import type { ContrasteVisitas } from '@/lib/contrato-visitas'
import type { SupportRecord } from '@/types/support'
import { FiltroTecnicoAlerta } from '@/components/visitas/FiltroTecnicoAlerta'

/**
 * Ranking de VISITAS realizadas no período (/visitas) — mesma estética do quadro
 * "Ranking de clientes por horas" da mesma tela: nome do cliente + quantidade
 * de visitas, ordenado do maior para o menor.
 *
 * Contagem: MESMA RÉGUA dos contratos de visitas (src/lib/contrato-visitas.ts)
 * — visita = chamado do departamento "Campo" cujo técnico está na lista de
 * Técnicos de Campo (field_technicians, ativos). Clientes sem visitas no
 * período não aparecem. Se o cliente tiver contrato de visitas cadastrado,
 * exibe a meta ao lado (ex.: "4 de 4 fixas/mês").
 *
 * v0.0.136 — BASE COMPARTILHADA VIA useVisitasBase: a base de chamados de
 * Campo não é mais baixada por este quadro (o componente chegou a baixar a
 * base COMPLETA, e depois a v0.0.135 do hook passou a recortar o período NO
 * BANCO). O recorte em memória NÃO foi removido: ele continua como SEGUNDA
 * CAMADA de proteção (mesma régua de strings ISO), garantia da v0.0.128 contra
 * o bug das "49 visitas da Pelog" — badge e valores saem do MESMO useMemo.
 *
 * v0.0.128 — AGRUPAMENTO POR CONTRATO: a chave do ranking é o cliente do
 * CONTRATO quando ele existe. Variantes de nome em support_records que
 * resolvem para o MESMO contrato ("Pelog" e "Pelog, Mundo Open Tecnologia")
 * caem na mesma chave/linha e somam — antes ficavam em duas linhas com o
 * mesmo nome exibido (contrato.cliente), o que gerava os avisos de React key
 * duplicada no console ('Pel', 'Amb', 'Sid Store'...).
 *
 * Clientes são AGRUPADOS por nome normalizado (minúsculas, sem acentos):
 * variantes do mesmo cliente em support_records ("Ama - Associação..." vs
 * "AMA ASSOCIACAO...") somam numa única linha.
 *
 * v0.0.139 — PAGINAÇÃO DE 5 EM 5: listagem quebrada de 5 em 5 (igual aos
 * painéis de /contratos), sempre do maior para o menor (o sort desc já vem
 * acima). A paginação troca de página sem recalcular o ranking (memo intacto);
 * a numeração das posições continua da página anterior (6, 7, 8…).
 *
 * v0.0.140 — LINK PARA /CHAMADOS: com aoAbrirCliente definido, a linha do
 * cliente fica clicável (e acessível via teclado: role=button + Enter/Espaço)
 * e leva para /chamados filtrado por esse cliente + período ativo — mesmo
 * comportamento do ranking de clientes por horas da /horas. A busca de
 * cliente/técnico reseta a paginação para a página 1 (chaveReset).
 *
 * Fonte: support_records (como o selo de visitas e o painel /contratos).
 */

interface RankingVisitasProps {
  startDate?: string // YYYY-MM-DD
  endDate?: string // YYYY-MM-DD
  periodoLabel: string
  buscaCliente?: string
  buscaTecnico?: string
  aoAbrirCliente?: (cliente: string) => void
}

interface LinhaVisitas {
  cliente: string
  visitas: number
  /** Badge de contrato: texto (ex.: "4 de 4 fixas/mês") + nível de alerta. */
  textoContrato: string | null
  nivelContrato: 'verde' | 'amarelo' | 'vermelho'
}

export const VERSAO_BUNDLE_RANKING = 'v0.0.140'

export function RankingVisitasPeriodo({
  startDate,
  endDate,
  periodoLabel,
  buscaCliente = '',
  buscaTecnico = '',
  aoAbrirCliente,
}: RankingVisitasProps) {
  const { contratos, tecnicosCampo, base, erro } = useVisitasBase({
    startDate,
    endDate,
    origem: 'ranking',
    mensagemErro: 'Não foi possível carregar o ranking de visitas.',
  })

  // Prova de bundle: imprime a versão do build no console quando o quadro
  // monta. Se o console NÃO mostrar esta linha, o browser está rodando um
  // bundle antigo do preview.
  useMemo(() => {
    // eslint-disable-next-line no-console
    console.info(
      `[Ranking de visitas] bundle ${VERSAO_BUNDLE_RANKING} (base do hook useVisitasBase — recorte do período NO BANCO + em memória alimenta badge E linhas; filtro de cliente + link para /chamados)`,
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Recorte de período em memória — SEGUNDA CAMADA de proteção (v0.0.128),
  // aplicada à base já recortada pelo banco. Comparação de strings ISO
  // (data_chamado.slice(0, 10) vs YYYY-MM-DD), mesma régua do dashboard.
  // (data_chamado é DATE no banco — já vem 'YYYY-MM-DD'; o slice é guarda p/ o
  // caso de vir formato maior.)
  const noPeriodo = useNoPeriodo(base, startDate, endDate)

  const linhas = useMemo<LinhaVisitas[]>(() => {
    if (!noPeriodo || !tecnicosCampo || !contratos) return []

    // Busca local de cliente/técnico — MESMA régua da tela (normalizada,
    // substring), aplicada aos chamados já recortados, sem nova query.
    const termoCliente = normalizarBuscaNome(buscaCliente)
    const termoTecnico = normalizarBuscaNome(buscaTecnico)
    const filtrados = noPeriodo.filter((r) => {
      if (termoCliente && !normalizarBuscaNome(r.cliente).includes(termoCliente)) return false
      if (termoTecnico && !normalizarBuscaNome(r.tecnico).includes(termoTecnico)) return false
      return true
    })

    // Diagnóstico das LINHAS (prova do print v0.0.126): imprime no momento do
    // cálculo do quadro o período ativo e os chamados que sobraram no recorte.
    // eslint-disable-next-line no-console
    console.info(
      `[Ranking de visitas] LINHAS · período ${startDate ?? 'início'}..${endDate ?? 'fim'}: ` +
        `${noPeriodo.length} chamado(s) no recorte de data (base do hook: ${base?.length ?? 0})`,
    )

    const contagem = contarVisitasPorCliente(filtrados, tecnicosCampo)

    // AGRUPAMENTO POR CONTRATO: a chave de cada linha é o cliente do CONTRATO
    // quando ele existe (senão o nome normalizado do registro). Assim variantes
    // de nome em support_records que resolvem para o mesmo contrato ("Pelog" e
    // "Pelog, Mundo Open Tecnologia") somam numa ÚNICA linha — antes cada
    // variante virava uma linha com o mesmo nome exibido (contrato.cliente),
    // o que gerava React duplicate keys ('Pel', 'Amb', 'Sid Store'...).
    const visitasPorChave = new Map<string, number>()
    const nomePorChave = new Map<string, string>()
    for (const [cliente, visitas] of contagem) {
      if (visitas <= 0) continue // cliente sem visitas não entra no ranking
      const contrato = contratoDeVisitasDoCliente(cliente, contratos)
      const chave = contrato ? normalizarBuscaNome(contrato.cliente) : normalizarBuscaNome(cliente)
      if (!chave) continue
      visitasPorChave.set(chave, (visitasPorChave.get(chave) ?? 0) + visitas)
      const nomeAtual = nomePorChave.get(chave)
      // Nome exibido: o contrato tem precedência; sem contrato, o mais completo.
      if (contrato) nomePorChave.set(chave, contrato.cliente)
      else if (!nomeAtual || cliente.length > nomeAtual.length) nomePorChave.set(chave, cliente)
    }

    const lista: LinhaVisitas[] = []
    for (const [chave, visitas] of visitasPorChave) {
      const cliente = nomePorChave.get(chave) ?? chave
      const contrato = contratoDeVisitasDoCliente(cliente, contratos)
      const contraste = contrastarVisitas(visitas, contrato)
      lista.push({
        cliente,
        visitas,
        textoContrato: contraste?.texto ?? null,
        nivelContrato: contraste?.nivel ?? 'verde',
      })
    }
    lista.sort((a, b) =>
      b.visitas - a.visitas !== 0
        ? b.visitas - a.visitas
        : a.cliente.localeCompare(b.cliente, 'pt-BR'),
    )
    return lista
  }, [noPeriodo, tecnicosCampo, contratos, buscaCliente, buscaTecnico, base, startDate, endDate])

  // Volta à página 1 quando período/buscas mudam (chaveReset do hook).
  const chaveReset = `${periodoLabel}|${startDate ?? ''}|${endDate ?? ''}|${buscaCliente}|${buscaTecnico}`
  const { pagina, totalPaginas, itensDaPagina, mudarPagina } = usePaginacaoRanking(
    linhas,
    ITENS_POR_PAGINA_RANKING,
    chaveReset,
  )

  if (erro) {
    return (
      <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm flex items-start gap-2.5 print:hidden">
        <SearchX className="w-5 h-5 shrink-0 text-red-500 mt-0.5" />
        <p className="text-xs font-semibold">{erro}</p>
      </div>
    )
  }

  const carregando = base === null || tecnicosCampo === null || contratos === null
  const maxVisitas = linhas.reduce((acc, l) => Math.max(acc, l.visitas), 0)

  return (
    <div className="bg-white rounded-2xl p-5 sm:p-6 shadow-sm border border-slate-200/80">
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-sm font-bold text-slate-800 uppercase tracking-wider flex items-center gap-2">
          <CalendarCheck className="w-4 h-4 text-teal-600" />
          Ranking de visitas no período
        </h2>
        {!carregando && (
          <Badge className="bg-teal-50 text-teal-700 border border-teal-200 text-[11px]">
            {linhas.length} cliente{linhas.length === 1 ? '' : 's'}
          </Badge>
        )}
      </div>
      <p className="text-xs text-slate-500 -mt-2 mb-4">
        Visitas realizadas por cliente em {periodoLabel} — chamados da fila Campo com técnico de
        campo. Clique no cliente para ver os chamados dele em Chamados.
      </p>

      <FiltroTecnicoAlerta tecnico={buscaTecnico} />

      {carregando ? (
        <div className="space-y-3" aria-busy="true" aria-label="Carregando ranking de visitas">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-10 rounded-lg bg-slate-100 animate-pulse" />
          ))}
        </div>
      ) : linhas.length === 0 ? (
        <div className="py-8 text-center">
          <SearchX className="w-8 h-8 text-slate-300 mx-auto mb-2" />
          <p className="text-sm font-semibold text-slate-700">Nenhuma visita no período</p>
          <p className="text-xs text-slate-400 mt-1">
            Nenhum chamado da fila Campo com técnico de campo cadastrado em {periodoLabel}
            {buscaCliente.trim() ? ` para o cliente "${buscaCliente.trim()}"` : ''}
            {buscaTecnico.trim() ? ` e o técnico "${buscaTecnico.trim()}"` : ''}.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {itensDaPagina.map((l, idx) => (
            <div
              key={l.cliente}
              className={`space-y-1.5 rounded-lg -mx-2 px-2 py-1 transition-colors ${
                aoAbrirCliente
                  ? 'cursor-pointer group hover:bg-teal-50/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500'
                  : ''
              }`}
              onClick={() => aoAbrirCliente?.(l.cliente)}
              onKeyDown={
                aoAbrirCliente
                  ? (e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault()
                        aoAbrirCliente(l.cliente)
                      }
                    }
                  : undefined
              }
              role={aoAbrirCliente ? 'button' : undefined}
              tabIndex={aoAbrirCliente ? 0 : undefined}
              aria-label={
                aoAbrirCliente
                  ? `Ver os chamados de ${l.cliente} em Chamados (período: ${periodoLabel} · Campo)`
                  : undefined
              }
              title={
                aoAbrirCliente
                  ? `Ver os chamados de ${l.cliente} em Chamados (período: ${periodoLabel} · Campo)`
                  : undefined
              }
            >
              <div className="flex items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-5 h-5 rounded-full bg-slate-100 text-slate-600 text-[10px] font-bold flex items-center justify-center shrink-0">
                    {pagina * ITENS_POR_PAGINA_RANKING + idx + 1}
                  </span>
                  <span
                    className="font-semibold text-slate-800 truncate group-hover:text-teal-700 group-focus-visible:text-teal-700"
                    title={l.cliente}
                  >
                    {l.cliente}
                  </span>
                </div>
                <div className="flex items-center gap-3 shrink-0 font-mono">
                  <span className="font-bold text-teal-700">
                    {l.visitas} visita{l.visitas === 1 ? '' : 's'}
                  </span>
                </div>
              </div>
              {l.textoContrato && (
                <div className="pl-7">
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[10px] font-semibold border whitespace-nowrap ${
                      l.nivelContrato === 'vermelho'
                        ? 'bg-red-50 text-red-700 border-red-200'
                        : l.nivelContrato === 'amarelo'
                          ? 'bg-amber-50 text-amber-700 border-amber-200'
                          : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    }`}
                    title={`Contrato de visitas: ${l.textoContrato}`}
                  >
                    {l.textoContrato}
                  </span>
                </div>
              )}
              <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                <div
                  className="h-full rounded-full bg-teal-500 transition-all duration-500"
                  style={{
                    width:
                      maxVisitas > 0 ? `${Math.max(2, (l.visitas / maxVisitas) * 100)}%` : '0%',
                  }}
                />
              </div>
            </div>
          ))}
        </div>
      )}

      <PaginacaoLista pagina={pagina} totalPaginas={totalPaginas} onMudarPagina={mudarPagina} />
    </div>
  )
}

/** Recorte de período em memória (segunda camada) — MESMA régua do ranking. */
function useNoPeriodo(
  base: SupportRecord[] | null,
  startDate?: string,
  endDate?: string,
): SupportRecord[] | null {
  return useMemo(() => {
    if (!base) return null
    return base.filter((r) => {
      const data = (r.data_chamado ?? '').slice(0, 10)
      if (startDate && (!data || data < startDate)) return false
      if (endDate && (!data || data > endDate)) return false
      return true
    })
  }, [base, startDate, endDate])
}
