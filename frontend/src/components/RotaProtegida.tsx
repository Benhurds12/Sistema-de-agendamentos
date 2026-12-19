import { Navigate, Outlet } from 'react-router-dom'
import { obterAccessToken } from '../api/auth'
import { useSessao } from '../api/session'

export function RotaProtegida() {
  const sessao = useSessao()

  const autenticado =
    sessao.modo === 'demo' || (sessao.modo === 'api' && obterAccessToken() !== null)

  if (!autenticado) {
    return <Navigate to="/login" replace />
  }

  return <Outlet />
}
