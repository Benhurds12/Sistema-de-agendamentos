import { isAxiosError } from 'axios'

/** Formato normalizado de erro: { campo: ["mensagem", ...], nao_campo?: ["..."] } */
export type ErrosDeCampo = Record<string, string[]>

function paraListaStrings(valor: unknown): string[] {
  if (typeof valor === 'string' && valor.trim()) return [valor]
  if (Array.isArray(valor)) {
    return valor
      .map((item) => (typeof item === 'string' ? item : String(item)))
      .filter((s) => s.trim().length > 0)
  }
  return []
}

export function extrairErrosDeCampo(erro: unknown): ErrosDeCampo {
  if (isAxiosError(erro)) {
    if (!erro.response) {
      return {
        nao_campo: ['Não foi possível conectar ao servidor. Verifique sua conexão e tente novamente.'],
      }
    }

    const data = erro.response.data
    if (typeof data === 'string' && data.trim()) {
      return { nao_campo: [data] }
    }

    if (data && typeof data === 'object' && !Array.isArray(data)) {
      const normalizado: ErrosDeCampo = {}
      for (const [chave, valor] of Object.entries(data as Record<string, unknown>)) {
        const msgs = paraListaStrings(valor)
        if (msgs.length === 0) continue

        if (chave === 'detail' || chave === 'non_field_errors' || chave === 'nao_campo') {
          normalizado.nao_campo = [...(normalizado.nao_campo ?? []), ...msgs]
        } else {
          normalizado[chave] = msgs
        }
      }

      if (Object.keys(normalizado).length > 0) {
        return normalizado
      }
    }
  }

  return { nao_campo: ['Ocorreu um erro inesperado. Tente novamente.'] }
}

export function primeiraMensagemDeErro(erro: unknown): string {
  const erros = extrairErrosDeCampo(erro)
  if (erros.nao_campo?.length) return erros.nao_campo[0]
  const primeiraLista = Object.values(erros)[0]
  return primeiraLista?.[0] ?? 'Ocorreu um erro inesperado.'
}
