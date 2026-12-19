import { useMemo, useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  alternarAtivoCliente,
  atualizarCliente,
  criarCliente,
  listarClientes,
  type Cliente,
  type ClienteInput,
} from '../api/clientes'
import { extrairErrosDeCampo, primeiraMensagemDeErro, type ErrosDeCampo } from '../api/errors'
import {
  CrudErroBanner,
  CrudHeader,
  CrudLinhaAcoes,
  CrudSearchBar,
  StatusAtivoBadge,
} from '../components/CrudShell'
import { useBrand } from '../context/BrandContext'

const FORM_VAZIO: ClienteInput = { nome: '', documento: '', telefone: '', email: '' }

function formatarDocumento(doc: string): string {
  const d = doc.replace(/\D/g, '')
  if (d.length === 11) {
    return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`
  }
  if (d.length === 14) {
    return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`
  }
  return doc
}

export function ClientesPage() {
  const queryClient = useQueryClient()
  const { vocabulario } = useBrand()
  const [form, setForm] = useState<ClienteInput>(FORM_VAZIO)
  const [erros, setErros] = useState<ErrosDeCampo>({})
  const [erroAcao, setErroAcao] = useState<string | null>(null)
  const [editandoId, setEditandoId] = useState<number | null>(null)
  const [formularioAberto, setFormularioAberto] = useState(false)
  const [busca, setBusca] = useState('')
  const [filtroAtivo, setFiltroAtivo] = useState<'todos' | 'ativos' | 'inativos'>('todos')
  const [confirmandoDesativarId, setConfirmandoDesativarId] = useState<number | null>(null)

  const clientesQuery = useQuery({ queryKey: ['clientes'], queryFn: listarClientes })

  const criarMutation = useMutation({
    mutationFn: criarCliente,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['clientes'] })
      setForm(FORM_VAZIO)
      setErros({})
      setFormularioAberto(false)
    },
    onError: (erro) => setErros(extrairErrosDeCampo(erro)),
  })

  const atualizarMutation = useMutation({
    mutationFn: ({ id, payload }: { id: number; payload: ClienteInput }) =>
      atualizarCliente(id, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['clientes'] })
      setForm(FORM_VAZIO)
      setErros({})
      setEditandoId(null)
      setFormularioAberto(false)
    },
    onError: (erro) => setErros(extrairErrosDeCampo(erro)),
  })

  const alternarAtivoMutation = useMutation({
    mutationFn: ({ id, ativo }: { id: number; ativo: boolean }) =>
      alternarAtivoCliente(id, ativo),
    onSuccess: () => {
      setErroAcao(null)
      void queryClient.invalidateQueries({ queryKey: ['clientes'] })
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

  function iniciarEdicao(cliente: Cliente) {
    setEditandoId(cliente.id)
    setErros({})
    setForm({
      nome: cliente.nome,
      documento: cliente.documento,
      telefone: cliente.telefone,
      email: cliente.email,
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
    if (editandoId !== null) {
      atualizarMutation.mutate({ id: editandoId, payload: form })
    } else {
      criarMutation.mutate(form)
    }
  }

  const clientesFiltrados = useMemo(() => {
    const lista = clientesQuery.data ?? []
    const termo = busca.trim().toLowerCase()
    const termoDigitos = termo.replace(/\D/g, '')
    return lista.filter((c) => {
      if (filtroAtivo === 'ativos' && !c.ativo) return false
      if (filtroAtivo === 'inativos' && c.ativo) return false
      if (!termo) return true
      return (
        c.nome.toLowerCase().includes(termo) ||
        (termoDigitos.length > 0 && c.documento.includes(termoDigitos)) ||
        c.email.toLowerCase().includes(termo)
      )
    })
  }, [clientesQuery.data, busca, filtroAtivo])

  const salvando = criarMutation.isPending || atualizarMutation.isPending

  return (
    <div className="space-y-6">
      <CrudHeader
        titulo={vocabulario.clientePlural}
        total={(clientesQuery.data ?? []).length}
        subtitulo="Base cadastral com validação de CPF/CNPJ e controle de ativação preservando histórico."
        rotuloBotaoNovo={`Novo ${vocabulario.clienteSingular.toLowerCase()}`}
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
                ? `Editar ${vocabulario.clienteSingular.toLowerCase()}`
                : `Cadastrar ${vocabulario.clienteSingular.toLowerCase()}`}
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
              label="Nome completo"
              placeholder={vocabulario.clientePlaceholderNome}
              value={form.nome}
              erro={erros.nome?.[0]}
              onChange={(v) => setForm({ ...form, nome: v })}
            />
            <Campo
              label={vocabulario.clienteDocumentoLabel}
              placeholder="Somente números ou formatado"
              value={form.documento}
              erro={erros.documento?.[0]}
              onChange={(v) => setForm({ ...form, documento: v })}
            />
            <Campo
              label="Telefone / WhatsApp"
              placeholder="(11) 99999-0000"
              value={form.telefone}
              erro={erros.telefone?.[0]}
              onChange={(v) => setForm({ ...form, telefone: v })}
            />
            <Campo
              label="E-mail"
              type="email"
              placeholder="nome@dominio.com.br"
              value={form.email}
              erro={erros.email?.[0]}
              onChange={(v) => setForm({ ...form, email: v })}
            />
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
        placeholder="Filtrar por nome, CPF/CNPJ ou e-mail..."
        extra={
          <div
            role="group"
            aria-label="Filtrar por situação"
            className="inline-flex rounded-md border border-[#e3e2dc] bg-[#f0efe9] p-0.5 text-xs font-medium"
          >
            {(['todos', 'ativos', 'inativos'] as const).map((op) => (
              <button
                key={op}
                type="button"
                aria-pressed={filtroAtivo === op}
                onClick={() => setFiltroAtivo(op)}
                className={`rounded px-2.5 py-1 capitalize transition-colors ${
                  filtroAtivo === op
                    ? 'bg-white text-zinc-900 shadow-[0_1px_2px_rgba(0,0,0,0.05)]'
                    : 'text-zinc-600 hover:text-zinc-900'
                }`}
              >
                {op}
              </button>
            ))}
          </div>
        }
      />

      <CrudErroBanner mensagem={erroAcao} onFechar={() => setErroAcao(null)} />

      {clientesQuery.isLoading ? (
        <p className="text-sm text-zinc-500">Carregando cadastros...</p>
      ) : clientesQuery.isError ? (
        <p role="alert" className="text-sm text-rose-600">
          {primeiraMensagemDeErro(clientesQuery.error)}
        </p>
      ) : clientesFiltrados.length === 0 ? (
        <div className="rounded-lg border border-dashed border-[#cfcec6] bg-white px-6 py-12 text-center text-sm text-zinc-500">
          Nenhum cadastro encontrado.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-[#e3e2dc] bg-white">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="border-b border-[#e3e2dc] bg-[#fafaf8] text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
              <tr>
                <th className="px-4 py-3">Nome</th>
                <th className="px-4 py-3">Documento</th>
                <th className="px-4 py-3">Contato</th>
                <th className="px-4 py-3">Situação</th>
                <th className="px-4 py-3 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#efeee9]">
              {clientesFiltrados.map((cliente) => (
                <tr
                  key={cliente.id}
                  className={
                    editandoId === cliente.id
                      ? 'bg-brand-soft/50'
                      : 'transition-colors hover:bg-[#fafaf8]'
                  }
                >
                  <td className="px-4 py-3 font-medium text-zinc-900">{cliente.nome}</td>
                  <td className="font-mono-num px-4 py-3 text-xs text-zinc-600">
                    {formatarDocumento(cliente.documento)}
                  </td>
                  <td className="px-4 py-3">
                    <div className="text-xs text-zinc-800">{cliente.telefone}</div>
                    <div className="text-[11px] text-zinc-500">{cliente.email}</div>
                  </td>
                  <td className="px-4 py-3">
                    <StatusAtivoBadge ativo={cliente.ativo} />
                  </td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    <CrudLinhaAcoes
                      ativo={cliente.ativo}
                      confirmando={confirmandoDesativarId === cliente.id}
                      desabilitado={alternarAtivoMutation.isPending}
                      onEditar={() => iniciarEdicao(cliente)}
                      onSolicitarDesativar={() => setConfirmandoDesativarId(cliente.id)}
                      onConfirmarDesativar={() =>
                        alternarAtivoMutation.mutate({ id: cliente.id, ativo: false })
                      }
                      onCancelarDesativar={() => setConfirmandoDesativarId(null)}
                      onReativar={() =>
                        alternarAtivoMutation.mutate({ id: cliente.id, ativo: true })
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
  type = 'text',
}: {
  label: string
  placeholder?: string
  value: string
  erro?: string
  onChange: (value: string) => void
  type?: string
}) {
  return (
    <label className="block text-sm">
      <span className="mb-1.5 block text-xs font-medium text-zinc-700">{label}</span>
      <input
        type={type}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        required
        className={`ring-brand w-full rounded-md border px-3 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 ${
          erro ? 'border-rose-400' : 'border-zinc-300'
        }`}
      />
      {erro && <span className="mt-1 block text-xs text-rose-600">{erro}</span>}
    </label>
  )
}
