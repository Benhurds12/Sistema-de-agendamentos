import { useRef, useState, type ChangeEvent } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { definirSegmentoDemoAtivo, reiniciarCenarioDemo } from '../api/demoStore'
import { primeiraMensagemDeErro } from '../api/errors'
import { buscarOrganizacaoApi, salvarOrganizacaoApi } from '../api/reservas'
import { obterSessaoAtual, useSessao } from '../api/session'
import { BrandMark } from '../components/BrandMark'
import { CheckIcon, ExternalWindowIcon, UploadIcon } from '../components/Icons'
import {
  PALETA_SUGERIDA,
  PRESETS_MARCA,
  VOCABULARIOS,
  useBrand,
  type ModoExibicaoLogo,
  type SegmentoNegocio,
} from '../context/BrandContext'
import type { ResultadoPersistenciaBrand } from '../context/brandRepository'

const SEGMENTOS: { id: SegmentoNegocio; titulo: string; resumo: string }[] = [
  {
    id: 'clinica',
    titulo: 'Clínicas & Consultórios',
    resumo: 'Pacientes, Consultórios/Unidades, Procedimentos e Evolução clínica.',
  },
  {
    id: 'corporativo',
    titulo: 'Reuniões & Corporativo',
    resumo: 'Participantes, Salas/Links, Formatos de Reunião e Ata de acompanhamento.',
  },
  {
    id: 'servicos',
    titulo: 'Serviços & Atendimento',
    resumo: 'Clientes, Locais/Unidades, Catálogo de Serviços e Relatório técnico.',
  },
]

const TIPOS_IMAGEM_PERMITIDOS = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/svg+xml',
])

const MAX_DIMENSAO_RASTER = 512

function lerArquivoComoDataUrl(arquivo: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result)
      else reject(new Error('Não foi possível ler o arquivo selecionado.'))
    }
    reader.onerror = () => reject(new Error('Erro ao ler o arquivo de imagem.'))
    reader.readAsDataURL(arquivo)
  })
}

function decodificarEOtimizarImagem(dataUrl: string, mime: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => {
      if (img.naturalWidth === 0 || img.naturalHeight === 0) {
        reject(new Error('A imagem enviada parece corrompida ou vazia.'))
        return
      }
      const maiorLado = Math.max(img.naturalWidth, img.naturalHeight)
      if (maiorLado <= MAX_DIMENSAO_RASTER && mime !== 'image/svg+xml') {
        resolve(dataUrl)
        return
      }
      const escala = Math.min(1, MAX_DIMENSAO_RASTER / maiorLado)
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.round(img.naturalWidth * escala))
      canvas.height = Math.max(1, Math.round(img.naturalHeight * escala))
      const ctx = canvas.getContext('2d')
      if (!ctx) {
        reject(new Error('O navegador não conseguiu preparar a imagem para publicação.'))
        return
      }
      try {
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
        const formatoSaida = mime === 'image/jpeg' ? 'image/jpeg' : 'image/png'
        resolve(canvas.toDataURL(formatoSaida, 0.9))
      } catch {
        reject(new Error('Não foi possível preparar a imagem para publicação.'))
      }
    }
    img.onerror = () => reject(new Error('Não foi possível decodificar a imagem enviada.'))
    img.src = dataUrl
  })
}

async function arquivoLogoPublicavel(dataUrl: string | null): Promise<File | null> {
  if (!dataUrl) return null
  const mime = dataUrl.slice(5, dataUrl.indexOf(';'))
  const otimizado = await decodificarEOtimizarImagem(dataUrl, mime)
  const blob = await (await fetch(otimizado)).blob()
  const extensao = blob.type === 'image/jpeg' ? 'jpg' : blob.type.split('/')[1]
  return new File([blob], `logo.${extensao}`, { type: blob.type })
}

