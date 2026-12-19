import { useSyncExternalStore } from 'react'

export type ModoSessao = 'anonimo' | 'api' | 'demo'

export interface SessaoAtual {
  modo: ModoSessao
  versao: number
}

const CHAVE_SESSAO_ABA = 'agendamento_tab_session_mode_v2'
const CHAVE_ACCESS = 'agendamento_tab_access_token_v2'
const CHAVE_REFRESH = 'agendamento_tab_refresh_token_v2'
const CHAVES_LEGADAS_LOCAL = ['agendamento_access_token', 'agendamento_refresh_token']

type Listener = () => void
const listeners = new Set<Listener>()

function lerStorageAba(chave: string): string | null {
  try {
    return sessionStorage.getItem(chave)
  } catch {
    return null
  }
}

function gravarStorageAba(chave: string, valor: string | null): void {
  try {
    if (valor === null) sessionStorage.removeItem(chave)
    else sessionStorage.setItem(chave, valor)
  } catch {
    // segue com estado em memoria
  }
}

// Mantem copia em memoria sincronizada com `sessionStorage` da aba atual.
let tokensEmMemoria: { access: string | null; refresh: string | null } = {
  access: lerStorageAba(CHAVE_ACCESS),
  refresh: lerStorageAba(CHAVE_REFRESH),
}

function lerModoInicial(): ModoSessao {
  const modoAba = lerStorageAba(CHAVE_SESSAO_ABA)
  if (modoAba === 'demo') return 'demo'
  if (modoAba === 'api' && tokensEmMemoria.access) return 'api'
  return 'anonimo'
}

let sessao: SessaoAtual = {
  modo: lerModoInicial(),
  versao: 1,
}

function notificar() {
  for (const listener of listeners) {
    listener()
  }
}

export function obterSessaoAtual(): SessaoAtual {
  return sessao
}

export function obterTokensSessao(): { access: string | null; refresh: string | null } {
  return tokensEmMemoria
}

export function gravarTokensSessao(access: string, refresh: string): void {
  tokensEmMemoria = { access, refresh }
  gravarStorageAba(CHAVE_ACCESS, access)
  gravarStorageAba(CHAVE_REFRESH, refresh)
}

export function atualizarAccessTokenSessao(access: string): void {
  tokensEmMemoria = { ...tokensEmMemoria, access }
  gravarStorageAba(CHAVE_ACCESS, access)
}

export function limparTokensSessao(): void {
  tokensEmMemoria = { access: null, refresh: null }
  gravarStorageAba(CHAVE_ACCESS, null)
  gravarStorageAba(CHAVE_REFRESH, null)
  try {
    for (const chave of CHAVES_LEGADAS_LOCAL) {
      localStorage.removeItem(chave)
    }
  } catch {
    // ignora ambientes sem localStorage
  }
}

export function definirSessao(novoModo: ModoSessao): SessaoAtual {
  gravarStorageAba(CHAVE_SESSAO_ABA, novoModo === 'anonimo' ? null : novoModo)
  sessao = {
    modo: novoModo,
    versao: sessao.versao + 1,
  }
  notificar()
  return sessao
}

/**
 * Avanca a versao da sessao sem sair do modo atual (usado ao trocar ou
 * reiniciar cenario na demonstracao para desmontar formularios/drawers e
 * descartar consultas e mutacoes do cenario anterior).
 */
export function avancarVersaoSessao(): SessaoAtual {
  sessao = {
    ...sessao,
    versao: sessao.versao + 1,
  }
  notificar()
  return sessao
}

export function estaEmModoDemo(): boolean {
  return sessao.modo === 'demo'
}

export function estaEmModoApi(): boolean {
  return sessao.modo === 'api'
}

export function assinarSessao(listener: Listener): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function useSessao(): SessaoAtual {
  return useSyncExternalStore(assinarSessao, obterSessaoAtual, obterSessaoAtual)
}
