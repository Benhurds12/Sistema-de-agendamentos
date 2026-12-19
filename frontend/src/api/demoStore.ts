import type { AxiosAdapter, AxiosResponse, InternalAxiosRequestConfig } from 'axios'
import type { SegmentoNegocio } from '../context/BrandContext'
import {
  adicionarDiasChave,
  chaveDiaAgenda,
  dataAgendaParaDate,
  diaSemanaDeChave,
  formatarDataHoraAgenda,
  parseDateTimeLocalAgenda,
  partesAgenda,
} from '../utils/agendaTime'
import type { Atendimento, StatusAtendimento } from './atendimentos'
import type { Cliente } from './clientes'
import type { HorarioDisponivel } from './horarios'
import type { Local } from './locais'
import {
  avancarVersaoSessao,
  definirSessao,
  obterSessaoAtual,
  type SessaoAtual,
} from './session'
import type { TipoAtendimento } from './tiposAtendimento'

interface DemoDatabase {
  segmentoBase: SegmentoNegocio
  nextIds: {
    cliente: number
    local: number
    tipo: number
    horario: number
    atendimento: number
  }
  clientes: Cliente[]
  locais: Local[]
  tipos: TipoAtendimento[]
  horarios: HorarioDisponivel[]
  atendimentos: Atendimento[]
}

const LABELS_STATUS: Record<StatusAtendimento, string> = {
  PENDENTE: 'Pendente',
  REALIZADO: 'Realizado',
  CANCELADO: 'Cancelado',
  NAO_COMPARECEU: 'Nao compareceu',
}

// Estado puramente em memoria, isolado por cenario: trocar de segmento
// preserva o que foi editado em cada cenario durante a apresentacao.
let segmentoAtivoDemo: SegmentoNegocio = 'clinica'
const bancosPorSegmento = new Map<SegmentoNegocio, DemoDatabase>()

export function obterSegmentoDemoAtivo(): SegmentoNegocio {
  return segmentoAtivoDemo
}

export function definirSegmentoDemoAtivo(segmento: SegmentoNegocio): void {
  const mudou = segmentoAtivoDemo !== segmento
  segmentoAtivoDemo = segmento
  if (!bancosPorSegmento.has(segmento)) {
    bancosPorSegmento.set(segmento, criarSeedPorSegmento(segmento))
  }
  // Ao trocar de cenario durante uma sessao de demonstracao, avanca a versao
  // da sessao para desmontar formularios/drawers abertos e invalidar mutacoes
  // que ainda carregavam IDs do cenario anterior.
  if (mudou && obterSessaoAtual().modo === 'demo') {
    avancarVersaoSessao()
  }
}

export function ativarModoDemo(segmento: SegmentoNegocio = 'clinica'): void {
  segmentoAtivoDemo = segmento
  if (!bancosPorSegmento.has(segmento)) {
    bancosPorSegmento.set(segmento, criarSeedPorSegmento(segmento))
  }
  definirSessao('demo')
}

export function reiniciarCenarioDemo(segmento: SegmentoNegocio = segmentoAtivoDemo): void {
  bancosPorSegmento.set(segmento, criarSeedPorSegmento(segmento))
  if (obterSessaoAtual().modo === 'demo') {
    avancarVersaoSessao()
  }
}

function obterDbAtual(): DemoDatabase {
  let db = bancosPorSegmento.get(segmentoAtivoDemo)
  if (!db) {
    db = criarSeedPorSegmento(segmentoAtivoDemo)
    bancosPorSegmento.set(segmentoAtivoDemo, db)
  }
  return db
}

// --- Validacao de CPF/CNPJ espelhando `backend/apps/clientes/validators.py` ---

function somenteDigitos(valor: string): string {
  return (valor || '').replace(/\D/g, '')
}

function digitoVerificador(numeros: number[], pesos: number[]): number {
  const soma = numeros.reduce((acc, n, i) => acc + n * pesos[i], 0)
  const resto = soma % 11
  return resto < 2 ? 0 : 11 - resto
}

function cpfValido(cpf: string): boolean {
  if (cpf.length !== 11 || /^(\d)\1{10}$/.test(cpf)) return false
  const nums = cpf.split('').map(Number)
  const d1 = digitoVerificador(nums.slice(0, 9), [10, 9, 8, 7, 6, 5, 4, 3, 2])
  const d2 = digitoVerificador(nums.slice(0, 10), [11, 10, 9, 8, 7, 6, 5, 4, 3, 2])
  return nums[9] === d1 && nums[10] === d2
}

function cnpjValido(cnpj: string): boolean {
  if (cnpj.length !== 14 || /^(\d)\1{13}$/.test(cnpj)) return false
  const nums = cnpj.split('').map(Number)
  const d1 = digitoVerificador(nums.slice(0, 12), [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2])
  const d2 = digitoVerificador(nums.slice(0, 13), [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2])
  return nums[12] === d1 && nums[13] === d2
}

