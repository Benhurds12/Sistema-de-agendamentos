import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  alterarStatusAtendimento,
  atualizarObservacoesAtendimento,
  buscarIndicadores,
  listarAtendimentos,
  type Atendimento,
  type FiltrosAtendimento,
  type StatusAtendimento,
} from '../api/atendimentos'
import { primeiraMensagemDeErro } from '../api/errors'
import { listarLocais } from '../api/locais'
import { listarTiposAtendimento } from '../api/tiposAtendimento'
import { AtendimentoModal } from '../components/AtendimentoModal'
import { ChevronLeftIcon, ChevronRightIcon, SearchIcon } from '../components/Icons'
import { StatusBadge } from '../components/StatusBadge'
import { useBrand } from '../context/BrandContext'
import {
  AGENDA_TIME_ZONE_LABEL,
  adicionarDiasChave,
  chaveDiaAgenda,
  formatarDataAgenda,
  formatarHoraAgenda,
  inicioSemanaChave,
  rotuloDiaCurtoYYYYMMDD,
} from '../utils/agendaTime'

const OPCOES_STATUS: { value: StatusAtendimento; label: string }[] = [
  { value: 'PENDENTE', label: 'Pendente' },
  { value: 'REALIZADO', label: 'Realizado' },
  { value: 'CANCELADO', label: 'Cancelado' },
  { value: 'NAO_COMPARECEU', label: 'Não compareceu' },
]

const FILTROS_VAZIOS: FiltrosAtendimento = {
  status: '',
  local: '',
  tipo: '',
  cliente_nome: '',
  ordering: '',
}

const OPCOES_ORDENACAO: { value: string; label: string }[] = [
  { value: '', label: 'Mais recentes primeiro' },
  { value: 'data_hora', label: 'Mais antigos primeiro' },
]

function iniciais(nome: string): string {
  const partes = nome.trim().split(/\s+/)
  if (partes.length === 1) return partes[0].slice(0, 2).toUpperCase()
  return `${partes[0][0]}${partes[partes.length - 1][0]}`.toUpperCase()
}

const BORDA_STATUS: Record<StatusAtendimento, string> = {
  PENDENTE: 'border-l-amber-500 bg-amber-50/40',
  REALIZADO: 'border-l-emerald-600 bg-emerald-50/40',
  CANCELADO: 'border-l-rose-500 bg-rose-50/40 opacity-85',
  NAO_COMPARECEU: 'border-l-zinc-400 bg-zinc-50 opacity-85',
}

