import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { isAxiosError } from 'axios'
import { extrairErrosDeCampo, primeiraMensagemDeErro, type ErrosDeCampo } from '../api/errors'
import { listarLocais } from '../api/locais'
import {
  alternarAtivoRecurso,
  ativarAgendaRecurso,
  buscarOrganizacaoApi,
  criarBloqueio,
  criarExpediente,
  criarRecurso,
  liberarBloqueio,
  listarBloqueios,
  listarRecursos,
  removerExpediente,
  type Recurso,
  type TipoRecurso,
} from '../api/reservas'
import { useSessao } from '../api/session'
import { listarTiposAtendimento } from '../api/tiposAtendimento'
import { CrudErroBanner, CrudHeader, StatusAtivoBadge } from '../components/CrudShell'
import { dataHoraNoFuso, instanteNoFuso } from '../utils/fusoOrganizacao'

const DIAS_SEMANA = [
  { id: 0, rotulo: 'Segunda-feira' },
  { id: 1, rotulo: 'Terça-feira' },
  { id: 2, rotulo: 'Quarta-feira' },
  { id: 3, rotulo: 'Quinta-feira' },
  { id: 4, rotulo: 'Sexta-feira' },
  { id: 5, rotulo: 'Sábado' },
  { id: 6, rotulo: 'Domingo' },
]

