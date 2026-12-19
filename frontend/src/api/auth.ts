import axios from 'axios'
import {
  atualizarAccessTokenSessao,
  definirSessao,
  gravarTokensSessao,
  limparTokensSessao,
  obterSessaoAtual,
  obterTokensSessao,
} from './session'

const BASE_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:8000/api'

export interface TokensAutenticacao {
  access: string
  refresh: string
}

export interface OpcoesLogin {
  signal?: AbortSignal
  versaoSessaoEsperada?: number
}

export class LoginCanceladoError extends Error {
  constructor() {
    super('Tentativa de login cancelada após mudança de modo ou sessão.')
    this.name = 'LoginCanceladoError'
  }
}

export async function login(
  username: string,
  password: string,
  opcoes: OpcoesLogin = {},
): Promise<TokensAutenticacao> {
  const versaoEsperada = opcoes.versaoSessaoEsperada ?? obterSessaoAtual().versao

  // Chamada crua com axios (nao a instancia `api`) porque o login nao deve
  // enviar um Authorization header antigo, nem disparar o interceptor de
  // refresh caso essa propria chamada falhe com 401 (credenciais erradas).
  const { data } = await axios.post<TokensAutenticacao>(
    `${BASE_URL}/auth/token/`,
    { username, password },
    { signal: opcoes.signal },
  )

  // Se o usuario entrou na demonstracao ou alterou a sessao enquanto a API
  // respondia, descarta a resposta sem gravar tokens nem trocar o modo.
  if (opcoes.signal?.aborted || obterSessaoAtual().versao !== versaoEsperada) {
    throw new LoginCanceladoError()
  }

  gravarTokensSessao(data.access, data.refresh)
  definirSessao('api')
  return data
}

export function obterAccessToken(): string | null {
  return obterTokensSessao().access
}

export function obterRefreshToken(): string | null {
  return obterTokensSessao().refresh
}

export function logout(): void {
  limparTokensSessao()
  definirSessao('anonimo')
}

export function estaAutenticado(): boolean {
  const atual = obterSessaoAtual()
  if (atual.modo === 'demo') return true
  if (atual.modo === 'api') return obterAccessToken() !== null
  return false
}

export async function renovarAccessToken(versaoSessaoEsperada: number): Promise<string> {
  const refresh = obterRefreshToken()
  if (!refresh) {
    throw new Error('Sem refresh token disponível.')
  }

  const { data } = await axios.post<{ access: string }>(`${BASE_URL}/auth/token/refresh/`, {
    refresh,
  })

  const atual = obterSessaoAtual()
  if (atual.versao !== versaoSessaoEsperada || atual.modo !== 'api') {
    throw new Error('Sessão encerrada ou alterada durante a renovação.')
  }

  atualizarAccessTokenSessao(data.access)
  return data.access
}