export function AgendamentosPage() {
  const queryClient = useQueryClient()
  const { vocabulario } = useBrand()
  const [filtros, setFiltros] = useState<FiltrosAtendimento>(FILTROS_VAZIOS)
  const [modoVisao, setModoVisao] = useState<'lista' | 'semana'>('lista')
  const [semanaOffset, setSemanaOffset] = useState(0)
  const [diaMobileIdx, setDiaMobileIdx] = useState<number>(() => {
    const hoje = new Date().getDay()
    return hoje === 0 ? 6 : hoje - 1
  })
  const [atendimentoSelecionadoId, setAtendimentoSelecionadoId] = useState<number | null>(null)
  const [erroAcaoTabela, setErroAcaoTabela] = useState<string | null>(null)
  const [erroDrawerStatus, setErroDrawerStatus] = useState<string | null>(null)
  const [erroDrawerObs, setErroDrawerObs] = useState<string | null>(null)

  const locaisQuery = useQuery({ queryKey: ['locais'], queryFn: listarLocais })
  const tiposQuery = useQuery({ queryKey: ['tipos-atendimento'], queryFn: listarTiposAtendimento })

  const atendimentosQuery = useQuery({
    queryKey: ['atendimentos', filtros],
    queryFn: () => listarAtendimentos(filtros),
  })

  const indicadoresQuery = useQuery({
    queryKey: ['indicadores', filtros],
    queryFn: () => buscarIndicadores(filtros),
  })

  const alterarStatusMutation = useMutation({
    mutationFn: ({
      id,
      status,
      motivo,
      descricao,
    }: {
      id: number
      status: StatusAtendimento
      motivo?: string
      descricao?: string
      origem: 'tabela' | 'drawer'
    }) => alterarStatusAtendimento(id, { status, motivo, descricao }),
    onSuccess: (atualizado, variaveis) => {
      setErroAcaoTabela(null)
      setErroDrawerStatus(null)
      queryClient.setQueriesData<Atendimento[]>({ queryKey: ['atendimentos'] }, (lista) =>
        lista?.map((item) => (item.id === atualizado.id ? atualizado : item)),
      )
      void queryClient.invalidateQueries({ queryKey: ['atendimentos'] })
      void queryClient.invalidateQueries({ queryKey: ['indicadores'] })
      if (variaveis.origem === 'drawer') {
        setAtendimentoSelecionadoId((atualId) => (atualId === atualizado.id ? null : atualId))
      }
    },
    onError: (erro, variaveis) => {
      const msg = primeiraMensagemDeErro(erro)
      if (variaveis.origem === 'drawer') {
        setErroDrawerStatus(msg)
      } else {
        setErroAcaoTabela(msg)
      }
    },
  })

  const atualizarObservacoesMutation = useMutation({
    mutationFn: ({
      id,
      motivo,
      descricao,
    }: {
      id: number
      motivo?: string
      descricao?: string
    }) => atualizarObservacoesAtendimento(id, { motivo, descricao }),
    onSuccess: (atendimentoAtualizado) => {
      setErroDrawerObs(null)
      // Atualiza no cache pelo ID retornado sem sobrescrever qual drawer esta aberto
      queryClient.setQueriesData<Atendimento[]>({ queryKey: ['atendimentos'] }, (lista) =>
        lista?.map((item) => (item.id === atendimentoAtualizado.id ? atendimentoAtualizado : item)),
      )
      void queryClient.invalidateQueries({ queryKey: ['atendimentos'] })
    },
    onError: (erro) => {
      setErroDrawerObs(primeiraMensagemDeErro(erro))
    },
  })

  const atendimentos = atendimentosQuery.data ?? []
  const indicadores = indicadoresQuery.data
  const locais = locaisQuery.data ?? []
  const tipos = tiposQuery.data ?? []

  const atendimentoSelecionado = useMemo(
    () =>
      atendimentoSelecionadoId !== null
        ? (atendimentosQuery.data?.find((a) => a.id === atendimentoSelecionadoId) ?? null)
        : null,
    [atendimentoSelecionadoId, atendimentosQuery.data],
  )

  const hojeChave = chaveDiaAgenda(new Date())

  const diasSemanaChaves = useMemo(() => {
    const inicio = adicionarDiasChave(inicioSemanaChave(hojeChave), semanaOffset * 7)
    return Array.from({ length: 7 }, (_, i) => adicionarDiasChave(inicio, i))
  }, [hojeChave, semanaOffset])

  const atendimentosPorDia = useMemo(() => {
    const mapa = new Map<string, Atendimento[]>()
    for (const a of atendimentosQuery.data ?? []) {
      const k = chaveDiaAgenda(a.data_hora)
      const lista = mapa.get(k) ?? []
      lista.push(a)
      mapa.set(k, lista)
    }
    for (const lista of mapa.values()) {
      lista.sort((a, b) => new Date(a.data_hora).getTime() - new Date(b.data_hora).getTime())
    }
    return mapa
  }, [atendimentosQuery.data])

  const temFiltroAtivo = Boolean(
    filtros.status || filtros.local || filtros.tipo || filtros.cliente_nome || filtros.ordering,
  )

  function abrirDetalhes(id: number) {
    setErroDrawerStatus(null)
    setErroDrawerObs(null)
    setAtendimentoSelecionadoId(id)
  }

  function alternarFiltroStatus(statusAlvo: string) {
    setFiltros((atual) => ({
      ...atual,
      status: atual.status === statusAlvo ? '' : statusAlvo,
    }))
  }

  const chaveDiaMobile = diasSemanaChaves[diaMobileIdx] ?? diasSemanaChaves[0]
  const itensDiaMobile = atendimentosPorDia.get(chaveDiaMobile) ?? []

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-zinc-900">
            {vocabulario.agendamentoPlural}
          </h1>
          <p className="mt-0.5 text-sm text-zinc-500">
            Acompanhamento operacional, indicadores sincronizados e atualização de status ·{' '}
            <span className="text-xs text-zinc-400">{AGENDA_TIME_ZONE_LABEL}</span>
          </p>
        </div>

        <div
          role="group"
          aria-label="Modo de visualização"
          className="inline-flex rounded-md border border-[#e3e2dc] bg-[#f0efe9] p-0.5 text-xs font-medium"
        >
          <button
            type="button"
            aria-pressed={modoVisao === 'lista'}
            onClick={() => setModoVisao('lista')}
            className={`rounded px-3 py-1.5 transition-colors ${
              modoVisao === 'lista'
                ? 'bg-white text-zinc-900 shadow-[0_1px_2px_rgba(0,0,0,0.05)]'
                : 'text-zinc-600 hover:text-zinc-900'
            }`}
          >
            Lista operacional
          </button>
          <button
            type="button"
            aria-pressed={modoVisao === 'semana'}
            onClick={() => setModoVisao('semana')}
            className={`rounded px-3 py-1.5 transition-colors ${
              modoVisao === 'semana'
                ? 'bg-white text-zinc-900 shadow-[0_1px_2px_rgba(0,0,0,0.05)]'
                : 'text-zinc-600 hover:text-zinc-900'
            }`}
          >
            Agenda semanal
          </button>
        </div>
      </div>

      {/* Faixa de indicadores */}
      <div className="grid grid-cols-2 overflow-hidden rounded-lg border border-[#e3e2dc] bg-white sm:grid-cols-5 sm:divide-x sm:divide-[#e3e2dc]">
        <MetricCell
          titulo="Total no recorte"
          valor={indicadores?.total}
          carregando={indicadoresQuery.isLoading}
          ativo={filtros.status === ''}
          corBarra="bg-zinc-900"
          onClick={() => setFiltros((f) => ({ ...f, status: '' }))}
        />
        <MetricCell
          titulo="Pendentes"
          valor={indicadores?.pendentes}
          carregando={indicadoresQuery.isLoading}
          ativo={filtros.status === 'PENDENTE'}
          corBarra="bg-amber-500"
          corValor="text-amber-700"
          onClick={() => alternarFiltroStatus('PENDENTE')}
        />
        <MetricCell
          titulo="Realizados"
          valor={indicadores?.realizados}
          carregando={indicadoresQuery.isLoading}
          ativo={filtros.status === 'REALIZADO'}
          corBarra="bg-emerald-600"
          corValor="text-emerald-700"
          onClick={() => alternarFiltroStatus('REALIZADO')}
        />
        <MetricCell
          titulo="Cancelados"
          valor={indicadores?.cancelados}
          carregando={indicadoresQuery.isLoading}
          ativo={filtros.status === 'CANCELADO'}
          corBarra="bg-rose-500"
          corValor="text-rose-700"
          onClick={() => alternarFiltroStatus('CANCELADO')}
        />
        <MetricCell
          titulo="Não compareceu"
          valor={indicadores?.nao_compareceram}
          carregando={indicadoresQuery.isLoading}
          ativo={filtros.status === 'NAO_COMPARECEU'}
          corBarra="bg-zinc-400"
          corValor="text-zinc-600"
          onClick={() => alternarFiltroStatus('NAO_COMPARECEU')}
        />
      </div>

      {/* Barra de filtros */}
      <div className="flex flex-wrap items-center gap-2.5 rounded-lg border border-[#e3e2dc] bg-white p-3">
        <div className="relative min-w-52 flex-1">
          <SearchIcon
            aria-hidden="true"
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400"
          />
          <input
            type="text"
            aria-label={`Buscar por nome de ${vocabulario.clienteSingular.toLowerCase()}`}
            placeholder={`Buscar por nome de ${vocabulario.clienteSingular.toLowerCase()}...`}
            value={filtros.cliente_nome}
            onChange={(e) => setFiltros({ ...filtros, cliente_nome: e.target.value })}
            className="ring-brand w-full rounded-md border border-zinc-200 bg-[#fafaf8] py-1.5 pl-9 pr-3 text-sm text-zinc-900 placeholder:text-zinc-400 focus:bg-white"
          />
        </div>

        <select
          aria-label="Filtrar por status"
          value={filtros.status}
          onChange={(e) => setFiltros({ ...filtros, status: e.target.value })}
          className="ring-brand rounded-md border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700"
        >
          <option value="">Todos os status</option>
          {OPCOES_STATUS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>

        <select
          aria-label={`Filtrar por ${vocabulario.localSingular.toLowerCase()}`}
          value={filtros.local}
          onChange={(e) => setFiltros({ ...filtros, local: e.target.value })}
          className="ring-brand max-w-48 rounded-md border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700"
        >
          <option value="">Todos — {vocabulario.localPlural}</option>
          {locais.map((l) => (
            <option key={l.id} value={l.id}>
              {l.nome}
              {!l.ativo ? ' (inativo)' : ''}
            </option>
          ))}
        </select>

        <select
          aria-label={`Filtrar por ${vocabulario.tipoSingular.toLowerCase()}`}
          value={filtros.tipo}
          onChange={(e) => setFiltros({ ...filtros, tipo: e.target.value })}
          className="ring-brand max-w-48 rounded-md border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700"
        >
          <option value="">Todos — {vocabulario.tipoPlural}</option>
          {tipos.map((t) => (
            <option key={t.id} value={t.id}>
              {t.nome}
              {!t.ativo ? ' (inativo)' : ''}
            </option>
          ))}
        </select>

        {modoVisao === 'lista' && (
          <select
            aria-label="Ordenação"
            value={filtros.ordering}
            onChange={(e) => setFiltros({ ...filtros, ordering: e.target.value })}
            className="ring-brand rounded-md border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700"
          >
            {OPCOES_ORDENACAO.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        )}

        {temFiltroAtivo && (
          <button
            type="button"
            onClick={() => setFiltros(FILTROS_VAZIOS)}
            className="px-2 py-1 text-xs font-medium text-zinc-500 underline hover:text-zinc-900"
          >
            Limpar
          </button>
        )}
      </div>

      {erroAcaoTabela && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-800"
        >
          <span>{erroAcaoTabela}</span>
          <button
            type="button"
            onClick={() => setErroAcaoTabela(null)}
            className="font-medium underline"
          >
            Dispensar
          </button>
        </div>
      )}

      {/* Conteudo */}
      {atendimentosQuery.isLoading ? (
        <div className="space-y-2 rounded-lg border border-[#e3e2dc] bg-white p-6">
          <div className="h-4 w-48 animate-pulse rounded bg-zinc-100" />
          <div className="h-10 w-full animate-pulse rounded bg-zinc-100" />
          <div className="h-10 w-full animate-pulse rounded bg-zinc-100" />
        </div>
      ) : atendimentosQuery.isError ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"
        >
          <span>{primeiraMensagemDeErro(atendimentosQuery.error)}</span>
          <button
            type="button"
            onClick={() => void atendimentosQuery.refetch()}
            className="rounded border border-rose-300 bg-white px-3 py-1 text-xs font-semibold text-rose-800 hover:bg-rose-50"
          >
            Tentar novamente
          </button>
        </div>
      ) : modoVisao === 'lista' ? (
        atendimentos.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-[#cfcec6] bg-white px-6 py-14 text-center">
            <p className="text-sm font-medium text-zinc-800">
              Nenhum registro encontrado para os filtros atuais.
            </p>
            <p className="mt-1 text-xs text-zinc-500">
              {temFiltroAtivo
                ? 'Tente limpar os filtros ou alterar o termo de busca.'
                : `Crie uma grade de horários e faça o primeiro agendamento de ${vocabulario.agendamentoSingular.toLowerCase()}.`}
            </p>
            {!temFiltroAtivo && (
              <Link
                to="/agendamentos/novo"
                className="bg-brand mt-4 rounded-md px-3.5 py-2 text-xs font-medium"
              >
                {vocabulario.novoAgendamento}
              </Link>
            )}
          </div>
        ) : (
          <>
            {/* Lista compacta no mobile (sem rolagem horizontal) */}
            <div className="space-y-2.5 md:hidden">
              {atendimentos.map((atendimento) => (
                <div
                  key={atendimento.id}
                  className="space-y-2.5 rounded-lg border border-[#e3e2dc] bg-white p-4"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-zinc-900">
                        {atendimento.cliente_nome}
                      </p>
                      <p className="mt-0.5 truncate text-xs text-zinc-500">
                        {atendimento.tipo_nome} · {atendimento.local_nome}
                      </p>
                    </div>
                    <div className="font-mono-num shrink-0 text-right text-xs font-semibold text-zinc-800">
                      <div>{formatarDataAgenda(atendimento.data_hora)}</div>
                      <div className="text-[11px] font-normal text-zinc-500">
                        {formatarHoraAgenda(atendimento.data_hora)}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2 border-t border-[#efeee9] pt-2.5">
                    {atendimento.transicoes_permitidas.length > 0 ? (
                      <select
                        aria-label={`Alterar status de ${atendimento.cliente_nome}`}
                        value={atendimento.status}
                        onChange={(e) =>
                          alterarStatusMutation.mutate({
                            id: atendimento.id,
                            status: e.target.value as StatusAtendimento,
                            origem: 'tabela',
                          })
                        }
                        className="ring-brand rounded border border-zinc-200 bg-white px-2 py-1 text-xs font-medium text-zinc-800"
                      >
                        <option value={atendimento.status}>
                          {atendimento.status_display === 'Nao compareceu'
                            ? 'Não compareceu'
                            : atendimento.status_display}
                        </option>
                        {atendimento.transicoes_permitidas.map((status) => (
                          <option key={status} value={status}>
                            {OPCOES_STATUS.find((o) => o.value === status)?.label ?? status}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <StatusBadge
                        status={atendimento.status}
                        label={atendimento.status_display}
                      />
                    )}
                    <button
                      type="button"
                      onClick={() => abrirDetalhes(atendimento.id)}
                      className="rounded border border-[#e3e2dc] bg-white px-2.5 py-1 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
                    >
                      Detalhes
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* Tabela completa em md+ */}
            <div className="hidden overflow-x-auto rounded-lg border border-[#e3e2dc] bg-white md:block">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-[#e3e2dc] bg-[#fafaf8] text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                  <tr>
                    <th className="px-4 py-3">{vocabulario.clienteSingular}</th>
                    <th className="px-4 py-3">{vocabulario.localSingular}</th>
                    <th className="px-4 py-3">{vocabulario.tipoSingular}</th>
                    <th className="px-4 py-3">Data / Horário</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#efeee9]">
                  {atendimentos.map((atendimento) => (
                    <tr key={atendimento.id} className="transition-colors hover:bg-[#fafaf8]">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2.5">
                          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[#e3e2dc] bg-[#f4f3ee] text-[11px] font-semibold text-zinc-700">
                            {iniciais(atendimento.cliente_nome)}
                          </span>
                          <span className="font-medium text-zinc-900">
                            {atendimento.cliente_nome}
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs text-zinc-700">{atendimento.local_nome}</td>
                      <td className="px-4 py-3 text-xs text-zinc-700">{atendimento.tipo_nome}</td>
                      <td className="px-4 py-3">
                        <div className="font-mono-num text-xs font-medium text-zinc-900">
                          {formatarDataAgenda(atendimento.data_hora)}
                        </div>
                        <div className="font-mono-num text-[11px] text-zinc-500">
                          {formatarHoraAgenda(atendimento.data_hora)}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        {atendimento.transicoes_permitidas.length > 0 ? (
                          <select
                            aria-label={`Alterar status de ${atendimento.cliente_nome}`}
                            value={atendimento.status}
                            onChange={(e) =>
                              alterarStatusMutation.mutate({
                                id: atendimento.id,
                                status: e.target.value as StatusAtendimento,
                                origem: 'tabela',
                              })
                            }
                            className="ring-brand rounded border border-zinc-200 bg-white px-2 py-1 text-xs font-medium text-zinc-800"
                          >
                            <option value={atendimento.status}>
                              {atendimento.status_display === 'Nao compareceu'
                                ? 'Não compareceu'
                                : atendimento.status_display}
                            </option>
                            {atendimento.transicoes_permitidas.map((status) => (
                              <option key={status} value={status}>
                                {OPCOES_STATUS.find((o) => o.value === status)?.label ?? status}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <StatusBadge
                            status={atendimento.status}
                            label={atendimento.status_display}
                          />
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => abrirDetalhes(atendimento.id)}
                          className="rounded border border-[#e3e2dc] bg-white px-2.5 py-1 text-xs font-medium text-zinc-700 transition-colors hover:border-zinc-300 hover:bg-zinc-50"
                        >
                          Detalhes
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )
      ) : (
        /* Visao Agenda Semanal */
        <div className="overflow-hidden rounded-lg border border-[#e3e2dc] bg-white">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e3e2dc] bg-[#fafaf8] px-4 py-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-label="Semana anterior"
                onClick={() => setSemanaOffset((s) => s - 1)}
                className="rounded border border-[#e3e2dc] bg-white p-1 text-zinc-600 hover:bg-zinc-50"
              >
                <ChevronLeftIcon className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => setSemanaOffset(0)}
                className="rounded border border-[#e3e2dc] bg-white px-2.5 py-1 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
              >
                Semana atual
              </button>
              <button
                type="button"
                aria-label="Próxima semana"
                onClick={() => setSemanaOffset((s) => s + 1)}
                className="rounded border border-[#e3e2dc] bg-white p-1 text-zinc-600 hover:bg-zinc-50"
              >
                <ChevronRightIcon className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <p className="font-mono-num text-xs font-medium text-zinc-600">
              {rotuloDiaCurtoYYYYMMDD(diasSemanaChaves[0]).diaMes} —{' '}
              {rotuloDiaCurtoYYYYMMDD(diasSemanaChaves[6]).diaMes}
            </p>
          </div>

          {/* Mobile: seletor diario compacto em vez de 7 blocos altos empilhados */}
          <div className="md:hidden">
            <div className="grid grid-cols-7 border-b border-[#e3e2dc] bg-[#fafaf8]">
              {diasSemanaChaves.map((chave, idx) => {
                const { semana, dia } = rotuloDiaCurtoYYYYMMDD(chave)
                const qtd = (atendimentosPorDia.get(chave) ?? []).length
                const ativo = idx === diaMobileIdx
                const ehHoje = chave === hojeChave
                return (
                  <button
                    key={chave}
                    type="button"
                    aria-pressed={ativo}
                    onClick={() => setDiaMobileIdx(idx)}
                    className={`flex flex-col items-center py-2.5 text-center transition-colors ${
                      ativo
                        ? 'border-b-2 border-brand bg-white font-semibold text-zinc-900'
                        : 'text-zinc-500'
                    }`}
                  >
                    <span className="text-[10px] uppercase">{semana}</span>
                    <span
                      className={`font-mono-num mt-0.5 text-xs ${ehHoje ? 'text-brand font-bold' : ''}`}
                    >
                      {dia}
                    </span>
                    <span
                      className={`mt-1 h-1.5 w-1.5 rounded-full ${
                        qtd > 0 ? 'bg-brand' : 'bg-transparent'
                      }`}
                    />
                  </button>
                )
              })}
            </div>
            <div className="space-y-2 p-4">
              {itensDiaMobile.length === 0 ? (
                <p className="py-6 text-center text-xs text-zinc-400">
                  Nenhum registro neste dia.
                </p>
              ) : (
                itensDiaMobile.map((at) => (
                  <button
                    key={at.id}
                    type="button"
                    onClick={() => abrirDetalhes(at.id)}
                    className={`w-full rounded border border-[#e3e2dc] border-l-[3px] p-3 text-left ${BORDA_STATUS[at.status]}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono-num text-xs font-semibold text-zinc-900">
                        {formatarHoraAgenda(at.data_hora)}
                      </span>
                      <StatusBadge status={at.status} label={at.status_display} />
                    </div>
                    <p className="mt-1 text-sm font-medium text-zinc-900">{at.cliente_nome}</p>
                    <p className="text-xs text-zinc-500">
                      {at.tipo_nome} · {at.local_nome}
                    </p>
                  </button>
                ))
              )}
            </div>
          </div>

          {/* Desktop: grade de 7 colunas */}
          <div className="hidden grid-cols-7 divide-x divide-[#e3e2dc] md:grid">
            {diasSemanaChaves.map((chave) => {
              const { semana, dia } = rotuloDiaCurtoYYYYMMDD(chave)
              const itens = atendimentosPorDia.get(chave) ?? []
              const ehHoje = chave === hojeChave
              return (
                <div key={chave} className="flex min-h-[260px] flex-col">
                  <div
                    className={`flex flex-col items-start gap-0.5 border-b border-[#e3e2dc] px-3 py-2.5 ${
                      ehHoje ? 'bg-brand-soft' : 'bg-[#fafaf8]/60'
                    }`}
                  >
                    <span className="text-[11px] font-medium uppercase text-zinc-500">{semana}</span>
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`font-mono-num text-sm font-semibold ${
                          ehHoje ? 'text-brand' : 'text-zinc-800'
                        }`}
                      >
                        {dia}
                      </span>
                      {itens.length > 0 && (
                        <span className="font-mono-num rounded bg-zinc-200/70 px-1.5 text-[10px] font-medium text-zinc-600">
                          {itens.length}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex-1 space-y-2 p-2">
                    {itens.length === 0 ? (
                      <p className="py-6 text-center text-[11px] text-zinc-300">—</p>
                    ) : (
                      itens.map((at) => (
                        <button
                          key={at.id}
                          type="button"
                          onClick={() => abrirDetalhes(at.id)}
                          className={`w-full rounded border border-[#e3e2dc] border-l-[3px] p-2 text-left transition-shadow hover:shadow-xs ${BORDA_STATUS[at.status]}`}
                        >
                          <p className="font-mono-num text-[11px] font-semibold text-zinc-900">
                            {formatarHoraAgenda(at.data_hora)}
                          </p>
                          <p className="mt-0.5 truncate text-xs font-medium text-zinc-800">
                            {at.cliente_nome}
                          </p>
                          <p className="truncate text-[10px] text-zinc-500">{at.tipo_nome}</p>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {atendimentoSelecionado && (
        <AtendimentoModal
          key={atendimentoSelecionado.id}
          atendimento={atendimentoSelecionado}
          onClose={() => setAtendimentoSelecionadoId(null)}
          enviando={alterarStatusMutation.isPending}
          erroStatus={erroDrawerStatus}
          onConfirmar={(status, motivo, descricao) =>
            alterarStatusMutation.mutate({
              id: atendimentoSelecionado.id,
              status,
              motivo,
              descricao,
              origem: 'drawer',
            })
          }
          enviandoObservacoes={atualizarObservacoesMutation.isPending}
          erroObservacoes={erroDrawerObs}
          onSalvarObservacoes={(motivo, descricao) =>
            atualizarObservacoesMutation.mutate({
              id: atendimentoSelecionado.id,
              motivo,
              descricao,
            })
          }
        />
      )}
    </div>
  )
}

function MetricCell({
  titulo,
  valor,
  carregando,
  ativo,
  corBarra,
  corValor = 'text-zinc-900',
  onClick,
}: {
  titulo: string
  valor?: number
  carregando: boolean
  ativo: boolean
  corBarra: string
  corValor?: string
  onClick: () => void
}) {
  return (
    <button
      type="button"
      aria-pressed={ativo}
      onClick={onClick}
      className={`group relative px-4 py-3.5 text-left transition-colors hover:bg-[#fafaf8] ${
        ativo ? 'bg-[#fafaf8]' : 'bg-white'
      }`}
    >
      <span
        aria-hidden="true"
        className={`absolute inset-x-0 top-0 h-[2px] transition-opacity ${corBarra} ${
          ativo ? 'opacity-100' : 'opacity-20 group-hover:opacity-60'
        }`}
      />
      <p className="text-[11px] font-medium text-zinc-500">{titulo}</p>
      <p className={`font-mono-num mt-1 text-2xl font-semibold ${corValor}`}>
        {carregando ? '—' : (valor ?? 0)}
      </p>
    </button>
  )
}
