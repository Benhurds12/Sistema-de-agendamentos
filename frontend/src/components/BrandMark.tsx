import type { BrandConfig } from '../context/BrandContext'

function extrairIniciais(nome: string): string {
  const partes = nome
    .trim()
    .split(/\s+/)
    .filter((p) => p.length > 1)
  if (partes.length === 0) return 'AG'
  if (partes.length === 1) return partes[0].slice(0, 2).toUpperCase()
  return `${partes[0][0]}${partes[1][0]}`.toUpperCase()
}

export function BrandMark({
  brand,
  invertido = false,
  compacto = false,
}: {
  brand: BrandConfig
  invertido?: boolean
  compacto?: boolean
}) {
  if (brand.logoDataUrl && brand.modoLogo === 'logo_completa') {
    return (
      <div className="flex items-center gap-2.5">
        <img
          src={brand.logoDataUrl}
          alt={brand.nomeEmpresa}
          className="max-h-9 max-w-[180px] object-contain"
        />
      </div>
    )
  }

  return (
    <div className="flex min-w-0 items-center gap-2.5">
      {brand.logoDataUrl ? (
        <img
          src={brand.logoDataUrl}
          alt={brand.nomeEmpresa}
          className="h-8 w-8 shrink-0 rounded-md object-contain"
        />
      ) : (
        <div
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-xs font-bold tracking-tight"
          style={{
            backgroundColor: invertido ? '#ffffff' : 'var(--brand)',
            color: invertido ? '#18181b' : 'var(--brand-fg)',
          }}
        >
          {extrairIniciais(brand.nomeEmpresa)}
        </div>
      )}

      {!compacto && (
        <div className="min-w-0 flex-1">
          <p
            className={`truncate text-sm font-semibold leading-tight ${
              invertido ? 'text-white' : 'text-zinc-900'
            }`}
          >
            {brand.nomeEmpresa}
          </p>
          {brand.subtitulo && (
            <p
              className={`truncate text-[11px] leading-tight ${
                invertido ? 'text-zinc-400' : 'text-zinc-500'
              }`}
            >
              {brand.subtitulo}
            </p>
          )}
        </div>
      )}
    </div>
  )
}
