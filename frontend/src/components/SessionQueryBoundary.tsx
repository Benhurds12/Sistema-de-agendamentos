import { useEffect, useMemo, type ReactNode } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useSessao } from '../api/session'

/**
 * Isola o cache do TanStack Query por versao de sessao.
 * Qualquer transicao (login real, demonstracao ou logout) cria um QueryClient
 * limpo e cancela/descarta consultas pendentes da sessao anterior.
 */
export function SessionQueryBoundary({ children }: { children: ReactNode }) {
  const sessao = useSessao()

  const queryClient = useMemo(() => {
    void sessao.versao
    return new QueryClient({
      defaultOptions: {
        queries: {
          retry: sessao.modo === 'demo' ? false : 1,
        },
      },
    })
  }, [sessao.versao, sessao.modo])

  useEffect(() => {
    return () => {
      void queryClient.cancelQueries()
      queryClient.clear()
    }
  }, [queryClient])

  return (
    <QueryClientProvider key={sessao.versao} client={queryClient}>
      {children}
    </QueryClientProvider>
  )
}
