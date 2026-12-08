import { useMemo, useState } from 'react'
import { Users, Plus, Trash2, Search, UserCog, Lightbulb, Pencil } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useToast } from '@/hooks/use-toast'
import { traduzirErro } from '@/lib/erros'
import { normalizarBuscaNome } from '@/lib/busca-horas'
import { deleteFieldTechnician, upsertFieldTechnician } from '@/services/field-tecnicos'
import type { FieldTechnician } from '@/services/field-tecnicos'
import type { SupportRecord } from '@/types/support'

/**
 * Painel de Técnicos de Campo (tabela field_technicians): a lista de nomes
 * salva aqui alimenta a régua de contagem de visitas (chamado de Campo com
 * técnico desta lista = visita). Leitura para todos os autenticados; botões
 * de gestão apenas para admin (isAdmin via use-auth; escrita também por RLS).
 *
 * Sugestões vêm da base: técnicos que aparecem em support_records com
 * departamento "Campo" (os mais frequentes primeiro), mas a contagem só
 * considera quem está SALVO na lista.
 */

interface TecnicosCampoPanelProps {
  tecnicos: FieldTechnician[]
  onRecarregar: () => Promise<void> | void
  /** Chamados de todo o histórico — alimenta as sugestões (fila Campo). */
  records?: SupportRecord[]
}

/** Quantidade de sugestões exibidas (os que mais atendem a fila Campo). */
const MAX_SUGESTOES = 15

