import { useMemo, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { criarAtendimento } from '../api/atendimentos'
import { listarClientes } from '../api/clientes'
import { extrairErrosDeCampo, primeiraMensagemDeErro, type ErrosDeCampo } from '../api/errors'
import {
  listarDatasDisponiveis,
  listarHorariosDisponiveis,
  type HorarioDisponivel,
} from '../api/horarios'
import { listarLocais } from '../api/locais'
import { listarTiposAtendimento } from '../api/tiposAtendimento'
import { BrandMark } from '../components/BrandMark'
import { CheckIcon } from '../components/Icons'
import { useBrand } from '../context/BrandContext'
import {
  AGENDA_TIME_ZONE_LABEL,
  formatarHoraAgenda,
  horaNumericaAgenda,
  rotuloDiaCurtoYYYYMMDD,
} from '../utils/agendaTime'

export function NovoAgendamentoPage() {
  const queryClient = useQueryClient()
  const { brand, vocabulario } = useBrand()

  const [clienteId, setClienteId] = useState('')
  const [tipoId, setTipoId] = useState('')
  const [localId, setLocalId] = useState('')
  const [data, setData] = useState('')
  const [horarioId, setHorarioId] = useState('')
  const [descricao, setDescricao] = useState('')

  const [erros, setErros] = useState<ErrosDeCampo>({})
  const [sucesso, setSucesso] = useState(false)

  const clientesQuery = useQuery({ queryKey: ['clientes'], queryFn: listarClientes })
  const locaisQuery = useQuery({ queryKey: ['locais'], queryFn: listarLocais })
  const tiposQuery = useQuery({ queryKey: ['tipos-atendimento'], queryFn: listarTiposAtendimento })

  const datasQuery = useQuery({
    queryKey: ['datas-disponiveis', localId],
    queryFn: () => listarDatasDisponiveis(Number(localId)),
    enabled: localId !== '',
  })

  const horariosQuery = useQuery({
    queryKey: ['horarios-disponiveis', localId, data],
    queryFn: () => listarHorariosDisponiveis(Number(localId), data),
    enabled: localId !== '' && data !== '',
  })

  const criarMutation = useMutation({
    mutationFn: criarAtendimento,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['atendimentos'] })
      void queryClient.invalidateQueries({ queryKey: ['indicadores'] })
      void queryClient.invalidateQueries({ queryKey: ['datas-disponiveis'] })
      void queryClient.invalidateQueries({ queryKey: ['horarios-disponiveis'] })
      void queryClient.invalidateQueries({ queryKey: ['horarios'] })
      setSucesso(true)
      setErros({})
      setClienteId('')
      setTipoId('')
      setLocalId('')
      setData('')
      setHorarioId('')
      setDescricao('')
    },
    onError: (erro) => {
      setSucesso(false)
      const normalizados = extrairErrosDeCampo(erro)
      setErros(normalizados)
      // Se o slot ficou indisponivel durante a selecao, limpa e atualiza a grade disponivel
      if (normalizados.horario) {
        setHorarioId('')
        void queryClient.invalidateQueries({ queryKey: ['datas-disponiveis', localId] })
        void queryClient.invalidateQueries({ queryKey: ['horarios-disponiveis', localId, data] })
      }
    },
  })

  function handleLocalChange(novoLocalId: string) {
    setLocalId(novoLocalId)
    setData('')
    setHorarioId('')
    setSucesso(false)
    setErros({})
  }

  function handleDataChange(novaData: string) {
    setData(novaData)
    setHorarioId('')
    setErros({})
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setSucesso(false)

    if (!clienteId || !tipoId || !localId || !horarioId) {
      setErros({ nao_campo: ['Preencha todos os campos obrigatórios para confirmar.'] })
      return
    }

    criarMutation.mutate({
      cliente: Number(clienteId),
      local: Number(localId),
      tipo: Number(tipoId),
      horario: Number(horarioId),
      descricao,
    })
  }

  const clientesAtivos = (clientesQuery.data ?? []).filter((c) => c.ativo)
  const locaisAtivos = (locaisQuery.data ?? []).filter((l) => l.ativo && !l.agenda_intervalos)
  const tiposAtivos = (tiposQuery.data ?? []).filter((t) => t.ativo)
  const datas = datasQuery.data ?? []
  const horarios = horariosQuery.data ?? []

  const horariosPorTurno = useMemo(() => {
    const manha: HorarioDisponivel[] = []
    const tarde: HorarioDisponivel[] = []
    const noite: HorarioDisponivel[] = []
    for (const h of horariosQuery.data ?? []) {
      const hora = horaNumericaAgenda(h.inicio)
      if (hora < 12) manha.push(h)
      else if (hora < 18) tarde.push(h)
      else noite.push(h)
    }
    return [
      { rotulo: 'Manhã', lista: manha },
      { rotulo: 'Tarde', lista: tarde },
      { rotulo: 'Noite', lista: noite },
    ].filter((g) => g.lista.length > 0)
  }, [horariosQuery.data])

  const clienteSel = clientesAtivos.find((c) => String(c.id) === clienteId)
  const localSel = locaisAtivos.find((l) => String(l.id) === localId)
  const tipoSel = tiposAtivos.find((t) => String(t.id) === tipoId)
  const horarioSel = horarios.find((h) => String(h.id) === horarioId)

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold text-zinc-900">
          {vocabulario.novoAgendamento}
        </h1>
        <p className="mt-0.5 text-sm text-zinc-500">
          Selecione {vocabulario.localSingular.toLowerCase()}, escolha uma data com vaga e reserve um
          horário livre · <span className="text-xs text-zinc-400">{AGENDA_TIME_ZONE_LABEL}</span>
        </p>
      </div>

      {sucesso && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
        >
          <div className="flex items-center gap-2 font-medium">
            <CheckIcon className="h-4 w-4 text-emerald-700" aria-hidden="true" />
            <span>
              {vocabulario.agendamentoSingular} registrado com sucesso e horário reservado na grade.
            </span>
          </div>
          <Link
            to="/agendamentos"
            className="text-xs font-semibold underline hover:text-emerald-950"
          >
            Ver na agenda →
          </Link>
        </div>
      )}

      <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-5 lg:col-span-8">
          <section className="space-y-5 rounded-lg border border-[#e3e2dc] bg-white p-6">
            <div className="border-b border-[#efeee9] pb-3">
              <p className="font-mono-num text-[11px] font-semibold uppercase tracking-wider text-brand">
                Etapa 01 · Disponibilidade
              </p>
              <h2 className="font-display mt-0.5 text-base font-semibold text-zinc-900">
                {vocabulario.localSingular}, data e horário livre
              </h2>
            </div>

            <label className="block text-sm">
              <span className="mb-1.5 block text-xs font-medium text-zinc-700">
                {vocabulario.localSingular}
              </span>
              <select
                value={localId}
                onChange={(e) => handleLocalChange(e.target.value)}
                required
                className="ring-brand w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900"
              >
                <option value="" disabled>
                  {locaisQuery.isLoading
                    ? 'Carregando opções...'
                    : `Selecione ${vocabulario.localSingular.toLowerCase()}`}
                </option>
                {locaisAtivos.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.nome}
                  </option>
                ))}
              </select>
            </label>

            {localId && (
              <div className="space-y-2">
                <p className="text-xs font-medium text-zinc-700">Datas com horários disponíveis</p>
                {datasQuery.isLoading ? (
                  <p className="text-xs text-zinc-500">Consultando disponibilidade...</p>
                ) : datasQuery.isError ? (
                  <div
                    role="alert"
                    className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800"
                  >
                    <span>{primeiraMensagemDeErro(datasQuery.error)}</span>
                    <button
                      type="button"
                      onClick={() => void datasQuery.refetch()}
                      className="font-semibold underline"
                    >
                      Tentar novamente
                    </button>
                  </div>
                ) : datas.length === 0 ? (
                  <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                    Nenhuma data com horário livre encontrada para este local.{' '}
                    <Link to="/grade" className="font-semibold underline">
                      Gerar nova grade →
                    </Link>
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-2" role="group" aria-label="Datas disponíveis">
                    {datas.map((d) => {
                      const { semana, diaMes } = rotuloDiaCurtoYYYYMMDD(d.data)
                      const ativa = data === d.data
                      return (
                        <button
                          key={d.data}
                          type="button"
                          aria-pressed={ativa}
                          onClick={() => handleDataChange(d.data)}
                          className={`flex min-w-[82px] flex-col items-center rounded-md border px-3 py-2 text-center transition-colors ${
                            ativa
                              ? 'border-brand bg-brand'
                              : 'border-[#e3e2dc] bg-[#fafaf8] text-zinc-800 hover:border-zinc-300 hover:bg-white'
                          }`}
                        >
                          <span
                            className={`text-[10px] font-medium uppercase ${
                              ativa ? 'opacity-85' : 'text-zinc-500'
                            }`}
                          >
                            {semana}
                          </span>
                          <span className="font-mono-num text-sm font-semibold">{diaMes}</span>
                          <span
                            className={`text-[10px] ${ativa ? 'opacity-85' : 'text-zinc-500'}`}
                          >
                            {d.total_horarios} {d.total_horarios > 1 ? 'vagas' : 'vaga'}
                          </span>
                        </button>
                      )
                    })}
                  </div>
                )}
              </div>
            )}

            {localId && data && (
              <div className="space-y-3 border-t border-[#efeee9] pt-4">
                <p className="text-xs font-medium text-zinc-700">Horários livres nesta data</p>
                {horariosQuery.isLoading ? (
                  <p className="text-xs text-zinc-500">Carregando horários...</p>
                ) : horariosQuery.isError ? (
                  <div
                    role="alert"
                    className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800"
                  >
                    <span>{primeiraMensagemDeErro(horariosQuery.error)}</span>
                    <button
                      type="button"
                      onClick={() => void horariosQuery.refetch()}
                      className="font-semibold underline"
                    >
                      Tentar novamente
                    </button>
                  </div>
                ) : horarios.length === 0 ? (
                  <p className="text-xs text-amber-700">Nenhum horário livre restante neste dia.</p>
                ) : (
                  <div className="space-y-3">
                    {horariosPorTurno.map((grupo) => (
                      <div key={grupo.rotulo} className="space-y-1.5">
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                          {grupo.rotulo}
                        </p>
                        <div className="flex flex-wrap gap-2">
                          {grupo.lista.map((h) => {
                            const selecionado = horarioId === String(h.id)
                            return (
                              <button
                                key={h.id}
                                type="button"
                                aria-pressed={selecionado}
                                onClick={() => setHorarioId(String(h.id))}
                                className={`font-mono-num rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${
                                  selecionado
                                    ? 'border-brand bg-brand'
                                    : 'border-[#e3e2dc] bg-white text-zinc-800 hover:border-zinc-400'
                                }`}
                              >
                                {formatarHoraAgenda(h.inicio)}
                              </button>
                            )
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </section>

          <section className="space-y-4 rounded-lg border border-[#e3e2dc] bg-white p-6">
            <div className="border-b border-[#efeee9] pb-3">
              <p className="font-mono-num text-[11px] font-semibold uppercase tracking-wider text-brand">
                Etapa 02 · Detalhes
              </p>
              <h2 className="font-display mt-0.5 text-base font-semibold text-zinc-900">
                {vocabulario.clienteSingular} e {vocabulario.tipoSingular.toLowerCase()}
              </h2>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <label className="block text-sm">
                <span className="mb-1.5 block text-xs font-medium text-zinc-700">
                  {vocabulario.clienteSingular}
                </span>
                <select
                  value={clienteId}
                  onChange={(e) => setClienteId(e.target.value)}
                  required
                  className="ring-brand w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900"
                >
                  <option value="" disabled>
                    {clientesQuery.isLoading
                      ? 'Carregando...'
                      : `Selecione ${vocabulario.clienteSingular.toLowerCase()}`}
                  </option>
                  {clientesAtivos.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nome}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block text-sm">
                <span className="mb-1.5 block text-xs font-medium text-zinc-700">
                  {vocabulario.tipoSingular}
                </span>
                <select
                  value={tipoId}
                  onChange={(e) => setTipoId(e.target.value)}
                  required
                  className="ring-brand w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900"
                >
                  <option value="" disabled>
                    {tiposQuery.isLoading
                      ? 'Carregando...'
                      : `Selecione ${vocabulario.tipoSingular.toLowerCase()}`}
                  </option>
                  {tiposAtivos.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.nome} ({t.duracao_minutos} min)
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <label className="block text-sm">
              <span className="mb-1.5 block text-xs font-medium text-zinc-700">
                {vocabulario.observacaoInicialLabel} (opcional)
              </span>
              <textarea
                value={descricao}
                onChange={(e) => setDescricao(e.target.value)}
                rows={2}
                placeholder="Notas internas ou contexto relevante antes do horário..."
                className="ring-brand w-full rounded-md border border-zinc-300 px-3 py-2 text-sm text-zinc-900 placeholder:text-zinc-400"
              />
            </label>

            {(erros.nao_campo || erros.horario || erros.cliente || erros.tipo) && (
              <div
                role="alert"
                className="space-y-1 rounded-md border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800"
              >
                {erros.nao_campo && <p>{erros.nao_campo[0]}</p>}
                {erros.horario && <p>{erros.horario[0]}</p>}
                {erros.cliente && <p>{erros.cliente[0]}</p>}
                {erros.tipo && <p>{erros.tipo[0]}</p>}
              </div>
            )}
          </section>
        </div>

        {/* Resumo lateral */}
        <div className="lg:col-span-4">
          <div className="sticky top-20 space-y-5 rounded-lg border border-[#e3e2dc] bg-white p-5">
            <div className="border-b border-[#efeee9] pb-4">
              <BrandMark brand={brand} />
            </div>

            <div className="space-y-3 text-xs">
              <p className="font-semibold uppercase tracking-wider text-zinc-500">
                Resumo da reserva
              </p>
              <ResumoLinha
                rotulo={vocabulario.localSingular}
                valor={localSel?.nome ?? 'Não selecionado'}
                vazio={!localSel}
              />
              <ResumoLinha
                rotulo="Data e horário"
                valor={
                  horarioSel && data
                    ? `${rotuloDiaCurtoYYYYMMDD(data).diaMes} · ${formatarHoraAgenda(horarioSel.inicio)} – ${formatarHoraAgenda(horarioSel.fim)}`
                    : 'Escolha data e horário'
                }
                vazio={!horarioSel}
                mono
              />
              <ResumoLinha
                rotulo={vocabulario.clienteSingular}
                valor={clienteSel?.nome ?? 'Não selecionado'}
                vazio={!clienteSel}
              />
              <ResumoLinha
                rotulo={vocabulario.tipoSingular}
                valor={
                  tipoSel
                    ? `${tipoSel.nome} (${tipoSel.duracao_minutos} min)`
                    : 'Não selecionado'
                }
                vazio={!tipoSel}
              />
            </div>

            <div className="border-t border-[#efeee9] pt-4">
              <button
                type="submit"
                disabled={criarMutation.isPending || !horarioId || !clienteId || !tipoId}
                className="bg-brand w-full rounded-md px-4 py-2.5 text-sm font-medium transition-colors disabled:opacity-45"
              >
                {criarMutation.isPending ? 'Reservando horário...' : 'Confirmar agendamento'}
              </button>
              <p className="mt-2.5 text-center text-[11px] text-zinc-500">
                O horário será bloqueado imediatamente contra conflitos simultâneos.
              </p>
            </div>
          </div>
        </div>
      </form>
    </div>
  )
}

function ResumoLinha({
  rotulo,
  valor,
  vazio,
  mono = false,
}: {
  rotulo: string
  valor: string
  vazio: boolean
  mono?: boolean
}) {
  return (
    <div className="space-y-0.5">
      <p className="text-[11px] text-zinc-500">{rotulo}</p>
      <p
        className={`text-xs font-medium ${vazio ? 'italic text-zinc-400' : 'text-zinc-900'} ${
          mono && !vazio ? 'font-mono-num' : ''
        }`}
      >
        {valor}
      </p>
    </div>
  )
}
