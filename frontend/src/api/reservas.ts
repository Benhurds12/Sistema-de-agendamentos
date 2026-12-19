import axios from 'axios'
import { api } from './client'
import type { ModoExibicaoLogo, SegmentoNegocio } from '../context/BrandContext'

const PUBLIC_BASE_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:8000/api'

// Instancia isolada para rotas publicas: nunca anexa JWT administrativo
const publicApi = axios.create({
  baseURL: PUBLIC_BASE_URL,
})

export type TipoRecurso = 'PROFISSIONAL' | 'ESPACO'
export type StatusReserva = 'CONFIRMADA' | 'REALIZADA' | 'CANCELADA' | 'NAO_COMPARECEU'

export interface OrganizacaoApi {
  id: number
  atualizado_em: string
  nome: string
  slug: string
  subtitulo: string
  logo_url: string | null
  modo_logo: ModoExibicaoLogo
  cor_primaria: string
  segmento: SegmentoNegocio
  mensagem_publica: string
  fuso_horario: string
  passo_disponibilidade_minutos: number
  antecedencia_minima_minutos: number
  antecedencia_cancelamento_minutos: number
  horizonte_maximo_dias: number
}

export type MarcaPublicadaApi = Pick<OrganizacaoApi,
  'nome' | 'slug' | 'subtitulo' | 'logo_url' | 'modo_logo' | 'cor_primaria' | 'segmento' | 'mensagem_publica'
>

export interface RegraExpediente {
  id: number
  recurso: number
  dia_semana: number
  dia_semana_display: string
  hora_inicio: string
  hora_fim: string
  pausa_inicio: string | null
  pausa_fim: string | null
  ativo: boolean
}

export interface Recurso {
  id: number
  local: number
  local_nome: string
  agenda_intervalos: boolean
  agenda_disponivel: boolean
  nome: string
  tipo: TipoRecurso
  tipo_display: string
  descricao: string
  servicos: number[]
  ativo: boolean
  expedientes: RegraExpediente[]
}

export interface Bloqueio {
  id: number
  recurso: number
  recurso_nome: string
  inicio: string
  fim: string
  motivo: string
  liberada_em: string | null
  criado_em: string
}

export interface SlotIntervalo {
  inicio: string
  fim: string
}

export interface PortalConfigResponse {
  organizacao: Omit<OrganizacaoApi, 'id' | 'atualizado_em'>
  locais: { id: number; nome: string; endereco: string; descricao: string }[]
  servicos: { id: number; nome: string; descricao: string; duracao_minutos: number }[]
  recursos: {
    id: number
    local: number
    local_nome: string
    nome: string
    tipo: TipoRecurso
    descricao: string
    servicos: number[]
  }[]
}

export interface ComprovanteReservaPublica {
  token_publico: string
  recurso_nome: string
  local_nome: string
  local_endereco: string
  servico_nome: string
  contato_nome: string
  inicio: string
  fim: string
  duracao_minutos: number
  status: StatusReserva
  status_display: string
  token_expira_em: string | null
}

export interface ReservaPainel {
  id: number
  recurso: number
  recurso_nome: string
  local_nome: string
  servico: number
  servico_nome: string
  contato_nome: string
  contato_telefone: string
  contato_email: string
  inicio: string
  fim: string
  status: StatusReserva
  status_display: string
  origem_display: string
  observacoes: string
  motivo_cancelamento: string
  token_publico: string
  token_expira_em: string | null
}

type ConsultaHorarios = { recurso: number; servico: number; data: string }
type ReservaInput = {
  recurso: number
  servico: number
  inicio: string
  contato_nome: string
  contato_telefone?: string
  contato_email?: string
  observacoes?: string
}

// --- Organizacao (Painel autenticado) ---

export async function buscarOrganizacaoApi(): Promise<OrganizacaoApi> {
  const { data } = await api.get<OrganizacaoApi>('/organizacao/')
  return data
}

export async function salvarOrganizacaoApi(
  payload: Partial<OrganizacaoApi> & {
    remover_logo?: boolean; logoArquivo?: File | null; versao_publicada?: string
  },
): Promise<OrganizacaoApi> {
  if (payload.logoArquivo) {
    const formData = new FormData()
    formData.append('logo', payload.logoArquivo)
    for (const [k, v] of Object.entries(payload)) {
      if (k === 'logoArquivo' || v === undefined || v === null) continue
      formData.append(k, String(v))
    }
    const { data } = await api.patch<OrganizacaoApi>('/organizacao/', formData)
    return data
  }

  const { logoArquivo: _ignorar, ...rest } = payload
  void _ignorar
  const { data } = await api.patch<OrganizacaoApi>('/organizacao/', rest)
  return data
}

export async function buscarMarcaPublica(): Promise<MarcaPublicadaApi> {
  const { data } = await publicApi.get<MarcaPublicadaApi>('/publico/marca/')
  return data
}

