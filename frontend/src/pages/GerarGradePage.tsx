import { useMemo, useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { extrairErrosDeCampo, primeiraMensagemDeErro, type ErrosDeCampo } from '../api/errors'
import {
  gerarGrade,
  listarHorariosPorLocal,
  type GerarGradeResultado,
  type HorarioDisponivel,
} from '../api/horarios'
import { listarLocais } from '../api/locais'
import { CheckIcon } from '../components/Icons'
import { useBrand } from '../context/BrandContext'
import {
  AGENDA_TIME_ZONE_LABEL,
  adicionarDiasChave,
  chaveDiaAgenda,
  diaSemanaDeChave,
  formatarHoraAgenda,
  parseDateTimeLocalAgenda,
  partesAgenda,
  rotuloDiaCurtoYYYYMMDD,
} from '../utils/agendaTime'

interface FormState {
  local: string
  inicio: string
  fim: string
  duracao_minutos: string
  apenas_dias_uteis: boolean
}

const FORM_VAZIO: FormState = {
  local: '',
  inicio: '',
  fim: '',
  duracao_minutos: '30',
  apenas_dias_uteis: true,
}

const DURACOES_SUGERIDAS = [15, 30, 45, 50, 60]

type PrevisaoGrade =
  | { tipo: 'vazia' }
  | { tipo: 'aviso'; mensagem: string }
  | { tipo: 'estimativa'; dias: number; slots: number; janela: string }

function calcularEstimativa(form: FormState): PrevisaoGrade {
  if (!form.inicio || !form.fim || !form.duracao_minutos) return { tipo: 'vazia' }
  const dur = Number(form.duracao_minutos)
  if (!Number.isInteger(dur) || dur <= 0) return { tipo: 'vazia' }

  const ini = parseDateTimeLocalAgenda(form.inicio)
  const fim = parseDateTimeLocalAgenda(form.fim)
  if (!ini || !fim) return { tipo: 'vazia' }

  if (ini.getTime() < Date.now()) {
    return {
      tipo: 'aviso',
      mensagem: 'A data/hora inicial está no passado e será recusada pelo servidor.',
    }
  }
  if (fim <= ini) {
    return {
      tipo: 'aviso',
      mensagem: 'A data/hora final deve ser posterior à data/hora inicial.',
    }
  }

  const pIni = partesAgenda(ini)
  const pFim = partesAgenda(fim)
  const minIni = pIni.hora * 60 + pIni.minuto
  const minFim = pFim.hora * 60 + pFim.minuto
  if (minFim <= minIni) {
    return {
      tipo: 'aviso',
      mensagem: 'O horário de fim diário precisa ser posterior ao horário de início em cada dia.',
    }
  }

  const slotsPorDia = Math.floor((minFim - minIni) / dur)
  if (slotsPorDia <= 0) {
    return {
      tipo: 'aviso',
      mensagem: 'O intervalo diário é menor que a duração informada.',
    }
  }

  let dias = 0
  let cursor = chaveDiaAgenda(ini)
  const ultimo = chaveDiaAgenda(fim)
  while (cursor <= ultimo) {
    const dow = diaSemanaDeChave(cursor)
    if (!(form.apenas_dias_uteis && (dow === 0 || dow === 6))) {
      dias++
    }
    cursor = adicionarDiasChave(cursor, 1)
  }

  if (dias === 0) {
    return {
      tipo: 'aviso',
      mensagem: 'Nenhum dia útil dentro do intervalo selecionado.',
    }
  }

  const pad = (n: number) => String(n).padStart(2, '0')
  return {
    tipo: 'estimativa',
    dias,
    slots: dias * slotsPorDia,
    janela: `${pad(pIni.hora)}:${pad(pIni.minuto)} às ${pad(pFim.hora)}:${pad(pFim.minuto)}`,
  }
}

export function GerarGradePage() {
  const queryClient = useQueryClient()
  const { vocabulario } = useBrand()
  const [form, setForm] = useState<FormState>(FORM_VAZIO)
  const [erros, setErros] = useState<ErrosDeCampo>({})
  const [resultado, setResultado] = useState<GerarGradeResultado | null>(null)

  const locaisQuery = useQuery({ queryKey: ['locais'], queryFn: listarLocais })
  const locaisAtivos = (locaisQuery.data ?? []).filter((local) => local.ativo && !local.agenda_intervalos)

  const horariosLocalQuery = useQuery({
    queryKey: ['horarios', form.local],
    queryFn: () => listarHorariosPorLocal(Number(form.local)),
    enabled: form.local !== '',
  })

  const gerarMutation = useMutation({
    mutationFn: gerarGrade,
    onSuccess: (dados) => {
      setResultado(dados)
      setErros({})
      void queryClient.invalidateQueries({ queryKey: ['horarios'] })
      void queryClient.invalidateQueries({ queryKey: ['datas-disponiveis'] })
      void queryClient.invalidateQueries({ queryKey: ['horarios-disponiveis'] })
    },
    onError: (erro) => {
      setResultado(null)
      setErros(extrairErrosDeCampo(erro))
    },
  })

  const previsao = useMemo(() => calcularEstimativa(form), [form])

  const gradeAgrupadaPorDia = useMemo(() => {
    const lista = horariosLocalQuery.data ?? []
    const agoraMs = Date.now()
    const futuros = lista.filter((h) => new Date(h.fim).getTime() >= agoraMs - 86_400_000)
    const mapa = new Map<string, HorarioDisponivel[]>()

    for (const h of futuros) {
      const chave = chaveDiaAgenda(h.inicio)
      const atual = mapa.get(chave) ?? []
      atual.push(h)
      mapa.set(chave, atual)
    }
    return Array.from(mapa.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(0, 8)
  }, [horariosLocalQuery.data])

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setResultado(null)

    if (!form.local || !form.inicio || !form.fim || !form.duracao_minutos) {
      setErros({ nao_campo: ['Preencha todos os campos obrigatórios.'] })
      return
    }

    gerarMutation.mutate({
      local: Number(form.local),
      inicio: form.inicio,
      fim: form.fim,
      duracao_minutos: Number(form.duracao_minutos),
      apenas_dias_uteis: form.apenas_dias_uteis,
    })
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold text-zinc-900">
          Grade de Horários & Expediente
        </h1>
        <p className="mt-0.5 text-sm text-zinc-500">
          Gere blocos de horários disponíveis para {vocabulario.localPlural.toLowerCase()} respeitando
          o expediente diário · <span className="text-xs text-zinc-400">{AGENDA_TIME_ZONE_LABEL}</span>
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <form
          onSubmit={handleSubmit}
          className="space-y-5 rounded-lg border border-[#e3e2dc] bg-white p-6 lg:col-span-7"
        >
          <label className="block text-sm">
            <span className="mb-1.5 block text-xs font-medium text-zinc-700">
              {vocabulario.localSingular}
            </span>
            <select
              value={form.local}
              onChange={(e) => {
                setForm({ ...form, local: e.target.value })
                setResultado(null)
              }}
              required
              className={`ring-brand w-full rounded-md border bg-white px-3 py-2 text-sm text-zinc-900 ${
                erros.local ? 'border-rose-400' : 'border-zinc-300'
              }`}
            >
              <option value="" disabled>
                {locaisQuery.isLoading
                  ? 'Carregando...'
                  : `Selecione ${vocabulario.localSingular.toLowerCase()}`}
              </option>
              {locaisAtivos.map((local) => (
                <option key={local.id} value={local.id}>
                  {local.nome}
                </option>
              ))}
            </select>
            {erros.local && (
              <span className="mt-1 block text-xs text-rose-600">{erros.local[0]}</span>
            )}
            {!locaisQuery.isLoading && locaisAtivos.length === 0 && (
              <span className="mt-1 block text-xs text-amber-700">
                Nenhum cadastro ativo encontrado. Cadastre um antes de gerar a grade.
              </span>
            )}
          </label>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="block text-sm">
              <span className="mb-1.5 block text-xs font-medium text-zinc-700">
                Data e hora de início
              </span>
              <input
                type="datetime-local"
                value={form.inicio}
                onChange={(e) => setForm({ ...form, inicio: e.target.value })}
                required
                className={`ring-brand font-mono-num w-full rounded-md border px-3 py-2 text-xs text-zinc-900 ${
                  erros.inicio ? 'border-rose-400' : 'border-zinc-300'
                }`}
              />
              {erros.inicio && (
                <span className="mt-1 block text-xs text-rose-600">{erros.inicio[0]}</span>
              )}
            </label>

            <label className="block text-sm">
              <span className="mb-1.5 block text-xs font-medium text-zinc-700">
                Data e hora de fim
              </span>
              <input
                type="datetime-local"
                value={form.fim}
                onChange={(e) => setForm({ ...form, fim: e.target.value })}
                required
                className={`ring-brand font-mono-num w-full rounded-md border px-3 py-2 text-xs text-zinc-900 ${
                  erros.fim ? 'border-rose-400' : 'border-zinc-300'
                }`}
              />
              {erros.fim && (
                <span className="mt-1 block text-xs text-rose-600">{erros.fim[0]}</span>
              )}
            </label>
          </div>

          <div className="space-y-2">
            <label className="block text-sm">
              <span className="mb-1.5 block text-xs font-medium text-zinc-700">
                Duração de cada horário (minutos)
              </span>
              <input
                type="number"
                min={1}
                value={form.duracao_minutos}
                onChange={(e) => setForm({ ...form, duracao_minutos: e.target.value })}
                required
                className={`ring-brand font-mono-num w-full rounded-md border px-3 py-2 text-sm text-zinc-900 ${
                  erros.duracao_minutos ? 'border-rose-400' : 'border-zinc-300'
                }`}
              />
            </label>
            <div className="flex flex-wrap gap-1.5">
              {DURACOES_SUGERIDAS.map((min) => (
                <button
                  key={min}
                  type="button"
                  onClick={() => setForm({ ...form, duracao_minutos: String(min) })}
                  className={`font-mono-num rounded border px-2 py-0.5 text-[11px] font-medium transition-colors ${
                    form.duracao_minutos === String(min)
                      ? 'border-brand bg-brand-soft text-brand'
                      : 'border-[#e3e2dc] bg-[#fafaf8] text-zinc-600 hover:border-zinc-300'
                  }`}
                >
                  {min} min
                </button>
              ))}
            </div>
            {erros.duracao_minutos && (
              <span className="block text-xs text-rose-600">{erros.duracao_minutos[0]}</span>
            )}
          </div>

          <label className="flex items-start gap-2.5 rounded-md border border-[#efeee9] bg-[#fafaf8] p-3 text-sm">
            <input
              type="checkbox"
              checked={form.apenas_dias_uteis}
              onChange={(e) => setForm({ ...form, apenas_dias_uteis: e.target.checked })}
              className="mt-0.5 h-4 w-4 rounded border-zinc-300 accent-[var(--brand)]"
            />
            <div>
              <span className="block text-xs font-medium text-zinc-800">
                Gerar apenas em dias úteis
              </span>
              <span className="block text-[11px] text-zinc-500">
                Ignora sábados e domingos automaticamente em intervalos de vários dias.
              </span>
            </div>
          </label>

          {erros.apenas_dias_uteis && (
            <p className="text-xs text-rose-600">{erros.apenas_dias_uteis[0]}</p>
          )}

          {previsao.tipo === 'aviso' && (
            <div className="rounded-md border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
              {previsao.mensagem}
            </div>
          )}

          {previsao.tipo === 'estimativa' && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-brand-soft bg-brand-soft px-3.5 py-2.5 text-xs text-zinc-800">
              <span>
                Estimativa diária: <strong>{previsao.janela}</strong> ({previsao.dias}{' '}
                {previsao.dias === 1 ? 'dia' : 'dias'}) · sujeita à validação de conflitos
              </span>
              <span className="font-mono-num font-semibold text-brand">
                ~{previsao.slots} horários
              </span>
            </div>
          )}

          {erros.nao_campo && (
            <div
              role="alert"
              className="rounded-md border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800"
            >
              {erros.nao_campo[0]}
            </div>
          )}

          {resultado && (
            <div
              role="status"
              className="flex items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-900"
            >
              <CheckIcon className="h-4 w-4 text-emerald-700" aria-hidden="true" />
              <span>{resultado.mensagem}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={gerarMutation.isPending}
            className="bg-brand rounded-md px-4 py-2.5 text-sm font-medium transition-colors disabled:opacity-45"
          >
            {gerarMutation.isPending ? 'Gerando grade...' : 'Gerar grade de horários'}
          </button>
        </form>

        <div className="space-y-4 rounded-lg border border-[#e3e2dc] bg-white p-5 lg:col-span-5">
          <div className="border-b border-[#efeee9] pb-3">
            <h2 className="font-display text-base font-semibold text-zinc-900">
              Horários já cadastrados
            </h2>
            <p className="mt-0.5 text-xs text-zinc-500">
              Visualização rápida da ocupação atual para evitar sobreposição.
            </p>
          </div>

          {!form.local ? (
            <p className="py-10 text-center text-xs text-zinc-500">
              Selecione {vocabulario.localSingular.toLowerCase()} ao lado para inspecionar a grade
              existente.
            </p>
          ) : horariosLocalQuery.isLoading ? (
            <p className="py-8 text-center text-xs text-zinc-500">Carregando grade atual...</p>
          ) : horariosLocalQuery.isError ? (
            <div
              role="alert"
              className="space-y-2 rounded-md border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800"
            >
              <p>{primeiraMensagemDeErro(horariosLocalQuery.error)}</p>
              <button
                type="button"
                onClick={() => void horariosLocalQuery.refetch()}
                className="font-semibold underline"
              >
                Tentar novamente
              </button>
            </div>
          ) : gradeAgrupadaPorDia.length === 0 ? (
            <p className="py-10 text-center text-xs text-zinc-500">
              Nenhum horário futuro cadastrado ainda para este local.
            </p>
          ) : (
            <div className="space-y-3">
              {gradeAgrupadaPorDia.map(([chaveDia, slots]) => {
                const { semana, diaMes } = rotuloDiaCurtoYYYYMMDD(chaveDia)
                const livres = slots.filter((s) => s.disponivel).length
                return (
                  <div
                    key={chaveDia}
                    className="rounded-md border border-[#efeee9] bg-[#fafaf8] p-3"
                  >
                    <div className="mb-2 flex items-center justify-between">
                      <span className="text-xs font-semibold capitalize text-zinc-800">
                        {semana}, {diaMes}
                      </span>
                      <span className="font-mono-num text-[11px] text-zinc-500">
                        {livres}/{slots.length} livres
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {slots.slice(0, 14).map((slot) => (
                        <span
                          key={slot.id}
                          className={`font-mono-num rounded border px-1.5 py-0.5 text-[10px] ${
                            slot.disponivel
                              ? 'border-emerald-200 bg-white text-emerald-800'
                              : 'border-zinc-200 bg-zinc-200/70 text-zinc-500 line-through'
                          }`}
                        >
                          {formatarHoraAgenda(slot.inicio)}
                        </span>
                      ))}
                      {slots.length > 14 && (
                        <span className="px-1 text-[10px] text-zinc-500">
                          +{slots.length - 14}
                        </span>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
