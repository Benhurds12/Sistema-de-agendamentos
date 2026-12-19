import { useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { listarTiposAtendimento, type TipoAtendimento } from '../api/tiposAtendimento'
import { primeiraMensagemDeErro } from '../api/errors'
import {
  atualizarStatusReserva,
  buscarOrganizacaoApi,
  buscarReserva,
  cancelarReservaPainel,
  consultarDisponibilidadePainel,
  criarReservaPainel,
  listarRecursos,
  listarReservas,
  remarcarReserva,
  type Recurso,
  type ReservaPainel,
} from '../api/reservas'
import { useSessao } from '../api/session'
import { dataHoraNoFuso, diaNoFuso, horaNoFuso } from '../utils/fusoOrganizacao'

const campo = 'ring-brand w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm'
const secundario = 'rounded-md border border-zinc-300 px-3 py-2 text-sm font-medium disabled:opacity-50'
const primario = 'bg-brand rounded-md px-3 py-2 text-sm font-medium disabled:opacity-50'
const painel = 'space-y-4 rounded-lg border border-[#e3e2dc] bg-white p-4 sm:p-5'
const statusOpcoes = [
  ['CONFIRMADA', 'Confirmada'],
  ['REALIZADA', 'Realizada'],
  ['CANCELADA', 'Cancelada'],
  ['NAO_COMPARECEU', 'Não compareceu'],
]

export function ReservasPage() {
  const modo = useSessao().modo
  return modo === 'demo' ? (
    <div className={painel}>
      <h1 className="text-xl font-semibold">Agenda de reservas</h1>
      <p className="text-sm text-zinc-600">Conecte a API para gerenciar as reservas do portal.</p>
      <Link className="text-brand underline" to="/agendamentos">Abrir agenda da demonstração</Link>
    </div>
  ) : <AgendaReservas />
}

function AgendaReservas() {
  const [params, setParams] = useSearchParams()
  const [data, setData] = useState<string | null>(null)
  const [recurso, setRecurso] = useState('')
  const [local, setLocal] = useState('')
  const [contato, setContato] = useState('')
  const [status, setStatus] = useState('')
  const [pagina, setPagina] = useState(0)
  const detalhesId = Number(params.get('reserva')) || null
  const novo = params.get('novo') === '1'
  const org = useQuery({ queryKey: ['organizacao'], queryFn: buscarOrganizacaoApi })
  const recursos = useQuery({ queryKey: ['recursos'], queryFn: listarRecursos })
  const servicos = useQuery({ queryKey: ['tipos-atendimento'], queryFn: listarTiposAtendimento })
  const fuso = org.data?.fuso_horario
  const dataFiltro = data ?? (fuso ? diaNoFuso(new Date(), fuso) : '')
  const limite = 25
  const reservas = useQuery({
    queryKey: ['reservas', dataFiltro, recurso, local, contato, status, pagina],
    queryFn: () => listarReservas({
      data: dataFiltro, recurso, local, contato_nome: contato.trim(), status,
      limit: limite, offset: pagina * limite, ordering: dataFiltro ? 'inicio,id' : '-inicio,-id',
    }),
    enabled: Boolean(fuso),
  })
  const detalhes = useQuery({
    queryKey: ['reserva', detalhesId],
    queryFn: () => buscarReserva(detalhesId!),
    enabled: detalhesId !== null,
  })
  const falha = org.error ?? recursos.error ?? servicos.error ?? reservas.error
  const unidades = new Map((recursos.data ?? []).map((item) => [item.local, item.local_nome]))

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold">Agenda de reservas</h1>
          {fuso && <p className="mt-1 text-xs text-zinc-600">{fuso.replaceAll('_', ' ')}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link className={secundario} to="/recursos">Configurar recursos</Link>
          <button type="button" className={primario} onClick={() => setParams({ novo: '1' })}>
            Nova reserva
          </button>
        </div>
      </header>

      {falha && <p role="alert" className="text-sm text-rose-800">{primeiraMensagemDeErro(falha)}</p>}
      {novo && fuso && recursos.data && servicos.data && (
        <FormularioReserva
          fuso={fuso} recursos={recursos.data} servicos={servicos.data}
          onFechar={() => setParams({})}
          onSalvar={(item) => setParams({ reserva: String(item.id) })}
        />
      )}
      {detalhesId !== null && (
        <section className={painel} aria-label="Detalhes da reserva">
          {detalhes.isPending && <p role="status" className="text-sm">Carregando reserva…</p>}
          {detalhes.isError && <p role="alert" className="text-sm text-rose-800">{primeiraMensagemDeErro(detalhes.error)}</p>}
          {detalhes.data && fuso && org.data && (
            <DetalhesReserva
              key={detalhesId} reserva={detalhes.data} fuso={fuso} slug={org.data.slug}
              recursos={recursos.data ?? []} servicos={servicos.data ?? []}
              onFechar={() => setParams({})}
            />
          )}
        </section>
      )}

      <div className="grid gap-3 rounded-lg border border-[#e3e2dc] bg-white p-4 sm:grid-cols-2 lg:grid-cols-3">
        <label className="space-y-1 text-sm">Nome do contato
          <input type="search" className={campo} value={contato} onChange={(e) => {
            setContato(e.target.value)
            setPagina(0)
          }} />
        </label>
        <label className="space-y-1 text-sm">Data
          <input type="date" className={campo} value={dataFiltro} onChange={(e) => {
            setData(e.target.value)
            setPagina(0)
          }} />
        </label>
        <label className="space-y-1 text-sm">Unidade
          <select className={campo} value={local} onChange={(e) => {
            setLocal(e.target.value)
            setRecurso('')
            setPagina(0)
          }}>
            <option value="">Todas</option>
            {[...unidades].map(([id, nome]) => <option key={id} value={id}>{nome}</option>)}
          </select>
        </label>
        <label className="space-y-1 text-sm">Recurso
          <select className={campo} value={recurso} onChange={(e) => {
            setRecurso(e.target.value)
            setPagina(0)
          }}>
            <option value="">Todos</option>
            {(recursos.data ?? []).filter((item) => !local || String(item.local) === local)
              .map((item) => <option key={item.id} value={item.id}>{item.nome}</option>)}
          </select>
        </label>
        <label className="space-y-1 text-sm">Status
          <select className={campo} value={status} onChange={(e) => {
            setStatus(e.target.value)
            setPagina(0)
          }}>
            <option value="">Todos</option>
            {statusOpcoes.map(([valor, rotulo]) => <option key={valor} value={valor}>{rotulo}</option>)}
          </select>
        </label>
      </div>
      {(org.isPending || reservas.isLoading) && <p role="status" className="text-sm text-zinc-600">Carregando reservas…</p>}
      {fuso && reservas.data && (reservas.data.results.length === 0 ? <p className={painel}>Nenhuma reserva para os filtros atuais.</p> : (
          <ul className="divide-y divide-[#e3e2dc] rounded-lg border border-[#e3e2dc] bg-white">
            {reservas.data.results.map((item) => (
              <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                <div className="min-w-0 space-y-1">
                  <p className="text-sm font-semibold">{item.contato_nome} · {item.servico_nome}</p>
                  <p className="text-xs text-zinc-600">
                    {dataHoraNoFuso(item.inicio, fuso)} · {item.recurso_nome} · {item.local_nome}
                  </p>
                </div>
                <div className="flex items-center gap-3 text-sm">
                  <span className="text-xs text-zinc-600">{item.status_display}</span>
                  <button type="button" className={secundario} onClick={() => setParams({ reserva: String(item.id) })}>
                    Detalhes<span className="sr-only"> de {item.contato_nome}</span>
                  </button>
                </div>
              </li>
            ))}
          </ul>
        ))}
      {reservas.data && (pagina > 0 || reservas.data.count > limite) && (
        <nav aria-label="Páginas de reservas" className="flex items-center gap-3">
          <button type="button" className={secundario} disabled={pagina === 0}
            onClick={() => setPagina((atual) => atual - 1)}>Anterior</button>
          <span className="text-sm">Página {pagina + 1}</span>
          <button type="button" className={secundario} disabled={(pagina + 1) * limite >= reservas.data.count}
            onClick={() => setPagina((atual) => atual + 1)}>Próxima</button>
        </nav>
      )}
    </div>
  )
}

function FormularioReserva({ reserva, fuso, recursos, servicos, onFechar, onSalvar }: {
  reserva?: ReservaPainel
  fuso: string
  recursos: Recurso[]
  servicos: TipoAtendimento[]
  onFechar: () => void
  onSalvar: (reserva: ReservaPainel) => void
}) {
  const [servico, setServico] = useState(reserva?.servico ?? 0)
  const [recurso, setRecurso] = useState(reserva?.recurso ?? 0)
  const [dia, setDia] = useState(reserva ? diaNoFuso(new Date(reserva.inicio), fuso) : diaNoFuso(new Date(), fuso))
  const [slot, setSlot] = useState('')
  const [nome, setNome] = useState('')
  const [telefone, setTelefone] = useState('')
  const [email, setEmail] = useState('')
  const [observacoes, setObservacoes] = useState('')
  const elegiveis = recursos.filter((r) => r.agenda_disponivel && (
    r.servicos.length === 0 || r.servicos.includes(servico)
  ))
  const recursoValido = elegiveis.some((r) => r.id === recurso)
  const hoje = diaNoFuso(new Date(), fuso)
  const disponibilidade = useQuery({
    queryKey: ['disponibilidade-reservas', recurso, servico, dia, reserva?.id],
    queryFn: () => consultarDisponibilidadePainel({ recurso, servico, data: dia, remarcacao: reserva?.id }),
    enabled: recursoValido && servico > 0 && dia >= hoje,
  })
  const queryClient = useQueryClient()
  const salvar = useMutation({
    mutationFn: () => reserva ? remarcarReserva(reserva.id, { recurso, inicio: slot }) :
      criarReservaPainel({ recurso, servico, inicio: slot, contato_nome: nome, contato_telefone: telefone, contato_email: email, observacoes }),
    onSuccess: (item) => {
      queryClient.setQueryData(['reserva', item.id], item)
      void queryClient.invalidateQueries({ queryKey: ['reservas'] })
      void queryClient.invalidateQueries({ queryKey: ['disponibilidade-reservas'] })
      void queryClient.invalidateQueries({ queryKey: ['recursos'] })
      void queryClient.invalidateQueries({ queryKey: ['locais'] })
      onSalvar(item)
    },
    onError: () => {
      setSlot('')
      void disponibilidade.refetch()
    },
  })

  function enviar(evento: FormEvent) {
    evento.preventDefault()
    if (slot && recursoValido && !salvar.isPending) salvar.mutate()
  }

  return (
    <form onSubmit={enviar} className={reserva ? 'space-y-3 rounded-md border border-zinc-200 p-4' : painel}>
      <h2 className="font-semibold">{reserva ? 'Remarcar reserva' : 'Nova reserva'}</h2>
      {recursos.every((item) => !item.agenda_disponivel) && (
        <p className="text-sm text-zinc-600">Configure uma unidade para reservas em <Link className="text-brand underline" to="/recursos">Recursos e bloqueios</Link>.</p>
      )}
      <fieldset disabled={salvar.isPending} className="grid gap-3 sm:grid-cols-2">
        {!reserva && (
          <label className="space-y-1 text-sm">Serviço
            <select required className={campo} value={servico || ''} onChange={(e) => {
              setServico(Number(e.target.value))
              setRecurso(0)
              setSlot('')
            }}>
              <option value="">Selecione o serviço</option>
              {servicos.filter((item) => item.ativo).map((item) => (
                <option key={item.id} value={item.id}>{item.nome} ({item.duracao_minutos} min)</option>
              ))}
            </select>
          </label>
        )}
        <label className="space-y-1 text-sm">Recurso
          <select required className={campo} value={recursoValido ? recurso : ''} onChange={(e) => {
            setRecurso(Number(e.target.value))
            setSlot('')
          }}>
            <option value="">Selecione o recurso</option>
            {elegiveis.map((item) => <option key={item.id} value={item.id}>{item.nome} · {item.local_nome}</option>)}
          </select>
        </label>
        <label className="space-y-1 text-sm">Data
          <input required className={campo} type="date" min={hoje} value={dia} onChange={(e) => {
            setDia(e.target.value)
            setSlot('')
          }} />
        </label>
        {recursoValido && servico > 0 && dia >= hoje && (
          <label className="space-y-1 text-sm">Horário disponível
            <select required className={campo} value={slot} onChange={(e) => setSlot(e.target.value)}>
              <option value="">
                {disponibilidade.isFetching ? 'Carregando…' : disponibilidade.data?.length ? 'Selecione o horário' : 'Nenhum horário disponível'}
              </option>
              {disponibilidade.data?.map((item) => (
                <option key={item.inicio} value={item.inicio}>{horaNoFuso(item.inicio, fuso)} – {horaNoFuso(item.fim, fuso)}</option>
              ))}
            </select>
          </label>
        )}
        {!reserva && <>
          <label className="space-y-1 text-sm">Nome do contato
            <input required minLength={2} maxLength={150} className={campo} value={nome} onChange={(e) => setNome(e.target.value)} />
          </label>
          <label className="space-y-1 text-sm">Telefone
            <input type="tel" maxLength={30} className={campo} value={telefone} onChange={(e) => setTelefone(e.target.value)} />
          </label>
          <label className="space-y-1 text-sm">E-mail
            <input type="email" maxLength={254} className={campo} value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          <label className="space-y-1 text-sm sm:col-span-2">Observações
            <textarea className={campo} rows={2} value={observacoes} onChange={(e) => setObservacoes(e.target.value)} />
          </label>
        </>}
      </fieldset>
      {disponibilidade.error && <p role="alert" className="text-sm text-rose-800">{primeiraMensagemDeErro(disponibilidade.error)}</p>}
      {salvar.error && <p role="alert" className="text-sm text-rose-800">{primeiraMensagemDeErro(salvar.error)}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="submit" className={primario} disabled={!slot || salvar.isPending}>{reserva ? 'Confirmar remarcação' : 'Criar reserva'}</button>
        <button type="button" className={secundario} disabled={salvar.isPending} onClick={onFechar}>Fechar formulário</button>
      </div>
    </form>
  )
}

function DetalhesReserva({ reserva, recursos, servicos, fuso, slug, onFechar }: {
  reserva: ReservaPainel
  recursos: Recurso[]
  servicos: TipoAtendimento[]
  fuso: string
  slug: string
  onFechar: () => void
}) {
  const [acao, setAcao] = useState<'remarcar' | 'cancelar' | null>(null)
  const [motivo, setMotivo] = useState('')
  const [avisoLink, setAvisoLink] = useState('')
  const link = reserva.token_expira_em && Date.parse(reserva.token_expira_em) > Date.now()
    ? `/agendar/${slug}/reserva/${reserva.token_publico}` : null
  const queryClient = useQueryClient()
  const atualizar = useMutation({
    mutationFn: (tipo: 'CANCELADA' | 'REALIZADA' | 'NAO_COMPARECEU') =>
      tipo === 'CANCELADA' ? cancelarReservaPainel(reserva.id, motivo) : atualizarStatusReserva(reserva.id, tipo),
    onSuccess: (item) => {
      queryClient.setQueryData(['reserva', item.id], item)
      void queryClient.invalidateQueries({ queryKey: ['reservas'] })
      void queryClient.invalidateQueries({ queryKey: ['disponibilidade-reservas'] })
      setAcao(null)
    },
  })
  return (
    <>
      <div className="flex justify-between gap-3">
        <div>
          <h2 className="font-semibold">{reserva.contato_nome}</h2>
          <p className="text-sm text-zinc-600">{reserva.servico_nome} · {reserva.status_display} · {reserva.origem_display}</p>
        </div>
        <button type="button" className={secundario} onClick={onFechar}>Fechar</button>
      </div>
      <div className="space-y-1 text-sm text-zinc-700">
        <p>{dataHoraNoFuso(reserva.inicio, fuso)} – {horaNoFuso(reserva.fim, fuso)} · {reserva.recurso_nome} · {reserva.local_nome}</p>
        {(reserva.contato_telefone || reserva.contato_email) && (
          <p>{[reserva.contato_telefone, reserva.contato_email].filter(Boolean).join(' · ')}</p>
        )}
        {reserva.observacoes && <p className="whitespace-pre-wrap">{reserva.observacoes}</p>}
        {reserva.motivo_cancelamento && <p>Motivo do cancelamento: {reserva.motivo_cancelamento}</p>}
        {link && <div className="flex flex-wrap items-center gap-2">
          <Link className="text-brand underline" to={link} target="_blank" rel="noopener noreferrer">Abrir comprovante</Link>
          {navigator.clipboard && <button type="button" className="text-brand underline" onClick={async () => {
            try {
              await navigator.clipboard.writeText(new URL(link, window.location.origin).href)
              setAvisoLink('Link copiado.')
            } catch {
              setAvisoLink('Abra o comprovante para copiar o endereço.')
            }
          }}>Copiar link</button>}
          {avisoLink && <span role="status">{avisoLink}</span>}
        </div>}
      </div>
      {atualizar.error && <p role="alert" className="text-sm text-rose-800">{primeiraMensagemDeErro(atualizar.error)}</p>}
      {reserva.status === 'CONFIRMADA' && (
        <>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={secundario} disabled={atualizar.isPending} onClick={() => setAcao('remarcar')}>Remarcar</button>
            <button type="button" className={secundario} disabled={atualizar.isPending} onClick={() => setAcao('cancelar')}>Cancelar reserva</button>
            <button type="button" className={secundario} disabled={atualizar.isPending || acao !== null} onClick={() => atualizar.mutate('REALIZADA')}>Marcar realizada</button>
            <button type="button" className={secundario} disabled={atualizar.isPending || acao !== null} onClick={() => atualizar.mutate('NAO_COMPARECEU')}>Registrar falta</button>
          </div>
          {acao === 'remarcar' && <FormularioReserva
            reserva={reserva} fuso={fuso} recursos={recursos} servicos={servicos}
            onFechar={() => setAcao(null)} onSalvar={() => setAcao(null)}
          />}
          {acao === 'cancelar' && (
            <div className="space-y-2">
              <label className="block space-y-1 text-sm">Motivo interno (opcional)
                <input className={campo} value={motivo} onChange={(e) => setMotivo(e.target.value)} />
              </label>
              <button type="button" className="rounded-md bg-rose-800 px-3 py-2 text-sm text-white disabled:opacity-50"
                disabled={atualizar.isPending} onClick={() => atualizar.mutate('CANCELADA')}>Confirmar cancelamento</button>
            </div>
          )}
        </>
      )}
    </>
  )
}
