/**
 * Utilitarios de data e hora padronizados no fuso da agenda (America/Sao_Paulo),
 * alinhado ao `TIME_ZONE` do backend Django (`settings.py`).
 */

export const AGENDA_TIME_ZONE = 'America/Sao_Paulo'
export const AGENDA_TIME_ZONE_LABEL = 'Horário de Brasília (BRT · UTC-3)'

const fmtData = new Intl.DateTimeFormat('pt-BR', {
  timeZone: AGENDA_TIME_ZONE,
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
})

const fmtHora = new Intl.DateTimeFormat('pt-BR', {
  timeZone: AGENDA_TIME_ZONE,
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
})

const fmtDataHoraCompleta = new Intl.DateTimeFormat('pt-BR', {
  timeZone: AGENDA_TIME_ZONE,
  weekday: 'short',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
})

const fmtPartesIso = new Intl.DateTimeFormat('en-CA', {
  timeZone: AGENDA_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
})

const fmtHojeExtenso = new Intl.DateTimeFormat('pt-BR', {
  timeZone: AGENDA_TIME_ZONE,
  weekday: 'long',
  day: '2-digit',
  month: 'long',
})

export function formatarDataAgenda(iso: string): string {
  return fmtData.format(new Date(iso))
}

export function formatarHoraAgenda(iso: string): string {
  return fmtHora.format(new Date(iso))
}

export function formatarDataHoraAgenda(iso: string): string {
  return fmtDataHoraCompleta.format(new Date(iso))
}

export function formatarHojeAgenda(): string {
  const texto = fmtHojeExtenso.format(new Date())
  return texto.charAt(0).toUpperCase() + texto.slice(1)
}

export function partesAgenda(dataOuIso: string | Date): {
  ano: number
  mes: number
  dia: number
  hora: number
  minuto: number
} {
  const d = typeof dataOuIso === 'string' ? new Date(dataOuIso) : dataOuIso
  const partes = fmtPartesIso.formatToParts(d)
  const pegar = (tipo: string) => Number(partes.find((p) => p.type === tipo)?.value ?? 0)
  const horaBruta = pegar('hour')
  return {
    ano: pegar('year'),
    mes: pegar('month'),
    dia: pegar('day'),
    hora: horaBruta === 24 ? 0 : horaBruta,
    minuto: pegar('minute'),
  }
}

export function chaveDiaAgenda(dataOuIso: string | Date): string {
  const { ano, mes, dia } = partesAgenda(dataOuIso)
  return `${ano}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`
}

export function horaNumericaAgenda(iso: string): number {
  return partesAgenda(iso).hora
}

/**
 * Converte uma string YYYY-MM-DD para rotulo curto sem depender do fuso local
 * do navegador (ancora no meio-dia UTC para evitar virada de dia).
 */
export function rotuloDiaCurtoYYYYMMDD(dataISO: string): {
  semana: string
  dia: string
  mes: string
  diaMes: string
} {
  const [ano, mes, dia] = dataISO.split('-').map(Number)
  const ancora = new Date(Date.UTC(ano, mes - 1, dia, 15, 0, 0))
  const semana = new Intl.DateTimeFormat('pt-BR', {
    timeZone: AGENDA_TIME_ZONE,
    weekday: 'short',
  })
    .format(ancora)
    .replace('.', '')
  const mesCurto = new Intl.DateTimeFormat('pt-BR', {
    timeZone: AGENDA_TIME_ZONE,
    month: 'short',
  })
    .format(ancora)
    .replace('.', '')
  const diaStr = String(dia).padStart(2, '0')
  const mesStr = String(mes).padStart(2, '0')
  return { semana, dia: diaStr, mes: mesCurto, diaMes: `${diaStr}/${mesStr}` }
}

/**
 * Interpreta um valor de `<input type="datetime-local">` ("YYYY-MM-DDTHH:mm")
 * no fuso de Brasilia (-03:00), espelhando como o Django interpreta datetimes
 * naive quando `TIME_ZONE='America/Sao_Paulo'`.
 */
export function parseDateTimeLocalAgenda(valor: string): Date | null {
  const match = valor.trim().match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/)
  if (!match) return null
  const [, ano, mes, dia, hora, min, seg = '00'] = match
  const d = new Date(`${ano}-${mes}-${dia}T${hora}:${min}:${seg}-03:00`)
  return Number.isNaN(d.getTime()) ? null : d
}

export function dataAgendaParaDate(
  ano: number,
  mes: number,
  dia: number,
  hora: number,
  minuto: number,
): Date {
  const iso = `${ano}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}T${String(hora).padStart(2, '0')}:${String(minuto).padStart(2, '0')}:00-03:00`
  return new Date(iso)
}

export function adicionarDiasChave(chave: string, deltaDias: number): string {
  const [ano, mes, dia] = chave.split('-').map(Number)
  const d = new Date(Date.UTC(ano, mes - 1, dia + deltaDias, 15, 0, 0))
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`
}

export function diaSemanaDeChave(chave: string): number {
  const [ano, mes, dia] = chave.split('-').map(Number)
  return new Date(Date.UTC(ano, mes - 1, dia, 15, 0, 0)).getUTCDay()
}

export function inicioSemanaChave(chaveReferencia: string): string {
  const dow = diaSemanaDeChave(chaveReferencia) // 0=dom, 1=seg
  const diff = dow === 0 ? -6 : 1 - dow
  return adicionarDiasChave(chaveReferencia, diff)
}
