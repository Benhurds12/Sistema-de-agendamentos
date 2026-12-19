import { Navigate, Route, Routes } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { listarRecursos } from './api/reservas'
import { useSessao } from './api/session'
import { Layout } from './components/Layout'
import { RotaProtegida } from './components/RotaProtegida'
import { AgendamentosPage } from './pages/AgendamentosPage'
import { ClientesPage } from './pages/ClientesPage'
import { GerarGradePage } from './pages/GerarGradePage'
import { LocaisPage } from './pages/LocaisPage'
import { LoginPage } from './pages/LoginPage'
import { NovoAgendamentoPage } from './pages/NovoAgendamentoPage'
import { PersonalizacaoPage } from './pages/PersonalizacaoPage'
import { PortalPublicoRealPage } from './pages/PortalPublicoRealPage'
import { RecursosPage } from './pages/RecursosPage'
import { ReservasPage } from './pages/ReservasPage'
import { TiposAtendimentoPage } from './pages/TiposAtendimentoPage'
import { VitrinePublicaPage } from './pages/VitrinePublicaPage'

function EntradaPainel() {
  const { modo } = useSessao()
  const recursos = useQuery({
    queryKey: ['recursos'], queryFn: listarRecursos, enabled: modo === 'api',
  })
  if (modo === 'api' && recursos.isPending) return <p role="status">Carregando agenda…</p>
  const destino = recursos.data?.some((recurso) => recurso.agenda_disponivel)
    ? '/reservas' : '/agendamentos'
  return <Navigate to={destino} replace />
}

function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/agendar" element={<VitrinePublicaPage embutida={false} />} />
      <Route path="/agendar/:slug" element={<PortalPublicoRealPage />} />
      <Route path="/agendar/:slug/reserva/:token" element={<PortalPublicoRealPage />} />

      <Route element={<RotaProtegida />}>
        <Route element={<Layout />}>
          <Route index element={<EntradaPainel />} />
          <Route path="/agendamentos" element={<AgendamentosPage />} />
          <Route path="/agendamentos/novo" element={<NovoAgendamentoPage />} />
          <Route path="/grade" element={<GerarGradePage />} />
          <Route path="/recursos" element={<RecursosPage />} />
          <Route path="/reservas" element={<ReservasPage />} />
          <Route path="/clientes" element={<ClientesPage />} />
          <Route path="/locais" element={<LocaisPage />} />
          <Route path="/tipos-atendimento" element={<TiposAtendimentoPage />} />
          <Route path="/vitrine" element={<VitrinePublicaPage embutida />} />
          <Route path="/personalizacao" element={<PersonalizacaoPage />} />
          <Route path="*" element={<Navigate to="/agendamentos" replace />} />
        </Route>
      </Route>
    </Routes>
  )
}

export default App
