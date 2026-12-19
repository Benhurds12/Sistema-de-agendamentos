import { createContext, useContext } from 'react'
import type { ResultadoPersistenciaBrand } from './brandRepository'

export type SegmentoNegocio = 'clinica' | 'corporativo' | 'servicos'
export type ModoExibicaoLogo = 'icone_texto' | 'logo_completa'

export interface BrandConfig {
  nomeEmpresa: string
  subtitulo: string
  slug: string
  corPrimaria: string
  logoDataUrl: string | null
  removerLogoPublicada?: boolean
  modoLogo: ModoExibicaoLogo
  segmento: SegmentoNegocio
  mensagemPublica: string
}

export interface VocabularioSegmento {
  segmentoLabel: string
  agendamentoSingular: string
  agendamentoPlural: string
  novoAgendamento: string
  clienteSingular: string
  clientePlural: string
  clientePlaceholderNome: string
  clienteDocumentoLabel: string
  localSingular: string
  localPlural: string
  localPlaceholderNome: string
  localEnderecoLabel: string
  localEnderecoPlaceholder: string
  tipoSingular: string
  tipoPlural: string
  tipoPlaceholderNome: string
  relatorioRealizadoLabel: string
  observacaoInicialLabel: string
}

export const VOCABULARIOS: Record<SegmentoNegocio, VocabularioSegmento> = {
  clinica: {
    segmentoLabel: 'Clínica & Consultório',
    agendamentoSingular: 'Consulta',
    agendamentoPlural: 'Consultas & Atendimentos',
    novoAgendamento: 'Agendar consulta',
    clienteSingular: 'Paciente',
    clientePlural: 'Pacientes',
    clientePlaceholderNome: 'Ex.: Mariana Costa Ferreira',
    clienteDocumentoLabel: 'CPF ou documento',
    localSingular: 'Consultório / Unidade',
    localPlural: 'Consultórios & Unidades',
    localPlaceholderNome: 'Ex.: Consultório 02 — Clínica Geral',
    localEnderecoLabel: 'Unidade / Sala / Endereço',
    localEnderecoPlaceholder: 'Ex.: Av. Paulista, 1400 — Conjunto 42',
    tipoSingular: 'Procedimento / Consulta',
    tipoPlural: 'Procedimentos & Consultas',
    tipoPlaceholderNome: 'Ex.: Primeira Consulta, Retorno, Exame Clínico',
    relatorioRealizadoLabel: 'Resumo clínico / Evolução do atendimento',
    observacaoInicialLabel: 'Queixa principal / Observações de recepção',
  },
  corporativo: {
    segmentoLabel: 'Reuniões & Corporativo',
    agendamentoSingular: 'Reunião',
    agendamentoPlural: 'Agenda de Reuniões',
    novoAgendamento: 'Marcar reunião',
    clienteSingular: 'Participante / Contato',
    clientePlural: 'Participantes & Contatos',
    clientePlaceholderNome: 'Ex.: Henrique Alves (Grupo Atlas)',
    clienteDocumentoLabel: 'CPF ou CNPJ da empresa',
    localSingular: 'Sala / Canal',
    localPlural: 'Salas & Canais',
    localPlaceholderNome: 'Ex.: Sala Boardroom 4º Andar ou Sala Virtual',
    localEnderecoLabel: 'Localização física ou Link da sala',
    localEnderecoPlaceholder: 'Ex.: 4º Andar — Ala Norte ou meet.empresa.com/sala-1',
    tipoSingular: 'Pauta / Formato',
    tipoPlural: 'Formatos de Reunião',
    tipoPlaceholderNome: 'Ex.: Diagnóstico Comercial, Kickoff de Projeto, Alinhamento 1:1',
    relatorioRealizadoLabel: 'Ata / Próximos passos acordados',
    observacaoInicialLabel: 'Contexto da pauta / Links de apoio',
  },
  servicos: {
    segmentoLabel: 'Serviços & Atendimento',
    agendamentoSingular: 'Atendimento',
    agendamentoPlural: 'Agendamentos',
    novoAgendamento: 'Novo agendamento',
    clienteSingular: 'Cliente',
    clientePlural: 'Clientes',
    clientePlaceholderNome: 'Ex.: Carlos Eduardo Ribeiro',
    clienteDocumentoLabel: 'Documento (CPF ou CNPJ)',
    localSingular: 'Local de Atendimento',
    localPlural: 'Locais de Atendimento',
    localPlaceholderNome: 'Ex.: Unidade Centro — Guichê 01',
    localEnderecoLabel: 'Endereço completo',
    localEnderecoPlaceholder: 'Ex.: Rua XV de Novembro, 320 — Centro',
    tipoSingular: 'Tipo de Serviço',
    tipoPlural: 'Catálogo de Serviços',
    tipoPlaceholderNome: 'Ex.: Consultoria Técnica, Vistoria, Atendimento Presencial',
    relatorioRealizadoLabel: 'Relatório do atendimento realizado',
    observacaoInicialLabel: 'Observações complementares',
  },
}

