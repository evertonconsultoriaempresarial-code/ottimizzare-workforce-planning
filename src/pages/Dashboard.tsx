import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { AiAnalysisCard } from '../components/AiAnalysisCard'
import { SectorStatusList, StatusDistribution, dt } from '../components/indicators'
import { ErrorBanner, SummaryCard } from '../components/ui'
import { getLatestAnalysis, type AiAnalysis } from '../lib/aiAnalyses'
import { useAuth } from '../lib/auth'
import { loadIndicators, type IndicatorsView } from '../lib/indicators'
import { useWorkingCompany } from '../lib/workingCompany'

const SHORTCUTS = [
  { to: '/sectors', label: 'Gerenciar setores' },
  { to: '/employees', label: 'Colaboradores' },
  { to: '/conveniadas', label: 'Conveniadas' },
  { to: '/pops', label: 'POPs' },
  { to: '/indicators', label: 'Calcular indicadores' },
]

/** /dashboard — painel inicial do Gestor (docs/PAGINAS.md). */
export default function DashboardPage() {
  const { isMaster, companyId, options, optionsError } = useWorkingCompany()
  // O Master acompanha empresas pelo painel dele (PAGINAS.md: /master/companies/:companyId);
  // espera a lista de empresas para saber qual ele estava acompanhando.
  if (isMaster && !options && !optionsError) return <p className="text-sm text-slate-500">Carregando…</p>
  if (isMaster) return <Navigate to={companyId ? `/master/companies/${companyId}` : '/master/companies'} replace />
  return <Dashboard />
}

