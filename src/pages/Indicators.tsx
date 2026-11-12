import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { CompanyScope } from '../components/CompanyScope'
import { Spinner } from '../components/Spinner'
import { EmptyState, ErrorBanner, Notice, PageHeader, SummaryCard, type NoticeValue } from '../components/ui'
import { OTZ, calculateCompany, calculateSector, loadIndicators, statusLabel, type IndicatorsView, type SectorIndicators, type Status } from '../lib/indicators'
import { useWorkingCompany } from '../lib/workingCompany'

const dt = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' })
const n2 = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 })
const pct = new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 1 })

const statusCls: Record<Status, string> = {
  overload: 'bg-red-100 text-red-800',
  balanced: 'bg-emerald-100 text-emerald-800',
  idle: 'bg-amber-100 text-amber-800',
}

/** /indicators — cálculo e tabela dos 5 indicadores OTZ por setor (docs/PAGINAS.md). */
export default function IndicatorsPage() {
  return (
    <section>
      <CompanyScope>
        <Indicators />
      </CompanyScope>
    </section>
  )
}

function Indicators() {
  const { companyId } = useWorkingCompany()
  const [view, setView] = useState<IndicatorsView | null>(null)
  const [loadError, setLoadError] = useState(false)
  const [calcError, setCalcError] = useState<{ text: string; retry: () => void } | null>(null)
  const [running, setRunning] = useState<string | null>(null) // 'company' | sector id
  const [notice, setNotice] = useState<NoticeValue>(null)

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

  async function runCompany() {
    if (!companyId) return
    setRunning('company')
    setCalcError(null)
    setNotice(null)
    try {
      const r = await calculateCompany(companyId)
      const skipped = r.skipped.map((s) => `${s.name} (falta ${s.missing.join(', ')})`).join('; ')
      setNotice({
        kind: r.calculated ? 'ok' : 'error',
        text: `${r.calculated} ${r.calculated === 1 ? 'setor calculado' : 'setores calculados'}${skipped ? `. Não calculados: ${skipped}` : ''}`,
      })
      await load()
    } catch (e) {
      setCalcError({ text: (e as Error).message, retry: () => void runCompany() })
    } finally {
      setRunning(null)
    }
  }

  async function runSector(s: SectorIndicators) {
    setRunning(s.id)
    setCalcError(null)
    setNotice(null)
    try {
      await calculateSector(s.id)
      setNotice({ kind: 'ok', text: `Indicadores de "${s.name}" calculados` })
      await load()
    } catch (e) {
      setCalcError({ text: (e as Error).message, retry: () => void runSector(s) })
    } finally {
      setRunning(null)
    }
  }

  const sectors = view?.sectors
  const latest = (sectors ?? []).map((s) => s.latest?.status).filter(Boolean) as Status[]
  const count = (st: Status) => (view ? latest.filter((x) => x === st).length : undefined)
  const neverCalculated = view && !view.lastCalculatedAt
  const readyCount = (sectors ?? []).filter((s) => s.missing.length === 0).length

  return (
    <>
      <PageHeader
        title="Indicadores OTZ"
        description="Os cinco indicadores da metodologia OTZ por setor e o status de dimensionamento."
        action={
          <button
            onClick={() => void runCompany()}
            disabled={!view || !sectors?.length || running !== null || readyCount === 0}
            title={readyCount === 0 && sectors?.length ? 'Nenhum setor com os cadastros completos' : undefined}
            className="flex items-center gap-2 rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-900 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {running === 'company' && <Spinner />}
            {running === 'company' ? 'Calculando…' : neverCalculated ? 'Calcular indicadores' : 'Recalcular empresa'}
          </button>
        }
      />
      <Notice value={notice} onClose={() => setNotice(null)} />
      {calcError && (
        <div role="alert" className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <span>
            <strong className="block">Não foi possível calcular os indicadores</strong>
            {calcError.text !== 'Não foi possível calcular os indicadores' && calcError.text}
          </span>
          <button onClick={calcError.retry} className="rounded-md border border-red-300 bg-white px-3 py-1.5 font-medium hover:bg-red-100">
            Tentar novamente
          </button>
        </div>
      )}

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
          <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-4">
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

          <div className="mt-3 overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="w-full min-w-[980px] text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold tracking-wide text-slate-500 uppercase">
                <tr>
                  <th className="px-4 py-3">Setor</th>
                  <th className="px-4 py-3 text-right">Clientes / colab.</th>
                  <th className="px-4 py-3 text-right">Carga operacional</th>
                  <th className="px-4 py-3 text-right">Complex. documental</th>
                  <th className="px-4 py-3 text-right">Horas produtivas</th>
                  <th className="px-4 py-3 text-right">Ocupação</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Ação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {!sectors
                  ? Array.from({ length: 3 }, (_, i) => (
                      <tr key={i} aria-hidden="true">
                        {Array.from({ length: 8 }, (_, j) => (
                          <td key={j} className="px-4 py-3">
                            <div className="h-4 animate-pulse rounded bg-slate-200" />
                          </td>
                        ))}
                      </tr>
                    ))
                  : sectors.map((s) => <SectorRow key={s.id} s={s} running={running} onCalc={() => void runSector(s)} />)}
              </tbody>
            </table>
          </div>
          <Legend />
        </>
      )}
    </>
  )
}

