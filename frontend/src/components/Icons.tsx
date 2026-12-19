import type { SVGProps } from 'react'

type IconProps = SVGProps<SVGSVGElement>

const base = {
  viewBox: '0 0 20 20',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.6,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
}

export function CalendarIcon(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <rect x="3" y="4" width="14" height="13" rx="2" />
      <path d="M6.5 2.5v3M13.5 2.5v3M3 8h14" />
    </svg>
  )
}

export function PlusIcon(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M10 4.2v11.6M4.2 10h11.6" />
    </svg>
  )
}

export function ClockGridIcon(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <circle cx="10" cy="10" r="6.8" />
      <path d="M10 6.3V10l2.6 1.6" />
    </svg>
  )
}

export function UsersIcon(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <circle cx="8" cy="7" r="2.7" />
      <path d="M3.2 15.8c.5-2.5 2.4-4 4.8-4s4.3 1.5 4.8 4" />
      <path d="M13.5 5a2.4 2.4 0 0 1 0 4.6M16.8 15.8c-.3-1.8-1.4-3.1-3-3.6" />
    </svg>
  )
}

export function BuildingIcon(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M4 16.8V4.5c0-.6.4-1 1-1h6.5c.6 0 1 .4 1 1v12.3M12.5 8.5H15c.6 0 1 .4 1 1v7.3M2.5 16.8h15" />
      <path d="M6.8 6.8h2.8M6.8 9.8h2.8M6.8 12.8h2.8" />
    </svg>
  )
}

export function LayersIcon(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M10 3.2 3.2 6.8 10 10.4l6.8-3.6L10 3.2Z" />
      <path d="m3.2 10 6.8 3.6 6.8-3.6M3.2 13.2l6.8 3.6 6.8-3.6" />
    </svg>
  )
}

export function SlidersIcon(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M3.5 6h13M3.5 10h13M3.5 14h13" />
      <circle cx="7.5" cy="6" r="1.6" fill="currentColor" />
      <circle cx="13" cy="10" r="1.6" fill="currentColor" />
      <circle cx="9" cy="14" r="1.6" fill="currentColor" />
    </svg>
  )
}

export function ExternalWindowIcon(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <rect x="3" y="3.5" width="14" height="13" rx="2" />
      <path d="M3 7h14M8.5 12.5l3.5-3.5M9.5 9H12v2.5" />
    </svg>
  )
}

export function SearchIcon(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <circle cx="9" cy="9" r="5.2" />
      <path d="m13 13 3.6 3.6" />
    </svg>
  )
}

export function ChevronLeftIcon(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="m12.2 5.2-4.8 4.8 4.8 4.8" />
    </svg>
  )
}

export function ChevronRightIcon(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="m7.8 5.2 4.8 4.8-4.8 4.8" />
    </svg>
  )
}

export function UploadIcon(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M10 13V4.2M6.6 7.4 10 4l3.4 3.4M3.5 13.8v1.5c0 .7.5 1.2 1.2 1.2h10.6c.7 0 1.2-.5 1.2-1.2v-1.5" />
    </svg>
  )
}

export function CheckIcon(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="m4.5 10.4 3.6 3.6 7.4-7.6" />
    </svg>
  )
}

export function CloseIcon(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M5.5 5.5l9 9M14.5 5.5l-9 9" />
    </svg>
  )
}

export function LogOutIcon(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M7.5 16.5H4.8c-.7 0-1.3-.6-1.3-1.3V4.8c0-.7.6-1.3 1.3-1.3h2.7M13 13.5 16.5 10 13 6.5M8 10h8.3" />
    </svg>
  )
}

export function MenuIcon(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M3.5 6h13M3.5 10h13M3.5 14h13" />
    </svg>
  )
}