function svgToDataUrl(svg: string): string {
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`
}

export interface PresetMarca {
  id: string
  rotuloCurto: string
  descricao: string
  config: BrandConfig
}

export const PRESETS_MARCA: PresetMarca[] = [
  {
    id: 'clinica-aurora',
    rotuloCurto: 'Clínica Aurora',
    descricao: 'Consultórios médicos, odontologia, psicologia e estética',
    config: {
      nomeEmpresa: 'Aurora Saúde Integrada',
      subtitulo: 'Gestão de Consultórios e Especialidades',
      slug: 'aurora-saude',
      corPrimaria: '#0F5E4C',
      modoLogo: 'icone_texto',
      segmento: 'clinica',
      mensagemPublica: 'Escolha a unidade, a especialidade e o melhor horário para sua consulta.',
      logoDataUrl: svgToDataUrl(
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40" fill="none">
          <rect width="40" height="40" rx="9" fill="#0F5E4C"/>
          <path d="M20 10v20M10 20h20" stroke="#FFFFFF" stroke-width="3.2" stroke-linecap="round"/>
          <circle cx="20" cy="20" r="4.5" fill="#0F5E4C" stroke="#A7F3D0" stroke-width="2"/>
        </svg>`,
      ),
    },
  },
  {
    id: 'vertice-corporativo',
    rotuloCurto: 'Vértice Consultoria',
    descricao: 'Reuniões executivas, escritórios, advocacia e reserva de salas',
    config: {
      nomeEmpresa: 'Vértice Advisory',
      subtitulo: 'Agenda Executiva & Salas de Reunião',
      slug: 'vertice-advisory',
      corPrimaria: '#1E3A5F',
      modoLogo: 'icone_texto',
      segmento: 'corporativo',
      mensagemPublica: 'Reserve um horário com nossos sócios ou aloque uma sala de reunião.',
      logoDataUrl: svgToDataUrl(
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40" fill="none">
          <rect width="40" height="40" rx="9" fill="#1E3A5F"/>
          <path d="M12 13l8 15 8-15" stroke="#FFFFFF" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
          <path d="M16.5 13h7" stroke="#93C5FD" stroke-width="2.5" stroke-linecap="round"/>
        </svg>`,
      ),
    },
  },
  {
    id: 'estudio-servicos',
    rotuloCurto: 'Norte Serviços',
    descricao: 'Operações técnicas, atendimento presencial e prestação de serviços',
    config: {
      nomeEmpresa: 'Norte Operações',
      subtitulo: 'Central de Agendamento e Unidades',
      slug: 'norte-operacoes',
      corPrimaria: '#27272A',
      modoLogo: 'icone_texto',
      segmento: 'servicos',
      mensagemPublica: 'Selecione a unidade mais próxima e confirme seu horário de atendimento.',
      logoDataUrl: null,
    },
  },
]

export const PALETA_SUGERIDA = [
  { nome: 'Verde Clínica', hex: '#0F5E4C' },
  { nome: 'Azul Marinho', hex: '#1E3A5F' },
  { nome: 'Grafite Executivo', hex: '#27272A' },
  { nome: 'Terracota', hex: '#9A3412' },
  { nome: 'Bordô Institucional', hex: '#7F1D1D' },
  { nome: 'Azul Petróleo', hex: '#155E75' },
]

interface Rgb {
  r: number
  g: number
  b: number
}

const HEX_SEGURO = /^#[0-9a-fA-F]{6}$/
const BRANCO: Rgb = { r: 255, g: 255, b: 255 }
const PRETO_TINTA: Rgb = { r: 24, g: 24, b: 27 } // #18181b

function hexParaRgb(hex: string): Rgb {
  const limpo = hex.replace('#', '')
  return {
    r: parseInt(limpo.slice(0, 2), 16),
    g: parseInt(limpo.slice(2, 4), 16),
    b: parseInt(limpo.slice(4, 6), 16),
  }
}

function rgbParaCss(c: Rgb): string {
  return `rgb(${c.r}, ${c.g}, ${c.b})`
}

function misturarRgb(a: Rgb, b: Rgb, pesoB: number): Rgb {
  return {
    r: Math.round(a.r * (1 - pesoB) + b.r * pesoB),
    g: Math.round(a.g * (1 - pesoB) + b.g * pesoB),
    b: Math.round(a.b * (1 - pesoB) + b.b * pesoB),
  }
}

/** Luminancia relativa WCAG 2.1 */
function luminanciaRelativa(c: Rgb): number {
  const canal = (v: number) => {
    const s = v / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * canal(c.r) + 0.7152 * canal(c.g) + 0.0722 * canal(c.b)
}

function razaoContraste(a: Rgb, b: Rgb): number {
  const la = luminanciaRelativa(a)
  const lb = luminanciaRelativa(b)
  const maior = Math.max(la, lb)
  const menor = Math.min(la, lb)
  return (maior + 0.05) / (menor + 0.05)
}

function melhorTextoSobre(fundo: Rgb): { css: string; rgb: Rgb; contraste: number } {
  const cBranco = razaoContraste(fundo, BRANCO)
  const cTinta = razaoContraste(fundo, PRETO_TINTA)
  if (cBranco >= cTinta) {
    return { css: '#ffffff', rgb: BRANCO, contraste: cBranco }
  }
  return { css: '#18181b', rgb: PRETO_TINTA, contraste: cTinta }
}

/**
 * Garante contraste minimo WCAG >= 4.5:1 para um fundo de acao (botao/badge).
 * Se a cor escolhida cair na zona intermediaria (ex.: #7C7C7C) onde nem branco
 * nem tinta atingem 4.5:1, ajusta o fundo progressivamente ate cumprir AA.
 */
function garantirFundoAcaoAcessivel(
  cor: Rgb,
  minimo = 4.5,
): { fundo: Rgb; fgCss: string; fgRgb: Rgb } {
  const inicial = melhorTextoSobre(cor)
  if (inicial.contraste >= minimo) {
    return { fundo: cor, fgCss: inicial.css, fgRgb: inicial.rgb }
  }

  // Escurece gradualmente com texto branco ate atingir >= 4.5:1
  for (let passo = 1; passo <= 40; passo++) {
    const candidato = misturarRgb(cor, PRETO_TINTA, passo * 0.025)
    if (razaoContraste(candidato, BRANCO) >= minimo) {
      return { fundo: candidato, fgCss: '#ffffff', fgRgb: BRANCO }
    }
  }
  return { fundo: PRETO_TINTA, fgCss: '#ffffff', fgRgb: BRANCO }
}

/** Escurece progressivamente ate atingir contraste minimo sobre TODOS os fundos informados */
function garantirContrasteSobreFundos(cor: Rgb, fundos: Rgb[], minimo = 4.5): Rgb {
  const cumpre = (c: Rgb) => fundos.every((f) => razaoContraste(c, f) >= minimo)
  if (cumpre(cor)) return cor
  for (let passo = 1; passo <= 40; passo++) {
    const candidato = misturarRgb(cor, PRETO_TINTA, passo * 0.025)
    if (cumpre(candidato)) return candidato
  }
  return PRETO_TINTA
}

export interface TokensMarcaCss {
  brand: string
  brandFg: string
  brandHover: string
  brandHoverFg: string
  brandText: string
  brandFocus: string
  brandSoft: string
  brandBorder: string
  _rgb: {
    brand: Rgb
    brandFg: Rgb
    brandHover: Rgb
    brandHoverFg: Rgb
    brandText: Rgb
    brandFocus: Rgb
    brandSoft: Rgb
  }
}

export function calcularTokensMarca(corHexBruta: string): TokensMarcaCss {
  const corHex = HEX_SEGURO.test(corHexBruta.trim()) ? corHexBruta.trim() : '#0F5E4C'
  const rgbBase = hexParaRgb(corHex)

  const acao = garantirFundoAcaoAcessivel(rgbBase, 4.5)

  const hoverBruto =
    luminanciaRelativa(acao.fundo) < 0.05
      ? misturarRgb(acao.fundo, BRANCO, 0.14)
      : misturarRgb(acao.fundo, { r: 0, g: 0, b: 0 }, 0.16)
  const hover = garantirFundoAcaoAcessivel(hoverBruto, 4.5)

  const focoAcessivel = garantirContrasteSobreFundos(rgbBase, [BRANCO], 3.0)
  const softRgb = misturarRgb(focoAcessivel, BRANCO, 0.92)
  // Texto da marca precisa cumprir >= 4.5:1 tanto sobre branco quanto sobre `--brand-soft`
  const textoAcessivel = garantirContrasteSobreFundos(rgbBase, [BRANCO, softRgb], 4.5)
  const borderRgb = misturarRgb(focoAcessivel, BRANCO, 0.7)

  return {
    brand: rgbParaCss(acao.fundo),
    brandFg: acao.fgCss,
    brandHover: rgbParaCss(hover.fundo),
    brandHoverFg: hover.fgCss,
    brandText: rgbParaCss(textoAcessivel),
    brandFocus: rgbParaCss(focoAcessivel),
    brandSoft: rgbParaCss(softRgb),
    brandBorder: rgbParaCss(borderRgb),
    _rgb: {
      brand: acao.fundo,
      brandFg: acao.fgRgb,
      brandHover: hover.fundo,
      brandHoverFg: hover.fgRgb,
      brandText: textoAcessivel,
      brandFocus: focoAcessivel,
      brandSoft: softRgb,
    },
  }
}

export function calcularContrasteRgb(a: Rgb, b: Rgb): number {
  return razaoContraste(a, b)
}

export function aplicarVariaveisCss(corHexBruta: string, root = document.documentElement): void {
  const tokens = calcularTokensMarca(corHexBruta)
  root.style.setProperty('--brand', tokens.brand)
  root.style.setProperty('--brand-fg', tokens.brandFg)
  root.style.setProperty('--brand-hover', tokens.brandHover)
  root.style.setProperty('--brand-hover-fg', tokens.brandHoverFg)
  root.style.setProperty('--brand-text', tokens.brandText)
  root.style.setProperty('--brand-focus', tokens.brandFocus)
  root.style.setProperty('--brand-soft', tokens.brandSoft)
  root.style.setProperty('--brand-border', tokens.brandBorder)
}

export interface BrandContextValue {
  brand: BrandConfig
  vocabulario: VocabularioSegmento
  atualizarBrand: (parcial: Partial<BrandConfig>) => ResultadoPersistenciaBrand
  aplicarPreset: (presetId: string) => ResultadoPersistenciaBrand
  restaurarPadrao: () => ResultadoPersistenciaBrand
  rascunhoPublicacao: { config: BrandConfig; versao: string } | null
  descartarRascunhoPublicacao: () => void
}

export const BrandContext = createContext<BrandContextValue | null>(null)

export function useBrand(): BrandContextValue {
  const ctx = useContext(BrandContext)
  if (!ctx) {
    throw new Error('useBrand deve ser utilizado dentro de BrandProvider')
  }
  return ctx
}
