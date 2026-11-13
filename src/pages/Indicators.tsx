import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { CompanyScope } from '../components/CompanyScope'
import { IndicatorsLegend, SectorIndicatorsTable, dt } from '../components/indicators'
import { Spinner } from '../components/Spinner'
import { EmptyState, ErrorBanner, Notice, PageHeader, SummaryCard } from '../components/ui'
import { loadIndicators, type IndicatorsView, type Status } from '../lib/indicators'
import { CalcErrorBanner, useIndicatorsCalc } from '../lib/useIndicatorsCalc'
import { useWorkingCompany } from '../lib/workingCompany'

/** /indicators — cálculo e tabela dos 5 indicadores OTZ por setor (docs/PAGINAS.md). */
export default function IndicatorsPage() {
  return (
    <section>
      <CompanyScope title="Indicadores OTZ">
        <Indicators />
      </CompanyScope>
    </section>
  )
}

function Indicators() {
  const { companyId } = useWorkingCompany()
  const [view, setView] = useState<IndicatorsView | null>(null)
  const [loadError, setLoadError] = useState(false)

  const load = useCallback(async () => {
    if (!companyId) return
    setLoadError(false)
    try {
      setView(await loadIndicators(companyId))
    } catch {
      setLoadError(true)
    }
  }, [companyId])

  useEffect(() => {
    setView(null)
    void load()
  }, [load])

  const calc = useIndicatorsCalc(companyId, load)
  const sectors = view?.sectors
  const statuses = (sectors ?? []).map((s) => s.latest?.status).filter(Boolean) as Status[]
  const count = (st: Status) => (view ? statuses.filter((x) => x === st).length : undefined)
  const neverCalculated = view && !view.lastCalculatedAt
  const readyCount = (sectors ?? []).filter((s) => s.missing.length === 0).length

  return (
    <>
      <PageHeader
        title="Indicadores OTZ"
        description="Os cinco indicadores da metodologia OTZ por setor e o status de dimensionamento."
        action={
          <button
            onClick={() => void calc.runCompany()}
            disabled={!view || !sectors?.length || calc.running !== null || readyCount === 0}
            title={readyCount === 0 && sectors?.length ? 'Nenhum setor com os cadastros completos' : undefined}
            className="flex items-center gap-2 rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-900 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {calc.running === 'company' && <Spinner />}
            {calc.running === 'company' ? 'Calculando…' : neverCalculated ? 'Calcular indicadores' : 'Recalcular empresa'}
          </button>
        }
      />
      <Notice value={calc.notice} onClose={() => calc.setNotice(null)} />
      <CalcErrorBanner error={calc.calcError} />

      {loadError ? (
        <ErrorBanner text="Não foi possível carregar os indicadores" onRetry={() => void load()} />
      ) : sectors && sectors.length === 0 ? (
        <EmptyState title="A empresa ainda não tem setores">
          Os indicadores são calculados por setor. Cadastre os setores, colaboradores, conveniadas e POPs primeiro.
          <Link to="/sectors" className="mt-4 rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-900">
            Ir para Setores
          </Link>
        </EmptyState>
      ) : (
        <>
          <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <SummaryCard label="Em sobrecarga" value={count('overload')} />
            <SummaryCard label="Em equilíbrio" value={count('balanced')} />
            <SummaryCard label="Em ociosidade" value={count('idle')} />
            <SummaryCard label="Conveniadas ativas" value={view?.activeConveniadas} hint="base de clientes por colaborador" />
          </div>
          <p className="mt-4 text-sm text-slate-500">
            {view?.lastCalculatedAt
              ? `Último cálculo: ${dt.format(new Date(view.lastCalculatedAt))}. Cada cálculo gera um novo registro — o histórico é preservado.`
              : view
                ? 'Os indicadores ainda não foram calculados. Use "Calcular indicadores" para gerar o primeiro registro.'
                : ' '}
          </p>
          <SectorIndicatorsTable sectors={sectors ?? null} running={calc.running} onCalc={(s) => void calc.runSector(s)} />
          <IndicatorsLegend />
        </>
      )}
    </>
  )
}
