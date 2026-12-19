const formatadores = new Map<string, Intl.DateTimeFormat>()

function formatador(fuso: string, tipo: 'partes' | 'hora' | 'dataHora') {
  const chave = `${fuso}:${tipo}`
  const atual = formatadores.get(chave)
  if (atual) return atual
  const horario: Intl.DateTimeFormatOptions = {
    timeZone: fuso,
    hourCycle: 'h23',
    hour: '2-digit',
    minute: '2-digit',
  }
  const data: Intl.DateTimeFormatOptions = { year: 'numeric', month: '2-digit', day: '2-digit' }
  const criado = new Intl.DateTimeFormat('pt-BR', {
    ...horario,
    ...(tipo !== 'hora' && data),
  })
  formatadores.set(chave, criado)
  return criado
}

function dataHoraLocal(data: Date, fuso: string) {
  const partes = Object.fromEntries(
    formatador(fuso, 'partes').formatToParts(data).map((parte) => [parte.type, parte.value]),
  )
  return `${partes.year}-${partes.month}-${partes.day}T${partes.hour}:${partes.minute}`
}

export function diaNoFuso(data: Date, fuso: string) {
  return dataHoraLocal(data, fuso).slice(0, 10)
}

export function horaNoFuso(iso: string, fuso: string) {
  return formatador(fuso, 'hora').format(new Date(iso))
}

export function dataHoraNoFuso(iso: string, fuso: string) {
  return formatador(fuso, 'dataHora').format(new Date(iso))
}

export function hojeExtensoNoFuso(fuso: string) {
  const data = new Intl.DateTimeFormat('pt-BR', {
    timeZone: fuso, weekday: 'long', day: '2-digit', month: 'long',
  }).format(new Date())
  return data.charAt(0).toUpperCase() + data.slice(1)
}

export function instanteNoFuso(valor: string, fuso: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(valor)) return null
  const nominal = Date.parse(`${valor}:00Z`)
  if (!Number.isFinite(nominal)) return null

  const dia = 86_400_000
  const instantes = new Set<number>()
  for (const deslocamento of [-dia, 0, dia]) {
    const amostra = nominal + deslocamento
    const localComoUtc = Date.parse(`${dataHoraLocal(new Date(amostra), fuso)}:00Z`)
    const instante = nominal - (localComoUtc - amostra)
    if (dataHoraLocal(new Date(instante), fuso) === valor) instantes.add(instante)
  }
  if (instantes.size !== 1) return null
  return new Date([...instantes][0]).toISOString()
}
