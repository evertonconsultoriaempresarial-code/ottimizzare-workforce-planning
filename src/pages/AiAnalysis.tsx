import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { AiAnalysisCard } from '../components/AiAnalysisCard'
import { CompanyScope } from '../components/CompanyScope'
import { dt } from '../components/indicators'
import { Spinner } from '../components/Spinner'
import { EmptyState, ErrorBanner, Notice, PageHeader, type NoticeValue } from '../components/ui'
import { hasIndicators, listAnalyses, shortSummary, type AiAnalysis } from '../lib/aiAnalyses'
import { db } from '../lib/db'
import { AiErrorBanner, AiProgress, useAiAnalysisRequest } from '../lib/useAiAnalysisRequest'
import { useWorkingCompany } from '../lib/workingCompany'

/** /ai-analysis — solicitar análise da IA e consultar o histórico (docs/PAGINAS.md). */
export default function AiAnalysisPage() {
  return (
    <section>
      <CompanyScope title="Análise da IA">
        <AiAnalysis />
      </CompanyScope>
    </section>
  )
}

function AiAnalysis() {
  const { companyId } = useWorkingCompany()
  const [items, setItems] = useState<AiAnalysis[] | null>(null)
  const [ready, setReady] = useState<boolean | null>(null) // há indicadores calculados?
  const [sectorNames, setSectorNames] = useState<Map<string, string>>(new Map())
  const [loadError, setLoadError] = useState(false)
  const [notice, setNotice] = useState<NoticeValue>(null)

  const load = useCallback(async () => {
    if (!companyId) return
    setLoadError(false)
    setItems(null)
    try {
      const [list, ind, sectors] = await Promise.all([
        listAnalyses(companyId),
        hasIndicators(companyId),
        db().from('sectors').select('id, name').eq('company_id', companyId),
      ])
      if (sectors.error) throw sectors.error
      setSectorNames(new Map(sectors.data.map((s) => [s.id, s.name])))
      setReady(ind)
      setItems(list)
    } catch {
      setLoadError(true)
    }
  }, [companyId])

  useEffect(() => {
    void load()
  }, [load])

  const req = useAiAnalysisRequest(companyId, (a) => {
    setItems((list) => [a, ...(list ?? [])])
    setNotice({ kind: 'ok', text: 'Análise da IA gerada' })
  })
  const sectorName = useMemo(() => (id: string) => sectorNames.get(id) ?? 'setor removido', [sectorNames])
  const [latest, ...older] = items ?? []

  return (
    <>
      <PageHeader
        title="Análise da IA"
        description="Diagnóstico e sugestões de redistribuição gerados pela IA a partir dos indicadores OTZ calculados."
        action={
          <button
            onClick={() => {
              setNotice(null)
              void req.run()
            }}
            disabled={!items || !ready || req.running}
            title={ready === false ? 'Calcule os indicadores antes de solicitar a análise' : undefined}
            className="flex items-center gap-2 rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-900 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {req.running && <Spinner />}
            {req.running ? 'Analisando…' : 'Solicitar análise da IA'}
          </button>
        }
      />
      <Notice value={notice} onClose={() => setNotice(null)} />
      {req.running && <AiProgress elapsed={req.elapsed} />}
      <AiErrorBanner message={req.error} onRetry={() => void req.run()} />

      {ready === false && !loadError && (
        <p className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          A IA interpreta os indicadores já calculados. Calcule os indicadores antes de solicitar a análise.{' '}
          <Link to="/indicators" className="inline-flex min-h-10 items-center font-semibold underline">
            Ir para Indicadores OTZ
          </Link>
        </p>
      )}

      {loadError ? (
        <ErrorBanner text="Não foi possível carregar as análises da IA" onRetry={() => void load()} />
      ) : !items ? (
        <div className="mt-6 space-y-3" aria-busy="true" aria-label="Carregando análises">
          <div className="h-48 animate-pulse rounded-xl bg-slate-200" />
          <div className="h-14 animate-pulse rounded-xl bg-slate-200" />
          <div className="h-14 animate-pulse rounded-xl bg-slate-200" />
        </div>
      ) : items.length === 0 ? (
        <EmptyState title="Nenhuma análise da IA ainda">
          {ready
            ? 'Solicite a primeira análise para receber o diagnóstico de cada setor e sugestões de redistribuição da equipe.'
            : 'Depois de calcular os indicadores, solicite a análise para receber o diagnóstico e sugestões de redistribuição.'}
        </EmptyState>
      ) : (
        <>
          <div className="mt-6">
            <AiAnalysisCard analysis={latest} loading={false} error={false} onRetry={() => void load()} sectorName={sectorName} />
          </div>
          {older.length > 0 && (
            <section className="mt-6" aria-labelledby="history-title">
              <h2 id="history-title" className="font-semibold text-slate-900">
                Histórico ({older.length} {older.length === 1 ? 'análise anterior' : 'análises anteriores'})
              </h2>
              <ul className="mt-3 space-y-2">
                {older.map((a) => (
                  <li key={a.id}>
                    <details className="group rounded-xl border border-slate-200 bg-white">
                      <summary className="cursor-pointer list-none px-4 py-3 text-sm">
                        <span className="font-medium text-slate-900">{dt.format(new Date(a.created_at))}</span>
                        <span className="mt-0.5 block text-slate-600 group-open:hidden">{shortSummary(a.summary, 160)}</span>
                      </summary>
                      <div className="border-t border-slate-100 px-4 pb-4">
                        <AiAnalysisCard analysis={a} loading={false} error={false} onRetry={() => {}} sectorName={sectorName} />
                      </div>
                    </details>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </>
  )
}