function SectorRow({ s, running, onCalc }: { s: SectorIndicators; running: string | null; onCalc: () => void }) {
  const l = s.latest
  const slack = l && l.available_productive_hours !== null && l.occupancy_index !== null ? l.available_productive_hours * (1 - l.occupancy_index) : null
  const dash = <span className="text-slate-300">—</span>
  return (
    <tr className="align-top">
      <td className="px-4 py-3">
        <p className="font-medium text-slate-900">{s.name}</p>
        {l ? (
          <p className="text-xs text-slate-500">
            {dt.format(new Date(l.calculated_at))} · {s.history} {s.history === 1 ? 'cálculo' : 'cálculos'}
          </p>
        ) : (
          <p className="text-xs text-slate-500">Ainda não calculado</p>
        )}
        {s.missing.length > 0 && (
          <p className="mt-1 max-w-56 text-xs text-amber-700" data-testid="missing">
            Complete os cadastros do setor antes de calcular: falta {s.missing.join(', ')}
          </p>
        )}
      </td>
      <td className="px-4 py-3 text-right tabular-nums">{l?.clients_per_employee !== null && l ? n2.format(l.clients_per_employee) : dash}</td>
      <td className="px-4 py-3 text-right tabular-nums">{l?.operational_load ?? dash}</td>
      <td className="px-4 py-3 text-right tabular-nums">{l?.documental_complexity ?? dash}</td>
      <td className="px-4 py-3 text-right tabular-nums">
        {l?.available_productive_hours !== null && l ? (
          <>
            {n2.format(l.available_productive_hours)} h
            {slack !== null && (
              <span className={`block text-xs ${slack < 0 ? 'text-red-600' : 'text-slate-500'}`}>
                {slack < 0 ? `déficit de ${n2.format(-slack)} h` : `folga de ${n2.format(slack)} h`}
              </span>
            )}
          </>
        ) : (
          dash
        )}
      </td>
      <td className="px-4 py-3 text-right tabular-nums">
        {l?.occupancy_index !== null && l ? (
          <>
            {pct.format(l.occupancy_index)}
            <span className="mt-1 block h-1.5 w-20 overflow-hidden rounded-full bg-slate-100 sm:ml-auto" aria-hidden="true">
              <span
                className={`block h-full ${l.status === 'overload' ? 'bg-red-500' : l.status === 'idle' ? 'bg-amber-400' : 'bg-emerald-500'}`}
                style={{ width: `${Math.min(100, l.occupancy_index * 100)}%` }}
              />
            </span>
          </>
        ) : (
          dash
        )}
      </td>
      <td className="px-4 py-3">
        {l?.status ? <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap ${statusCls[l.status]}`}>{statusLabel[l.status]}</span> : dash}
      </td>
      <td className="px-4 py-3 text-right">
        <button
          onClick={onCalc}
          disabled={running !== null || s.missing.length > 0}
          title={s.missing.length ? `Falta: ${s.missing.join(', ')}` : undefined}
          className="inline-flex items-center gap-1.5 font-medium whitespace-nowrap text-brand-500 hover:underline disabled:cursor-not-allowed disabled:text-slate-300 disabled:no-underline"
        >
          {running === s.id && <Spinner className="size-3.5" />}
          Calcular
        </button>
      </td>
    </tr>
  )
}

function Legend() {
  return (
    <details className="mt-6 rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-600">
      <summary className="cursor-pointer font-medium text-slate-800">Como os indicadores são calculados</summary>
      <dl className="mt-3 grid gap-x-6 gap-y-2 sm:grid-cols-2">
        <div><dt className="font-medium text-slate-800">Clientes por colaborador</dt><dd>Conveniadas ativas da empresa ÷ colaboradores do setor.</dd></div>
        <div><dt className="font-medium text-slate-800">Carga operacional</dt><dd>Soma das tarefas mapeadas dos colaboradores do setor.</dd></div>
        <div><dt className="font-medium text-slate-800">Complexidade documental</dt><dd>Quantidade de POPs do setor.</dd></div>
        <div><dt className="font-medium text-slate-800">Horas produtivas disponíveis</dt><dd>Horas produtivas diárias do setor; ao lado, a folga ou déficit frente à demanda.</dd></div>
        <div className="sm:col-span-2">
          <dt className="font-medium text-slate-800">Índice de ocupação</dt>
          <dd>Demanda ÷ capacidade instalada. Demanda = carga operacional × {n2.format(OTZ.hoursPerTask)} h por tarefa; capacidade = horas produtivas diárias.</dd>
        </div>
      </dl>
      <ul className="mt-3 flex flex-wrap gap-3">
        <li><span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${statusCls.overload}`}>Sobrecarga</span> ocupação acima de {pct.format(OTZ.overloadAbove)}</li>
        <li><span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${statusCls.balanced}`}>Equilíbrio</span> de {pct.format(OTZ.idleBelow)} a {pct.format(OTZ.overloadAbove)}</li>
        <li><span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${statusCls.idle}`}>Ociosidade</span> abaixo de {pct.format(OTZ.idleBelow)}</li>
      </ul>
      <p className="mt-3 text-xs text-slate-400">
        Tempo por tarefa e faixas de corte são parâmetros da metodologia OTZ em calibração com a OTTIMIZZARE (docs/OTZ_CALCULO.md).
      </p>
    </details>
  )
}