export function RecursosPage() {
  const queryClient = useQueryClient()
  const sessao = useSessao()
  const modoDemo = sessao.modo === 'demo'

  const [formRecursoAberto, setFormRecursoAberto] = useState(false)
  const [nomeRecurso, setNomeRecurso] = useState('')
  const [localId, setLocalId] = useState('')
  const [tipoRecurso, setTipoRecurso] = useState<TipoRecurso>('PROFISSIONAL')
  const [descricaoRecurso, setDescricaoRecurso] = useState('')
  const [servicosIds, setServicosIds] = useState<number[]>([])
  const [errosRecurso, setErrosRecurso] = useState<ErrosDeCampo>({})

  const [recursoSelecionadoId, setRecursoSelecionadoId] = useState<number | null>(null)

  // Form expediente
  const [diaSemana, setDiaSemana] = useState(0)
  const [horaInicio, setHoraInicio] = useState('09:00')
  const [horaFim, setHoraFim] = useState('18:00')
  const [pausaInicio, setPausaInicio] = useState('12:00')
  const [pausaFim, setPausaFim] = useState('13:00')
  const [comPausa, setComPausa] = useState(true)
  const [erroExp, setErroExp] = useState<string | null>(null)

  // Form bloqueio
  const [bloqInicio, setBloqInicio] = useState('')
  const [bloqFim, setBloqFim] = useState('')
  const [bloqMotivo, setBloqMotivo] = useState('')
  const [erroBloq, setErroBloq] = useState<string | null>(null)
  const [reservaConflito, setReservaConflito] = useState<number | null>(null)
  const [erroAtivacao, setErroAtivacao] = useState<string | null>(null)
  const [erroRecurso, setErroRecurso] = useState<string | null>(null)

  const recursosQuery = useQuery({
    queryKey: ['recursos'],
    queryFn: listarRecursos,
    enabled: !modoDemo,
  })
  const locaisQuery = useQuery({ queryKey: ['locais'], queryFn: listarLocais, enabled: !modoDemo })
  const servicosQuery = useQuery({
    queryKey: ['tipos-atendimento'],
    queryFn: listarTiposAtendimento,
    enabled: !modoDemo,
  })
  const organizacao = useQuery({
    queryKey: ['organizacao'], queryFn: buscarOrganizacaoApi, enabled: !modoDemo,
  })
  const fuso = organizacao.data?.fuso_horario

  const recursos = recursosQuery.data ?? []
  const recursoAtual: Recurso | null =
    recursos.find((r) => r.id === recursoSelecionadoId) ?? recursos[0] ?? null

  const bloqueiosQuery = useQuery({
    queryKey: ['bloqueios', recursoAtual?.id],
    queryFn: () => listarBloqueios(recursoAtual!.id),
    enabled: !modoDemo && Boolean(recursoAtual?.id),
  })

  const criarRecursoMut = useMutation({
    mutationFn: criarRecurso,
    onSuccess: (criado) => {
      void queryClient.invalidateQueries({ queryKey: ['recursos'] })
      void queryClient.invalidateQueries({ queryKey: ['locais'] })
      setFormRecursoAberto(false)
      setNomeRecurso('')
      setDescricaoRecurso('')
      setServicosIds([])
      setErrosRecurso({})
      setRecursoSelecionadoId(criado.id)
    },
    onError: (erro) => setErrosRecurso(extrairErrosDeCampo(erro)),
  })

  const ativarAgendaMut = useMutation({
    mutationFn: ativarAgendaRecurso,
    onSuccess: () => {
      setErroAtivacao(null)
      void queryClient.invalidateQueries({ queryKey: ['recursos'] })
      void queryClient.invalidateQueries({ queryKey: ['locais'] })
    },
    onError: (erro) => setErroAtivacao(primeiraMensagemDeErro(erro)),
  })

  const alternarAtivoMut = useMutation({
    mutationFn: ({ id, ativo }: { id: number; ativo: boolean }) => alternarAtivoRecurso(id, ativo),
    onSuccess: () => {
      setErroRecurso(null)
      void queryClient.invalidateQueries({ queryKey: ['recursos'] })
    },
    onError: (erro) => setErroRecurso(primeiraMensagemDeErro(erro)),
  })

  const criarExpMut = useMutation({
    mutationFn: criarExpediente,
    onSuccess: () => {
      setErroExp(null)
      void queryClient.invalidateQueries({ queryKey: ['recursos'] })
    },
    onError: (erro) => setErroExp(primeiraMensagemDeErro(erro)),
  })

  const removerExpMut = useMutation({
    mutationFn: removerExpediente,
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['recursos'] }),
    onError: (erro) => setErroExp(primeiraMensagemDeErro(erro)),
  })

  const criarBloqMut = useMutation({
    mutationFn: criarBloqueio,
    onSuccess: () => {
      setErroBloq(null)
      setReservaConflito(null)
      setBloqInicio('')
      setBloqFim('')
      setBloqMotivo('')
      void queryClient.invalidateQueries({ queryKey: ['bloqueios'] })
    },
    onError: (erro) => {
      setErroBloq(primeiraMensagemDeErro(erro))
      const id = isAxiosError(erro) ? Number(erro.response?.data?.reserva_conflito_id) : 0
      setReservaConflito(Number.isInteger(id) && id > 0 ? id : null)
    },
  })

  const liberarBloqMut = useMutation({
    mutationFn: liberarBloqueio,
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['bloqueios'] }),
    onError: (erro) => setErroBloq(primeiraMensagemDeErro(erro)),
  })

  const alterandoRecurso = ativarAgendaMut.isPending || criarExpMut.isPending || removerExpMut.isPending
    || criarBloqMut.isPending || liberarBloqMut.isPending || alternarAtivoMut.isPending

  function selecionarRecurso(id: number) {
    if (id === recursoAtual?.id) return
    setRecursoSelecionadoId(id)
    setErroBloq(null)
    setReservaConflito(null)
    setErroExp(null)
    setErroAtivacao(null)
    setErroRecurso(null)
    setBloqInicio('')
    setBloqFim('')
    setBloqMotivo('')
  }

  if (modoDemo) {
    return (
      <div className="space-y-4">
        <h1 className="font-display text-2xl font-semibold text-zinc-900">
          Recursos, Expediente & Bloqueios
        </h1>
        <div className="rounded-lg border border-[#e3e2dc] bg-white p-6 text-sm text-zinc-600">
          Esta tela opera sobre o motor de intervalos no PostgreSQL (profissionais/salas em paralelo,
          regras semanais com pausa de almoço e bloqueios com `ExclusionConstraint`). Entre com sua
          conta real conectada à API Django para configurar recursos e publicar o portal em{' '}
          <code className="font-mono-num rounded bg-zinc-100 px-1.5 py-0.5 text-xs">
            /agendar/&lt;slug&gt;
          </code>
          .
        </div>
      </div>
    )
  }

  function handleCriarRecurso(e: FormEvent) {
    e.preventDefault()
    if (!localId || !nomeRecurso.trim()) return
    criarRecursoMut.mutate({
      local: Number(localId),
      nome: nomeRecurso.trim(),
      tipo: tipoRecurso,
      descricao: descricaoRecurso.trim(),
      servicos: servicosIds,
    })
  }

  function handleCriarExpediente(e: FormEvent) {
    e.preventDefault()
    if (!recursoAtual) return
    criarExpMut.mutate({
      recurso: recursoAtual.id,
      dia_semana: diaSemana,
      hora_inicio: `${horaInicio}:00`,
      hora_fim: `${horaFim}:00`,
      pausa_inicio: comPausa && pausaInicio ? `${pausaInicio}:00` : null,
      pausa_fim: comPausa && pausaFim ? `${pausaFim}:00` : null,
    })
  }

  function handleCriarBloqueio(e: FormEvent) {
    e.preventDefault()
    if (!recursoAtual || !bloqInicio || !bloqFim || !fuso) return
    setReservaConflito(null)
    const inicio = instanteNoFuso(bloqInicio, fuso)
    const fim = instanteNoFuso(bloqFim, fuso)
    if (!inicio || !fim || fim <= inicio) {
      setErroBloq('Confira o início e o fim no fuso da agenda. O horário pode ser inválido ou ambíguo.')
      return
    }
    criarBloqMut.mutate({
      recurso: recursoAtual.id,
      inicio,
      fim,
      motivo: bloqMotivo,
    })
  }

  const locaisAtivos = (locaisQuery.data ?? []).filter((l) => l.ativo)
  const servicosAtivos = (servicosQuery.data ?? []).filter((s) => s.ativo)
  const bloqueios = bloqueiosQuery.data ?? []

  return (
    <div className="space-y-6">
      <CrudHeader
        titulo="Recursos, Expediente & Bloqueios"
        total={recursos.length}
        subtitulo="Cadastre profissionais ou salas reserváveis, defina expediente semanal com pausas e lance bloqueios operacionais."
        rotuloBotaoNovo="Novo recurso"
        onNovo={() => setFormRecursoAberto((a) => !a)}
      />

      {formRecursoAberto && (
        <form
          onSubmit={handleCriarRecurso}
          className="space-y-4 rounded-lg border border-[#e3e2dc] bg-white p-6"
        >
          <h2 className="font-display text-base font-semibold text-zinc-900">
            Cadastrar recurso reservável
          </h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <label className="block text-sm">
              <span className="mb-1 block text-xs font-medium text-zinc-700">Nome</span>
              <input
                type="text"
                required
                value={nomeRecurso}
                onChange={(e) => setNomeRecurso(e.target.value)}
                placeholder="Ex.: Barbeiro João ou Sala Boardroom"
                className="ring-brand w-full rounded-md border border-zinc-300 px-3 py-2 text-sm"
              />
            </label>
            <label className="block text-sm">
              <span className="mb-1 block text-xs font-medium text-zinc-700">Unidade / Local</span>
              <select
                required
                value={localId}
                onChange={(e) => setLocalId(e.target.value)}
                className="ring-brand w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm"
              >
                <option value="" disabled>
                  Selecione...
                </option>
                {locaisAtivos.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.nome}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-sm">
              <span className="mb-1 block text-xs font-medium text-zinc-700">Tipo</span>
              <select
                value={tipoRecurso}
                onChange={(e) => setTipoRecurso(e.target.value as TipoRecurso)}
                className="ring-brand w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm"
              >
                <option value="PROFISSIONAL">Profissional</option>
                <option value="ESPACO">Espaço / Sala</option>
              </select>
            </label>
          </div>

          <label className="block text-sm">
            <span className="mb-1 block text-xs font-medium text-zinc-700">
              Descrição (opcional)
            </span>
            <input
              type="text"
              value={descricaoRecurso}
              onChange={(e) => setDescricaoRecurso(e.target.value)}
              className="ring-brand w-full rounded-md border border-zinc-300 px-3 py-2 text-sm"
            />
          </label>

          {servicosAtivos.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-zinc-700">
                Serviços habilitados (deixe desmarcado para aceitar todos)
              </p>
              <div className="flex flex-wrap gap-2">
                {servicosAtivos.map((s) => {
                  const marcado = servicosIds.includes(s.id)
                  return (
                    <button
                      key={s.id}
                      type="button"
                      aria-pressed={marcado}
                      onClick={() =>
                        setServicosIds((atual) =>
                          marcado ? atual.filter((x) => x !== s.id) : [...atual, s.id],
                        )
                      }
                      className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                        marcado
                          ? 'border-brand bg-brand-soft text-brand'
                          : 'border-[#e3e2dc] bg-[#fafaf8] text-zinc-700'
                      }`}
                    >
                      {s.nome} ({s.duracao_minutos}m)
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          {Object.keys(errosRecurso).length > 0 && (
            <p role="alert" className="text-xs text-rose-700">
              {Object.values(errosRecurso).flat()[0]}
            </p>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setFormRecursoAberto(false)}
              className="rounded-md px-3 py-2 text-xs text-zinc-600 hover:bg-zinc-100"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={criarRecursoMut.isPending}
              className="bg-brand rounded-md px-4 py-2 text-xs font-medium disabled:opacity-45"
            >
              {criarRecursoMut.isPending ? 'Salvando...' : 'Salvar recurso'}
            </button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Lista de recursos */}
        <div className="space-y-2.5 lg:col-span-4">
          <CrudErroBanner mensagem={erroRecurso} onFechar={() => setErroRecurso(null)} />
          {recursosQuery.isLoading ? (
            <p className="text-xs text-zinc-500">Carregando recursos...</p>
          ) : recursos.length === 0 ? (
            <div className="rounded-lg border border-dashed border-[#cfcec6] bg-white p-6 text-center text-xs text-zinc-500">
              Nenhum recurso cadastrado ainda.
            </div>
          ) : (
            recursos.map((r) => {
              const ativo = recursoAtual?.id === r.id
              return (
                <div
                  key={r.id}
                  className={`rounded-lg border p-4 transition-colors ${
                    ativo
                      ? 'border-brand bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04)]'
                      : 'border-[#e3e2dc] bg-[#fafaf8] hover:bg-white'
                  }`}
                >
                  <button type="button" aria-pressed={ativo} disabled={alterandoRecurso}
                    onClick={() => selecionarRecurso(r.id)}
                    className="flex w-full items-start justify-between gap-2 rounded text-left focus-visible:outline-2">
                    <span>
                      <span className="block text-sm font-semibold text-zinc-900">{r.nome}</span>
                      <span className="block text-xs text-zinc-500">
                        {r.tipo_display} · {r.local_nome}
                      </span>
                    </span>
                    <StatusAtivoBadge ativo={r.ativo} />
                  </button>
                  <div className="mt-2.5 flex items-center justify-between text-[11px] text-zinc-500">
                    <span>{r.expedientes.length} dia(s) com expediente</span>
                    <button
                      type="button"
                      aria-label={`${r.ativo ? 'Desativar' : 'Reativar'} ${r.nome}`}
                      disabled={alterandoRecurso}
                      onClick={() => alternarAtivoMut.mutate({ id: r.id, ativo: !r.ativo })}
                      className="font-medium underline hover:text-zinc-900"
                    >
                      {r.ativo ? 'Desativar' : 'Reativar'}
                    </button>
                  </div>
                </div>
              )
            })
          )}
        </div>

        {/* Painel de Expediente + Bloqueios do recurso selecionado */}
        <div className="space-y-6 lg:col-span-8">
          {!recursoAtual ? (
            <div className="rounded-lg border border-[#e3e2dc] bg-white p-8 text-center text-xs text-zinc-500">
              Cadastre ou selecione um recurso à esquerda para gerenciar expediente e bloqueios.
            </div>
          ) : (
            <>
              {!recursoAtual.agenda_intervalos && (
                <div className="space-y-2 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
                  <p>Esta unidade ainda usa a grade legada. Ative a agenda de reservas após resolver ou migrar os atendimentos futuros.</p>
                  <button type="button" disabled={ativarAgendaMut.isPending}
                    className="rounded border border-amber-400 px-3 py-1.5 font-medium disabled:opacity-50"
                    onClick={() => ativarAgendaMut.mutate(recursoAtual.id)}>
                    Ativar agenda de reservas
                  </button>
                  <CrudErroBanner mensagem={erroAtivacao} onFechar={() => setErroAtivacao(null)} />
                </div>
              )}
              {/* Expediente Semanal */}
              <section className="space-y-4 rounded-lg border border-[#e3e2dc] bg-white p-5">
                <div className="border-b border-[#efeee9] pb-3">
                  <h2 className="font-display text-base font-semibold text-zinc-900">
                    Expediente semanal — {recursoAtual.nome}
                  </h2>
                </div>

                <form onSubmit={handleCriarExpediente} className="grid grid-cols-2 gap-3 sm:grid-cols-6">
                  <label className="col-span-2 block">
                    <span className="mb-1 block text-[11px] font-medium text-zinc-600">Dia</span>
                    <select
                      value={diaSemana}
                      onChange={(e) => setDiaSemana(Number(e.target.value))}
                      className="ring-brand w-full rounded-md border border-zinc-300 bg-white px-2.5 py-1.5 text-xs"
                    >
                      {DIAS_SEMANA.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.rotulo}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-[11px] font-medium text-zinc-600">Início</span>
                    <input
                      type="time"
                      value={horaInicio}
                      onChange={(e) => setHoraInicio(e.target.value)}
                      className="ring-brand font-mono-num w-full rounded-md border border-zinc-300 px-2 py-1.5 text-xs"
                    />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-[11px] font-medium text-zinc-600">Fim</span>
                    <input
                      type="time"
                      value={horaFim}
                      onChange={(e) => setHoraFim(e.target.value)}
                      className="ring-brand font-mono-num w-full rounded-md border border-zinc-300 px-2 py-1.5 text-xs"
                    />
                  </label>
                  {comPausa && (
                    <>
                      <label className="block">
                        <span className="mb-1 block text-[11px] font-medium text-zinc-600">
                          Pausa ini
                        </span>
                        <input
                          type="time"
                          value={pausaInicio}
                          onChange={(e) => setPausaInicio(e.target.value)}
                          className="ring-brand font-mono-num w-full rounded-md border border-zinc-300 px-2 py-1.5 text-xs"
                        />
                      </label>
                      <label className="block">
                        <span className="mb-1 block text-[11px] font-medium text-zinc-600">
                          Pausa fim
                        </span>
                        <input
                          type="time"
                          value={pausaFim}
                          onChange={(e) => setPausaFim(e.target.value)}
                          className="ring-brand font-mono-num w-full rounded-md border border-zinc-300 px-2 py-1.5 text-xs"
                        />
                      </label>
                    </>
                  )}
                  <div className="col-span-2 flex items-center justify-between gap-2 sm:col-span-6">
                    <label className="inline-flex items-center gap-2 text-xs text-zinc-600">
                      <input
                        type="checkbox"
                        checked={comPausa}
                        onChange={(e) => setComPausa(e.target.checked)}
                        className="accent-[var(--brand)]"
                      />
                      Incluir pausa de almoço
                    </label>
                    <button
                      type="submit"
                      disabled={criarExpMut.isPending}
                      className="bg-brand rounded-md px-3.5 py-1.5 text-xs font-medium"
                    >
                      Adicionar dia
                    </button>
                  </div>
                </form>

                <CrudErroBanner mensagem={erroExp} onFechar={() => setErroExp(null)} />

                {recursoAtual.expedientes.length === 0 ? (
                  <p className="text-xs text-zinc-400">Nenhum dia configurado ainda.</p>
                ) : (
                  <div className="divide-y divide-[#efeee9] rounded-md border border-[#efeee9]">
                    {recursoAtual.expedientes.map((exp) => (
                      <div
                        key={exp.id}
                        className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs"
                      >
                        <span className="font-medium text-zinc-800">{exp.dia_semana_display}</span>
                        <span className="font-mono-num text-zinc-600">
                          {exp.hora_inicio.slice(0, 5)} – {exp.hora_fim.slice(0, 5)}
                          {exp.pausa_inicio && exp.pausa_fim
                            ? ` (pausa ${exp.pausa_inicio.slice(0, 5)}–${exp.pausa_fim.slice(0, 5)})`
                            : ''}
                        </span>
                        <button
                          type="button"
                          onClick={() => removerExpMut.mutate(exp.id)}
                          className="text-zinc-500 underline hover:text-rose-700"
                        >
                          Remover
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Bloqueios */}
              <section className="space-y-4 rounded-lg border border-[#e3e2dc] bg-white p-5">
                <div className="border-b border-[#efeee9] pb-3">
                  <h2 className="font-display text-base font-semibold text-zinc-900">
                    Bloqueios pontuais (folgas, feriados, manutenção)
                  </h2>
                  {fuso && <p className="mt-1 text-xs text-zinc-600">Horários em {fuso.replaceAll('_', ' ')}.</p>}
                </div>
                {organizacao.error && (
                  <p role="alert" className="text-xs text-rose-800">
                    Não foi possível carregar o fuso da organização. <button type="button" className="underline" onClick={() => void organizacao.refetch()}>Tentar novamente</button>
                  </p>
                )}

                <form onSubmit={handleCriarBloqueio} className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <label className="block">
                    <span className="mb-1 block text-[11px] font-medium text-zinc-600">Início</span>
                    <input
                      type="datetime-local"
                      required
                      value={bloqInicio}
                      onChange={(e) => setBloqInicio(e.target.value)}
                      className="ring-brand font-mono-num w-full rounded-md border border-zinc-300 px-2.5 py-1.5 text-xs"
                    />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-[11px] font-medium text-zinc-600">Fim</span>
                    <input
                      type="datetime-local"
                      required
                      value={bloqFim}
                      onChange={(e) => setBloqFim(e.target.value)}
                      className="ring-brand font-mono-num w-full rounded-md border border-zinc-300 px-2.5 py-1.5 text-xs"
                    />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-[11px] font-medium text-zinc-600">Motivo</span>
                    <input
                      type="text"
                      value={bloqMotivo}
                      onChange={(e) => setBloqMotivo(e.target.value)}
                      placeholder="Ex.: Tarde de folga"
                      className="ring-brand w-full rounded-md border border-zinc-300 px-2.5 py-1.5 text-xs"
                    />
                  </label>
                  <div className="flex justify-end sm:col-span-3">
                    <button
                      type="submit"
                      disabled={criarBloqMut.isPending || !fuso || !recursoAtual.agenda_intervalos}
                      className="bg-brand rounded-md px-3.5 py-1.5 text-xs font-medium"
                    >
                      Bloquear janela
                    </button>
                  </div>
                </form>

                <CrudErroBanner mensagem={erroBloq} onFechar={() => {
                  setErroBloq(null)
                  setReservaConflito(null)
                }} />
                {reservaConflito && <Link className="inline-block text-sm text-brand underline" to={`/reservas?reserva=${reservaConflito}`}>Ver reserva que impede o bloqueio</Link>}

                {bloqueios.length === 0 ? (
                  <p className="text-xs text-zinc-400">Nenhum bloqueio ativo para este recurso.</p>
                ) : (
                  <div className="divide-y divide-[#efeee9] rounded-md border border-[#efeee9]">
                    {bloqueios.map((b) => (
                      <div
                        key={b.id}
                        className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs"
                      >
                        <div>
                          <span className="font-mono-num font-medium text-zinc-800">
                            {fuso ? `${dataHoraNoFuso(b.inicio, fuso)} → ${dataHoraNoFuso(b.fim, fuso)}` : 'Horário indisponível'}
                          </span>
                          {b.motivo && <span className="ml-2 text-zinc-500">· {b.motivo}</span>}
                        </div>
                        <button
                          type="button"
                          onClick={() => liberarBloqMut.mutate(b.id)}
                          className="font-medium text-zinc-600 underline hover:text-zinc-900"
                        >
                          Liberar
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
