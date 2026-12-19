import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { isAxiosError } from 'axios'
import { LoginCanceladoError, login } from '../api/auth'
import { ativarModoDemo } from '../api/demoStore'
import { obterSessaoAtual, useSessao } from '../api/session'
import { BrandMark } from '../components/BrandMark'
import { carregarBrandOrganizacao } from '../context/brandRepository'
import { PRESETS_MARCA, useBrand } from '../context/BrandContext'

export function LoginPage() {
  const navigate = useNavigate()
  const sessao = useSessao()
  const { brand, vocabulario, aplicarPreset } = useBrand()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [erro, setErro] = useState('')
  const [enviando, setEnviando] = useState(false)
  const loginAbortRef = useRef<AbortController | null>(null)

  useEffect(() => {
    return () => {
      loginAbortRef.current?.abort()
      loginAbortRef.current = null
    }
  }, [])

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setErro('')
    loginAbortRef.current?.abort()

    const controller = new AbortController()
    loginAbortRef.current = controller
    const versaoInicial = obterSessaoAtual().versao

    setEnviando(true)
    try {
      await login(username, password, {
        signal: controller.signal,
        versaoSessaoEsperada: versaoInicial,
      })
    } catch (e) {
      if (controller.signal.aborted || e instanceof LoginCanceladoError) {
        return
      }
      const mensagem =
        isAxiosError(e) && e.response
          ? 'Usuário ou senha inválidos.'
          : 'Não foi possível conectar ao servidor. Caso queira avaliar a interface offline, utilize a demonstração interativa abaixo.'
      setErro(mensagem)
    } finally {
      if (loginAbortRef.current === controller) {
        loginAbortRef.current = null
        setEnviando(false)
      }
    }
  }

  function handleEntrarDemonstracao() {
    // Cancela qualquer tentativa de login pendente antes de abrir a demonstracao
    loginAbortRef.current?.abort()
    loginAbortRef.current = null
    setEnviando(false)
    ativarModoDemo(carregarBrandOrganizacao().segmento)
    navigate('/agendamentos', { replace: true })
  }

  if (sessao.modo === 'api') return <Navigate to="/" replace />

  return (
    <div className="grid min-h-screen grid-cols-1 bg-[var(--surface-canvas)] lg:grid-cols-12">
      {/* Coluna Institucional */}
      <div className="relative hidden flex-col justify-between overflow-hidden bg-[#161615] p-10 text-zinc-100 lg:col-span-5 lg:flex">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-[0.04]"
          style={{
            backgroundImage:
              'linear-gradient(to right, #ffffff 1px, transparent 1px), linear-gradient(to bottom, #ffffff 1px, transparent 1px)',
            backgroundSize: '36px 36px',
          }}
        />

        <div className="relative z-10">
          <BrandMark brand={brand} invertido />
        </div>

        <div className="relative z-10 max-w-md space-y-5">
          <span className="inline-block rounded border border-zinc-700/80 bg-zinc-800/70 px-2.5 py-1 text-[11px] font-medium tracking-wide text-zinc-300">
            {vocabulario.segmentoLabel}
          </span>
          <h2 className="font-display text-3xl font-semibold leading-snug tracking-tight text-white">
            Controle de horários, disponibilidade e atendimento em um único painel.
          </h2>
          <p className="text-sm leading-relaxed text-zinc-400">
            Ambiente dedicado de <strong>{brand.nomeEmpresa}</strong> para gestão de{' '}
            {vocabulario.localPlural.toLowerCase()}, grade de expediente e acompanhamento de{' '}
            {vocabulario.agendamentoPlural.toLowerCase()}.
          </p>
        </div>

        <div className="relative z-10 space-y-2 border-t border-zinc-800 pt-5">
          <p className="text-[11px] font-medium uppercase tracking-wider text-zinc-400">
            Exemplos de marca por segmento
          </p>
          <div className="flex flex-wrap gap-2">
            {PRESETS_MARCA.map((preset) => {
              const ativo = brand.nomeEmpresa === preset.config.nomeEmpresa
              return (
                <button
                  key={preset.id}
                  type="button"
                  aria-pressed={ativo}
                  onClick={() => aplicarPreset(preset.id)}
                  className={`rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${
                    ativo
                      ? 'border-white bg-white text-zinc-900'
                      : 'border-zinc-800 bg-zinc-900/80 text-zinc-300 hover:border-zinc-700 hover:text-white'
                  }`}
                >
                  {preset.rotuloCurto}
                </button>
              )
            })}
          </div>
        </div>
      </div>

      {/* Coluna de Acesso */}
      <div className="flex flex-col justify-center px-6 py-12 sm:px-12 lg:col-span-7">
        <div className="mx-auto w-full max-w-sm space-y-6">
          <div className="lg:hidden">
            <BrandMark brand={brand} />
          </div>

          <div className="space-y-1">
            <h1 className="font-display text-2xl font-semibold text-zinc-900">
              Acessar painel operacional
            </h1>
            <p className="text-sm text-zinc-500">
              Entre com suas credenciais para gerenciar a agenda de {brand.nomeEmpresa}.
            </p>
          </div>

          <form
            onSubmit={handleSubmit}
            className="space-y-4 rounded-lg border border-[#e3e2dc] bg-white p-6 shadow-[0_1px_3px_rgba(0,0,0,0.03)]"
          >
            <label className="block text-sm">
              <span className="mb-1 block font-medium text-zinc-700">Usuário</span>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                required
                autoComplete="username"
                autoFocus
                placeholder="Seu usuário"
                className="ring-brand w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 placeholder:text-zinc-400"
              />
            </label>

            <label className="block text-sm">
              <span className="mb-1 block font-medium text-zinc-700">Senha</span>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                autoComplete="current-password"
                placeholder="••••••••"
                className="ring-brand w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 placeholder:text-zinc-400"
              />
            </label>

            {erro && (
              <div
                role="alert"
                className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800"
              >
                {erro}
              </div>
            )}

            <button
              type="submit"
              disabled={enviando}
              className="bg-brand w-full rounded-md px-4 py-2.5 text-sm font-medium transition-colors disabled:opacity-45"
            >
              {enviando ? 'Autenticando...' : 'Entrar no sistema'}
            </button>
          </form>

          <div className="rounded-lg border border-[#e3e2dc] bg-[#f0efe9]/70 p-4">
            <p className="text-xs font-semibold text-zinc-800">Demonstração interativa</p>
            <p className="mt-1 text-xs leading-relaxed text-zinc-600">
              Avalie a agenda, personalize a logo da empresa e teste o fluxo completo em memória,
              sem conectar a um servidor externo.
            </p>
            <button
              type="button"
              onClick={handleEntrarDemonstracao}
              className="mt-3 w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-xs font-semibold text-zinc-800 transition-colors hover:border-zinc-400 hover:bg-zinc-50"
            >
              Explorar demonstração →
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