function Dashboard() {
  const { profile, company } = useAuth()
  const { companyId } = useWorkingCompany()
  const [view, setView] = useState<IndicatorsView | null>(null)
  const [loadError, setLoadError] = useState(false)
  const [analysis, setAnalysis] = useState<AiAnalysis | null>(null)
  const [analysisState, setAnalysisState] = useState<'loading' | 'ready' | 'error'>('loading')

  const loadView = useCallback(async () => {
    if (!companyId) return
    setLoadError(false)
    setView(null)
    try {
      setView(await loadIndicators(companyId))
    } catch {
      setLoadError(true)
    }
  }, [companyId])

  const loadAnalysis = useCallback(async () => {
    if (!companyId) return
    setAnalysisState('loading')
    try {
      setAnalysis(await getLatestAnalysis(companyId))
      setAnalysisState('ready')
    } catch {
      setAnalysisState('error')
    }
  }, [companyId])

  useEffect(() => {
    void loadView()
    void loadAnalysis()
  }, [loadView, loadAnalysis])

  const sectorName = useMemo(() => {
    const m = new Map((view?.sectors ?? []).map((s) => [s.id, s.name]))
    return (id: string) => m.get(id) ?? 'setor removido'
  }, [view])

  const firstName = (profile?.full_name || profile?.email || '').split(/[\s@]/)[0]
  const onboarding = view && !view.lastCalculatedAt

  return (
    <section>
      <p className="text-sm text-slate-500">Olá, {firstName}</p>
      <h1 className="text-xl font-bold text-brand-900">{company?.name}</h1>
      <p className="mt-1 text-sm text-slate-600">Visão geral do dimensionamento da equipe.</p>

      {loadError ? (
        <ErrorBanner text="Não foi possível carregar o painel" onRetry={() => void loadView()} />
      ) : (
        <>
          <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <SummaryCard label="Setores" value={view?.sectors.length} />
            <SummaryCard label="Colaboradores" value={view?.employeesTotal} />
            <SummaryCard label="Conveniadas ativas" value={view?.activeConveniadas} />
            <SummaryCard label="POPs" value={view?.popsTotal} />
          </div>

          <div className="mt-6 grid gap-6 lg:grid-cols-5">
            <div className="lg:col-span-3">
              {!view ? (
                <div className="h-64 animate-pulse rounded-xl bg-slate-200" aria-hidden="true" />
              ) : onboarding ? (
                <Checklist view={view} />
              ) : (
                <section className="rounded-xl border border-slate-200 bg-white p-5" aria-labelledby="status-title">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 id="status-title" className="font-semibold text-slate-900">
                      Status por setor
                    </h2>
                    <Link to="/indicators" className="inline-flex min-h-10 items-center text-sm font-medium text-brand-500 hover:underline">
                      Ver indicadores →
                    </Link>
                  </div>
                  <p className="mt-1 text-xs text-slate-500">Último cálculo: {dt.format(new Date(view.lastCalculatedAt!))}</p>
                  <div className="mt-3">
                    <StatusDistribution sectors={view.sectors} />
                  </div>
                  <div className="mt-3">
                    <SectorStatusList sectors={view.sectors} />
                  </div>
                </section>
              )}
            </div>
            <div className="space-y-6 lg:col-span-2">
              <AiAnalysisCard
                compact
                analysis={analysis}
                loading={analysisState === 'loading'}
                error={analysisState === 'error'}
                onRetry={() => void loadAnalysis()}
                sectorName={sectorName}
              />
              <nav aria-label="Atalhos" className="rounded-xl border border-slate-200 bg-white p-5">
                <h2 className="font-semibold text-slate-900">Atalhos</h2>
                <ul className="mt-3 grid grid-cols-2 gap-2">
                  {SHORTCUTS.map((s) => (
                    <li key={s.to}>
                      <Link to={s.to} className="block rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 hover:border-brand-500 hover:text-brand-700">
                        {s.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </nav>
            </div>
          </div>
        </>
      )}
    </section>
  )
}

/** Primeiros passos (empresa sem indicadores calculados ainda). */
function Checklist({ view }: { view: IndicatorsView }) {
  const steps = [
    { label: 'Defina o perfil da empresa (B2B ou B2C)', to: '/company-profile', done: true },
    { label: 'Cadastre os setores', to: '/sectors', done: view.sectors.length > 0 },
    { label: 'Cadastre os colaboradores', to: '/employees', done: view.employeesTotal > 0 },
    { label: 'Cadastre as conveniadas ativas', to: '/conveniadas', done: view.activeConveniadas > 0 },
    { label: 'Envie os POPs de cada setor', to: '/pops', done: view.popsTotal > 0 },
    { label: 'Calcule os indicadores', to: '/indicators', done: Boolean(view.lastCalculatedAt) },
  ]
  const next = steps.findIndex((s) => !s.done)
  const doneCount = steps.filter((s) => s.done).length
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5" aria-labelledby="checklist-title">
      <h2 id="checklist-title" className="font-semibold text-slate-900">
        Primeiros passos
      </h2>
      <p className="mt-1 text-sm text-slate-500">
        {doneCount} de {steps.length} concluídos. Com os cadastros completos, calcule os indicadores para ver o status de cada setor.
      </p>
      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-100" aria-hidden="true">
        <div className="h-full rounded-full bg-brand-500" style={{ width: `${(doneCount / steps.length) * 100}%` }} />
      </div>
      <ol className="mt-4 space-y-2">
        {steps.map((s, i) => (
          <li key={s.to}>
            <Link
              to={s.to}
              className={`flex items-center gap-3 rounded-lg border px-3 py-2.5 text-sm ${
                i === next ? 'border-brand-500 bg-brand-100/40 font-medium text-brand-900' : 'border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
              aria-current={i === next ? 'step' : undefined}
            >
              <span
                className={`flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                  s.done ? 'bg-emerald-500 text-white' : 'border border-slate-300 text-slate-500'
                }`}
                aria-label={s.done ? 'concluído' : 'pendente'}
              >
                {s.done ? '✓' : i + 1}
              </span>
              <span className={s.done ? 'text-slate-500 line-through decoration-slate-300' : ''}>{s.label}</span>
            </Link>
          </li>
        ))}
      </ol>
    </section>
  )
}