export function TecnicosCampoPanel({
  tecnicos,
  onRecarregar,
  records = [],
}: TecnicosCampoPanelProps) {
  const { toast } = useToast()
  const [busca, setBusca] = useState('')
  const [novoNome, setNovoNome] = useState('')
  const [salvando, setSalvando] = useState(false)
  const [removendo, setRemovendo] = useState<string | null>(null)
  const [editando, setEditando] = useState<{ id: string; nome: string } | null>(null)
  const [dicaAberta, setDicaAberta] = useState(true)

  /** Técnicos da fila Campo nos chamados (base), do mais frequente ao menos. */
  const sugeridos = useMemo(() => {
    const contagem = new Map<string, number>()
    for (const r of records) {
      if (!r.departamento || r.departamento !== 'Campo') continue
      const nome = r.tecnico?.trim()
      if (!nome) continue
      contagem.set(nome, (contagem.get(nome) ?? 0) + 1)
    }
    const jaSalvos = new Set(tecnicos.map((t) => normalizarBuscaNome(t.tecnico)))
    return Array.from(contagem.entries())
      .filter(([nome]) => !jaSalvos.has(normalizarBuscaNome(nome)))
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'pt-BR'))
      .slice(0, MAX_SUGESTOES)
  }, [records, tecnicos])

  const filtrados = useMemo(() => {
    const chave = normalizarBuscaNome(busca)
    if (!chave) return tecnicos
    return tecnicos.filter((t) => normalizarBuscaNome(t.tecnico).includes(chave))
  }, [busca, tecnicos])

  const salvar = async () => {
    const nome = novoNome.trim()
    if (!nome) {
      toast({ title: 'Informe o nome do técnico.', variant: 'destructive' })
      return
    }
    setSalvando(true)
    try {
      await upsertFieldTechnician({ tecnico: nome })
      setNovoNome('')
      await onRecarregar()
      toast({ title: 'Técnico de campo salvo.', description: nome })
    } catch (err) {
      console.error('Erro ao salvar técnico de campo:', err)
      toast({ title: 'Erro ao salvar', description: traduzirErro(err), variant: 'destructive' })
    } finally {
      setSalvando(false)
    }
  }

  const renomear = async () => {
    if (!editando) return
    const nome = editando.nome.trim()
    if (!nome) {
      toast({ title: 'Informe o nome do técnico.', variant: 'destructive' })
      return
    }
    setSalvando(true)
    try {
      await upsertFieldTechnician({ tecnico: nome })
      setEditando(null)
      await onRecarregar()
      toast({ title: 'Técnico de campo atualizado.', description: nome })
    } catch (err) {
      console.error('Erro ao atualizar técnico de campo:', err)
      toast({ title: 'Erro ao salvar', description: traduzirErro(err), variant: 'destructive' })
    } finally {
      setSalvando(false)
    }
  }

  const remover = async (item: FieldTechnician) => {
    setRemovendo(item.id)
    try {
      await deleteFieldTechnician(item.id)
      await onRecarregar()
      toast({ title: 'Técnico de campo removido.', description: item.tecnico })
    } catch (err) {
      console.error('Erro ao remover técnico de campo:', err)
      toast({ title: 'Erro ao remover', description: traduzirErro(err), variant: 'destructive' })
    } finally {
      setRemovendo(null)
    }
  }

  return (
    <section
      className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200/80 print:shadow-none"
      aria-labelledby="titulo-tecnicos-campo"
    >
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2">
        <div>
          <h2
            id="titulo-tecnicos-campo"
            className="text-lg font-bold text-slate-900 flex items-center gap-2"
          >
            <UserCog className="w-5 h-5 text-teal-600" />
            Técnicos de Campo
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Lista que alimenta a contagem de visitas: um chamado conta como visita quando é da fila
            Campo e o técnico está nesta lista ({tecnicos.length} cadastrado(s)).
          </p>
        </div>
      </div>

      {dicaAberta && (
        <div className="mt-3 p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs flex items-start gap-2">
          <Lightbulb className="w-4 h-4 shrink-0 text-amber-600 mt-0.5" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <p className="font-semibold">Técnicos da fila Campo sugeridos pela base</p>
            {sugeridos.length > 0 ? (
              <>
                <p className="mt-0.5">
                  Aparecem atendendo chamados de Campo — clique para cadastrar (a contagem só
                  considera quem está salvo na lista):
                </p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {sugeridos.map(([nome, qtd]) => (
                    <button
                      key={nome}
                      type="button"
                      onClick={() => setNovoNome(nome)}
                      className="px-2 py-1 rounded-full bg-white border border-amber-300 text-amber-900 hover:bg-amber-100 text-xs font-medium"
                    >
                      {nome} ({qtd})
                    </button>
                  ))}
                </div>
              </>
            ) : (
              <p className="mt-0.5">
                Nenhuma sugestão nova no momento — os técnicos da base já estão na lista.
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => setDicaAberta(false)}
            className="text-amber-700 hover:text-amber-900 font-bold px-1 shrink-0"
            aria-label="Fechar dica de técnicos sugeridos"
          >
            ✕
          </button>
        </div>
      )}

      {/* CADASTRO / EDIÇÃO — somente admin (a escrita também é barrada por RLS) */}
      {editando ? (
        <form
          className="mt-4 grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            void renomear()
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor="tecnico-campo-editar">Editar nome do técnico</Label>
            <Input
              id="tecnico-campo-editar"
              value={editando.nome}
              onChange={(e) => setEditando({ ...editando, nome: e.target.value })}
              placeholder="Nome do técnico como aparece nos chamados"
              autoComplete="off"
            />
          </div>
          <div className="flex items-end gap-2">
            <Button type="submit" size="sm" disabled={salvando} className="h-9 rounded-xl gap-1.5">
              <Plus className="w-3.5 h-3.5" />
              Salvar
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setEditando(null)}
              disabled={salvando}
              className="h-9 rounded-xl"
            >
              Cancelar
            </Button>
          </div>
        </form>
      ) : (
        <form
          className="mt-4 grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            void salvar()
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor="tecnico-campo-novo">Novo técnico de campo</Label>
            <Input
              id="tecnico-campo-novo"
              value={novoNome}
              onChange={(e) => setNovoNome(e.target.value)}
              placeholder="Ex.: William Queiroz"
              autoComplete="off"
            />
          </div>
          <div className="flex items-end">
            <Button type="submit" size="sm" disabled={salvando} className="h-9 rounded-xl gap-1.5">
              <Plus className="w-3.5 h-3.5" />
              Adicionar
            </Button>
          </div>
        </form>
      )}

      {/* LISTA SALVA */}
      <div className="mt-4">
        <div className="relative">
          <Search
            className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400"
            aria-hidden="true"
          />
          <Input
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar na lista salva"
            className="pl-9 h-9 rounded-xl"
            aria-label="Buscar na lista de técnicos de campo"
          />
        </div>

        {filtrados.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500">
            {tecnicos.length === 0
              ? 'Nenhum técnico de campo cadastrado ainda. Adicione acima ou use as sugestões da base.'
              : 'Nenhum técnico encontrado para esta busca.'}
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-slate-100">
            {filtrados.map((t) => (
              <li key={t.id} className="py-2.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-800 truncate">{t.tecnico}</p>
                  <p className="text-xs text-slate-400">
                    Cadastrado em {new Date(t.created_at).toLocaleDateString('pt-BR')}
                  </p>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setEditando({ id: t.id, nome: t.tecnico })}
                    className="h-8 w-8 p-0 rounded-lg"
                    aria-label={`Editar ${t.tecnico}`}
                  >
                    <Pencil className="w-3.5 h-3.5 text-slate-500" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => void remover(t)}
                    disabled={removendo === t.id}
                    className="h-8 w-8 p-0 rounded-lg text-red-600 hover:bg-red-50 hover:text-red-700"
                    aria-label={`Remover ${t.tecnico}`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  )
}
