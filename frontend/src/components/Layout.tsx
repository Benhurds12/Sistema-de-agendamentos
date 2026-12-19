import { useState, type ComponentType, type SVGProps } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { logout } from '../api/auth'
import { reiniciarCenarioDemo } from '../api/demoStore'
import { useSessao } from '../api/session'
import { PRESETS_MARCA, useBrand } from '../context/BrandContext'
import { useQuery } from '@tanstack/react-query'
import { buscarOrganizacaoApi, listarRecursos } from '../api/reservas'
import { AGENDA_TIME_ZONE } from '../utils/agendaTime'
import { hojeExtensoNoFuso } from '../utils/fusoOrganizacao'
import { BrandMark } from './BrandMark'
import { Drawer } from './Drawer'
import {
  BuildingIcon,
  CalendarIcon,
  ClockGridIcon,
  CloseIcon,
  ExternalWindowIcon,
  LayersIcon,
  LogOutIcon,
  MenuIcon,
  PlusIcon,
  SlidersIcon,
  UsersIcon,
} from './Icons'

interface ItemMenu {
  to: string
  label: string
  icon: ComponentType<SVGProps<SVGSVGElement>>
  end?: boolean
}

export function Layout() {
  const navigate = useNavigate()
  const location = useLocation()
  const sessao = useSessao()
  const { brand, vocabulario, aplicarPreset } = useBrand()
  const [menuMobileAberto, setMenuMobileAberto] = useState(false)
  const modoDemo = sessao.modo === 'demo'
  const organizacao = useQuery({
    queryKey: ['organizacao'], queryFn: buscarOrganizacaoApi, enabled: !modoDemo,
  })
  const recursos = useQuery({
    queryKey: ['recursos'], queryFn: listarRecursos, enabled: !modoDemo,
  })
  const usaReservas = !modoDemo && recursos.data?.some((recurso) => recurso.agenda_disponivel)
  const novaReserva = usaReservas ? '/reservas?novo=1' : '/agendamentos/novo'

  const grupos: { titulo: string; itens: ItemMenu[] }[] = [
    {
      titulo: 'Operação',
      itens: [
        ...(!modoDemo ? [{
          to: '/reservas',
          label: 'Agenda de reservas',
          icon: CalendarIcon,
        }] : []),
        {
          to: '/agendamentos',
          label: vocabulario.agendamentoPlural,
          icon: CalendarIcon,
          end: true,
        },
        {
          to: '/agendamentos/novo',
          label: usaReservas ? 'Novo na grade' : vocabulario.novoAgendamento,
          icon: PlusIcon,
        },
        {
          to: '/grade',
          label: 'Grade & Expediente',
          icon: ClockGridIcon,
        },
        {
          to: '/recursos',
          label: 'Recursos & Bloqueios',
          icon: SlidersIcon,
        },
      ],
    },
    {
      titulo: 'Cadastros',
      itens: [
        {
          to: '/clientes',
          label: vocabulario.clientePlural,
          icon: UsersIcon,
        },
        {
          to: '/locais',
          label: vocabulario.localPlural,
          icon: BuildingIcon,
        },
        {
          to: '/tipos-atendimento',
          label: vocabulario.tipoPlural,
          icon: LayersIcon,
        },
      ],
    },
    {
      titulo: 'Marca & Portal',
      itens: [
        {
          to: '/vitrine',
          label: 'Prévia de Agendamento',
          icon: ExternalWindowIcon,
        },
        {
          to: '/personalizacao',
          label: 'Configurações da Marca',
          icon: SlidersIcon,
        },
      ],
    },
  ]

  function handleLogout() {
    logout()
    navigate('/login', { replace: true })
  }

  const todosItens = grupos.flatMap((g) => g.itens)
  const itemAtual =
    todosItens.find((i) =>
      i.end ? location.pathname === i.to : location.pathname.startsWith(i.to),
    ) ?? todosItens[0]

  const conteudoSidebar = (
    <div className="flex h-full flex-col justify-between">
      <div>
        <div className="flex items-center justify-between gap-2 border-b border-[#e3e2dc] px-4 py-4">
          <Link
            to="/agendamentos"
            onClick={() => setMenuMobileAberto(false)}
            className="min-w-0 flex-1"
          >
            <BrandMark brand={brand} />
          </Link>
          <Link
            to="/personalizacao"
            onClick={() => setMenuMobileAberto(false)}
            aria-label="Configurações da marca"
            title="Configurações da marca"
            className="rounded-md p-1.5 text-zinc-500 transition-colors hover:bg-zinc-200/60 hover:text-zinc-900"
          >
            <SlidersIcon className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>

        <nav aria-label="Navegação principal" className="space-y-6 px-3 py-5">
          {grupos.map((grupo) => (
            <div key={grupo.titulo}>
              <p className="mb-1.5 px-2.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                {grupo.titulo}
              </p>
              <div className="space-y-0.5">
                {grupo.itens.map((item) => {
                  const Icon = item.icon
                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      end={item.end}
                      onClick={() => setMenuMobileAberto(false)}
                      className={({ isActive }) =>
                        `group relative flex items-center gap-2.5 rounded-md px-2.5 py-2 text-[13px] font-medium transition-all ${
                          isActive
                            ? 'border border-[#e3e2dc] bg-white text-zinc-900 shadow-[0_1px_2px_rgba(0,0,0,0.03)]'
                            : 'border border-transparent text-zinc-600 hover:bg-zinc-200/50 hover:text-zinc-900'
                        }`
                      }
                    >
                      {({ isActive }) => (
                        <>
                          {isActive && (
                            <span
                              aria-hidden="true"
                              className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r"
                              style={{ backgroundColor: 'var(--brand-focus)' }}
                            />
                          )}
                          <Icon
                            aria-hidden="true"
                            className={`h-4 w-4 shrink-0 ${
                              isActive ? 'text-brand' : 'text-zinc-400 group-hover:text-zinc-700'
                            }`}
                          />
                          <span className="truncate">{item.label}</span>
                        </>
                      )}
                    </NavLink>
                  )
                })}
              </div>
            </div>
          ))}
        </nav>
      </div>

      <div className="space-y-3 border-t border-[#e3e2dc] p-3">
        {modoDemo && (
          <div className="rounded-md border border-[#e3e2dc] bg-white/80 p-2.5">
            <div className="mb-1.5 flex items-center justify-between gap-1">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                Segmento ativo
              </span>
              <span className="truncate text-[10px] font-medium text-brand">
                {vocabulario.segmentoLabel}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-1">
              {PRESETS_MARCA.map((p) => {
                const ativo =
                  brand.segmento === p.config.segmento &&
                  brand.nomeEmpresa === p.config.nomeEmpresa
                return (
                  <button
                    key={p.id}
                    type="button"
                    aria-pressed={ativo}
                    onClick={() => aplicarPreset(p.id)}
                    className={`truncate rounded px-1.5 py-1 text-[11px] font-medium transition-colors ${
                      ativo
                        ? 'bg-brand'
                        : 'bg-zinc-100 text-zinc-700 hover:bg-zinc-200/80 hover:text-zinc-900'
                    }`}
                    title={`Aplicar exemplo: ${p.rotuloCurto}`}
                  >
                    {p.config.segmento === 'clinica'
                      ? 'Clínica'
                      : p.config.segmento === 'corporativo'
                        ? 'Reuniões'
                        : 'Serviços'}
                  </button>
                )
              })}
            </div>
          </div>
        )}

        <div className="flex items-center justify-between px-1">
          <div className="min-w-0">
            <p className="truncate text-xs font-medium text-zinc-800">
              {modoDemo ? 'Ambiente de demonstração' : 'Operador autenticado'}
            </p>
            <p className="truncate text-[11px] text-zinc-500">
              {modoDemo ? 'Dados em memória nesta aba' : 'Conectado à API'}
            </p>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-xs font-medium text-zinc-600 transition-colors hover:bg-zinc-200/60 hover:text-zinc-900"
          >
            <LogOutIcon className="h-3.5 w-3.5" aria-hidden="true" />
            Sair
          </button>
        </div>
      </div>
    </div>
  )

  return (
    <div className="flex min-h-screen bg-[var(--surface-canvas)] text-zinc-900">
      <aside className="hidden w-64 shrink-0 border-r border-[#e3e2dc] bg-[var(--surface-sidebar)] lg:block">
        <div className="sticky top-0 h-screen overflow-y-auto">{conteudoSidebar}</div>
      </aside>

      <Drawer
        aberto={menuMobileAberto}
        onClose={() => setMenuMobileAberto(false)}
        lado="esquerda"
        ariaLabel="Menu de navegação"
        className="w-72 bg-[var(--surface-sidebar)] shadow-xl lg:hidden"
      >
        <button
          type="button"
          aria-label="Fechar menu"
          onClick={() => setMenuMobileAberto(false)}
          className="absolute right-3 top-3 z-10 rounded-md p-1.5 text-zinc-500 hover:bg-zinc-200"
        >
          <CloseIcon className="h-4 w-4" aria-hidden="true" />
        </button>
        <div className="h-full overflow-y-auto">{conteudoSidebar}</div>
      </Drawer>

      <div className="flex min-w-0 flex-1 flex-col">
        {modoDemo && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-200/80 bg-amber-50/90 px-4 py-1.5 text-xs text-amber-950 sm:px-8">
            <span>
              <strong>Modo Demonstração:</strong> alterações ficam salvas apenas na memória desta
              aba (por segmento).
            </span>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  reiniciarCenarioDemo(brand.segmento)
                }}
                className="font-medium underline hover:text-amber-900"
              >
                Reiniciar este cenário
              </button>
              <button
                type="button"
                onClick={handleLogout}
                className="font-medium underline hover:text-amber-900"
              >
                Ir para login real
              </button>
            </div>
          </div>
        )}

        <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-4 border-b border-[#e3e2dc] bg-[var(--surface-canvas)]/90 px-4 backdrop-blur-sm sm:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              aria-label="Abrir menu de navegação"
              onClick={() => setMenuMobileAberto(true)}
              className="rounded-md border border-[#e3e2dc] bg-white p-1.5 text-zinc-600 lg:hidden"
            >
              <MenuIcon className="h-4 w-4" aria-hidden="true" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-xs text-zinc-500">
                <span className="hidden sm:inline">{brand.nomeEmpresa}</span>
                <span className="hidden text-zinc-300 sm:inline">/</span>
                <span className="truncate font-medium text-zinc-800">{itemAtual?.label}</span>
              </div>
              <p className="hidden text-[11px] text-zinc-500 sm:block">
                {hojeExtensoNoFuso(organizacao.data?.fuso_horario ?? AGENDA_TIME_ZONE)}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <Link
              to="/personalizacao"
              className="hidden items-center gap-1.5 rounded-md border border-[#e3e2dc] bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:border-zinc-300 hover:bg-zinc-50 sm:inline-flex"
            >
              <SlidersIcon className="h-3.5 w-3.5 text-zinc-500" aria-hidden="true" />
              Personalizar marca
            </Link>

            {`${location.pathname}${location.search}` !== novaReserva && (
              <Link
                to={novaReserva}
                className="bg-brand inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium shadow-xs transition-colors"
              >
                <PlusIcon className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{usaReservas ? 'Nova reserva' : vocabulario.novoAgendamento}</span>
              </Link>
            )}
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-8 sm:py-8">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
