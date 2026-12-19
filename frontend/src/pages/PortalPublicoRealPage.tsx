import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useMutation, useQuery } from '@tanstack/react-query'
import { isAxiosError } from 'axios'
import { extrairErrosDeCampo, primeiraMensagemDeErro, type ErrosDeCampo } from '../api/errors'
import {
  buscarComprovantePublico,
  buscarConfigPortalPublico,
  cancelarReservaPublica,
  consultarDisponibilidadePublica,
  criarReservaPublica,
  type ComprovanteReservaPublica,
} from '../api/reservas'
import { BrandMark } from '../components/BrandMark'
import { CalendarIcon, CheckIcon, ClockGridIcon } from '../components/Icons'
import {
  VOCABULARIOS,
  aplicarVariaveisCss,
  type BrandConfig,
} from '../context/BrandContext'
import {
  adicionarDiasChave,
  rotuloDiaCurtoYYYYMMDD,
} from '../utils/agendaTime'
import { dataHoraNoFuso, diaNoFuso, horaNoFuso } from '../utils/fusoOrganizacao'

function gerarChaveIdempotencia(): string {
  if (typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (n) => n.toString(16).padStart(2, '0')).join('')
}

export function PortalPublicoRealPage() {
  const { slug = '', token } = useParams<{ slug: string; token?: string }>()
  const portalRef = useRef<HTMLDivElement>(null)

  const configQuery = useQuery({
    queryKey: ['portal-publico-config', slug],
    queryFn: () => buscarConfigPortalPublico(slug),
    enabled: Boolean(slug),
    retry: false,
  })

  const org = configQuery.data?.organizacao
  const brandPublica: BrandConfig | null = useMemo(() => {
    if (!org) return null
    return {
      nomeEmpresa: org.nome,
      subtitulo: org.subtitulo,
      slug: org.slug,
      corPrimaria: org.cor_primaria,
      logoDataUrl: org.logo_url,
      modoLogo: org.modo_logo,
      segmento: org.segmento,
      mensagemPublica: org.mensagem_publica,
    }
  }, [org])

  useEffect(() => {
    if (!brandPublica || !portalRef.current) return
    const tituloAnterior = document.title
    aplicarVariaveisCss(brandPublica.corPrimaria, portalRef.current)
    document.title = `${brandPublica.nomeEmpresa} — Agendamento Online`
    return () => { document.title = tituloAnterior }
  }, [brandPublica])

  if (configQuery.isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--surface-canvas)] p-6">
        <p className="text-sm text-zinc-500">Carregando página de agendamento...</p>
      </div>
    )
  }

  if (configQuery.isError || !configQuery.data || !brandPublica) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--surface-canvas)] p-6">
        <div className="max-w-md space-y-3 rounded-lg border border-[#e3e2dc] bg-white p-6 text-center">
          <h1 className="font-display text-lg font-semibold text-zinc-900">
            Página não encontrada
          </h1>
          <p className="text-xs text-zinc-600">
            Não encontramos uma agenda publicada para o endereço informado.
          </p>
          <Link to="/login" className="inline-block text-xs font-medium text-brand underline">
            Ir para área administrativa
          </Link>
        </div>
      </div>
    )
  }

  return (
    <div ref={portalRef}>
      {token ? <TelaComprovantePublico
        key={`${slug}/${token}`} slug={slug} token={token} brand={brandPublica}
        fuso={configQuery.data.organizacao.fuso_horario}
      /> : <FluxoReservaPublica
        key={slug} slug={slug} brand={brandPublica} config={configQuery.data}
      />}
    </div>
  )
}

