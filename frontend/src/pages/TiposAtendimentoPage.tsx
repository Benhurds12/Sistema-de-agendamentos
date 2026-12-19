import { useMemo, useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { extrairErrosDeCampo, primeiraMensagemDeErro, type ErrosDeCampo } from '../api/errors'
import {
  alternarAtivoTipoAtendimento,
  atualizarTipoAtendimento,
  criarTipoAtendimento,
  listarTiposAtendimento,
  type TipoAtendimento,
  type TipoAtendimentoInput,
} from '../api/tiposAtendimento'
import {
  CrudErroBanner,
  CrudHeader,
  CrudLinhaAcoes,
  CrudSearchBar,
  StatusAtivoBadge,
} from '../components/CrudShell'
import { useBrand } from '../context/BrandContext'

interface FormState {
  nome: string
  descricao: string
  duracao_minutos: string
}

const FORM_VAZIO: FormState = { nome: '', descricao: '', duracao_minutos: '30' }

export function TiposAtendimentoPage() {
  const queryClient = useQueryClient()
  const { vocabulario } = useBrand()
  const [form, setForm] = useState<FormState>(FORM_VAZIO)
  const [erros, setErros] = useState<ErrosDeCampo>({})
  const [erroAcao, setErroAcao] = useState<string | null>(null)
  const [editandoId, setEditandoId] = useState<number | null>(null)
  const [formularioAberto, setFormularioAberto] = useState(false)
  const [busca, setBusca] = useState('')
  const [confirmandoDesativarId, setConfirmandoDesativarId] = useState<number | null>(null)

  const tiposQuery = useQuery({ queryKey: ['tipos-atendimento'], queryFn: listarTiposAtendimento })

  const criarMutation = useMutation({
    mutationFn: (payload: TipoAtendimentoInput) => criarTipoAtendimento(payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['tipos-atendimento'] })
      setForm(FORM_VAZIO)
      setErros({})
      setFormularioAberto(false)
    },
    onError: (erro) => setErros(extrairErrosDeCampo(erro)),
  })

  const atualizarMutation = useMutation({
    mutationFn: ({ id, payload }: { id: number; payload: TipoAtendimentoInput }) =>
      atualizarTipoAtendimento(id, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['tipos-atendimento'] })
      setForm(FORM_VAZIO)
      setErros({})
      setEditandoId(null)
      setFormularioAberto(false)
    },
    onError: (erro) => setErros(extrairErrosDeCampo(erro)),
  })

  const alternarAtivoMutation = useMutation({
    mutationFn: ({ id, ativo }: { id: number; ativo: boolean }) =>
      alternarAtivoTipoAtendimento(id, ativo),
    onSuccess: () => {
      setErroAcao(null)
      void queryClient.invalidateQueries({ queryKey: ['tipos-atendimento'] })
      setConfirmandoDesativarId(null)
    },
    onError: (erro) => {
      setErroAcao(primeiraMensagemDeErro(erro))
      setConfirmandoDesativarId(null)
    },
  })

  function iniciarNovo() {
    setEditandoId(null)
    setErros({})
    setForm(FORM_VAZIO)
    setFormularioAberto(true)
  }

  function iniciarEdicao(tipo: TipoAtendimento) {
    setEditandoId(tipo.id)
    setErros({})
    setForm({
      nome: tipo.nome,
      descricao: tipo.descricao,
      duracao_minutos: String(tipo.duracao_minutos),
    })
    setFormularioAberto(true)
  }

  function fecharFormulario() {
    setEditandoId(null)
    setErros({})
    setForm(FORM_VAZIO)
    setFormularioAberto(false)
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    const duracao = Number(form.duracao_minutos)

    if (!Number.isInteger(duracao) || duracao <= 0) {
      setErros({ duracao_minutos: ['A duração deve ser um inteiro maior que zero.'] })
      return
    }

    const payload: TipoAtendimentoInput = {
      nome: form.nome,
      descricao: form.descricao,
      duracao_minutos: duracao,
    }

    if (editandoId !== null) {
      atualizarMutation.mutate({ id: editandoId, payload })
    } else {
      criarMutation.mutate(payload)
    }
  }

  const tiposFiltrados = useMemo(() => {
    const lista = tiposQuery.data ?? []
    const termo = busca.trim().toLowerCase()
    if (!termo) return lista
    return lista.filter(
      (t) =>
        t.nome.toLowerCase().includes(termo) || t.descricao.toLowerCase().includes(termo),
    )
  }, [tiposQuery.data, busca])

  const salvando = criarMutation.isPending || atualizarMutation.isPending

  return (
    <div className="space-y-6">
      <CrudHeader
        titulo={vocabulario.tipoPlural}
        total={(tiposQuery.data ?? []).length}
        subtitulo="Catálogo de modalidades oferecidas com duração de referência para a operação."
        rotuloBotaoNovo={`Novo ${vocabulario.tipoSingular.toLowerCase()}`}
        onNovo={formularioAberto && editandoId === null ? fecharFormulario : iniciarNovo}
      />

      {formularioAberto && (
        <form
          onSubmit={handleSubmit}
          className="space-y-4 rounded-lg border border-[#e3e2dc] bg-white p-6 shadow-[0_1px_3px_rgba(0,0,0,0.03)]"
        >
          <div className="flex items-center justify-between border-b border-[#efeee9] pb-3">
            <h2 className="font-display text-base font-semibold text-zinc-900">
              {editandoId !== null
                ? `Editar ${vocabulario.tipoSingular.toLowerCase()}`
                : `Cadastrar ${vocabulario.tipoSingular.toLowerCase()}`}
            </h2>
            <button
              type="button"
              onClick={fecharFormulario}
              className="text-xs font-medium text-zinc-500 hover:text-zinc-900"
            >
              Cancelar
            </button>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <label className="block text-sm sm:col-span-2">
              <span className="mb-1.5 block text-xs font-medium text-zinc-700">Nome</span>
              <input
                type="text"
                placeholder={vocabulario.tipoPlaceholderNome}
                value={form.nome}
                onChange={(e) => setForm({ ...form, nome: e.target.value })}
                required
                className={`ring-brand w-full rounded-md border px-3 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 ${
                  erros.nome ? 'border-rose-400' : 'border-zinc-300'
                }`}
              />
              {erros.nome && (
                <span className="mt-1 block text-xs text-rose-600">{erros.nome[0]}</span>
              )}
            </label>

            <label className="block text-sm">
              <span className="mb-1.5 block text-xs font-medium text-zinc-700">
                Duração estimada (min)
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
              {erros.duracao_minutos && (
                <span className="mt-1 block text-xs text-rose-600">
                  {erros.duracao_minutos[0]}
                </span>
              )}
            </label>

            <label className="block text-sm sm:col-span-3">
              <span className="mb-1.5 block text-xs font-medium text-zinc-700">
                Descrição / Orientações (opcional)
              </span>
              <input
                type="text"
                placeholder="Ex.: O que o participante ou paciente precisa saber antes do atendimento..."
                value={form.descricao}
                onChange={(e) => setForm({ ...form, descricao: e.target.value })}
                className="ring-brand w-full rounded-md border border-zinc-300 px-3 py-2 text-sm text-zinc-900 placeholder:text-zinc-400"
              />
            </label>
          </div>

          {erros.nao_campo && (
            <p role="alert" className="text-xs text-rose-600">
              {erros.nao_campo[0]}
            </p>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={fecharFormulario}
              className="rounded-md px-3.5 py-2 text-xs font-medium text-zinc-600 hover:bg-zinc-100"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={salvando}
              className="bg-brand rounded-md px-4 py-2 text-xs font-medium transition-colors disabled:opacity-45"
            >
              {salvando
                ? 'Salvando...'
                : editandoId !== null
                  ? 'Salvar alterações'
                  : 'Salvar cadastro'}
            </button>
          </div>
        </form>
      )}

      <CrudSearchBar
        busca={busca}
        onBuscaChange={setBusca}
        placeholder={`Buscar em ${vocabulario.tipoPlural.toLowerCase()}...`}
      />

      <CrudErroBanner mensagem={erroAcao} onFechar={() => setErroAcao(null)} />

      {tiposQuery.isLoading ? (
        <p className="text-sm text-zinc-500">Carregando...</p>
      ) : tiposQuery.isError ? (
        <p role="alert" className="text-sm text-rose-600">
          {primeiraMensagemDeErro(tiposQuery.error)}
        </p>
      ) : tiposFiltrados.length === 0 ? (
        <div className="rounded-lg border border-dashed border-[#cfcec6] bg-white px-6 py-12 text-center text-sm text-zinc-500">
          Nenhum item encontrado.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-[#e3e2dc] bg-white">
          <table className="w-full min-w-[600px] text-left text-sm">
            <thead className="border-b border-[#e3e2dc] bg-[#fafaf8] text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
              <tr>
                <th className="px-4 py-3">Nome</th>
                <th className="px-4 py-3">Duração</th>
                <th className="px-4 py-3">Situação</th>
                <th className="px-4 py-3 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#efeee9]">
              {tiposFiltrados.map((tipo) => (
                <tr
                  key={tipo.id}
                  className={
                    editandoId === tipo.id
                      ? 'bg-brand-soft/50'
                      : 'transition-colors hover:bg-[#fafaf8]'
                  }
                >
                  <td className="px-4 py-3">
                    <div className="font-medium text-zinc-900">{tipo.nome}</div>
                    {tipo.descricao && (
                      <div className="mt-0.5 text-xs text-zinc-500">{tipo.descricao}</div>
                    )}
                  </td>
                  <td className="font-mono-num px-4 py-3 text-xs font-medium text-zinc-700">
                    {tipo.duracao_minutos} min
                  </td>
                  <td className="px-4 py-3">
                    <StatusAtivoBadge ativo={tipo.ativo} />
                  </td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    <CrudLinhaAcoes
                      ativo={tipo.ativo}
                      confirmando={confirmandoDesativarId === tipo.id}
                      desabilitado={alternarAtivoMutation.isPending}
                      onEditar={() => iniciarEdicao(tipo)}
                      onSolicitarDesativar={() => setConfirmandoDesativarId(tipo.id)}
                      onConfirmarDesativar={() =>
                        alternarAtivoMutation.mutate({ id: tipo.id, ativo: false })
                      }
                      onCancelarDesativar={() => setConfirmandoDesativarId(null)}
                      onReativar={() =>
                        alternarAtivoMutation.mutate({ id: tipo.id, ativo: true })
                      }
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
