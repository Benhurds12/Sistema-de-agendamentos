import {
  PRESETS_MARCA,
  type BrandConfig,
  type ModoExibicaoLogo,
  type SegmentoNegocio,
} from './BrandContext'

export interface ResultadoPersistenciaBrand {
  ok: boolean
  erro?: string
}

const STORAGE_PREFIX = 'agendamento_whitelabel_brand_v2'
const LEGACY_V1_KEY = 'agendamento_whitelabel_brand_v1'
const SEGMENTOS_VALIDOS = new Set<SegmentoNegocio>(['clinica', 'corporativo', 'servicos'])
const MODOS_LOGO_VALIDOS = new Set<ModoExibicaoLogo>(['icone_texto', 'logo_completa'])
const HEX_REGEX = /^#[0-9a-fA-F]{6}$/

export function normalizarHexSeguro(valor: unknown, fallback = '#0F5E4C'): string {
  if (typeof valor !== 'string') return fallback
  const limpo = valor.trim()
  return HEX_REGEX.test(limpo) ? limpo.toUpperCase() : fallback
}

export function validarLogoDataUrl(valor: unknown): string | null {
  if (typeof valor !== 'string' || !valor.trim()) return null
  if (/^data:image\/(png|jpeg|webp|svg\+xml);(base64|utf8),/i.test(valor)) {
    return valor
  }
  return null
}

export function sanitizarBrandConfig(bruto: unknown): BrandConfig {
  const padrao = PRESETS_MARCA[0].config
  if (!bruto || typeof bruto !== 'object' || Array.isArray(bruto)) {
    return { ...padrao }
  }
  const obj = bruto as Record<string, unknown>
  const segmento = SEGMENTOS_VALIDOS.has(obj.segmento as SegmentoNegocio)
    ? (obj.segmento as SegmentoNegocio)
    : padrao.segmento
  const modoLogo = MODOS_LOGO_VALIDOS.has(obj.modoLogo as ModoExibicaoLogo)
    ? (obj.modoLogo as ModoExibicaoLogo)
    : padrao.modoLogo

  const nomeEmpresa =
    typeof obj.nomeEmpresa === 'string' && obj.nomeEmpresa.trim()
      ? obj.nomeEmpresa.slice(0, 120)
      : padrao.nomeEmpresa
  const subtitulo =
    typeof obj.subtitulo === 'string' ? obj.subtitulo.slice(0, 160) : padrao.subtitulo
  const slug =
    typeof obj.slug === 'string'
      ? obj.slug.toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 80) || padrao.slug
      : padrao.slug
  const mensagemPublica =
    typeof obj.mensagemPublica === 'string'
      ? obj.mensagemPublica.slice(0, 240)
      : padrao.mensagemPublica

  return {
    nomeEmpresa,
    subtitulo,
    slug,
    corPrimaria: normalizarHexSeguro(obj.corPrimaria, padrao.corPrimaria),
    logoDataUrl: validarLogoDataUrl(obj.logoDataUrl),
    ...(obj.removerLogoPublicada === true ? { removerLogoPublicada: true } : {}),
    modoLogo,
    segmento,
    mensagemPublica,
  }
}

/**
 * Contrato de persistencia da identidade visual por organizacao.
 * Hoje opera em `localStorage` por chave de organizacao; no multi-tenant real
 * basta trocar esta implementacao por chamadas `GET/PATCH /api/organizacao/`.
 */
export function carregarBrandOrganizacao(organizacaoId = 'default'): BrandConfig {
  const chaveV2 = `${STORAGE_PREFIX}:${organizacaoId}`
  try {
    const salvoV2 = localStorage.getItem(chaveV2)
    if (salvoV2) {
      return sanitizarBrandConfig(JSON.parse(salvoV2))
    }

    // Migracao automatica da chave legada `v1` para `v2` quando presente
    if (organizacaoId === 'default') {
      const salvoV1 = localStorage.getItem(LEGACY_V1_KEY)
      if (salvoV1) {
        const migrado = sanitizarBrandConfig(JSON.parse(salvoV1))
        try {
          localStorage.setItem(chaveV2, JSON.stringify(migrado))
        } catch {
          // segue com o objeto migrado em memoria
        }
        return migrado
      }
    }
  } catch {
    // fallback seguro abaixo
  }
  return { ...PRESETS_MARCA[0].config }
}

export function salvarBrandOrganizacao(
  config: BrandConfig,
  organizacaoId = 'default',
): ResultadoPersistenciaBrand {
  const seguro = sanitizarBrandConfig(config)
  try {
    localStorage.setItem(`${STORAGE_PREFIX}:${organizacaoId}`, JSON.stringify(seguro))
    return { ok: true }
  } catch {
    return {
      ok: false,
      erro: 'Não foi possível salvar no armazenamento do navegador (limite de espaço excedido). Envie uma imagem menor.',
    }
  }
}

export interface RascunhoPublicacao {
  versao: string
  config: BrandConfig
}

const chaveRascunho = (id: number) => `agendamento_marca_publicacao:${id}`

export function carregarRascunhoPublicacao(id: number): RascunhoPublicacao | null {
  try {
    const texto = sessionStorage.getItem(chaveRascunho(id))
    if (!texto) return null
    const rascunho = JSON.parse(texto)
    return typeof rascunho?.versao === 'string' && rascunho.config
      ? { versao: rascunho.versao, config: sanitizarBrandConfig(rascunho.config) }
      : null
  } catch {
    return null
  }
}

export function salvarRascunhoPublicacao(id: number, rascunho: RascunhoPublicacao | null): void {
  if (rascunho) sessionStorage.setItem(chaveRascunho(id), JSON.stringify(rascunho))
  else sessionStorage.removeItem(chaveRascunho(id))
}
