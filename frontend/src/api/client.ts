import axios, { isAxiosError, type InternalAxiosRequestConfig } from 'axios'
import { logout, obterAccessToken, renovarAccessToken } from './auth'
import { demoAxiosAdapter } from './demoStore'
import { obterSessaoAtual, type SessaoAtual } from './session'

export const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL ?? 'http://localhost:8000/api',
})

interface ConfigComSessao extends InternalAxiosRequestConfig {
  _jaTentouRenovar?: boolean
  _sessao?: SessaoAtual
}

// Single-flight: garante no maximo um refresh em voo por versao de sessao.
let refreshEmAndamento: { versao: number; promise: Promise<string> } | null = null

function obterOuIniciarRefresh(versao: number): Promise<string> {
  if (refreshEmAndamento && refreshEmAndamento.versao === versao) {
    return refreshEmAndamento.promise
  }

  const promise = renovarAccessToken(versao).finally(() => {
    if (refreshEmAndamento?.versao === versao) {
      refreshEmAndamento = null
    }
  })

  refreshEmAndamento = { versao, promise }
  return promise
}

function erroDeRefreshEhRejeicaoAuth(erro: unknown): boolean {
  if (!isAxiosError(erro)) return true
  const status = erro.response?.status
  return status === 400 || status === 401 || status === 403
}

function encerrarSessaoSeAindaAtiva(versaoEsperada: number) {
  const atual = obterSessaoAtual()
  if (atual.versao === versaoEsperada && atual.modo === 'api') {
    logout()
    if (window.location.pathname !== '/login') {
      window.location.href = '/login'
    }
  }
}

api.interceptors.request.use((rawConfig) => {
  const config = rawConfig as ConfigComSessao
  const sessao = config._sessao ?? obterSessaoAtual()
  config._sessao = sessao

  if (sessao.modo === 'demo') {
    config.adapter = demoAxiosAdapter
    return config
  }

  if (sessao.modo === 'api') {
    const token = obterAccessToken()
    if (token) {
      config.headers.Authorization = `Bearer ${token}`
    }
  }

  return config
})

api.interceptors.response.use(
  (response) => response,
  async (erro) => {
    const config = erro.config as ConfigComSessao | undefined
    const sessaoDaReq = config?._sessao

    if (
      !config ||
      !sessaoDaReq ||
      sessaoDaReq.modo !== 'api' ||
      erro.response?.status !== 401
    ) {
      return Promise.reject(erro)
    }

    // Se a requisicao ja foi reenviada apos refresh e voltou 401, a sessao nao e mais valida.
    if (config._jaTentouRenovar) {
      encerrarSessaoSeAindaAtiva(sessaoDaReq.versao)
      return Promise.reject(erro)
    }

    // Se a sessao ja mudou (logout ou troca de modo), nao tenta renovar nem reescreve token.
    const atual = obterSessaoAtual()
    if (atual.versao !== sessaoDaReq.versao || atual.modo !== 'api') {
      return Promise.reject(erro)
    }

    config._jaTentouRenovar = true

    try {
      const novoToken = await obterOuIniciarRefresh(sessaoDaReq.versao)
      const aposRefresh = obterSessaoAtual()
      if (aposRefresh.versao !== sessaoDaReq.versao || aposRefresh.modo !== 'api') {
        return Promise.reject(erro)
      }
      config.headers.Authorization = `Bearer ${novoToken}`
      return api(config)
    } catch (erroRefresh) {
      if (erroDeRefreshEhRejeicaoAuth(erroRefresh)) {
        encerrarSessaoSeAindaAtiva(sessaoDaReq.versao)
      }
      return Promise.reject(erro)
    }
  },
)
