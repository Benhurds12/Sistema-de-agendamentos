import type { ReactNode } from 'react'
import { PlusIcon, SearchIcon } from './Icons'

export function CrudHeader({
  titulo,
  total,
  subtitulo,
  rotuloBotaoNovo,
  onNovo,
}: {
  titulo: string
  total: number
  subtitulo: string
  rotuloBotaoNovo: string
  onNovo: () => void
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <div className="flex items-center gap-2">
          <h1 className="font-display text-2xl font-semibold text-zinc-900">{titulo}</h1>
          <span className="font-mono-num rounded border border-[#e3e2dc] bg-white px-2 py-0.5 text-xs font-medium text-zinc-600">
            {total}
          </span>
        </div>
        <p className="mt-0.5 text-sm text-zinc-500">{subtitulo}</p>
      </div>

      <button
        type="button"
        onClick={onNovo}
        className="bg-brand inline-flex items-center gap-1.5 rounded-md px-3.5 py-2 text-xs font-medium transition-colors"
      >
        <PlusIcon className="h-3.5 w-3.5" aria-hidden="true" />
        {rotuloBotaoNovo}
      </button>
    </div>
  )
}

export function CrudSearchBar({
  busca,
  onBuscaChange,
  placeholder,
  extra,
}: {
  busca: string
  onBuscaChange: (valor: string) => void
  placeholder: string
  extra?: ReactNode
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#e3e2dc] bg-white p-3">
      <div className="relative min-w-52 flex-1">
        <SearchIcon
          aria-hidden="true"
          className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400"
        />
        <input
          type="text"
          aria-label={placeholder}
          value={busca}
          onChange={(e) => onBuscaChange(e.target.value)}
          placeholder={placeholder}
          className="ring-brand w-full rounded-md border border-zinc-200 bg-[#fafaf8] py-1.5 pl-9 pr-3 text-sm text-zinc-900 placeholder:text-zinc-400 focus:bg-white"
        />
      </div>
      {extra}
    </div>
  )
}

export function CrudErroBanner({
  mensagem,
  onFechar,
}: {
  mensagem: string | null
  onFechar: () => void
}) {
  if (!mensagem) return null
  return (
    <div
      role="alert"
      className="flex items-center justify-between gap-3 rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-800"
    >
      <span>{mensagem}</span>
      <button type="button" onClick={onFechar} className="font-medium underline">
        Dispensar
      </button>
    </div>
  )
}

export function StatusAtivoBadge({ ativo }: { ativo: boolean }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 text-xs font-medium ${
        ativo
          ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
          : 'border-zinc-200 bg-zinc-100 text-zinc-600'
      }`}
    >
      <span
        aria-hidden="true"
        className={`h-1.5 w-1.5 rounded-full ${ativo ? 'bg-emerald-600' : 'bg-zinc-400'}`}
      />
      {ativo ? 'Ativo' : 'Inativo'}
    </span>
  )
}

export function CrudLinhaAcoes({
  ativo,
  confirmando,
  desabilitado,
  onEditar,
  onSolicitarDesativar,
  onConfirmarDesativar,
  onCancelarDesativar,
  onReativar,
}: {
  ativo: boolean
  confirmando: boolean
  desabilitado?: boolean
  onEditar: () => void
  onSolicitarDesativar: () => void
  onConfirmarDesativar: () => void
  onCancelarDesativar: () => void
  onReativar: () => void
}) {
  if (confirmando) {
    return (
      <div className="inline-flex items-center gap-1.5">
        <span className="text-[11px] text-zinc-500">Confirmar?</span>
        <button
          type="button"
          disabled={desabilitado}
          onClick={onConfirmarDesativar}
          className="rounded bg-rose-600 px-2 py-1 text-[11px] font-medium text-white hover:bg-rose-700 disabled:opacity-50"
        >
          Desativar
        </button>
        <button
          type="button"
          onClick={onCancelarDesativar}
          className="rounded border border-zinc-200 px-2 py-1 text-[11px] text-zinc-600 hover:bg-zinc-50"
        >
          Não
        </button>
      </div>
    )
  }

  return (
    <div className="inline-flex items-center gap-2">
      <button
        type="button"
        onClick={onEditar}
        className="rounded border border-[#e3e2dc] bg-white px-2.5 py-1 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
      >
        Editar
      </button>
      <button
        type="button"
        disabled={desabilitado}
        onClick={ativo ? onSolicitarDesativar : onReativar}
        className="text-xs font-medium text-zinc-500 underline hover:text-zinc-900 disabled:opacity-50"
      >
        {ativo ? 'Desativar' : 'Reativar'}
      </button>
    </div>
  )
}
