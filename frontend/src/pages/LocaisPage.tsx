import { useMemo, useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { extrairErrosDeCampo, primeiraMensagemDeErro, type ErrosDeCampo } from '../api/errors'
import {
  alternarAtivoLocal,
  atualizarLocal,
  criarLocal,
  listarLocais,
  type Local,
  type LocalInput,
} from '../api/locais'
import {
  CrudErroBanner,
  CrudHeader,
  CrudLinhaAcoes,
  CrudSearchBar,
  StatusAtivoBadge,
} from '../components/CrudShell'
import { useBrand } from '../context/BrandContext'

const FORM_VAZIO: LocalInput = { nome: '', descricao: '', endereco: '' }

export function LocaisPage() {
  const queryClient = useQueryClient()
  const { vocabulario } = useBrand()
  const [form, setForm] = useState<LocalInput>(FORM_VAZIO)
  const [erros, setErros] = useState<ErrosDeCampo>({})
  const [erroAcao, setErroAcao] = useState<string | null>(null)
  const [editandoId, setEditandoId] = useState<number | null>(null)
  const [formularioAberto, setFormularioAberto] = useState(false)
  const [busca, setBusca] = useState('')
  const [confirmandoDesativarId, setConfirmandoDesativarId] = useState<number | null>(null)

  const locaisQuery = useQuery({ queryKey: ['locais'], queryFn: listarLocais })

  const criarMutation = useMutation({
    mutationFn: criarLocal,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['locais'] })
      setForm(FORM_VAZIO)
      setErros({})
      setFormularioAberto(false)
    },
    onError: (erro) => setErros(extrairErrosDeCampo(erro)),
  })

  const atualizarMutation = useMutation({
    mutationFn: ({ id, payload }: { id: number; payload: LocalInput }) =>
      atualizarLocal(id, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['locais'] })
      setForm(FORM_VAZIO)
      setErros({})
      setEditandoId(null)
      setFormularioAberto(false)
    },
    onError: (erro) => setErros(extrairErrosDeCampo(erro)),
  })

  const alternarAtivoMutation = useMutation({
    mutationFn: ({ id, ativo }: { id: number; ativo: boolean }) => alternarAtivoLocal(id, ativo),
    onSuccess: () => {
      setErroAcao(null)
      void queryClient.invalidateQueries({ queryKey: ['locais'] })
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

  function iniciarEdicao(local: Local) {
    setEditandoId(local.id)
    setErros({})
    setForm({ nome: local.nome, descricao: local.descricao, endereco: local.endereco })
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
    if (editandoId !== null) {
      atualizarMutation.mutate({ id: editandoId, payload: form })
    } else {
      criarMutation.mutate(form)
    }
  }

  const locaisFiltrados = useMemo(() => {
    const lista = locaisQuery.data ?? []
    const termo = busca.trim().toLowerCase()
    if (!termo) return lista
    return lista.filter(
      (l) =>
        l.nome.toLowerCase().includes(termo) ||
        l.endereco.toLowerCase().includes(termo) ||
        l.descricao.toLowerCase().includes(termo),
    )
  }, [locaisQuery.data, busca])

  const salvando = criarMutation.isPending || atualizarMutation.isPending

  return (
    <div className="space-y-6">
      <CrudHeader
        titulo={vocabulario.localPlural}
        total={(locaisQuery.data ?? []).length}
        subtitulo="Cadastre unidades físicas, consultórios, salas de reunião ou canais online com grade própria."
        rotuloBotaoNovo={`Novo ${vocabulario.localSingular.toLowerCase()}`}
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
                ? `Editar ${vocabulario.localSingular.toLowerCase()}`
                : `Cadastrar ${vocabulario.localSingular.toLowerCase()}`}
            </h2>
            <button
              type="button"
              onClick={fecharFormulario}
              className="text-xs font-medium text-zinc-500 hover:text-zinc-900"
            >
              Cancelar
            </button>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Campo
              label="Nome de identificação"
              placeholder={vocabulario.localPlaceholderNome}
              value={form.nome}
              erro={erros.nome?.[0]}
              onChange={(v) => setForm({ ...form, nome: v })}
            />
            <Campo
              label={vocabulario.localEnderecoLabel}
              placeholder={vocabulario.localEnderecoPlaceholder}
              value={form.endereco}
              erro={erros.endereco?.[0]}
              onChange={(v) => setForm({ ...form, endereco: v })}
            />
            <div className="sm:col-span-2">
              <Campo
                label="Descrição / Recursos disponíveis (opcional)"
                placeholder="Ex.: Equipamentos, capacidade, orientações de acesso..."
                value={form.descricao}
                erro={erros.descricao?.[0]}
                onChange={(v) => setForm({ ...form, descricao: v })}
                obrigatorio={false}
              />
            </div>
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
        placeholder={`Buscar em ${vocabulario.localPlural.toLowerCase()}...`}
      />

      <CrudErroBanner mensagem={erroAcao} onFechar={() => setErroAcao(null)} />

      {locaisQuery.isLoading ? (
        <p className="text-sm text-zinc-500">Carregando...</p>
      ) : locaisQuery.isError ? (
        <p role="alert" className="text-sm text-rose-600">
          {primeiraMensagemDeErro(locaisQuery.error)}
        </p>
      ) : locaisFiltrados.length === 0 ? (
        <div className="rounded-lg border border-dashed border-[#cfcec6] bg-white px-6 py-12 text-center text-sm text-zinc-500">
          Nenhum local encontrado.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-[#e3e2dc] bg-white">
          <table className="w-full min-w-[620px] text-left text-sm">
            <thead className="border-b border-[#e3e2dc] bg-[#fafaf8] text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
              <tr>
                <th className="px-4 py-3">Nome</th>
                <th className="px-4 py-3">{vocabulario.localEnderecoLabel}</th>
                <th className="px-4 py-3">Situação</th>
                <th className="px-4 py-3 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#efeee9]">
              {locaisFiltrados.map((local) => (
                <tr
                  key={local.id}
                  className={
                    editandoId === local.id
                      ? 'bg-brand-soft/50'
                      : 'transition-colors hover:bg-[#fafaf8]'
                  }
                >
                  <td className="px-4 py-3">
                    <div className="font-medium text-zinc-900">{local.nome}</div>
                    {local.descricao && (
                      <div className="mt-0.5 text-xs text-zinc-500">{local.descricao}</div>
                    )}
                  </td>
                  <td className="px-4 py-3 text-xs text-zinc-700">{local.endereco}</td>
                  <td className="px-4 py-3">
                    <StatusAtivoBadge ativo={local.ativo} />
                  </td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    <CrudLinhaAcoes
                      ativo={local.ativo}
                      confirmando={confirmandoDesativarId === local.id}
                      desabilitado={alternarAtivoMutation.isPending}
                      onEditar={() => iniciarEdicao(local)}
                      onSolicitarDesativar={() => setConfirmandoDesativarId(local.id)}
                      onConfirmarDesativar={() =>
                        alternarAtivoMutation.mutate({ id: local.id, ativo: false })
                      }
                      onCancelarDesativar={() => setConfirmandoDesativarId(null)}
                      onReativar={() =>
                        alternarAtivoMutation.mutate({ id: local.id, ativo: true })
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

function Campo({
  label,
  placeholder,
  value,
  erro,
  onChange,
  obrigatorio = true,
}: {
  label: string
  placeholder?: string
  value: string
  erro?: string
  onChange: (value: string) => void
  obrigatorio?: boolean
}) {
  return (
    <label className="block text-sm">
      <span className="mb-1.5 block text-xs font-medium text-zinc-700">{label}</span>
      <input
        type="text"
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        required={obrigatorio}
        className={`ring-brand w-full rounded-md border px-3 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 ${
          erro ? 'border-rose-400' : 'border-zinc-300'
        }`}
      />
      {erro && <span className="mt-1 block text-xs text-rose-600">{erro}</span>}
    </label>
  )
}
