import { Link } from 'react-router-dom'
import { shortSummary, type AiAnalysis } from '../lib/aiAnalyses'
import { dt } from './indicators'

/**
 * Última análise da IA. compact = destaque do /dashboard (resumo curto);
 * completo = painel do Master (diagnóstico + sugestões de redistribuição).
 */
export function AiAnalysisCard({
  analysis,
  loading,
  error,
  onRetry,
  sectorName,
  compact = false,
  action,
}: {
  analysis: AiAnalysis | null
  loading: boolean
  error: boolean
  onRetry: () => void
  sectorName: (id: string) => string
  compact?: boolean
  action?: React.ReactNode
}) {
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5" aria-labelledby="ai-card-title">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="ai-card-title" className="font-semibold text-slate-900">
          {compact ? 'Última recomendação da IA' : 'Última análise da IA'}
        </h2>
        {action}
      </div>
      {loading ? (
        <div className="mt-3 space-y-2" aria-hidden="true">
          <div className="h-4 animate-pulse rounded bg-slate-200" />
          <div className="h-4 w-2/3 animate-pulse rounded bg-slate-200" />
        </div>
      ) : error ? (
        <p role="alert" className="mt-3 flex flex-wrap items-center gap-3 text-sm text-red-700">
          Não foi possível carregar a análise da IA
          <button onClick={onRetry} className="rounded-md border border-red-300 px-2 py-1 text-xs font-medium hover:bg-red-50">
            Tentar novamente
          </button>
        </p>
      ) : !analysis ? (
        <p className="mt-3 text-sm text-slate-500">
          Nenhuma análise da IA ainda. Depois de calcular os indicadores, solicite a análise para receber o diagnóstico e sugestões de redistribuição.
        </p>
      ) : (
        <>
          <p className="mt-1 text-xs text-slate-500">
            {dt.format(new Date(analysis.created_at))}
            {analysis.model_used ? ` · ${analysis.model_used}` : ''}
          </p>
          <p className="mt-3 text-sm whitespace-pre-line text-slate-700">{compact ? shortSummary(analysis.summary) : analysis.summary}</p>
          {!compact && analysis.redistribution_suggestions?.length ? (
            <div className="mt-4">
              <h3 className="text-sm font-semibold text-slate-900">Sugestões de redistribuição</h3>
              <ul className="mt-2 space-y-2">
                {analysis.redistribution_suggestions.map((s, i) => (
                  <li key={i} className="rounded-lg bg-slate-50 px-3 py-2 text-sm">
                    <span className="font-medium text-slate-900">
                      {s.employees} {s.employees === 1 ? 'colaborador' : 'colaboradores'}: {sectorName(s.from_sector_id)} → {sectorName(s.to_sector_id)}
                    </span>
                    {s.reason && <span className="mt-0.5 block text-slate-600">{s.reason}</span>}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {compact && (
            <Link to="/ai-analysis" className="mt-2 inline-flex min-h-10 items-center text-sm font-medium text-brand-500 hover:underline">
              Ver análise completa →
            </Link>
          )}
        </>
      )}
    </section>
  )
}