function validarDocumento(valor: string): string | null {
  const digitos = somenteDigitos(valor)
  if (digitos.length === 11) {
    return cpfValido(digitos) ? null : 'CPF inválido.'
  }
  if (digitos.length === 14) {
    return cnpjValido(digitos) ? null : 'CNPJ inválido.'
  }
  return 'Documento deve ser um CPF (11 dígitos) ou CNPJ (14 dígitos).'
}

function isoDiaOffsetAgenda(diasOffset: number, hora: number, minuto: number): string {
  const hoje = chaveDiaAgenda(new Date())
  const chaveAlvo = adicionarDiasChave(hoje, diasOffset)
  const [ano, mes, dia] = chaveAlvo.split('-').map(Number)
  return dataAgendaParaDate(ano, mes, dia, hora, minuto).toISOString()
}

function calcularTransicoes(status: StatusAtendimento, inicioIso: string): StatusAtendimento[] {
  if (status === 'PENDENTE') {
    return ['CANCELADO', 'NAO_COMPARECEU', 'REALIZADO']
  }
  if (status === 'CANCELADO' && new Date(inicioIso).getTime() > Date.now()) {
    return ['PENDENTE']
  }
  return []
}

function criarSeedPorSegmento(segmento: SegmentoNegocio): DemoDatabase {
  const agora = new Date().toISOString()

  const dadosPorSegmento = {
    clinica: {
      clientes: [
        { id: 1, nome: 'Mariana Costa Ferreira', documento: '52998224725', telefone: '(11) 99812-4410', email: 'mariana.ferreira@email.com', ativo: true, criado_em: agora, atualizado_em: agora },
        { id: 2, nome: 'Roberto Almeida Prado', documento: '11144477735', telefone: '(11) 98741-2209', email: 'roberto.prado@email.com', ativo: true, criado_em: agora, atualizado_em: agora },
        { id: 3, nome: 'Camila Nogueira Santos', documento: '39053344705', telefone: '(11) 99203-7781', email: 'camila.nogueira@email.com', ativo: true, criado_em: agora, atualizado_em: agora },
        { id: 4, nome: 'Fernando Henrique Dias', documento: '71428793860', telefone: '(11) 97120-5503', email: 'fernando.dias@email.com', ativo: true, criado_em: agora, atualizado_em: agora },
      ],
      locais: [
        { id: 1, nome: 'Consultório 01 — Clínica Médica', descricao: 'Atendimento clínico geral e check-up preventivo', endereco: 'Av. Paulista, 1400 — Conj. 41', ativo: true, criado_em: agora, atualizado_em: agora },
        { id: 2, nome: 'Consultório 02 — Dermatologia', descricao: 'Sala equipada para procedimentos ambulatoriais', endereco: 'Av. Paulista, 1400 — Conj. 42', ativo: true, criado_em: agora, atualizado_em: agora },
        { id: 3, nome: 'Teleconsulta (Atendimento Online)', descricao: 'Sala virtual segura com envio automático de link', endereco: 'Telemedicina — Link enviado por WhatsApp', ativo: true, criado_em: agora, atualizado_em: agora },
      ],
      tipos: [
        { id: 1, nome: 'Primeira Consulta Clínica', descricao: 'Anamnese completa e plano terapêutico inicial', duracao_minutos: 45, ativo: true, criado_em: agora, atualizado_em: agora },
        { id: 2, nome: 'Consulta de Retorno', descricao: 'Reavaliação de exames e acompanhamento', duracao_minutos: 30, ativo: true, criado_em: agora, atualizado_em: agora },
        { id: 3, nome: 'Avaliação Dermatológica', descricao: 'Exame dermatoscópico e protocolo', duracao_minutos: 30, ativo: true, criado_em: agora, atualizado_em: agora },
      ],
      relatorioExemplo: 'Paciente apresentou exames laboratoriais dentro da normalidade. Orientado retorno preventivo em 6 meses.',
      motivoCancelamento: 'Paciente solicitou remarcação por viagem a trabalho.',
    },
    corporativo: {
      clientes: [
        { id: 1, nome: 'Henrique Alves — Grupo Atlas', documento: '11222333000181', telefone: '(11) 99410-8820', email: 'henrique@grupoatlas.com.br', ativo: true, criado_em: agora, atualizado_em: agora },
        { id: 2, nome: 'Beatriz Monteiro — Horizonte Tech', documento: '52998224725', telefone: '(11) 98115-3092', email: 'beatriz@horizontetech.io', ativo: true, criado_em: agora, atualizado_em: agora },
        { id: 3, nome: 'Lucas Cavalcanti — Soma Capital', documento: '39053344705', telefone: '(21) 99740-1180', email: 'lucas@somacapital.com.br', ativo: true, criado_em: agora, atualizado_em: agora },
        { id: 4, nome: 'Patrícia Gomes — Diretoria Jurídica', documento: '11144477735', telefone: '(11) 97655-4300', email: 'patricia.gomes@empresa.com.br', ativo: true, criado_em: agora, atualizado_em: agora },
      ],
      locais: [
        { id: 1, nome: 'Sala Boardroom — 4º Andar', descricao: 'Capacidade 10 pessoas, TV 75" e videoconferência', endereco: 'Sede Faria Lima — 4º Andar, Ala Norte', ativo: true, criado_em: agora, atualizado_em: agora },
        { id: 2, nome: 'Sala Focus 02 — Reuniões 1:1', descricao: 'Espaço reservado para até 4 participantes', endereco: 'Sede Faria Lima — 3º Andar', ativo: true, criado_em: agora, atualizado_em: agora },
        { id: 3, nome: 'Google Meet — Sala Executiva', descricao: 'Reunião remota com convite de calendário', endereco: 'meet.google.com/vrt-exec-01', ativo: true, criado_em: agora, atualizado_em: agora },
      ],
      tipos: [
        { id: 1, nome: 'Diagnóstico Estratégico', descricao: 'Reunião inicial de levantamento de escopo e metas', duracao_minutos: 60, ativo: true, criado_em: agora, atualizado_em: agora },
        { id: 2, nome: 'Kickoff de Projeto', descricao: 'Alinhamento de cronograma, entregáveis e responsáveis', duracao_minutos: 60, ativo: true, criado_em: agora, atualizado_em: agora },
        { id: 3, nome: 'Checkpoint Semanal / 1:1', descricao: 'Revisão objetiva de indicadores e bloqueios', duracao_minutos: 30, ativo: true, criado_em: agora, atualizado_em: agora },
      ],
      relatorioExemplo: 'Escopo da Fase 1 aprovado. Cronograma enviado por e-mail aos stakeholders.',
      motivoCancelamento: 'Conflito de agenda da diretoria; será reagendado para a próxima semana.',
    },
    servicos: {
      clientes: [
        { id: 1, nome: 'Carlos Eduardo Ribeiro', documento: '52998224725', telefone: '(11) 99123-4500', email: 'carlos.ribeiro@email.com', ativo: true, criado_em: agora, atualizado_em: agora },
        { id: 2, nome: 'Juliana Martins Lopes', documento: '11144477735', telefone: '(11) 98442-1900', email: 'juliana.lopes@email.com', ativo: true, criado_em: agora, atualizado_em: agora },
        { id: 3, nome: 'Construtora Vale Verde Ltda', documento: '11222333000181', telefone: '(11) 3044-8900', email: 'contato@valeverde.com.br', ativo: true, criado_em: agora, atualizado_em: agora },
      ],
      locais: [
        { id: 1, nome: 'Unidade Centro — Atendimento Presencial', descricao: 'Guichês 01 a 04 com estacionamento conveniado', endereco: 'Rua XV de Novembro, 320 — Centro', ativo: true, criado_em: agora, atualizado_em: agora },
        { id: 2, nome: 'Unidade Zona Sul', descricao: 'Atendimento técnico e retirada de documentação', endereco: 'Av. Ibirapuera, 2100 — Moema', ativo: true, criado_em: agora, atualizado_em: agora },
      ],
      tipos: [
        { id: 1, nome: 'Atendimento Técnico Especializado', descricao: 'Análise técnica presencial com especialista', duracao_minutos: 30, ativo: true, criado_em: agora, atualizado_em: agora },
        { id: 2, nome: 'Vistoria e Homologação', descricao: 'Conferência completa de requisitos e laudo', duracao_minutos: 60, ativo: true, criado_em: agora, atualizado_em: agora },
      ],
      relatorioExemplo: 'Documentação conferida e protocolo de atendimento emitido com sucesso.',
      motivoCancelamento: 'Solicitante pediu cancelamento para reunir documentos pendentes.',
    },
  }[segmento]

  const horarios: HorarioDisponivel[] = []
  let hid = 1
  const offsets = [-1, 0, 1, 2, 3]
  const horas = [9, 10, 11, 14, 15, 16]

  for (const local of dadosPorSegmento.locais.slice(0, 2)) {
    for (const off of offsets) {
      for (const h of horas) {
        horarios.push({
          id: hid++,
          local: local.id,
          local_nome: local.nome,
          inicio: isoDiaOffsetAgenda(off, h, 0),
          fim: isoDiaOffsetAgenda(off, h, 30),
          disponivel: true,
        })
      }
    }
  }

  const reservar = (
    idAt: number,
    horarioIdx: number,
    clienteIdx: number,
    tipoIdx: number,
    status: StatusAtendimento,
    motivo = '',
    descricao = '',
  ): Atendimento => {
    const slot = horarios[horarioIdx]
    slot.disponivel = false
    const cli = dadosPorSegmento.clientes[clienteIdx % dadosPorSegmento.clientes.length]
    const tip = dadosPorSegmento.tipos[tipoIdx % dadosPorSegmento.tipos.length]
    const loc = dadosPorSegmento.locais.find((l) => l.id === slot.local)!

    return {
      id: idAt,
      cliente: cli.id,
      cliente_nome: cli.nome,
      local: loc.id,
      local_nome: loc.nome,
      tipo: tip.id,
      tipo_nome: tip.nome,
      horario: slot.id,
      data_hora: slot.inicio,
      motivo,
      descricao,
      status,
      status_display: LABELS_STATUS[status],
      transicoes_permitidas: calcularTransicoes(status, slot.inicio),
      criado_em: agora,
    }
  }

  const atendimentos: Atendimento[] = [
    reservar(1, 0, 0, 0, 'REALIZADO', '', dadosPorSegmento.relatorioExemplo),
    reservar(2, 2, 1, 1, 'NAO_COMPARECEU'),
    reservar(3, 10, 2, 0, 'PENDENTE'),
    reservar(4, 13, 0, 1, 'PENDENTE'),
    reservar(5, 16, 3, 2, 'CANCELADO', dadosPorSegmento.motivoCancelamento),
    reservar(6, 38, 1, 0, 'PENDENTE'),
  ]

  return {
    segmentoBase: segmento,
    nextIds: {
      cliente: dadosPorSegmento.clientes.length + 1,
      local: dadosPorSegmento.locais.length + 1,
      tipo: dadosPorSegmento.tipos.length + 1,
      horario: hid,
      atendimento: atendimentos.length + 1,
    },
    clientes: dadosPorSegmento.clientes,
    locais: dadosPorSegmento.locais,
    tipos: dadosPorSegmento.tipos,
    horarios,
    atendimentos,
  }
}

