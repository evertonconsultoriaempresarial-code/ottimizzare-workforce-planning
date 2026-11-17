import { useEffect, useRef, useState } from 'react'
import { Spinner } from '../components/Spinner'
import { requestAnalysis, type AiAnalysis } from './aiAnalyses'

/**
 * Pedido de análise da IA: chamada longa (OpenAI ou Claude). Guarda o tempo
 * decorrido para mostrar o progresso e impede pedidos duplicados.
 */
export function useAiAnalysisRequest(companyId: string | null, onDone: (a: AiAnalysis) => void) {
  const [running, setRunning] = useState(false)
  const [elapsed, setElapsed] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const startedAt = useRef(0)

  useEffect(() => {
    if (!running) return
    const t = setInterval(() => setElapsed(Math.floor((Date.now() - startedAt.current) / 1000)), 1000)
    return () => clearInterval(t)
  }, [running])

  async function run() {
    if (!companyId || running) return
    setRunning(true)
    setError(null)
    setElapsed(0)
    startedAt.current = Date.now()
    try {
      const r = await requestAnalysis(companyId)
      if (r.ok) onDone(r.analysis)
      else setError(r.message)
    } finally {
      setRunning(false)
    }
  }

  return { running, elapsed, error, clearError: () => setError(null), run }
}

/** Painel de progresso enquanto a IA analisa. */
export function AiProgress({ elapsed }: { elapsed: number }) {
  const stage =
    elapsed < 5
      ? 'Reunindo os indicadores mais recentes de cada setor…'
      : elapsed < 20
        ? 'A IA está interpretando os indicadores e montando o diagnóstico…'
        : 'Ainda trabalhando — análises de empresas com muitos setores podem levar até 1 minuto.'
  return (
    <div role="status" aria-live="polite" className="mt-4 flex items-start gap-3 rounded-lg border border-brand-100 bg-brand-100/40 px-4 py-3 text-sm text-brand-900">
      <Spinner className="mt-0.5 size-4 shrink-0" />
      <span>
        <strong className="block">Gerando a análise da IA… {elapsed} s</strong>
        {stage} Não feche esta página.
      </span>
    </div>
  )
}

export function AiErrorBanner({ message, onRetry }: { message: string | null; onRetry: () => void }) {
  if (!message) return null
  return (
    <div role="alert" className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
      <span>
        <strong className="block">Não foi possível gerar a análise da IA</strong>
        {message}
      </span>
      <button onClick={onRetry} className="rounded-md border border-red-300 bg-white px-3 py-1.5 font-medium hover:bg-red-100">
        Tentar novamente
      </button>
    </div>
  )
}
