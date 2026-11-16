import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { AiAnalysisCard } from '../../components/AiAnalysisCard'
import { IndicatorsLegend, SectorIndicatorsTable, StatusDistribution, dt } from '../../components/indicators'
import { Spinner } from '../../components/Spinner'
import { CompanyActivation } from '../../components/CompanyActivation'
import { EmptyState, ErrorBanner, Notice, SummaryCard } from '../../components/ui'
import { getLatestAnalysis, type AiAnalysis } from '../../lib/aiAnalyses'
import { clientTypeLabel, type ClientType } from '../../lib/companies'
import { db } from '../../lib/db'
import { loadIndicators, type IndicatorsView } from '../../lib/indicators'
import { CalcErrorBanner, useIndicatorsCalc } from '../../lib/useIndicatorsCalc'
import { AiErrorBanner, AiProgress, useAiAnalysisRequest } from '../../lib/useAiAnalysisRequest'
import { useWorkingCompany } from '../../lib/workingCompany'

type CompanyInfo = { id: string; name: string; client_type: ClientType; active: boolean; created_at: string }
type Block<T> = { state: 'loading' | 'ready' | 'error'; data: T | null }

/** /master/companies/:companyId — visão consolidada de uma empresa-cliente (docs/PAGINAS.md). */
export default function CompanyDetail() {
  const { companyId = '' } = useParams()
  const navigate = useNavigate()
  const { select } = useWorkingCompany()
  const [company, setCompany] = useState<Block<CompanyInfo> & { notFound?: boolean }>({ state: 'loading', data: null })
  const [view, setView] = useState<Block<IndicatorsView>>({ state: 'loading', data: null })
  const [analysis, setAnalysis] = useState<Block<AiAnalysis>>({ state: 'loading', data: null })

  // Cada bloco carrega e falha de forma independente (erro por bloco, com retry)
  const loadCompany = useCallback(async () => {
    setCompany({ state: 'loading', data: null })
    const { data, error } = await db()
      .from('companies')
      .select('id, name, client_type, active, created_at, is_master')
      .eq('id', companyId)
      .maybeSingle()
    if (error) return setCompany({ state: 'error', data: null })
    // a própria OTTIMIZZARE não é empresa-cliente
    if (!data || data.is_master) return setCompany({ state: 'ready', data: null, notFound: true })
    setCompany({ state: 'ready', data: data as CompanyInfo })
  }, [companyId])

  const loadView = useCallback(async () => {
    try {
      setView({ state: 'ready', data: await loadIndicators(companyId) })
    } catch {
      setView({ state: 'error', data: null })
    }
  }, [companyId])

  const loadAnalysis = useCallback(async () => {
    setAnalysis({ state: 'loading', data: null })
    try {
      setAnalysis({ state: 'ready', data: await getLatestAnalysis(companyId) })
    } catch {
      setAnalysis({ state: 'error', data: null })
    }
  }, [companyId])

  useEffect(() => {
    setView({ state: 'loading', data: null })
    void loadCompany()
    void loadView()
    void loadAnalysis()
  }, [loadCompany, loadView, loadAnalysis])

  const calc = useIndicatorsCalc(companyId, loadView)
  const ai = useAiAnalysisRequest(companyId, (a) => {
    setAnalysis({ state: 'ready', data: a })
    calc.setNotice({ kind: 'ok', text: 'Análise da IA gerada' })
  })
  const hasSnapshots = Boolean(view.data?.lastCalculatedAt)
  const sectors = view.data?.sectors ?? null
  const sectorName = useMemo(() => {
    const m = new Map((sectors ?? []).map((s) => [s.id, s.name]))
    return (id: string) => m.get(id) ?? 'setor removido'
  }, [sectors])
  const readyCount = (sectors ?? []).filter((s) => s.missing.length === 0).length

  if (company.notFound)
    return (
      <section className="mx-auto max-w-md py-16 text-center">
        <h1 className="text-xl font-bold text-brand-900">Empresa não encontrada</h1>
        <p className="mt-2 text-sm text-slate-600">O endereço pode estar errado ou a empresa não existe mais.</p>
        <Link to="/master/companies" className="mt-6 inline-block rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-900">
          Voltar às empresas-clientes
        </Link>
      </section>
    )

  const c = company.data
  return (
    <section>
      <Link to="/master/companies" className="inline-flex min-h-10 items-center text-sm text-brand-500 hover:underline">
        ← Empresas-clientes
      </Link>

      {/* cabeçalho */}
      {company.state === 'error' ? (
        <ErrorBanner text="Não foi possível carregar os dados da empresa" onRetry={() => void loadCompany()} />
      ) : (
        <div className="mt-2 flex flex-wrap items-start justify-between gap-3">
          <div>
            {c ? (
              <>
                <h1 className="text-xl font-bold text-brand-900">{c.name}</h1>
                <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-slate-600">
                  <span>{clientTypeLabel[c.client_type]}</span>
                  <span aria-hidden="true">·</span>
                  <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${c.active ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-600'}`}>
                    {c.active ? 'Ativa' : 'Inativa'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>Cliente desde {new Date(c.created_at).toLocaleDateString('pt-BR')}</span>
                </p>
              </>
            ) : (
              <div className="h-12 w-64 animate-pulse rounded bg-slate-200" aria-hidden="true" />
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {c && (
              <CompanyActivation
                variant="button"
                company={c}
                onNotice={calc.setNotice}
                onChanged={(active) => setCompany((old) => (old.data ? { ...old, data: { ...old.data, active } } : old))}
              />
            )}
            <button
              onClick={() => {
                select(companyId)
                navigate('/sectors')
              }}
              disabled={!c}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
            >
              Abrir cadastros
            </button>
            <button
              onClick={() => void calc.runCompany()}
              disabled={!sectors?.length || calc.running !== null || readyCount === 0}
              title={sectors?.length && readyCount === 0 ? 'Nenhum setor com os cadastros completos' : undefined}
              className="flex items-center gap-2 rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-900 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {calc.running === 'company' && <Spinner />}
              {calc.running === 'company' ? 'Calculando…' : 'Recalcular empresa'}
            </button>
          </div>
        </div>
      )}
      <Notice value={calc.notice} onClose={() => calc.setNotice(null)} />
      <CalcErrorBanner error={calc.calcError} />

      {/* resumo + indicadores */}
      {view.state === 'error' ? (
        <ErrorBanner text="Não foi possível carregar os indicadores desta empresa" onRetry={() => void loadView()} />
      ) : sectors && sectors.length === 0 ? (
        <EmptyState title="Esta empresa ainda não cadastrou dados operacionais">
          Quando o gestor cadastrar setores, colaboradores, conveniadas e POPs, o resumo e os indicadores aparecem aqui.
        </EmptyState>
      ) : (
        <>
          <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <SummaryCard label="Setores" value={view.data?.sectors.length} />
            <SummaryCard label="Colaboradores" value={view.data?.employeesTotal} />
            <SummaryCard label="Conveniadas ativas" value={view.data?.activeConveniadas} />
            <SummaryCard label="POPs" value={view.data?.popsTotal} />
          </div>
          <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-semibold text-slate-900">Indicadores por setor</h2>
            {sectors && <StatusDistribution sectors={sectors} />}
          </div>
          <p className="mt-1 text-sm text-slate-500">
            {view.data?.lastCalculatedAt ? `Último cálculo: ${dt.format(new Date(view.data.lastCalculatedAt))}` : view.data ? 'Indicadores ainda não calculados.' : ' '}
          </p>
          <SectorIndicatorsTable sectors={sectors} running={calc.running} onCalc={(s) => void calc.runSector(s)} />
          <IndicatorsLegend />
        </>
      )}

      {/* análise da IA */}
      {ai.running && <AiProgress elapsed={ai.elapsed} />}
      <AiErrorBanner message={ai.error} onRetry={() => void ai.run()} />
      <div className="mt-6">
        <AiAnalysisCard
          analysis={analysis.data}
          loading={analysis.state === 'loading'}
          error={analysis.state === 'error'}
          onRetry={() => void loadAnalysis()}
          sectorName={sectorName}
          action={
            <button
              onClick={() => void ai.run()}
              disabled={!hasSnapshots || ai.running || analysis.state === 'loading'}
              title={!hasSnapshots ? 'Calcule os indicadores antes de solicitar a análise' : undefined}
              className="flex items-center gap-2 rounded-lg border border-brand-700 px-3 py-1.5 text-sm font-semibold text-brand-700 hover:bg-brand-100/50 disabled:cursor-not-allowed disabled:border-slate-300 disabled:text-slate-400"
            >
              {ai.running && <Spinner className="size-3.5" />}
              {ai.running ? 'Analisando…' : 'Solicitar análise da IA'}
            </button>
          }
        />
      </div>
    </section>
  )
}