function respostaOk<T>(
  config: InternalAxiosRequestConfig,
  data: T,
  status = 200,
): AxiosResponse<T> {
  return {
    data,
    status,
    statusText: status === 201 ? 'Created' : 'OK',
    headers: {},
    config,
  }
}

function erroHttp(
  config: InternalAxiosRequestConfig,
  status: number,
  data: Record<string, unknown>,
): Promise<never> {
  const err = Object.assign(new Error(`HTTP ${status}`), {
    isAxiosError: true,
    config,
    response: {
      data,
      status,
      statusText: status === 400 ? 'Bad Request' : status === 404 ? 'Not Found' : 'Method Not Allowed',
      headers: {},
      config,
    },
  })
  return Promise.reject(err)
}

function parseDataEntrada(valor: unknown): Date | null {
  if (typeof valor !== 'string' || !valor.trim()) return null
  const localParse = parseDateTimeLocalAgenda(valor)
  if (localParse) return localParse
  const d = new Date(valor)
  return Number.isNaN(d.getTime()) ? null : d
}

interface ConfigComSessaoDemo extends InternalAxiosRequestConfig {
  _sessao?: SessaoAtual
}

export const demoAxiosAdapter: AxiosAdapter = async (rawConfig) => {
  const config = rawConfig as ConfigComSessaoDemo
  if (config._sessao) {
    const atual = obterSessaoAtual()
    if (atual.modo !== 'demo' || atual.versao !== config._sessao.versao) {
      return erroHttp(config, 409, {
        detail: 'Cenário ou sessão alterado antes da conclusão desta operação.',
      })
    }
  }

  const db = obterDbAtual()
  const metodo = (config.method ?? 'get').toLowerCase()
  const urlCrua = config.url ?? '/'
  const [caminhoSemQuery, queryInline] = urlCrua.split('?')
  const path = caminhoSemQuery.replace(/^https?:\/\/[^/]+\/api/, '')
  const params = new URLSearchParams(queryInline ?? '')

  if (config.params && typeof config.params === 'object') {
    for (const [k, v] of Object.entries(config.params as Record<string, unknown>)) {
      if (v !== undefined && v !== null && v !== '') {
        params.set(k, String(v))
      }
    }
  }

  let body: Record<string, unknown> = {}
  if (typeof config.data === 'string' && config.data) {
    try {
      body = JSON.parse(config.data) as Record<string, unknown>
    } catch {
      return erroHttp(config, 400, { detail: 'JSON inválido.' })
    }
  } else if (config.data && typeof config.data === 'object') {
    body = config.data as Record<string, unknown>
  }

  const agoraIso = new Date().toISOString()

  // --- CLIENTES ---
  if (path === '/clientes/') {
    if (metodo === 'get') {
      return respostaOk(config, [...db.clientes].sort((a, b) => a.nome.localeCompare(b.nome)))
    }
    if (metodo === 'post') {
      const nome = String(body.nome ?? '').trim()
      const digitos = somenteDigitos(String(body.documento ?? ''))
      const telefone = String(body.telefone ?? '').trim()
      const email = String(body.email ?? '').trim()
      const erros: Record<string, string[]> = {}

      if (nome.length < 3) erros.nome = ['Nome deve ter ao menos 3 caracteres.']
      const erroDoc = validarDocumento(digitos)
      if (erroDoc) {
        erros.documento = [erroDoc]
      } else if (db.clientes.some((c) => c.documento === digitos)) {
        erros.documento = ['Já existe um cliente com este documento.']
      }
      if (!telefone) erros.telefone = ['Este campo é obrigatório.']
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) erros.email = ['Informe um endereço de e-mail válido.']

      if (Object.keys(erros).length > 0) return erroHttp(config, 400, erros)

      const novo: Cliente = {
        id: db.nextIds.cliente++,
        nome,
        documento: digitos,
        telefone,
        email,
        ativo: true,
        criado_em: agoraIso,
        atualizado_em: agoraIso,
      }
      db.clientes.push(novo)
      return respostaOk(config, novo, 201)
    }
    return erroHttp(config, 405, { detail: 'Método não permitido.' })
  }

  const matchCliente = path.match(/^\/clientes\/(\d+)\/$/)
  if (matchCliente) {
    const id = Number(matchCliente[1])
    const idx = db.clientes.findIndex((c) => c.id === id)
    if (idx < 0) return erroHttp(config, 404, { detail: 'Não encontrado.' })
    if (metodo === 'get') return respostaOk(config, db.clientes[idx])
    if (metodo === 'put' || metodo === 'patch') {
      const atual = db.clientes[idx]
      const erros: Record<string, string[]> = {}
      const novoNome = body.nome !== undefined ? String(body.nome).trim() : atual.nome
      const novoDoc =
        body.documento !== undefined ? somenteDigitos(String(body.documento)) : atual.documento
      const novoEmail = body.email !== undefined ? String(body.email).trim() : atual.email

      if (novoNome.length < 3) erros.nome = ['Nome deve ter ao menos 3 caracteres.']
      if (body.documento !== undefined) {
        const erroDoc = validarDocumento(novoDoc)
        if (erroDoc) erros.documento = [erroDoc]
        else if (db.clientes.some((c) => c.id !== id && c.documento === novoDoc)) {
          erros.documento = ['Já existe um cliente com este documento.']
        }
      }
      if (body.email !== undefined && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(novoEmail)) {
        erros.email = ['Informe um endereço de e-mail válido.']
      }
      if (Object.keys(erros).length > 0) return erroHttp(config, 400, erros)

      db.clientes[idx] = {
        ...atual,
        nome: novoNome,
        documento: novoDoc,
        telefone: body.telefone !== undefined ? String(body.telefone).trim() : atual.telefone,
        email: novoEmail,
        ativo: body.ativo !== undefined ? Boolean(body.ativo) : atual.ativo,
        atualizado_em: agoraIso,
      }
      return respostaOk(config, db.clientes[idx])
    }
    return erroHttp(config, 405, { detail: 'Método não permitido.' })
  }

  // --- LOCAIS ---
  if (path === '/locais/') {
    if (metodo === 'get') {
      return respostaOk(config, [...db.locais].sort((a, b) => a.nome.localeCompare(b.nome)))
    }
    if (metodo === 'post') {
      const nome = String(body.nome ?? '').trim()
      const endereco = String(body.endereco ?? '').trim()
      const erros: Record<string, string[]> = {}
      if (!nome) erros.nome = ['Este campo é obrigatório.']
      if (!endereco) erros.endereco = ['Este campo é obrigatório.']
      if (Object.keys(erros).length > 0) return erroHttp(config, 400, erros)

      const novo: Local = {
        id: db.nextIds.local++,
        nome,
        descricao: String(body.descricao ?? '').trim(),
        endereco,
        ativo: true,
        criado_em: agoraIso,
        atualizado_em: agoraIso,
      }
      db.locais.push(novo)
      return respostaOk(config, novo, 201)
    }
    return erroHttp(config, 405, { detail: 'Método não permitido.' })
  }

  const matchLocal = path.match(/^\/locais\/(\d+)\/$/)
  if (matchLocal) {
    const id = Number(matchLocal[1])
    const idx = db.locais.findIndex((l) => l.id === id)
    if (idx < 0) return erroHttp(config, 404, { detail: 'Não encontrado.' })
    if (metodo === 'get') return respostaOk(config, db.locais[idx])
    if (metodo === 'put' || metodo === 'patch') {
      const atual = db.locais[idx]
      db.locais[idx] = {
        ...atual,
        nome: body.nome !== undefined ? String(body.nome).trim() : atual.nome,
        descricao: body.descricao !== undefined ? String(body.descricao).trim() : atual.descricao,
        endereco: body.endereco !== undefined ? String(body.endereco).trim() : atual.endereco,
        ativo: body.ativo !== undefined ? Boolean(body.ativo) : atual.ativo,
        atualizado_em: agoraIso,
      }
      return respostaOk(config, db.locais[idx])
    }
    return erroHttp(config, 405, { detail: 'Método não permitido.' })
  }

  // --- TIPOS DE ATENDIMENTO ---
  if (path === '/tipos-atendimento/') {
    if (metodo === 'get') {
      return respostaOk(config, [...db.tipos].sort((a, b) => a.nome.localeCompare(b.nome)))
    }
    if (metodo === 'post') {
      const nome = String(body.nome ?? '').trim()
      const duracao = Number(body.duracao_minutos)
      const erros: Record<string, string[]> = {}
      if (!nome) erros.nome = ['Este campo é obrigatório.']
      if (!Number.isInteger(duracao) || duracao <= 0) {
        erros.duracao_minutos = ['A duração deve ser um inteiro maior que zero.']
      }
      if (Object.keys(erros).length > 0) return erroHttp(config, 400, erros)

      const novo: TipoAtendimento = {
        id: db.nextIds.tipo++,
        nome,
        descricao: String(body.descricao ?? '').trim(),
        duracao_minutos: duracao,
        ativo: true,
        criado_em: agoraIso,
        atualizado_em: agoraIso,
      }
      db.tipos.push(novo)
      return respostaOk(config, novo, 201)
    }
    return erroHttp(config, 405, { detail: 'Método não permitido.' })
  }

  const matchTipo = path.match(/^\/tipos-atendimento\/(\d+)\/$/)
  if (matchTipo) {
    const id = Number(matchTipo[1])
    const idx = db.tipos.findIndex((t) => t.id === id)
    if (idx < 0) return erroHttp(config, 404, { detail: 'Não encontrado.' })
    if (metodo === 'get') return respostaOk(config, db.tipos[idx])
    if (metodo === 'put' || metodo === 'patch') {
      const atual = db.tipos[idx]
      const duracao =
        body.duracao_minutos !== undefined ? Number(body.duracao_minutos) : atual.duracao_minutos
      if (!Number.isInteger(duracao) || duracao <= 0) {
        return erroHttp(config, 400, {
          duracao_minutos: ['A duração deve ser um inteiro maior que zero.'],
        })
      }
      db.tipos[idx] = {
        ...atual,
        nome: body.nome !== undefined ? String(body.nome).trim() : atual.nome,
        descricao: body.descricao !== undefined ? String(body.descricao).trim() : atual.descricao,
        duracao_minutos: duracao,
        ativo: body.ativo !== undefined ? Boolean(body.ativo) : atual.ativo,
        atualizado_em: agoraIso,
      }
      return respostaOk(config, db.tipos[idx])
    }
    return erroHttp(config, 405, { detail: 'Método não permitido.' })
  }

  // --- HORARIOS & GRADE ---
  if (path === '/horarios/' && metodo === 'get') {
    const localFiltro = params.get('local')
    const dispFiltro = params.get('disponivel')
    let lista = [...db.horarios]
    if (localFiltro) lista = lista.filter((h) => h.local === Number(localFiltro))
    if (dispFiltro !== null) lista = lista.filter((h) => String(h.disponivel) === dispFiltro)
    lista.sort((a, b) => new Date(a.inicio).getTime() - new Date(b.inicio).getTime())
    return respostaOk(config, lista)
  }

  if (path === '/horarios/gerar-grade/' && metodo === 'post') {
    const local = db.locais.find((l) => l.id === Number(body.local))
    if (!local) return erroHttp(config, 400, { local: ['Local informado não existe.'] })
    if (!local.ativo) return erroHttp(config, 400, { local: ['Local inativo não pode receber grades.'] })

    const inicio = parseDataEntrada(body.inicio)
    const fim = parseDataEntrada(body.fim)
    const duracao = Number(body.duracao_minutos)
    const apenasUteis = Boolean(body.apenas_dias_uteis)

    if (!Number.isInteger(duracao) || duracao <= 0) {
      return erroHttp(config, 400, { duracao_minutos: ['A duração deve ser maior que zero.'] })
    }
    if (!inicio || !fim) {
      return erroHttp(config, 400, { nao_campo: ['Informe data e hora válidas.'] })
    }
    if (fim <= inicio) {
      return erroHttp(config, 400, {
        fim: ['A data/hora final deve ser posterior à data/hora inicial.'],
      })
    }
    if (inicio.getTime() < Date.now()) {
      return erroHttp(config, 400, {
        inicio: ['Não é possível gerar grade com data/hora inicial no passado.'],
      })
    }

    const pIni = partesAgenda(inicio)
    const pFim = partesAgenda(fim)
    const minInicioDia = pIni.hora * 60 + pIni.minuto
    const minFimDia = pFim.hora * 60 + pFim.minuto
    if (minFimDia <= minInicioDia) {
      return erroHttp(config, 400, {
        fim: [
          'O horário de fim deve ser posterior ao horário de início em cada dia (ex.: início às 08:00 e fim às 18:00).',
        ],
      })
    }

    // Constroi janelas diarias completas no fuso da agenda (igual a `_janelas_diarias` do Django)
    const janelas: { inicio: Date; fim: Date }[] = []
    let chaveCursor = chaveDiaAgenda(inicio)
    const chaveUltima = chaveDiaAgenda(fim)
    while (chaveCursor <= chaveUltima) {
      const dow = diaSemanaDeChave(chaveCursor)
      if (!(apenasUteis && (dow === 0 || dow === 6))) {
        const [ano, mes, dia] = chaveCursor.split('-').map(Number)
        janelas.push({
          inicio: dataAgendaParaDate(ano, mes, dia, pIni.hora, pIni.minuto),
          fim: dataAgendaParaDate(ano, mes, dia, pFim.hora, pFim.minuto),
        })
      }
      chaveCursor = adicionarDiasChave(chaveCursor, 1)
    }

    if (apenasUteis && janelas.length === 0) {
      return erroHttp(config, 400, {
        apenas_dias_uteis: [
          'O intervalo informado não contém nenhum dia útil (sábado/domingo foram excluídos).',
        ],
      })
    }

    const durMs = duracao * 60_000
    const novos: HorarioDisponivel[] = []
    for (const j of janelas) {
      let cursorMs = j.inicio.getTime()
      while (cursorMs + durMs <= j.fim.getTime()) {
        novos.push({
          id: db.nextIds.horario++,
          local: local.id,
          local_nome: local.nome,
          inicio: new Date(cursorMs).toISOString(),
          fim: new Date(cursorMs + durMs).toISOString(),
          disponivel: true,
        })
        cursorMs += durMs
      }
    }

    if (novos.length === 0) {
      return erroHttp(config, 400, {
        duracao_minutos: ['O intervalo informado é menor que a duração de um atendimento.'],
      })
    }

    // Verifica sobreposicao contra TODA a janela diaria [janela.inicio, janela.fim),
    // exatamente como o Django (`services.py:141-147`) — inclusive no trecho final.
    const conflitos = db.horarios
      .filter((h) => {
        if (h.local !== local.id) return false
        const hIni = new Date(h.inicio).getTime()
        const hFim = new Date(h.fim).getTime()
        return janelas.some((j) => hIni < j.fim.getTime() && hFim > j.inicio.getTime())
      })
      .sort((a, b) => new Date(a.inicio).getTime() - new Date(b.inicio).getTime())

    if (conflitos.length > 0) {
      return erroHttp(config, 400, {
        nao_campo: [
          `Já existem ${conflitos.length} horário(s) cadastrados neste local dentro do período informado (o primeiro conflito começa em ${formatarDataHoraAgenda(conflitos[0].inicio)}). Nenhuma grade foi criada.`,
        ],
      })
    }

    db.horarios.push(...novos)
    return respostaOk(
      config,
      { criadas: novos.length, mensagem: `${novos.length} grades criadas com sucesso.` },
      201,
    )
  }

  if (path === '/horarios/datas-disponiveis/' && metodo === 'get') {
    const localParam = params.get('local')
    if (!localParam) {
      return erroHttp(config, 400, { local: ['Informe o local para consultar as datas.'] })
    }
    const localId = Number(localParam)
    const agoraMs = Date.now()
    const contagem = new Map<string, number>()
    for (const h of db.horarios) {
      if (h.local === localId && h.disponivel && new Date(h.inicio).getTime() > agoraMs) {
        const dia = chaveDiaAgenda(h.inicio)
        contagem.set(dia, (contagem.get(dia) ?? 0) + 1)
      }
    }
    const lista = Array.from(contagem.entries())
      .map(([data, total_horarios]) => ({ data, total_horarios }))
      .sort((a, b) => a.data.localeCompare(b.data))
    return respostaOk(config, lista)
  }

  if (path === '/horarios/horarios-disponiveis/' && metodo === 'get') {
    const localParam = params.get('local')
    const dataAlvo = params.get('data')
    if (!localParam || !dataAlvo) {
      return erroHttp(config, 400, {
        nao_campo: ['Informe o local e a data para consultar os horários.'],
      })
    }
    const localId = Number(localParam)
    const agoraMs = Date.now()
    const lista = db.horarios
      .filter(
        (h) =>
          h.local === localId &&
          h.disponivel &&
          new Date(h.inicio).getTime() > agoraMs &&
          chaveDiaAgenda(h.inicio) === dataAlvo,
      )
      .sort((a, b) => new Date(a.inicio).getTime() - new Date(b.inicio).getTime())
    return respostaOk(config, lista)
  }

  // --- ATENDIMENTOS ---
  const filtrarAtendimentos = () => {
    let lista = db.atendimentos.map((a) => ({
      ...a,
      transicoes_permitidas: calcularTransicoes(a.status, a.data_hora),
    }))
    const st = params.get('status')
    const loc = params.get('local')
    const tip = params.get('tipo')
    const nome = params.get('cliente_nome')
    if (st) lista = lista.filter((a) => a.status === st)
    if (loc) lista = lista.filter((a) => a.local === Number(loc))
    if (tip) lista = lista.filter((a) => a.tipo === Number(tip))
    if (nome) {
      const termo = nome.toLowerCase()
      lista = lista.filter((a) => a.cliente_nome.toLowerCase().includes(termo))
    }
    const ord = params.get('ordering')
    lista.sort((a, b) => {
      const diff = new Date(a.data_hora).getTime() - new Date(b.data_hora).getTime()
      return ord === 'data_hora' ? diff : -diff
    })
    return lista
  }

  if (path === '/atendimentos/') {
    if (metodo === 'get') return respostaOk(config, filtrarAtendimentos())
    if (metodo === 'post') {
      const slot = db.horarios.find((h) => h.id === Number(body.horario))
      if (!slot) return erroHttp(config, 400, { horario: ['Horário informado não existe.'] })

      const cli = db.clientes.find((c) => c.id === Number(body.cliente))
      const loc = db.locais.find((l) => l.id === Number(body.local))
      const tip = db.tipos.find((t) => t.id === Number(body.tipo))
      if (!cli) return erroHttp(config, 400, { cliente: ['Cliente informado não existe.'] })
      if (!loc) return erroHttp(config, 400, { local: ['Local informado não existe.'] })
      if (!tip) return erroHttp(config, 400, { tipo: ['Tipo de atendimento não existe.'] })

      if (slot.local !== loc.id) {
        return erroHttp(config, 400, {
          horario: ['O horário selecionado não pertence ao local informado.'],
        })
      }
      if (!slot.disponivel) {
        return erroHttp(config, 400, {
          horario: ['Este horário já está indisponível para agendamento.'],
        })
      }
      if (new Date(slot.inicio).getTime() <= Date.now()) {
        return erroHttp(config, 400, {
          horario: ['Não é possível agendar em um horário passado.'],
        })
      }
      if (!cli.ativo) {
        return erroHttp(config, 400, { cliente: ['Cliente inativo não pode ser agendado.'] })
      }
      if (!tip.ativo) {
        return erroHttp(config, 400, { tipo: ['Tipo de atendimento inativo.'] })
      }

      slot.disponivel = false
      const novo: Atendimento = {
        id: db.nextIds.atendimento++,
        cliente: cli.id,
        cliente_nome: cli.nome,
        local: loc.id,
        local_nome: loc.nome,
        tipo: tip.id,
        tipo_nome: tip.nome,
        horario: slot.id,
        data_hora: slot.inicio,
        motivo: String(body.motivo ?? ''),
        descricao: String(body.descricao ?? ''),
        status: 'PENDENTE',
        status_display: LABELS_STATUS.PENDENTE,
        transicoes_permitidas: ['CANCELADO', 'NAO_COMPARECEU', 'REALIZADO'],
        criado_em: agoraIso,
      }
      db.atendimentos.push(novo)
      return respostaOk(config, novo, 201)
    }
    return erroHttp(config, 405, { detail: 'Método não permitido.' })
  }

  if (path === '/atendimentos/indicadores/' && metodo === 'get') {
    const filtrados = filtrarAtendimentos()
    return respostaOk(config, {
      total: filtrados.length,
      pendentes: filtrados.filter((a) => a.status === 'PENDENTE').length,
      realizados: filtrados.filter((a) => a.status === 'REALIZADO').length,
      cancelados: filtrados.filter((a) => a.status === 'CANCELADO').length,
      nao_compareceram: filtrados.filter((a) => a.status === 'NAO_COMPARECEU').length,
    })
  }

  const matchStatus = path.match(/^\/atendimentos\/(\d+)\/status\/$/)
  if (matchStatus) {
    if (metodo !== 'patch') return erroHttp(config, 405, { detail: 'Método não permitido.' })
    const id = Number(matchStatus[1])
    const at = db.atendimentos.find((a) => a.id === id)
    if (!at) return erroHttp(config, 404, { detail: 'Atendimento não encontrado.' })

    const novoStatus = body.status as StatusAtendimento
    if (!(novoStatus in LABELS_STATUS)) {
      return erroHttp(config, 400, { status: ['Status inválido.'] })
    }
    if (novoStatus === at.status) {
      return erroHttp(config, 400, { status: ['O atendimento já está neste status.'] })
    }
    const permitidas = calcularTransicoes(at.status, at.data_hora)
    if (!permitidas.includes(novoStatus)) {
      if (at.status === 'CANCELADO' && novoStatus === 'PENDENTE') {
        return erroHttp(config, 400, {
          status: ['Não é possível reabrir: o horário deste atendimento já passou.'],
        })
      }
      return erroHttp(config, 400, { status: ['Transição de status inválida.'] })
    }

    at.status = novoStatus
    at.status_display = LABELS_STATUS[novoStatus]
    if (novoStatus === 'CANCELADO' && typeof body.motivo === 'string' && body.motivo) {
      at.motivo = body.motivo
    }
    if (novoStatus === 'REALIZADO' && typeof body.descricao === 'string' && body.descricao) {
      at.descricao = body.descricao
    }
    at.transicoes_permitidas = calcularTransicoes(at.status, at.data_hora)
    return respostaOk(config, { ...at })
  }

  const matchObs = path.match(/^\/atendimentos\/(\d+)\/observacoes\/$/)
  if (matchObs) {
    if (metodo !== 'patch') return erroHttp(config, 405, { detail: 'Método não permitido.' })
    const id = Number(matchObs[1])
    const at = db.atendimentos.find((a) => a.id === id)
    if (!at) return erroHttp(config, 404, { detail: 'Atendimento não encontrado.' })

    if (body.motivo !== undefined) {
      if (at.status !== 'CANCELADO') {
        return erroHttp(config, 400, {
          motivo: ['Motivo de cancelamento só pode ser definido em atendimentos cancelados.'],
        })
      }
      at.motivo = String(body.motivo)
    }

    if (body.descricao !== undefined) {
      if (at.status !== 'REALIZADO') {
        return erroHttp(config, 400, {
          descricao: ['Relatório só pode ser definido em atendimentos realizados.'],
        })
      }
      at.descricao = String(body.descricao)
    }

    return respostaOk(config, { ...at })
  }

  return erroHttp(config, 404, { detail: `Endpoint não encontrado: ${metodo.toUpperCase()} ${path}` })
}
