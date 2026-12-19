import { useMemo, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { BrandMark } from '../components/BrandMark'
import { CalendarIcon, CheckIcon, ClockGridIcon } from '../components/Icons'
import { useBrand, type SegmentoNegocio } from '../context/BrandContext'
import {
  AGENDA_TIME_ZONE_LABEL,
  adicionarDiasChave,
  chaveDiaAgenda,
  diaSemanaDeChave,
  rotuloDiaCurtoYYYYMMDD,
} from '../utils/agendaTime'

interface OpcaoCatalogo {
  id: string
  nome: string
  detalhe: string
}

interface CatalogoDemonstracao {
  locais: OpcaoCatalogo[]
  tipos: OpcaoCatalogo[]
  horarios: string[]
}

/**
 * Catalogo demonstrativo desacoplado das rotas administrativas autenticadas.
 * Garante que `/vitrine` e `/agendar` exibam exatamente a mesma previa
 * consistente (inclusive em aba anonima), sem expor cadastros internos.
 */
const CATALOGO_DEMONSTRACAO: Record<SegmentoNegocio, CatalogoDemonstracao> = {
  clinica: {
    locais: [
      { id: 'cli-1', nome: 'Consultório 01 — Clínica Médica', detalhe: 'Unidade Paulista · Presencial' },
      { id: 'cli-2', nome: 'Consultório 02 — Especialidades', detalhe: 'Unidade Paulista · Presencial' },
      { id: 'cli-3', nome: 'Teleconsulta (Online)', detalhe: 'Link enviado após confirmação' },
    ],
    tipos: [
      { id: 't-1', nome: 'Primeira Consulta', detalhe: '45 min · Avaliação inicial completa' },
      { id: 't-2', nome: 'Consulta de Retorno', detalhe: '30 min · Revisão de exames' },
      { id: 't-3', nome: 'Avaliação Especializada', detalhe: '30 min · Protocolo personalizado' },
    ],
    horarios: ['09:00', '09:30', '10:00', '11:00', '14:00', '14:30', '15:30', '16:30'],
  },
  corporativo: {
    locais: [
      { id: 'corp-1', nome: 'Sala Boardroom — 4º Andar', detalhe: 'Videoconferência · Até 10 pessoas' },
      { id: 'corp-2', nome: 'Sala Focus 02 — Reuniões 1:1', detalhe: '3º Andar · Até 4 pessoas' },
      { id: 'corp-3', nome: 'Videoconferência (Link Online)', detalhe: 'Convite enviado por e-mail' },
    ],
    tipos: [
      { id: 't-1', nome: 'Diagnóstico Comercial', detalhe: '45 min · Levantamento de objetivos' },
      { id: 't-2', nome: 'Kickoff de Projeto', detalhe: '60 min · Escopo e cronograma' },
      { id: 't-3', nome: 'Alinhamento Executivo 1:1', detalhe: '30 min · Revisão objetiva' },
    ],
    horarios: ['09:00', '10:00', '11:00', '14:00', '15:00', '16:00', '17:00'],
  },
  servicos: {
    locais: [
      { id: 'srv-1', nome: 'Unidade Centro — Presencial', detalhe: 'Atendimento com hora marcada' },
      { id: 'srv-2', nome: 'Unidade Zona Sul', detalhe: 'Atendimento técnico e retirada' },
      { id: 'srv-3', nome: 'Atendimento Remoto', detalhe: 'Chamada de vídeo agendada' },
    ],
    tipos: [
      { id: 't-1', nome: 'Atendimento Técnico', detalhe: '30 min · Suporte especializado' },
      { id: 't-2', nome: 'Vistoria e Homologação', detalhe: '60 min · Conferência completa' },
      { id: 't-3', nome: 'Consultoria Rápida', detalhe: '30 min · Tira-dúvidas direcionado' },
    ],
    horarios: ['08:30', '09:30', '10:30', '13:30', '14:30', '15:30', '16:30'],
  },
}

function gerarProximosDiasUteisAgenda(): {
  chave: string
  semana: string
  dia: string
  mes: string
}[] {
  const resultado = []
  let chave = adicionarDiasChave(chaveDiaAgenda(new Date()), 1)

  while (resultado.length < 6) {
    const dow = diaSemanaDeChave(chave)
    if (dow !== 0 && dow !== 6) {
      const r = rotuloDiaCurtoYYYYMMDD(chave)
      resultado.push({ chave, semana: r.semana, dia: r.dia, mes: r.mes })
    }
    chave = adicionarDiasChave(chave, 1)
  }
  return resultado
}

interface ResumoSimulacao {
  nome: string
  email: string
  contato: string
  tipoNome: string
  localNome: string
  dataRotulo: string
  horario: string
}

export function VitrinePublicaPage({ embutida = true }: { embutida?: boolean }) {
  const { brand, vocabulario } = useBrand()
  const catalogo = CATALOGO_DEMONSTRACAO[brand.segmento]
  const dias = useMemo(() => gerarProximosDiasUteisAgenda(), [])

  const [localId, setLocalId] = useState<string>('')
  const [tipoId, setTipoId] = useState<string>('')
  const [diaChave, setDiaChave] = useState<string>('')
  const [horario, setHorario] = useState<string>('')
  const [nome, setNome] = useState('')
  const [contato, setContato] = useState('')
  const [email, setEmail] = useState('')
  const [resumoConfirmado, setResumoConfirmado] = useState<ResumoSimulacao | null>(null)

  // Reconcilia selecoes caso o usuario troque de segmento
  const localAtual = catalogo.locais.find((l) => l.id === localId) ?? catalogo.locais[0]
  const tipoAtual = catalogo.tipos.find((t) => t.id === tipoId) ?? catalogo.tipos[0]
  const diaAtual = dias.find((d) => d.chave === diaChave) ?? dias[0]
  const horarioAtual = catalogo.horarios.includes(horario) ? horario : catalogo.horarios[0]

  function handleConfirmar(e: FormEvent) {
    e.preventDefault()
    if (!nome.trim() || !email.trim()) return
    setResumoConfirmado({
      nome: nome.trim(),
      email: email.trim(),
      contato: contato.trim(),
      tipoNome: tipoAtual.nome,
      localNome: localAtual.nome,
      dataRotulo: `${diaAtual.dia} ${diaAtual.mes}`,
      horario: horarioAtual,
    })
  }

  const cartaoPublico = (
    <div className="mx-auto max-w-4xl overflow-hidden rounded-xl border border-[#e3e2dc] bg-white shadow-[0_8px_30px_rgba(0,0,0,0.04)]">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-200/70 bg-amber-50/70 px-6 py-2 text-[11px] text-amber-950">
        <span>
          <strong>Simulação interativa:</strong> prévia da experiência do cliente final. Nenhum
          agendamento real é gravado por esta página.
        </span>
        <span className="font-mono-num text-[10px] text-amber-900/80">{AGENDA_TIME_ZONE_LABEL}</span>
      </div>

      <div className="grid grid-cols-1 divide-y divide-[#efeee9] md:grid-cols-12 md:divide-x md:divide-y-0">
        {/* Coluna 1: Identidade + Selecao */}
        <div className="space-y-5 bg-[#fafaf8] p-6 md:col-span-5">
          <BrandMark brand={brand} />
          <p className="text-xs leading-relaxed text-zinc-600">{brand.mensagemPublica}</p>

          <div className="space-y-2 border-t border-[#e3e2dc] pt-4">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
              1. {vocabulario.tipoSingular}
            </p>
            <div className="space-y-1.5" role="group" aria-label={vocabulario.tipoSingular}>
              {catalogo.tipos.map((t) => {
                const ativo = tipoAtual.id === t.id
                return (
                  <button
                    key={t.id}
                    type="button"
                    aria-pressed={ativo}
                    onClick={() => {
                      setTipoId(t.id)
                      setResumoConfirmado(null)
                    }}
                    className={`w-full rounded-md border p-2.5 text-left transition-colors ${
                      ativo
                        ? 'border-brand bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04)]'
                        : 'border-transparent hover:border-[#e3e2dc] hover:bg-white/70'
                    }`}
                  >
                    <p className="text-xs font-semibold text-zinc-900">{t.nome}</p>
                    <p className="mt-0.5 truncate text-[11px] text-zinc-500">{t.detalhe}</p>
                  </button>
                )
              })}
            </div>
          </div>

          <div className="space-y-2 border-t border-[#e3e2dc] pt-4">
            <label className="block space-y-1.5">
              <span className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                2. {vocabulario.localSingular}
              </span>
              <select
                value={localAtual.id}
                onChange={(e) => {
                  setLocalId(e.target.value)
                  setResumoConfirmado(null)
                }}
                className="ring-brand w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-xs font-medium text-zinc-800"
              >
                {catalogo.locais.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.nome}
                  </option>
                ))}
              </select>
            </label>
            <p className="text-[11px] text-zinc-500">{localAtual.detalhe}</p>
          </div>
        </div>

        {/* Coluna 2: Data, Horario e Formulario */}
        <div className="p-6 md:col-span-7">
          {resumoConfirmado ? (
            <div className="flex h-full flex-col justify-center space-y-5 py-6">
              <div className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
                <CheckIcon className="h-5 w-5" aria-hidden="true" />
              </div>
              <div className="space-y-1">
                <h2 className="font-display text-xl font-semibold text-zinc-900">
                  Simulação concluída
                </h2>
                <p className="text-xs text-zinc-600">
                  Este é o comprovante de confirmação exibido ao cliente final sob a marca de{' '}
                  <strong>{brand.nomeEmpresa}</strong> (nenhum dado foi gravado no banco).
                </p>
              </div>
              <dl className="space-y-2 rounded-lg border border-[#e3e2dc] bg-[#fafaf8] p-4 text-xs">
                <div className="flex justify-between gap-2">
                  <dt className="text-zinc-500">{vocabulario.clienteSingular}</dt>
                  <dd className="font-medium text-zinc-900">{resumoConfirmado.nome}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-zinc-500">E-mail</dt>
                  <dd className="font-medium text-zinc-900">{resumoConfirmado.email}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-zinc-500">{vocabulario.tipoSingular}</dt>
                  <dd className="font-medium text-zinc-900">{resumoConfirmado.tipoNome}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-zinc-500">{vocabulario.localSingular}</dt>
                  <dd className="font-medium text-zinc-900">{resumoConfirmado.localNome}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-zinc-500">Data e horário</dt>
                  <dd className="font-mono-num font-semibold text-brand">
                    {resumoConfirmado.dataRotulo} · {resumoConfirmado.horario}
                  </dd>
                </div>
              </dl>
              <button
                type="button"
                onClick={() => {
                  setResumoConfirmado(null)
                  setNome('')
                  setContato('')
                  setEmail('')
                }}
                className="w-fit rounded-md border border-zinc-300 px-3.5 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
              >
                Testar outra simulação
              </button>
            </div>
          ) : (
            <form onSubmit={handleConfirmar} className="space-y-5">
              <div className="space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-800">
                  <CalendarIcon className="h-3.5 w-3.5 text-brand" aria-hidden="true" />
                  <span>3. Escolha a data</span>
                </div>
                <div
                  className="grid grid-cols-3 gap-2 sm:grid-cols-6"
                  role="group"
                  aria-label="Datas simuladas"
                >
                  {dias.map((d) => {
                    const ativo = diaAtual.chave === d.chave
                    return (
                      <button
                        key={d.chave}
                        type="button"
                        aria-pressed={ativo}
                        onClick={() => setDiaChave(d.chave)}
                        className={`flex flex-col items-center rounded-md border py-2 transition-colors ${
                          ativo
                            ? 'border-brand bg-brand'
                            : 'border-[#e3e2dc] bg-white text-zinc-800 hover:border-zinc-300'
                        }`}
                      >
                        <span
                          className={`text-[10px] uppercase ${ativo ? 'opacity-85' : 'text-zinc-500'}`}
                        >
                          {d.semana}
                        </span>
                        <span className="font-mono-num text-sm font-semibold">{d.dia}</span>
                        <span className={`text-[10px] ${ativo ? 'opacity-85' : 'text-zinc-500'}`}>
                          {d.mes}
                        </span>
                      </button>
                    )
                  })}
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-800">
                  <ClockGridIcon className="h-3.5 w-3.5 text-brand" aria-hidden="true" />
                  <span>4. Escolha o horário</span>
                </div>
                <div
                  className="grid grid-cols-3 gap-2 sm:grid-cols-4"
                  role="group"
                  aria-label="Horários simulados"
                >
                  {catalogo.horarios.map((h) => {
                    const ativo = horarioAtual === h
                    return (
                      <button
                        key={h}
                        type="button"
                        aria-pressed={ativo}
                        onClick={() => setHorario(h)}
                        className={`font-mono-num rounded-md border py-1.5 text-xs font-medium transition-colors ${
                          ativo
                            ? 'border-brand bg-brand-soft text-brand'
                            : 'border-[#e3e2dc] bg-white text-zinc-700 hover:border-zinc-400'
                        }`}
                      >
                        {h}
                      </button>
                    )
                  })}
                </div>
              </div>

              <div className="space-y-3 border-t border-[#efeee9] pt-4">
                <p className="text-xs font-semibold text-zinc-800">
                  5. Seus dados para simulação
                </p>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="block sm:col-span-2">
                    <span className="mb-1 block text-[11px] font-medium text-zinc-700">
                      Nome completo
                    </span>
                    <input
                      type="text"
                      required
                      value={nome}
                      onChange={(e) => setNome(e.target.value)}
                      placeholder="Ex.: Ana Paula Silva"
                      className="ring-brand w-full rounded-md border border-zinc-300 px-3 py-2 text-xs text-zinc-900 placeholder:text-zinc-400"
                    />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-[11px] font-medium text-zinc-700">E-mail</span>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="nome@email.com"
                      className="ring-brand w-full rounded-md border border-zinc-300 px-3 py-2 text-xs text-zinc-900 placeholder:text-zinc-400"
                    />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-[11px] font-medium text-zinc-700">
                      WhatsApp / Telefone (opcional)
                    </span>
                    <input
                      type="text"
                      value={contato}
                      onChange={(e) => setContato(e.target.value)}
                      placeholder="(11) 99999-0000"
                      className="ring-brand w-full rounded-md border border-zinc-300 px-3 py-2 text-xs text-zinc-900 placeholder:text-zinc-400"
                    />
                  </label>
                </div>
              </div>

              <button
                type="submit"
                className="bg-brand w-full rounded-md px-4 py-2.5 text-xs font-semibold transition-colors"
              >
                Simular confirmação ({diaAtual.dia}/{diaAtual.mes} às {horarioAtual})
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  )

  if (!embutida) {
    return (
      <div className="min-h-screen bg-[var(--surface-canvas)] px-4 py-10">
        {cartaoPublico}
        <p className="mt-6 text-center text-[11px] text-zinc-500">
          Prévia de agendamento ·{' '}
          <Link to="/login" className="underline hover:text-zinc-900">
            Área administrativa
          </Link>
        </p>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-zinc-900">
            Prévia de Agendamento
          </h1>
          <p className="mt-0.5 text-sm text-zinc-500">
            Visualização do portal de autoagendamento sob a marca de{' '}
            <strong>{brand.nomeEmpresa}</strong>.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link
            to="/personalizacao"
            className="rounded-md border border-[#e3e2dc] bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
          >
            Configurações da Marca
          </Link>
          <Link
            to="/agendar"
            target="_blank"
            rel="noopener noreferrer"
            className="bg-brand rounded-md px-3 py-1.5 text-xs font-medium"
          >
            Abrir prévia em nova aba ↗
          </Link>
        </div>
      </div>

      {cartaoPublico}
    </div>
  )
}
