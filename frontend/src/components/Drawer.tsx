import { useEffect, useRef, type ReactNode } from 'react'

const SELETOR_FOCAVEL =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'

export function Drawer({
  aberto,
  onClose,
  lado = 'direita',
  ariaLabelledBy,
  ariaLabel,
  className = '',
  children,
}: {
  aberto: boolean
  onClose: () => void
  lado?: 'esquerda' | 'direita'
  ariaLabelledBy?: string
  ariaLabel?: string
  className?: string
  children: ReactNode
}) {
  const painelRef = useRef<HTMLDivElement | null>(null)
  const retornoFocoRef = useRef<HTMLElement | null>(null)
  const onCloseRef = useRef(onClose)

  useEffect(() => {
    onCloseRef.current = onClose
  }, [onClose])

  // Captura e restauracao de foco dependem exclusivamente de `aberto`:
  // re-renderizacoes do pai durante salvamentos nao movem o foco do usuario.
  useEffect(() => {
    if (!aberto) return

    retornoFocoRef.current = document.activeElement as HTMLElement | null
    const overflowAnterior = document.body.style.overflow
    document.body.style.overflow = 'hidden'

    const painel = painelRef.current
    if (painel) {
      const primeiroFocavel = painel.querySelector<HTMLElement>(SELETOR_FOCAVEL)
      if (primeiroFocavel) primeiroFocavel.focus()
      else painel.focus()
    }

    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault()
        onCloseRef.current()
        return
      }
      if (e.key === 'Tab' && painelRef.current) {
        const focaveis = Array.from(
          painelRef.current.querySelectorAll<HTMLElement>(SELETOR_FOCAVEL),
        )
        if (focaveis.length === 0) {
          e.preventDefault()
          return
        }
        const primeiro = focaveis[0]
        const ultimo = focaveis[focaveis.length - 1]
        if (e.shiftKey && document.activeElement === primeiro) {
          e.preventDefault()
          ultimo.focus()
        } else if (!e.shiftKey && document.activeElement === ultimo) {
          e.preventDefault()
          primeiro.focus()
        }
      }
    }

    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      document.body.style.overflow = overflowAnterior
      retornoFocoRef.current?.focus()
    }
  }, [aberto])

  if (!aberto) return null

  return (
    <div
      className={`fixed inset-0 z-50 flex ${lado === 'direita' ? 'justify-end' : 'justify-start'}`}
    >
      <div
        className="fixed inset-0 bg-zinc-950/30 transition-opacity"
        aria-hidden="true"
        onClick={() => onCloseRef.current()}
      />
      <div
        ref={painelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={ariaLabelledBy}
        aria-label={ariaLabel}
        tabIndex={-1}
        className={`relative z-10 flex h-full flex-col focus:outline-none ${className}`}
      >
        {children}
      </div>
    </div>
  )
}