function FluxoReservaPublica({
  slug,
  brand,
  config,
}: {
  slug: string
  brand: BrandConfig
  config: NonNullable<ReturnType<typeof useQuery<Awaited<ReturnType<typeof buscarConfigPortalPublico>>>>['data']>
}) {
  const vocabulario = VOCABULARIOS[brand.segmento] ?? VOCABULARIOS.servicos
  const fuso = config.organizacao.fuso_horario
  const hoje = diaNoFuso(new Date(), fuso)
  const ultimoDia = adicionarDiasChave(hoje, config.organizacao.horizonte_maximo_dias)

  const [servicoId, setServicoId] = useState<number>(config.servicos[0]?.id ?? 0)
  const [recursoId, setRecursoId] = useState<number>(config.recursos[0]?.id ?? 0)
  const [diaSelecionado, setDataChave] = useState(hoje)
  const dataChave = diaSelecionado >= hoje && diaSelecionado <= ultimoDia ? diaSelecionado : hoje
  const diferencaDias = Math.round((Date.parse(dataChave) - Date.parse(hoje)) / 86_400_000)
  const inicioFaixa = diferencaDias - (diferencaDias % 7)
  const dias = Array.from({ length: 7 }, (_, i) => adicionarDiasChave(hoje, inicioFaixa + i))
    .filter((chave) => chave <= ultimoDia)
  const [slotInicio, setSlotInicio] = useState<string>('')
  const [contatoNome, setContatoNome] = useState('')
  const [contatoTelefone, setContatoTelefone] = useState('')
  const [contatoEmail, setContatoEmail] = useState('')
  const [observacoes, setObservacoes] = useState('')
  const [erros, setErros] = useState<ErrosDeCampo>({})
  const [comprovante, setComprovante] = useState<ComprovanteReservaPublica | null>(null)

  const tentativa = useRef<{ assinatura: string; chave: string } | null>(null)

  const recursosCompatíveis = useMemo(() => {
    return config.recursos.filter(
      (r) => r.servicos.length === 0 || r.servicos.includes(servicoId),
    )
  }, [config.recursos, servicoId])

  const recursoAtual =
    recursosCompatíveis.find((r) => r.id === recursoId) ?? recursosCompatíveis[0] ?? null
  const servicoAtual = config.servicos.find((s) => s.id === servicoId) ?? config.servicos[0] ?? null

  const dispQuery = useQuery({
    queryKey: ['portal-publico-disp', slug, recursoAtual?.id, servicoAtual?.id, dataChave],
    queryFn: () =>
      consultarDisponibilidadePublica(slug, {
        recurso: recursoAtual!.id,
        servico: servicoAtual!.id,
        data: dataChave,
      }),
    enabled: Boolean(recursoAtual && servicoAtual && dataChave),
  })

  const reservarMutation = useMutation({
    mutationFn: (dados: Parameters<typeof criarReservaPublica>[1]) => criarReservaPublica(slug, dados),
    onSuccess: (dados) => {
      setErros({})
      setComprovante(dados)
    },
    onError: (erro) => {
      setErros(extrairErrosDeCampo(erro))
      // Em conflito (409), recarrega os horarios mantendo os dados do cliente preenchidos
      if (isAxiosError(erro) && erro.response?.status === 409) {
        setSlotInicio('')
        void dispQuery.refetch()
      }
    },
  })

  function selecionarSlot(iso: string) {
    setSlotInicio(iso)
    setErros({})
  }

  const dadosAtuais = recursoAtual && servicoAtual ? {
      recurso: recursoAtual.id,
      servico: servicoAtual.id,
      inicio: slotInicio,
      contato_nome: contatoNome.trim(),
      contato_telefone: contatoTelefone.trim(),
      contato_email: contatoEmail.trim(),
      observacoes: observacoes.trim(),
  } : null
  const assinatura = JSON.stringify(dadosAtuais)

  function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (!dadosAtuais || !slots.some((s) => s.inicio === slotInicio) || reservarMutation.isPending) return
    if (tentativa.current?.assinatura !== assinatura) {
      tentativa.current = { assinatura, chave: gerarChaveIdempotencia() }
    }
    reservarMutation.mutate({ ...dadosAtuais, chave_idempotencia: tentativa.current.chave })
  }

  const slots = dispQuery.data ?? []
  const erroReserva = reservarMutation.error
  const repetirEnvio = isAxiosError(erroReserva) && (
    !erroReserva.response || erroReserva.response.status >= 500
  ) && tentativa.current?.assinatura === assinatura ? reservarMutation.variables : undefined

  return (
    <div className="min-h-screen bg-[var(--surface-canvas)] px-4 py-8 sm:py-12">
      <div className="mx-auto max-w-4xl overflow-hidden rounded-xl border border-[#e3e2dc] bg-white shadow-[0_8px_30px_rgba(0,0,0,0.04)]">
        <div className="grid grid-cols-1 divide-y divide-[#efeee9] md:grid-cols-12 md:divide-x md:divide-y-0">
          {/* Coluna 1: Marca + Servico + Recurso */}
          <div className="space-y-5 bg-[#fafaf8] p-6 md:col-span-5">
            <BrandMark brand={brand} />
            <p className="text-xs leading-relaxed text-zinc-600">{brand.mensagemPublica}</p>

            <div className="space-y-2 border-t border-[#e3e2dc] pt-4">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                1. {vocabulario.tipoSingular}
              </p>
              <div className="space-y-1.5" role="group" aria-label={vocabulario.tipoSingular}>
                {config.servicos.map((s) => {
                  const ativo = servicoAtual?.id === s.id
                  return (
                    <button
                      key={s.id}
                      type="button"
                      disabled={reservarMutation.isPending || comprovante !== null}
                      aria-pressed={ativo}
                      onClick={() => {
                        setServicoId(s.id)
                        setSlotInicio('')
                        setComprovante(null)
                      }}
                      className={`w-full rounded-md border p-2.5 text-left transition-colors ${
                        ativo
                          ? 'border-brand bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04)]'
                          : 'border-transparent hover:border-[#e3e2dc] hover:bg-white/70'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-zinc-900">{s.nome}</span>
                        <span className="font-mono-num text-[11px] text-zinc-500">
                          {s.duracao_minutos} min
                        </span>
                      </div>
                      {s.descricao && (
                        <p className="mt-0.5 truncate text-[11px] text-zinc-500">{s.descricao}</p>
                      )}
                    </button>
                  )
                })}
              </div>
            </div>

            {recursosCompatíveis.length > 0 && (
              <div className="space-y-2 border-t border-[#e3e2dc] pt-4">
                <label className="block space-y-1.5">
                  <span className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                    2. Profissional ou espaço
                  </span>
                  <select
                    disabled={reservarMutation.isPending || comprovante !== null}
                    value={recursoAtual?.id ?? ''}
                    onChange={(e) => {
                      setRecursoId(Number(e.target.value))
                      setSlotInicio('')
                      setComprovante(null)
                    }}
                    className="ring-brand w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-xs font-medium text-zinc-800"
                  >
                    {recursosCompatíveis.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.nome} — {r.local_nome}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            )}
          </div>

          {/* Coluna 2: Disponibilidade e Confirmacao */}
          <div className="p-6 md:col-span-7">
            {comprovante ? (
              <div className="flex h-full flex-col justify-center space-y-5 py-4">
                {comprovante.status === 'CONFIRMADA' && <div className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
                  <CheckIcon className="h-5 w-5" aria-hidden="true" />
                </div>}
                <div className="space-y-1">
                  <h2 className="font-display text-xl font-semibold text-zinc-900">
                    {comprovante.status === 'CONFIRMADA' ? 'Reserva confirmada' : comprovante.status_display}
                  </h2>
                  <p className="text-xs text-zinc-600">
                    {comprovante.status === 'CONFIRMADA'
                      ? 'Guarde o link para consultar ou cancelar o horário enquanto estiver válido.'
                      : 'O comprovante mostra o estado atual dessa reserva.'}
                  </p>
                </div>
                <dl className="space-y-2 rounded-lg border border-[#e3e2dc] bg-[#fafaf8] p-4 text-xs">
                  <LinhaComp rotulo="Contato" valor={comprovante.contato_nome} />
                  <LinhaComp rotulo={vocabulario.tipoSingular} valor={`${comprovante.servico_nome} (${comprovante.duracao_minutos} min)`} />
                  <LinhaComp rotulo="Profissional / Espaço" valor={comprovante.recurso_nome} />
                  <LinhaComp rotulo="Unidade" valor={`${comprovante.local_nome} · ${comprovante.local_endereco}`} />
                  <LinhaComp
                    rotulo="Data e horário"
                    valor={dataHoraNoFuso(comprovante.inicio, fuso)}
                    destaque
                  />
                </dl>

                <div className="flex flex-wrap items-center gap-3">
                  <Link
                    to={`/agendar/${slug}/reserva/${comprovante.token_publico}`}
                    className="rounded-md border border-zinc-300 bg-white px-3.5 py-2 text-xs font-medium text-zinc-800 hover:bg-zinc-50"
                  >
                    {comprovante.status === 'CONFIRMADA' ? 'Abrir comprovante / cancelar' : 'Abrir comprovante'}
                  </Link>
                  <button
                    type="button"
                    onClick={() => {
                      setComprovante(null)
                      setSlotInicio('')
                      tentativa.current = null
                      void dispQuery.refetch()
                    }}
                    className="text-xs font-medium text-brand underline"
                  >
                    Fazer outro agendamento
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-5">
                <fieldset disabled={reservarMutation.isPending} className="space-y-5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-800">
                    <CalendarIcon className="h-3.5 w-3.5 text-brand" aria-hidden="true" />
                    <span>3. Escolha a data</span>
                  </div>
                  <span className="text-[11px] text-zinc-600">
                    {fuso.replaceAll('_', ' ')}
                  </span>
                </div>
                <label className="flex flex-wrap items-center gap-2 text-xs text-zinc-700">
                  Ir para a data
                  <input
                    type="date" min={hoje} max={ultimoDia} value={dataChave}
                    className="ring-brand rounded-md border border-zinc-300 px-2 py-1.5 text-sm"
                    onChange={(e) => {
                      if (!e.target.value) return
                      setDataChave(e.target.value)
                      setSlotInicio('')
                    }}
                  />
                </label>

                <div className="flex gap-2 overflow-x-auto pb-1">
                  {dias.map((chave) => {
                    const r = rotuloDiaCurtoYYYYMMDD(chave)
                    const ativa = dataChave === chave
                    return (
                      <button
                        key={chave}
                        type="button"
                        aria-pressed={ativa}
                        onClick={() => {
                          setDataChave(chave)
                          setSlotInicio('')
                        }}
                        className={`flex min-w-[66px] shrink-0 flex-col items-center rounded-md border py-2 transition-colors ${
                          ativa
                            ? 'border-brand bg-brand'
                            : 'border-[#e3e2dc] bg-white text-zinc-800 hover:border-zinc-300'
                        }`}
                      >
                        <span className={`text-[10px] uppercase ${ativa ? '' : 'text-zinc-500'}`}>
                          {r.semana}
                        </span>
                        <span className="font-mono-num text-sm font-semibold">{r.dia}</span>
                        <span className={`text-[10px] ${ativa ? '' : 'text-zinc-500'}`}>
                          {r.mes}
                        </span>
                      </button>
                    )
                  })}
                </div>

                <div className="space-y-2">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-800">
                    <ClockGridIcon className="h-3.5 w-3.5 text-brand" aria-hidden="true" />
                    <span>4. Escolha o horário disponível</span>
                  </div>

                  {dispQuery.isLoading ? (
                    <p className="text-xs text-zinc-500">Consultando horários...</p>
                  ) : dispQuery.isError ? (
                    <div role="alert" className="rounded-md border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
                      {primeiraMensagemDeErro(dispQuery.error)}
                    </div>
                  ) : slots.length === 0 ? (
                    <p className="rounded-md border border-[#efeee9] bg-[#fafaf8] p-3 text-xs text-zinc-500">
                      Nenhum horário disponível nesta data. Tente outro dia ou profissional.
                    </p>
                  ) : (
                    <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                      {slots.map((slot) => {
                        const ativo = slotInicio === slot.inicio
                        return (
                          <button
                            key={slot.inicio}
                            type="button"
                            aria-pressed={ativo}
                            onClick={() => selecionarSlot(slot.inicio)}
                            className={`font-mono-num rounded-md border py-1.5 text-xs font-medium transition-colors ${
                              ativo
                                ? 'border-brand bg-brand-soft text-brand'
                                : 'border-[#e3e2dc] bg-white text-zinc-700 hover:border-zinc-400'
                            }`}
                          >
                            {horaNoFuso(slot.inicio, fuso)}
                          </button>
                        )
                      })}
                    </div>
                  )}
                </div>

                <div className="space-y-3 border-t border-[#efeee9] pt-4">
                  <p className="text-xs font-semibold text-zinc-800">5. Seus dados</p>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <label className="block sm:col-span-2">
                      <span className="mb-1 block text-[11px] font-medium text-zinc-700">
                        Nome completo
                      </span>
                      <input
                        type="text"
                        required
                        value={contatoNome}
                        onChange={(e) => setContatoNome(e.target.value)}
                        placeholder="Seu nome"
                        className="ring-brand w-full rounded-md border border-zinc-300 px-3 py-2 text-xs text-zinc-900"
                      />
                    </label>
                    <label className="block">
                      <span className="mb-1 block text-[11px] font-medium text-zinc-700">
                        WhatsApp / Telefone
                      </span>
                      <input
                        type="text"
                        value={contatoTelefone}
                        onChange={(e) => setContatoTelefone(e.target.value)}
                        placeholder="(11) 99999-0000"
                        className="ring-brand w-full rounded-md border border-zinc-300 px-3 py-2 text-xs text-zinc-900"
                      />
                    </label>
                    <label className="block">
                      <span className="mb-1 block text-[11px] font-medium text-zinc-700">
                        E-mail
                      </span>
                      <input
                        type="email"
                        value={contatoEmail}
                        onChange={(e) => setContatoEmail(e.target.value)}
                        placeholder="nome@email.com"
                        className="ring-brand w-full rounded-md border border-zinc-300 px-3 py-2 text-xs text-zinc-900"
                      />
                    </label>
                    <label className="block sm:col-span-2">
                      <span className="mb-1 block text-[11px] font-medium text-zinc-700">
                        Observações (opcional)
                      </span>
                      <input
                        type="text"
                        value={observacoes}
                        onChange={(e) => setObservacoes(e.target.value)}
                        placeholder="Alguma preferência ou recado?"
                        className="ring-brand w-full rounded-md border border-zinc-300 px-3 py-2 text-xs text-zinc-900"
                      />
                    </label>
                  </div>
                </div>

                {Object.keys(erros).length > 0 && (
                  <div
                    role="alert"
                    className="space-y-1 rounded-md border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs text-rose-800"
                  >
                    {Object.values(erros)
                      .flat()
                      .map((msg, i) => (
                        <p key={i}>{msg}</p>
                      ))}
                  </div>
                )}

                {repetirEnvio && (
                  <button type="button" className="text-xs font-semibold text-brand underline"
                    onClick={() => reservarMutation.mutate(repetirEnvio)}>
                    Repetir o envio anterior
                  </button>
                )}
                <button
                  type="submit"
                  disabled={!slots.some((s) => s.inicio === slotInicio) || reservarMutation.isPending}
                  className="bg-brand w-full rounded-md px-4 py-2.5 text-xs font-semibold transition-colors disabled:opacity-45"
                >
                  {reservarMutation.isPending
                    ? 'Confirmando reserva...'
                    : slotInicio
                      ? `Confirmar reserva (${horaNoFuso(slotInicio, fuso)})`
                      : 'Selecione um horário para continuar'}
                </button>
                </fieldset>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

function TelaComprovantePublico({
  slug,
  token,
  brand,
  fuso,
}: {
  slug: string
  token: string
  brand: BrandConfig
  fuso: string
}) {
  const [motivo, setMotivo] = useState('')
  const [erroCancelar, setErroCancelar] = useState<string | null>(null)

  const detalheQuery = useQuery({
    queryKey: ['portal-publico-reserva', slug, token],
    queryFn: () => buscarComprovantePublico(slug, token),
    retry: false,
  })

  const cancelarMutation = useMutation({
    mutationFn: () => cancelarReservaPublica(slug, token, motivo),
    onSuccess: () => {
      setErroCancelar(null)
      void detalheQuery.refetch()
    },
    onError: (erro) => setErroCancelar(primeiraMensagemDeErro(erro)),
  })

  return (
    <div className="min-h-screen bg-[var(--surface-canvas)] px-4 py-12">
      <div className="mx-auto max-w-lg space-y-5 rounded-xl border border-[#e3e2dc] bg-white p-6 shadow-xs">
        <div className="border-b border-[#efeee9] pb-4">
          <BrandMark brand={brand} />
        </div>

        {detalheQuery.isLoading ? (
          <p className="text-xs text-zinc-500">Carregando comprovante...</p>
        ) : detalheQuery.isError || !detalheQuery.data ? (
          <p role="alert" className="text-xs text-rose-700">
            {isAxiosError(detalheQuery.error) && detalheQuery.error.response?.status === 410
              ? 'Este link de reserva já expirou.'
              : 'Não foi possível abrir a reserva. Confira o link e tente novamente.'}
          </p>
        ) : (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h1 className="font-display text-lg font-semibold text-zinc-900">
                Comprovante da reserva
              </h1>
              <span className="rounded border border-[#e3e2dc] bg-[#fafaf8] px-2.5 py-0.5 text-xs font-medium text-zinc-800">
                {detalheQuery.data.status_display}
              </span>
            </div>

            <dl className="space-y-2 rounded-lg border border-[#e3e2dc] bg-[#fafaf8] p-4 text-xs">
              <LinhaComp rotulo="Contato" valor={detalheQuery.data.contato_nome} />
              <LinhaComp
                rotulo="Serviço"
                valor={`${detalheQuery.data.servico_nome} (${detalheQuery.data.duracao_minutos} min)`}
              />
              <LinhaComp rotulo="Profissional / Espaço" valor={detalheQuery.data.recurso_nome} />
              <LinhaComp
                rotulo="Unidade"
                valor={`${detalheQuery.data.local_nome} · ${detalheQuery.data.local_endereco}`}
              />
              <LinhaComp
                rotulo="Data e horário"
                valor={dataHoraNoFuso(detalheQuery.data.inicio, fuso)}
                destaque
              />
            </dl>

            {detalheQuery.data.status === 'CONFIRMADA' && (
              <div className="space-y-3 border-t border-[#efeee9] pt-4">
                <label className="block">
                  <span className="mb-1 block text-xs font-medium text-zinc-700">
                    Precisa cancelar? Informe um motivo (opcional)
                  </span>
                  <input
                    type="text"
                    value={motivo}
                    onChange={(e) => setMotivo(e.target.value)}
                    placeholder="Ex.: imprevisto de horário"
                    className="ring-brand w-full rounded-md border border-zinc-300 px-3 py-2 text-xs text-zinc-900"
                  />
                </label>

                {erroCancelar && (
                  <p role="alert" className="text-xs text-rose-700">
                    {erroCancelar}
                  </p>
                )}

                <button
                  type="button"
                  disabled={cancelarMutation.isPending}
                  onClick={() => cancelarMutation.mutate()}
                  className="rounded-md border border-rose-300 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-800 hover:bg-rose-100 disabled:opacity-50"
                >
                  {cancelarMutation.isPending ? 'Cancelando...' : 'Confirmar cancelamento'}
                </button>
              </div>
            )}

            <div className="pt-2">
              <Link to={`/agendar/${slug}`} className="text-xs font-medium text-brand underline">
                ← Voltar para novos horários
              </Link>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

function LinhaComp({
  rotulo,
  valor,
  destaque = false,
}: {
  rotulo: string
  valor: string
  destaque?: boolean
}) {
  return (
    <div className="flex items-start justify-between gap-3">
      <dt className="shrink-0 text-zinc-500">{rotulo}</dt>
      <dd
        className={`text-right font-medium ${
          destaque ? 'font-mono-num font-semibold text-brand' : 'text-zinc-900'
        }`}
      >
        {valor}
      </dd>
    </div>
  )
}