export function PersonalizacaoPage() {
  const sessao = useSessao()
  const queryClient = useQueryClient()
  const {
    brand, vocabulario, atualizarBrand, aplicarPreset, restaurarPadrao,
    rascunhoPublicacao, descartarRascunhoPublicacao,
  } = useBrand()
  const inputArquivoRef = useRef<HTMLInputElement | null>(null)
  const [erroPersistencia, setErroPersistencia] = useState('')
  const [salvoAviso, setSalvoAviso] = useState(false)
  const [publicandoApi, setPublicandoApi] = useState(false)
  const [fusoEdicao, setFusoEdicao] = useState<{ valor: string; versao: string } | null>(null)
  const [slugConfirmado, setSlugConfirmado] = useState<string | null>(null)
  const [avisoPublicacao, setAvisoPublicacao] = useState('')
  const [corEmEdicao, setCorDigitada] = useState<string | null>(null)
  const corDigitada = corEmEdicao ?? brand.corPrimaria
  const modoDemo = sessao.modo === 'demo'
  const organizacao = useQuery({
    queryKey: ['organizacao'], queryFn: buscarOrganizacaoApi, enabled: !modoDemo,
  })
  const publicada = organizacao.data
  const marcaEmEdicao = rascunhoPublicacao?.config
  const novoSlug = publicada && marcaEmEdicao?.slug !== publicada.slug ? marcaEmEdicao?.slug : undefined
  const versaoEdicao = rascunhoPublicacao?.versao ?? fusoEdicao?.versao
  const rascunhoDesatualizado = Boolean(publicada && (
    (versaoEdicao && versaoEdicao !== publicada.atualizado_em)
    || (fusoEdicao && fusoEdicao.versao !== publicada.atualizado_em)
  ))

  async function handlePublicarNoServidor() {
    if (!publicada || !versaoEdicao || rascunhoDesatualizado || (novoSlug && slugConfirmado !== novoSlug)) return
    setErroPersistencia('')
    setAvisoPublicacao('')
    setPublicandoApi(true)
    try {
      const logoArquivo = await arquivoLogoPublicavel(marcaEmEdicao?.logoDataUrl ?? null)
      if (obterSessaoAtual().versao !== sessao.versao) return
      const salva = await salvarOrganizacaoApi({
        versao_publicada: versaoEdicao,
        ...(marcaEmEdicao && {
          nome: marcaEmEdicao.nomeEmpresa,
          slug: marcaEmEdicao.slug,
          subtitulo: marcaEmEdicao.subtitulo,
          modo_logo: marcaEmEdicao.modoLogo,
          cor_primaria: marcaEmEdicao.corPrimaria,
          segmento: marcaEmEdicao.segmento,
          mensagem_publica: marcaEmEdicao.mensagemPublica,
          logoArquivo,
          ...(marcaEmEdicao.removerLogoPublicada && { remover_logo: true }),
        }),
        ...(fusoEdicao && { fuso_horario: fusoEdicao.valor.trim() }),
      })
      if (obterSessaoAtual().versao !== sessao.versao) return
      queryClient.setQueryData(['organizacao'], salva)
      descartarRascunhoPublicacao()
      setFusoEdicao(null)
      setCorDigitada(null)
      setSlugConfirmado(null)
      void queryClient.invalidateQueries({ queryKey: ['portal-publico-config'] })
      void queryClient.invalidateQueries({ queryKey: ['disponibilidade-reservas'] })
      setAvisoPublicacao('Marca publicada no portal.')
    } catch (erro) {
      if (obterSessaoAtual().versao !== sessao.versao) return
      setErroPersistencia(primeiraMensagemDeErro(erro))
      void organizacao.refetch()
    } finally {
      setPublicandoApi(false)
    }
  }

  function carregarPublicada() {
    if (!publicada) return
    setFusoEdicao(null)
    setCorDigitada(null)
    setSlugConfirmado(null)
    setErroPersistencia('')
    descartarRascunhoPublicacao()
  }

  function processarResultado(res: ResultadoPersistenciaBrand) {
    if (res.ok) {
      setErroPersistencia('')
      setSalvoAviso(true)
      window.setTimeout(() => setSalvoAviso(false), 2200)
    } else {
      setSalvoAviso(false)
      setErroPersistencia(res.erro ?? 'Não foi possível salvar a alteração.')
    }
  }

  async function handleUploadLogo(e: ChangeEvent<HTMLInputElement>) {
    setErroPersistencia('')
    const arquivo = e.target.files?.[0]
    e.target.value = ''
    if (!arquivo) return

    if (!TIPOS_IMAGEM_PERMITIDOS.has(arquivo.type)) {
      setErroPersistencia('Formato não suportado. Envie PNG, JPG, WebP ou SVG.')
      return
    }
    if (arquivo.size > 1_500_000) {
      setErroPersistencia('A imagem deve ter no máximo 1,5 MB.')
      return
    }

    try {
      const bruto = await lerArquivoComoDataUrl(arquivo)
      const otimizado = await decodificarEOtimizarImagem(bruto, arquivo.type)
      processarResultado(atualizarBrand({ logoDataUrl: otimizado, removerLogoPublicada: false }))
    } catch (err) {
      setErroPersistencia(
        err instanceof Error ? err.message : 'Não foi possível processar a imagem.',
      )
    }
  }

  function handleTrocarSegmento(seg: SegmentoNegocio) {
    const res = atualizarBrand({ segmento: seg })
    if (res.ok && modoDemo) {
      definirSegmentoDemoAtivo(seg)
    }
    processarResultado(res)
  }

  function handleAplicarPreset(presetId: string) {
    const preset = PRESETS_MARCA.find((p) => p.id === presetId)
    if (!preset) return
    const res = aplicarPreset(presetId)
    if (res.ok) {
      setCorDigitada(preset.config.corPrimaria)
      if (modoDemo) {
        definirSegmentoDemoAtivo(preset.config.segmento)
      }
    }
    processarResultado(res)
  }

  function handleAplicarCorHex(valor: string) {
    setCorDigitada(valor)
    if (/^#[0-9a-fA-F]{6}$/.test(valor.trim())) {
      processarResultado(atualizarBrand({ corPrimaria: valor.trim().toUpperCase() }))
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-zinc-900">
            Configurações da Marca
          </h1>
          <p className="mt-0.5 text-sm text-zinc-500">
            Personalize logotipo, cor institucional e vocabulário operacional para adequar o
            sistema à identidade da sua empresa.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {salvoAviso && (
            <span
              role="status"
              className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700"
            >
              <CheckIcon className="h-3.5 w-3.5" aria-hidden="true" />
              {modoDemo ? 'Alterações salvas neste navegador' : 'Rascunho salvo nesta aba'}
            </span>
          )}
          <Link
            to="/vitrine"
            className="inline-flex items-center gap-1.5 rounded-md border border-[#e3e2dc] bg-white px-3 py-2 text-xs font-medium text-zinc-800 hover:bg-zinc-50"
          >
            <ExternalWindowIcon className="h-3.5 w-3.5 text-zinc-500" aria-hidden="true" />
            Prévia de Agendamento
          </Link>
          {!modoDemo && (
            <>
              <button
                type="button"
                disabled={publicandoApi || !versaoEdicao || rascunhoDesatualizado || Boolean(novoSlug && slugConfirmado !== novoSlug)}
                onClick={handlePublicarNoServidor}
                className="bg-brand rounded-md px-3.5 py-2 text-xs font-medium disabled:opacity-45"
              >
                {publicandoApi ? 'Publicando...' : 'Publicar marca no portal'}
              </button>
              {publicada && <Link
                to={`/agendar/${publicada.slug}`}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-md border border-[#e3e2dc] bg-white px-3 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
              >
                Portal real ↗
              </Link>}
            </>
          )}
        </div>
      </div>

      <fieldset disabled={publicandoApi} className="space-y-6">
      {!modoDemo && (
        <section className="flex flex-wrap items-end justify-between gap-3 rounded-lg border border-[#e3e2dc] bg-white p-4 text-sm">
          <div className="space-y-1">
            <h2 className="font-semibold">Identidade publicada</h2>
            {publicada && <p>{publicada.nome} · /agendar/{publicada.slug}</p>}
            {organizacao.isPending && <p role="status">Carregando identidade…</p>}
            {organizacao.error && (
              <p role="alert" className="text-rose-800">
                {primeiraMensagemDeErro(organizacao.error)}{' '}
                <button type="button" className="underline" onClick={() => void organizacao.refetch()}>Tentar novamente</button>
              </p>
            )}
            {avisoPublicacao && <p role="status" className="text-emerald-800">{avisoPublicacao}</p>}
          </div>
          {publicada && (
            <div className="flex flex-wrap items-end gap-3">
              <label className="block text-xs text-zinc-700">
                Fuso da agenda
                <input list="fusos-agenda" value={fusoEdicao?.valor ?? publicada.fuso_horario}
                  onChange={(e) => setFusoEdicao({
                    valor: e.target.value,
                    versao: fusoEdicao?.versao ?? publicada.atualizado_em,
                  })}
                  className="ring-brand mt-1 block rounded-md border border-zinc-300 px-2 py-1.5 text-sm" />
                <datalist id="fusos-agenda">
                  {['America/Sao_Paulo', 'America/Fortaleza', 'America/Manaus', 'America/Rio_Branco', 'UTC'].map((fuso) => (
                    <option key={fuso} value={fuso} />
                  ))}
                </datalist>
              </label>
              <button type="button" disabled={publicandoApi} onClick={carregarPublicada}
                className="rounded-md border border-zinc-300 px-3 py-1.5 text-sm">
                Descartar rascunho e carregar a marca publicada
              </button>
            </div>
          )}
        </section>
      )}

      {rascunhoDesatualizado && <p role="alert" className="rounded border border-amber-300 bg-amber-50 p-3 text-sm">
        Outra publicação alterou a marca. Carregue a versão publicada antes de editar novamente.
      </p>}
      {novoSlug && <label className="flex items-start gap-2 rounded border border-amber-300 bg-amber-50 p-3 text-sm">
        <input type="checkbox" checked={slugConfirmado === novoSlug}
          onChange={(e) => setSlugConfirmado(e.target.checked ? novoSlug : null)} />
        Confirmo a mudança do endereço para /agendar/{novoSlug}. Os links anteriores deixarão de abrir o portal.
      </label>}

      {erroPersistencia && (
        <div
          role="alert"
          className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800"
        >
          {erroPersistencia}
        </div>
      )}

      {/* Modelos prontos */}
      <section className="rounded-lg border border-[#e3e2dc] bg-white p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-sm font-semibold text-zinc-900">
              Modelos por perfil de operação
            </h2>
            <p className="text-xs text-zinc-500">
              Alterne entre perfis pré-configurados ou personalize livremente os campos abaixo.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              const res = restaurarPadrao()
              if (res.ok) {
                setCorDigitada(PRESETS_MARCA[0].config.corPrimaria)
                if (modoDemo) {
                  definirSegmentoDemoAtivo(PRESETS_MARCA[0].config.segmento)
                }
              }
              processarResultado(res)
            }}
            className="text-xs font-medium text-zinc-500 underline hover:text-zinc-900"
          >
            Restaurar padrão
          </button>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          {PRESETS_MARCA.map((preset) => {
            const ativo =
              brand.nomeEmpresa === preset.config.nomeEmpresa &&
              brand.segmento === preset.config.segmento
            return (
              <button
                key={preset.id}
                type="button"
                aria-pressed={ativo}
                onClick={() => handleAplicarPreset(preset.id)}
                className={`flex flex-col justify-between rounded-md border p-3.5 text-left transition-colors ${
                  ativo
                    ? 'border-brand bg-brand-soft'
                    : 'border-[#e3e2dc] bg-[#fafaf8] hover:border-zinc-300 hover:bg-white'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <span
                    aria-hidden="true"
                    className="h-3 w-3 shrink-0 rounded-full"
                    style={{ backgroundColor: preset.config.corPrimaria }}
                  />
                  <span className="text-sm font-semibold text-zinc-900">{preset.rotuloCurto}</span>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-zinc-600">{preset.descricao}</p>
              </button>
            )
          })}
        </div>
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-7">
          {/* Upload de Logo */}
          <section className="space-y-4 rounded-lg border border-[#e3e2dc] bg-white p-6">
            <div className="border-b border-[#efeee9] pb-3">
              <h2 className="font-display text-base font-semibold text-zinc-900">
                Logotipo da organização
              </h2>
              <p className="text-xs text-zinc-500">
                Exibido na navegação lateral, na tela de acesso e na prévia da página de
                agendamento.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-4">
              <div className="flex h-16 min-w-16 items-center justify-center rounded-md border border-[#e3e2dc] bg-[#fafaf8] px-4">
                <BrandMark brand={brand} compacto={brand.modoLogo === 'icone_texto'} />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={inputArquivoRef}
                  type="file"
                  accept="image/png,image/jpeg,image/svg+xml,image/webp"
                  onChange={handleUploadLogo}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => inputArquivoRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-md border border-zinc-300 bg-white px-3 py-2 text-xs font-medium text-zinc-800 hover:bg-zinc-50"
                >
                  <UploadIcon className="h-3.5 w-3.5 text-zinc-500" aria-hidden="true" />
                  Enviar imagem da logo
                </button>
                {brand.logoDataUrl && (
                  <button
                    type="button"
                    onClick={() => processarResultado(atualizarBrand({
                      logoDataUrl: null, removerLogoPublicada: !modoDemo,
                    }))}
                    className="rounded-md px-2.5 py-2 text-xs font-medium text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900"
                  >
                    Remover logo
                  </button>
                )}
              </div>
            </div>

            <div className="space-y-1.5 pt-1">
              <p className="text-xs font-medium text-zinc-700">Formato de exibição no cabeçalho</p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {(
                  [
                    {
                      id: 'icone_texto',
                      titulo: 'Ícone + Nome ao lado',
                      desc: 'Ideal para símbolos quadrados',
                    },
                    {
                      id: 'logo_completa',
                      titulo: 'Logo horizontal completa',
                      desc: 'Ideal para logotipos com tipografia própria',
                    },
                  ] as { id: ModoExibicaoLogo; titulo: string; desc: string }[]
                ).map((modo) => (
                  <button
                    key={modo.id}
                    type="button"
                    aria-pressed={brand.modoLogo === modo.id}
                    onClick={() => processarResultado(atualizarBrand({ modoLogo: modo.id }))}
                    className={`rounded-md border p-2.5 text-left transition-colors ${
                      brand.modoLogo === modo.id
                        ? 'border-brand bg-brand-soft'
                        : 'border-[#e3e2dc] hover:bg-zinc-50'
                    }`}
                  >
                    <p className="text-xs font-semibold text-zinc-900">{modo.titulo}</p>
                    <p className="text-[11px] text-zinc-500">{modo.desc}</p>
                  </button>
                ))}
              </div>
            </div>
          </section>

          {/* Dados institucionais */}
          <section className="space-y-4 rounded-lg border border-[#e3e2dc] bg-white p-6">
            <div className="border-b border-[#efeee9] pb-3">
              <h2 className="font-display text-base font-semibold text-zinc-900">
                Dados da organização e cor institucional
              </h2>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <label className="block text-sm">
                <span className="mb-1.5 block text-xs font-medium text-zinc-700">
                  Nome da empresa / clínica
                </span>
                <input
                  type="text"
                  value={brand.nomeEmpresa}
                  onChange={(e) => processarResultado(atualizarBrand({ nomeEmpresa: e.target.value }))}
                  className="ring-brand w-full rounded-md border border-zinc-300 px-3 py-2 text-sm text-zinc-900"
                />
              </label>

              <label className="block text-sm">
                <span className="mb-1.5 block text-xs font-medium text-zinc-700">
                  Subtítulo operacional
                </span>
                <input
                  type="text"
                  value={brand.subtitulo}
                  onChange={(e) => processarResultado(atualizarBrand({ subtitulo: e.target.value }))}
                  className="ring-brand w-full rounded-md border border-zinc-300 px-3 py-2 text-sm text-zinc-900"
                />
              </label>

              <label className="block text-sm sm:col-span-2">
                <span className="mb-1.5 block text-xs font-medium text-zinc-700">
                  {modoDemo ? 'Identificador na prévia' : 'Identificador do endereço público'}
                </span>
                <input
                  type="text"
                  value={brand.slug}
                  onChange={(e) =>
                    processarResultado(
                      atualizarBrand({
                        slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''),
                      }),
                    )
                  }
                  placeholder="ex.: minha-clinica"
                  className="ring-brand font-mono-num w-full rounded-md border border-zinc-300 px-3 py-2 text-xs text-zinc-900"
                />
              </label>

              <label className="block text-sm sm:col-span-2">
                <span className="mb-1.5 block text-xs font-medium text-zinc-700">
                  Mensagem de boas-vindas no portal de agendamento
                </span>
                <input
                  type="text"
                  value={brand.mensagemPublica}
                  onChange={(e) =>
                    processarResultado(atualizarBrand({ mensagemPublica: e.target.value }))
                  }
                  className="ring-brand w-full rounded-md border border-zinc-300 px-3 py-2 text-sm text-zinc-900"
                />
              </label>
            </div>

            <div className="space-y-2.5 pt-2">
              <span className="block text-xs font-medium text-zinc-700">
                Cor institucional (contraste ajustado automaticamente)
              </span>
              <div className="flex flex-wrap items-center gap-2">
                {PALETA_SUGERIDA.map((cor) => {
                  const ativa = brand.corPrimaria.toLowerCase() === cor.hex.toLowerCase()
                  return (
                    <button
                      key={cor.hex}
                      type="button"
                      aria-pressed={ativa}
                      onClick={() => handleAplicarCorHex(cor.hex)}
                      className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                        ativa
                          ? 'border-zinc-900 bg-zinc-900 text-white'
                          : 'border-[#e3e2dc] bg-white text-zinc-700 hover:bg-zinc-50'
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className="h-3 w-3 rounded-full border border-black/15"
                        style={{ backgroundColor: cor.hex }}
                      />
                      {cor.nome}
                    </button>
                  )
                })}

                <div className="inline-flex items-center gap-2 rounded-md border border-[#e3e2dc] bg-[#fafaf8] px-2.5 py-1">
                  <input
                    type="color"
                    aria-label="Selecionar cor personalizada"
                    value={brand.corPrimaria}
                    onChange={(e) => handleAplicarCorHex(e.target.value)}
                    className="h-5 w-5 cursor-pointer border-0 bg-transparent p-0"
                  />
                  <input
                    type="text"
                    aria-label="Código hexadecimal da cor"
                    value={corDigitada}
                    onChange={(e) => handleAplicarCorHex(e.target.value)}
                    maxLength={7}
                    className="font-mono-num w-20 bg-transparent text-xs uppercase text-zinc-800 focus:outline-none"
                  />
                </div>
              </div>
            </div>
          </section>

          {/* Vocabulario / Segmento */}
          <section className="space-y-4 rounded-lg border border-[#e3e2dc] bg-white p-6">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#efeee9] pb-3">
              <div>
                <h2 className="font-display text-base font-semibold text-zinc-900">
                  Segmento & Vocabulário da interface
                </h2>
                <p className="text-xs text-zinc-500">
                  Adapta menus, colunas e formulários ao contexto de cada operação.
                </p>
              </div>
              {modoDemo && (
                <button
                  type="button"
                  onClick={() => {
                    reiniciarCenarioDemo(brand.segmento)
                    setSalvoAviso(true)
                    window.setTimeout(() => setSalvoAviso(false), 2000)
                  }}
                  className="rounded-md border border-zinc-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-zinc-700 hover:bg-zinc-50"
                >
                  Reiniciar dados de {vocabulario.segmentoLabel}
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 gap-2.5">
              {SEGMENTOS.map((seg) => {
                const ativo = brand.segmento === seg.id
                return (
                  <button
                    key={seg.id}
                    type="button"
                    aria-pressed={ativo}
                    onClick={() => handleTrocarSegmento(seg.id)}
                    className={`flex items-start justify-between rounded-md border p-3.5 text-left transition-colors ${
                      ativo
                        ? 'border-brand bg-brand-soft'
                        : 'border-[#e3e2dc] bg-white hover:bg-zinc-50'
                    }`}
                  >
                    <div>
                      <p className="text-sm font-semibold text-zinc-900">{seg.titulo}</p>
                      <p className="mt-0.5 text-xs text-zinc-600">{seg.resumo}</p>
                    </div>
                    <span
                      aria-hidden="true"
                      className={`mt-1 h-4 w-4 shrink-0 rounded-full border ${
                        ativo ? 'border-brand bg-brand' : 'border-zinc-300'
                      }`}
                    />
                  </button>
                )
              })}
            </div>
          </section>
        </div>

        {/* Preview ao vivo */}
        <div className="lg:col-span-5">
          <div className="sticky top-20 space-y-4">
            <div className="overflow-hidden rounded-lg border border-[#e3e2dc] bg-white">
              <div className="border-b border-[#efeee9] bg-[#fafaf8] px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                Pré-visualização instantânea
              </div>
              <div className="space-y-4 p-5">
                <div className="rounded-md border border-[#e3e2dc] bg-[var(--surface-sidebar)] p-4">
                  <BrandMark brand={brand} />
                </div>

                <div className="rounded-md bg-[#161615] p-4">
                  <BrandMark brand={brand} invertido />
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <span className="bg-brand rounded-md px-3 py-1.5 text-xs font-medium">
                    {vocabulario.novoAgendamento}
                  </span>
                  <span className="border-brand-soft bg-brand-soft text-brand rounded-md border px-3 py-1.5 text-xs font-medium">
                    Horário selecionado · 14:30
                  </span>
                </div>

                <div className="rounded-md border border-[#efeee9] bg-[#fafaf8] p-3.5 text-xs">
                  <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                    Termos ativos na interface
                  </p>
                  <dl className="space-y-1.5">
                    <TermoLinha
                      origem="Agenda"
                      atual={VOCABULARIOS[brand.segmento].agendamentoPlural}
                    />
                    <TermoLinha
                      origem="Pessoas"
                      atual={VOCABULARIOS[brand.segmento].clientePlural}
                    />
                    <TermoLinha
                      origem="Espaços"
                      atual={VOCABULARIOS[brand.segmento].localPlural}
                    />
                    <TermoLinha
                      origem="Serviços"
                      atual={VOCABULARIOS[brand.segmento].tipoPlural}
                    />
                  </dl>
                </div>
              </div>
            </div>

            <div className="rounded-lg border border-[#e3e2dc] bg-[#f0efe9]/80 p-4 text-xs leading-relaxed text-zinc-600">
              {modoDemo
                ? 'A marca de demonstração fica salva neste navegador.'
                : 'O rascunho da marca fica salvo nesta aba. Use “Publicar marca no portal” para aplicar as alterações ao portal público.'}
            </div>
          </div>
        </div>
      </div>
      </fieldset>
    </div>
  )
}

function TermoLinha({ origem, atual }: { origem: string; atual: string }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <dt className="text-zinc-500">{origem}</dt>
      <dd className="font-medium text-zinc-900">{atual}</dd>
    </div>
  )
}
