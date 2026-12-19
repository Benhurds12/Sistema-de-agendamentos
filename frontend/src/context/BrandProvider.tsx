import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useLocation } from 'react-router-dom'
import { definirSegmentoDemoAtivo } from '../api/demoStore'
import { buscarMarcaPublica, buscarOrganizacaoApi, type MarcaPublicadaApi } from '../api/reservas'
import { useSessao } from '../api/session'
import {
  BrandContext,
  PRESETS_MARCA,
  VOCABULARIOS,
  aplicarVariaveisCss,
  type BrandConfig,
  type BrandContextValue,
} from './BrandContext'
import {
  carregarBrandOrganizacao,
  carregarRascunhoPublicacao,
  salvarBrandOrganizacao,
  salvarRascunhoPublicacao,
  sanitizarBrandConfig,
  type RascunhoPublicacao,
  type ResultadoPersistenciaBrand,
} from './brandRepository'

function configDaPublicacao(marca: MarcaPublicadaApi): BrandConfig {
  return {
    nomeEmpresa: marca.nome,
    subtitulo: marca.subtitulo,
    slug: marca.slug,
    corPrimaria: marca.cor_primaria,
    modoLogo: marca.modo_logo,
    segmento: marca.segmento,
    mensagemPublica: marca.mensagem_publica,
    logoDataUrl: null,
  }
}

export function BrandProvider({ children }: { children: ReactNode }) {
  const { modo } = useSessao()
  const { pathname } = useLocation()
  const mostrarMarcaLogin = modo === 'anonimo' && pathname === '/login'
  const [brandDemo, setBrandDemo] = useState(carregarBrandOrganizacao)
  const [mostrarDemo, setMostrarDemo] = useState(false)
  const [edicao, setEdicao] = useState<RascunhoPublicacao | null | undefined>(undefined)
  const edicaoAtual = useRef<RascunhoPublicacao | null | undefined>(undefined)
  const { data: organizacao } = useQuery({
    queryKey: ['organizacao'], queryFn: buscarOrganizacaoApi, enabled: modo === 'api',
  })
  const { data: marcaLogin } = useQuery({
    queryKey: ['marca-publicada-login'], queryFn: buscarMarcaPublica,
    enabled: mostrarMarcaLogin, retry: false,
  })
  const idOrganizacao = organizacao?.id
  const salvo = useMemo(() => idOrganizacao ? carregarRascunhoPublicacao(idOrganizacao) : null, [idOrganizacao])
  const rascunhoPublicacao = modo === 'api' ? (edicao === undefined ? salvo : edicao) : null
  const publicada = modo === 'api' ? organizacao : mostrarMarcaLogin && !mostrarDemo ? marcaLogin : undefined
  const config = useMemo(
    () => rascunhoPublicacao?.config ?? (publicada ? configDaPublicacao(publicada) : brandDemo),
    [rascunhoPublicacao, publicada, brandDemo],
  )
  const brand = useMemo(() => ({
    ...config,
    logoDataUrl: config.logoDataUrl ?? (config.removerLogoPublicada ? null : publicada?.logo_url ?? null),
  }), [config, publicada])

  useEffect(() => {
    aplicarVariaveisCss(brand.corPrimaria)
    document.title = `${brand.nomeEmpresa} — Sistema de Agendamento`
    if (modo !== 'api') definirSegmentoDemoAtivo(brandDemo.segmento)
  }, [brand, brandDemo.segmento, modo])

  const persistirEAplicar = useCallback((parcial: Partial<BrandConfig>, substituir = false): ResultadoPersistenciaBrand => {
    if (modo === 'api') {
      if (!organizacao) return { ok: false, erro: 'Carregue a identidade publicada para editar.' }
      const anterior = edicaoAtual.current === undefined ? salvo : edicaoAtual.current
      const base = anterior?.config ?? configDaPublicacao(organizacao)
      const novo = {
        versao: anterior?.versao ?? organizacao.atualizado_em,
        config: sanitizarBrandConfig(substituir ? parcial : { ...base, ...parcial }),
      }
      try {
        salvarRascunhoPublicacao(organizacao.id, novo)
      } catch {
        return { ok: false, erro: 'Não foi possível guardar o rascunho nesta aba.' }
      }
      edicaoAtual.current = novo
      setEdicao(novo)
      return { ok: true }
    }
    const seguro = sanitizarBrandConfig(substituir ? parcial : { ...brandDemo, ...parcial })
    const resultado = salvarBrandOrganizacao(seguro)
    if (resultado.ok) {
      definirSegmentoDemoAtivo(seguro.segmento)
      setBrandDemo(seguro)
      setMostrarDemo(true)
    }
    return resultado
  }, [modo, organizacao, salvo, brandDemo])

  const descartarRascunhoPublicacao = useCallback(() => {
    if (!idOrganizacao) return
    try {
      salvarRascunhoPublicacao(idOrganizacao, null)
    } catch {
      // A versão enviada ao servidor invalida um rascunho antigo restante.
    }
    edicaoAtual.current = null
    setEdicao(null)
  }, [idOrganizacao])

  const value = useMemo<BrandContextValue>(
    () => ({
      brand,
      vocabulario: VOCABULARIOS[brand.segmento] ?? VOCABULARIOS.servicos,
      atualizarBrand: (parcial) => persistirEAplicar(parcial),
      aplicarPreset: (presetId) => {
        const encontrado = PRESETS_MARCA.find((p) => p.id === presetId)
        if (!encontrado) return { ok: false, erro: 'Modelo não encontrado.' }
        return persistirEAplicar(encontrado.config, true)
      },
      restaurarPadrao: () => persistirEAplicar(PRESETS_MARCA[0].config, true),
      rascunhoPublicacao,
      descartarRascunhoPublicacao,
    }),
    [brand, persistirEAplicar, rascunhoPublicacao, descartarRascunhoPublicacao],
  )

  return <BrandContext.Provider value={value}>{children}</BrandContext.Provider>
}
