/**
 * Aviso de escopo quando um filtro de técnico está ativo nos painéis de
 * visitas: a régua de CONTRATO de visitas (fixas + "se necessário", selo
 * verde/amarelo/vermelho) conta o cliente INTEIRO — um técnico específico é só
 * uma parte do total do contrato, então o selo do contrato é calculado sobre o
 * total (comportamento da /horas antes da separação, preservado em /visitas).
 */
export function FiltroTecnicoAlerta({ tecnico }: { tecnico: string }) {
  const nome = tecnico.trim()
  if (!nome) return null
  return (
    <p className="text-xs text-amber-700 bg-amber-50/80 border border-amber-200 rounded-xl px-3 py-2">
      <span className="font-bold">Filtro de técnico ativo: {nome}.</span> As visitas listadas são
      apenas desse técnico — os selos de CONTRATO de visitas continuam contando o cliente inteiro
      (todos os técnicos), como antes da separação das páginas.
    </p>
  )
}
