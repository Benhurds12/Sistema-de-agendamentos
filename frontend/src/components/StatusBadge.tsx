import type { StatusAtendimento } from '../api/atendimentos'

const ESTILOS: Record<
  StatusAtendimento,
  { container: string; ponto: string }
> = {
  PENDENTE: {
    container: 'border-amber-200 bg-amber-50/80 text-amber-800',
    ponto: 'bg-amber-500',
  },
  REALIZADO: {
    container: 'border-emerald-200 bg-emerald-50/80 text-emerald-800',
    ponto: 'bg-emerald-600',
  },
  CANCELADO: {
    container: 'border-rose-200 bg-rose-50/80 text-rose-800',
    ponto: 'bg-rose-500',
  },
  NAO_COMPARECEU: {
    container: 'border-zinc-200 bg-zinc-100 text-zinc-600',
    ponto: 'bg-zinc-400',
  },
}

const LABELS_PADRAO: Record<StatusAtendimento, string> = {
  PENDENTE: 'Pendente',
  REALIZADO: 'Realizado',
  CANCELADO: 'Cancelado',
  NAO_COMPARECEU: 'Não compareceu',
}

export function StatusBadge({
  status,
  label,
}: {
  status: StatusAtendimento
  label?: string
}) {
  const estilo = ESTILOS[status]
  const texto =
    label === 'Nao compareceu' ? 'Não compareceu' : (label ?? LABELS_PADRAO[status])

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 text-xs font-medium ${estilo.container}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${estilo.ponto}`} />
      {texto}
    </span>
  )
}
