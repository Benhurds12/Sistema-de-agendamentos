import { useState } from 'react'
import type { Atendimento, StatusAtendimento } from '../api/atendimentos'
import { useBrand } from '../context/BrandContext'
import { formatarDataHoraAgenda } from '../utils/agendaTime'
import { Drawer } from './Drawer'
import { CloseIcon } from './Icons'
import { StatusBadge } from './StatusBadge'

const LABELS: Record<StatusAtendimento, string> = {
  PENDENTE: 'Pendente',
  REALIZADO: 'Realizado',
  CANCELADO: 'Cancelado',
  NAO_COMPARECEU: 'Não compareceu',
}

export function AtendimentoModal({
  atendimento,
  onClose,
  onConfirmar,
  onSalvarObservacoes,
  enviando,
  enviandoObservacoes,
  erroStatus,
  erroObservacoes,
}: {
  atendimento: Atendimento
  onClose: () => void
  onConfirmar: (status: StatusAtendimento, motivo: string, descricao: string) => void
  onSalvarObservacoes: (motivo: string | undefined, descricao: string | undefined) => void
  enviando: boolean
  enviandoObservacoes: boolean
  erroStatus?: string | null
  erroObservacoes?: string | null
}) {
  const { vocabulario } = useBrand()
  const [novoStatus, setNovoStatus] = useState<StatusAtendimento | ''>('')
  const [motivo, setMotivo] = useState('')
  const [descricao, setDescricao] = useState('')
  const [motivoObs, setMotivoObs] = useState(atendimento.motivo)
  const [descricaoObs, setDescricaoObs] = useState(atendimento.descricao)

  const podeAlterar = atendimento.transicoes_permitidas.length > 0
  const podeEditarMotivo = atendimento.status === 'CANCELADO'
  const podeEditarDescricao = atendimento.status === 'REALIZADO'
  const observacoesAlteradas =
    (podeEditarMotivo && motivoObs !== atendimento.motivo) ||
    (podeEditarDescricao && descricaoObs !== atendimento.descricao)

  function handleConfirmar() {
    if (!novoStatus) return
    onConfirmar(novoStatus, motivo, descricao)
  }

  function handleSalvarObservacoes() {
    onSalvarObservacoes(
      podeEditarMotivo ? motivoObs : undefined,
      podeEditarDescricao ? descricaoObs : undefined,
    )
  }

  const tituloId = `drawer-atendimento-${atendimento.id}`

  return (
    <Drawer
      aberto
      onClose={onClose}
      lado="direita"
      ariaLabelledBy={tituloId}
      className="w-full max-w-md border-l border-[#e3e2dc] bg-white shadow-2xl"
    >
      {/* Cabecalho */}
      <div className="flex items-start justify-between border-b border-[#e3e2dc] px-6 py-4">
        <div>
          <p className="font-mono-num text-[11px] font-medium uppercase tracking-wider text-zinc-500">
            Registro #{String(atendimento.id).padStart(4, '0')}
          </p>
          <h2 id={tituloId} className="font-display mt-0.5 text-lg font-semibold text-zinc-900">
            Detalhes de {vocabulario.agendamentoSingular.toLowerCase()}
          </h2>
        </div>
        <button
          type="button"
          aria-label="Fechar detalhes"
          onClick={onClose}
          className="rounded-md p-1.5 text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-900"
        >
          <CloseIcon className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      {/* Corpo */}
      <div className="flex-1 space-y-6 overflow-y-auto px-6 py-5">
        <div className="rounded-lg border border-[#e3e2dc] bg-[#fafaf8] p-4">
          <div className="mb-3 flex items-center justify-between border-b border-[#e3e2dc] pb-3">
            <span className="text-xs font-medium text-zinc-500">Status atual</span>
            <StatusBadge status={atendimento.status} label={atendimento.status_display} />
          </div>

          <dl className="space-y-2.5 text-sm">
            <Linha rotulo={vocabulario.clienteSingular} valor={atendimento.cliente_nome} />
            <Linha rotulo={vocabulario.localSingular} valor={atendimento.local_nome} />
            <Linha rotulo={vocabulario.tipoSingular} valor={atendimento.tipo_nome} />
            <Linha
              rotulo="Data e horário"
              valor={formatarDataHoraAgenda(atendimento.data_hora)}
              mono
            />
          </dl>
        </div>

        {!podeEditarDescricao && atendimento.descricao && (
          <div className="space-y-1">
            <p className="text-xs font-medium text-zinc-500">
              {vocabulario.observacaoInicialLabel}
            </p>
            <p className="rounded-md border border-[#e3e2dc] bg-white p-3 text-sm text-zinc-700">
              {atendimento.descricao}
            </p>
          </div>
        )}

        {(podeEditarMotivo || podeEditarDescricao) && (
          <div className="space-y-3 border-t border-[#e3e2dc] pt-5">
            <div className="space-y-0.5">
              <h3 className="text-sm font-semibold text-zinc-900">
                {podeEditarMotivo
                  ? 'Registro de cancelamento'
                  : vocabulario.relatorioRealizadoLabel}
              </h3>
              <p className="text-xs text-zinc-500">
                {podeEditarMotivo
                  ? 'Você pode complementar ou ajustar o motivo do cancelamento a qualquer momento.'
                  : 'Você pode registrar ou atualizar as anotações finais mesmo após encerrar o status.'}
              </p>
            </div>

            {podeEditarMotivo && (
              <label className="block">
                <span className="sr-only">Motivo do cancelamento</span>
                <textarea
                  value={motivoObs}
                  onChange={(e) => setMotivoObs(e.target.value)}
                  rows={3}
                  placeholder="Descreva o motivo informado..."
                  className="ring-brand w-full rounded-md border border-zinc-300 px-3 py-2 text-sm text-zinc-900 placeholder:text-zinc-400"
                />
              </label>
            )}

            {podeEditarDescricao && (
              <label className="block">
                <span className="sr-only">{vocabulario.relatorioRealizadoLabel}</span>
                <textarea
                  value={descricaoObs}
                  onChange={(e) => setDescricaoObs(e.target.value)}
                  rows={4}
                  placeholder="Registre o resumo ou encaminhamentos..."
                  className="ring-brand w-full rounded-md border border-zinc-300 px-3 py-2 text-sm text-zinc-900 placeholder:text-zinc-400"
                />
              </label>
            )}

            {erroObservacoes && (
              <div
                role="alert"
                className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800"
              >
                {erroObservacoes}
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleSalvarObservacoes}
                disabled={!observacoesAlteradas || enviandoObservacoes}
                className="rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-xs font-semibold text-zinc-800 transition-colors hover:bg-zinc-50 disabled:opacity-45"
              >
                {enviandoObservacoes ? 'Salvando...' : 'Salvar anotações'}
              </button>
            </div>
          </div>
        )}

        {podeAlterar ? (
          <div className="space-y-3 border-t border-[#e3e2dc] pt-5">
            <h3 className="text-sm font-semibold text-zinc-900">Atualizar status</h3>

            <div className="grid grid-cols-1 gap-2" role="group" aria-label="Opções de novo status">
              {atendimento.transicoes_permitidas.map((status) => {
                const selecionado = novoStatus === status
                return (
                  <button
                    key={status}
                    type="button"
                    aria-pressed={selecionado}
                    onClick={() => setNovoStatus(status)}
                    className={`flex items-center justify-between rounded-md border px-3 py-2.5 text-left text-sm font-medium transition-colors ${
                      selecionado
                        ? 'border-brand bg-brand-soft text-zinc-900'
                        : 'border-[#e3e2dc] bg-white text-zinc-700 hover:border-zinc-300 hover:bg-zinc-50'
                    }`}
                  >
                    <span>{LABELS[status]}</span>
                    <span
                      aria-hidden="true"
                      className={`h-3.5 w-3.5 rounded-full border ${
                        selecionado ? 'border-brand bg-brand' : 'border-zinc-300'
                      }`}
                    />
                  </button>
                )
              })}
            </div>

            {novoStatus === 'CANCELADO' && (
              <label className="block text-sm">
                <span className="mb-1 block text-xs font-medium text-zinc-700">
                  Motivo do cancelamento (opcional)
                </span>
                <textarea
                  value={motivo}
                  onChange={(e) => setMotivo(e.target.value)}
                  rows={3}
                  placeholder="Ex.: solicitação do cliente, imprevisto operacional..."
                  className="ring-brand w-full rounded-md border border-zinc-300 px-3 py-2 text-sm text-zinc-900 placeholder:text-zinc-400"
                />
              </label>
            )}

            {novoStatus === 'REALIZADO' && (
              <label className="block text-sm">
                <span className="mb-1 block text-xs font-medium text-zinc-700">
                  {vocabulario.relatorioRealizadoLabel} (opcional)
                </span>
                <textarea
                  value={descricao}
                  onChange={(e) => setDescricao(e.target.value)}
                  rows={3}
                  placeholder="Resumo do que foi tratado ou encaminhado..."
                  className="ring-brand w-full rounded-md border border-zinc-300 px-3 py-2 text-sm text-zinc-900 placeholder:text-zinc-400"
                />
              </label>
            )}

            {erroStatus && (
              <div
                role="alert"
                className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800"
              >
                {erroStatus}
              </div>
            )}
          </div>
        ) : (
          <div className="rounded-md border border-[#e3e2dc] bg-[#fafaf8] p-3.5 text-xs text-zinc-600">
            Este registro encontra-se em status final (
            <strong>
              {atendimento.status_display === 'Nao compareceu'
                ? 'Não compareceu'
                : atendimento.status_display}
            </strong>
            ) e permanece arquivado para consulta histórica.
          </div>
        )}
      </div>

      {/* Rodape */}
      <div className="flex items-center justify-end gap-2 border-t border-[#e3e2dc] bg-[#fafaf8] px-6 py-3.5">
        <button
          type="button"
          onClick={onClose}
          className="rounded-md px-3.5 py-2 text-xs font-medium text-zinc-600 hover:bg-zinc-200/60"
        >
          Fechar
        </button>
        {podeAlterar && (
          <button
            type="button"
            onClick={handleConfirmar}
            disabled={!novoStatus || enviando}
            className="bg-brand rounded-md px-4 py-2 text-xs font-medium transition-colors disabled:opacity-45"
          >
            {enviando ? 'Aplicando...' : 'Confirmar alteração'}
          </button>
        )}
      </div>
    </Drawer>
  )
}

function Linha({
  rotulo,
  valor,
  mono = false,
}: {
  rotulo: string
  valor: string
  mono?: boolean
}) {
  return (
    <div className="flex items-start justify-between gap-4">
      <dt className="shrink-0 text-xs text-zinc-500">{rotulo}</dt>
      <dd
        className={`text-right text-xs font-medium text-zinc-900 ${
          mono ? 'font-mono-num' : ''
        }`}
      >
        {valor}
      </dd>
    </div>
  )
}