// --- Recursos, Expedientes e Bloqueios (Painel autenticado) ---

export async function listarRecursos(): Promise<Recurso[]> {
  const { data } = await api.get<Recurso[]>('/recursos/')
  return data
}

export async function criarRecurso(payload: {
  local: number
  nome: string
  tipo: TipoRecurso
  descricao?: string
  servicos?: number[]
}): Promise<Recurso> {
  const { data } = await api.post<Recurso>('/recursos/', payload)
  return data
}

export async function alternarAtivoRecurso(id: number, ativo: boolean): Promise<Recurso> {
  const { data } = await api.patch<Recurso>(`/recursos/${id}/`, { ativo })
  return data
}

export async function ativarAgendaRecurso(id: number): Promise<void> {
  await api.post(`/recursos/${id}/ativar-agenda/`)
}

export async function criarExpediente(payload: {
  recurso: number
  dia_semana: number
  hora_inicio: string
  hora_fim: string
  pausa_inicio?: string | null
  pausa_fim?: string | null
}): Promise<RegraExpediente> {
  const { data } = await api.post<RegraExpediente>('/expedientes/', payload)
  return data
}

export async function removerExpediente(id: number): Promise<void> {
  await api.delete(`/expedientes/${id}/`)
}

export async function listarBloqueios(recursoId?: number): Promise<Bloqueio[]> {
  const { data } = await api.get<Bloqueio[]>('/bloqueios/', {
    params: recursoId ? { recurso: recursoId, ativos: 'true' } : { ativos: 'true' },
  })
  return data
}

export async function criarBloqueio(payload: {
  recurso: number
  inicio: string
  fim: string
  motivo?: string
}): Promise<Bloqueio> {
  const { data } = await api.post<Bloqueio>('/bloqueios/', payload)
  return data
}

export async function liberarBloqueio(id: number): Promise<Bloqueio> {
  const { data } = await api.post<Bloqueio>(`/bloqueios/${id}/liberar/`)
  return data
}

export async function listarReservas(params: {
  data?: string; recurso?: string; status?: string; local?: string; contato_nome?: string
  ordering: string; limit: number; offset: number
}) {
  const { data } = await api.get<{ count: number; results: ReservaPainel[] }>('/reservas/', {
    params: Object.fromEntries(Object.entries(params).filter(([, valor]) => valor)),
  })
  return data
}

export async function buscarReserva(id: number) {
  const { data } = await api.get<ReservaPainel>(`/reservas/${id}/`)
  return data
}

export async function consultarDisponibilidadePainel(params: ConsultaHorarios & { remarcacao?: number }) {
  const { data } = await api.get<SlotIntervalo[]>('/reservas/disponibilidade/', { params })
  return data
}

export async function criarReservaPainel(payload: ReservaInput) {
  const { data } = await api.post<ReservaPainel>('/reservas/', payload)
  return data
}

export async function remarcarReserva(id: number, payload: { recurso: number; inicio: string }) {
  const { data } = await api.post<ReservaPainel>(`/reservas/${id}/remarcar/`, payload)
  return data
}

export async function cancelarReservaPainel(id: number, motivo = '') {
  const { data } = await api.post<ReservaPainel>(`/reservas/${id}/cancelar/`, { motivo })
  return data
}

export async function atualizarStatusReserva(id: number, status: 'REALIZADA' | 'NAO_COMPARECEU') {
  const { data } = await api.patch<ReservaPainel>(`/reservas/${id}/status/`, { status })
  return data
}

// --- Portal Publico (sem JWT administrativo) ---

export async function buscarConfigPortalPublico(slug: string): Promise<PortalConfigResponse> {
  const { data } = await publicApi.get<PortalConfigResponse>(`/publico/${slug}/config/`)
  return data
}

export async function consultarDisponibilidadePublica(
  slug: string,
  params: ConsultaHorarios,
): Promise<SlotIntervalo[]> {
  const { data } = await publicApi.get<SlotIntervalo[]>(`/publico/${slug}/disponibilidade/`, {
    params,
  })
  return data
}

export async function criarReservaPublica(
  slug: string,
  payload: ReservaInput & { chave_idempotencia: string },
): Promise<ComprovanteReservaPublica> {
  const { data } = await publicApi.post<ComprovanteReservaPublica>(
    `/publico/${slug}/reservas/`,
    payload,
  )
  return data
}

export async function buscarComprovantePublico(
  slug: string,
  token: string,
): Promise<ComprovanteReservaPublica> {
  const { data } = await publicApi.get<ComprovanteReservaPublica>(
    `/publico/${slug}/reservas/${token}/`,
  )
  return data
}

export async function cancelarReservaPublica(
  slug: string,
  token: string,
  motivo: string,
): Promise<ComprovanteReservaPublica> {
  const { data } = await publicApi.post<ComprovanteReservaPublica>(
    `/publico/${slug}/reservas/${token}/cancelar/`,
    { motivo },
  )
  return data
}
