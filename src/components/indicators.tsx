// Componentes de indicadores OTZ compartilhados por /indicators, /dashboard e
// /master/companies/:companyId.
import { Spinner } from './Spinner'
import { useResponsiveTable } from '../lib/useResponsiveTable'
import { OTZ, statusLabel, type SectorIndicators, type Status } from '../lib/indicators'

export const dt = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' })
export const n2 = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 })
export const pct = new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 1 })

export const statusCls: Record<Status, string> = {
  overload: 'bg-red-100 text-red-800',
  balanced: 'bg-emerald-100 text-emerald-800',
  idle: 'bg-amber-100 text-amber-800',
}

/** Badge Sobrecarga / Equilíbrio / Ociosidade (ou "não calculado"). */
export function StatusBadge({ status }: { status: Status | null | undefined }) {
  if (!status) return <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium whitespace-nowrap text-slate-500">Não calculado</span>
  return <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap ${statusCls[status]}`}>{statusLabel[status]}</span>
}

/** Barra do índice de ocupação, colorida pelo status. */
export function OccupancyBar({ value, status, className = 'w-20' }: { value: number; status: Status | null; className?: string }) {
  return (
    <span className={`block h-1.5 overflow-hidden rounded-full bg-slate-100 ${className}`} aria-hidden="true">
      <span
        className={`block h-full ${status === 'overload' ? 'bg-red-500' : status === 'idle' ? 'bg-amber-400' : 'bg-emerald-500'}`}
        style={{ width: `${Math.min(100, value * 100)}%` }}
      />
    </span>
  )
}

/** Tabela dos 5 indicadores por setor. Sem onCalc, não mostra a coluna de ação. */
export function SectorIndicatorsTable({
  sectors,
  running = null,
  onCalc,
}: {
  sectors: SectorIndicators[] | null
  running?: string | null
  onCalc?: (s: SectorIndicators) => void
}) {
  const tableRef = useResponsiveTable<HTMLTableElement>()
  const cols = onCalc ? 8 : 7
  return (
    <div className="mt-3 overflow-x-auto rounded-xl border border-slate-200 bg-white">
      <table ref={tableRef} className="rtable w-full min-w-[900px] text-left text-sm" aria-busy={!sectors || undefined}>
        <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold tracking-wide text-slate-500 uppercase">
          <tr>
            <th className="px-4 py-3">Setor</th>
            <th className="px-4 py-3 text-right">Clientes / colab.</th>
            <th className="px-4 py-3 text-right">Carga operacional</th>
            <th className="px-4 py-3 text-right">Complex. documental</th>
            <th className="px-4 py-3 text-right">Horas produtivas</th>
            <th className="px-4 py-3 text-right">Ocupação</th>
            <th className="px-4 py-3">Status</th>
            {onCalc && <th className="px-4 py-3 text-right">Ação</th>}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {!sectors
            ? Array.from({ length: 3 }, (_, i) => (
                <tr key={i} aria-hidden="true">
                  {Array.from({ length: cols }, (_, j) => (
                    <td key={j} className="px-4 py-3">
                      <div className="h-4 animate-pulse rounded bg-slate-200" />
                    </td>
                  ))}
                </tr>
              ))
            : sectors.map((s) => <SectorRow key={s.id} s={s} running={running} onCalc={onCalc && (() => onCalc(s))} />)}
        </tbody>
      </table>
    </div>
  )
}

function SectorRow({ s, running, onCalc }: { s: SectorIndicators; running: string | null; onCalc?: () => void }) {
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
          <span className="inline-flex flex-col items-end">
            <span>{n2.format(l.available_productive_hours)} h</span>
            {slack !== null && (
              <span className={`block text-xs ${slack < 0 ? 'text-red-600' : 'text-slate-500'}`}>
                {slack < 0 ? `déficit de ${n2.format(-slack)} h` : `folga de ${n2.format(slack)} h`}
              </span>
            )}
          </span>
        ) : (
          dash
        )}
      </td>
      <td className="px-4 py-3 text-right tabular-nums">
        {l?.occupancy_index !== null && l ? (
          <span className="inline-flex flex-col items-end">
            <span>{pct.format(l.occupancy_index)}</span>
            <OccupancyBar value={l.occupancy_index} status={l.status} className="mt-1 w-20" />
          </span>
        ) : (
          dash
        )}
      </td>
      <td className="px-4 py-3">
        {l?.status ? <StatusBadge status={l.status} /> : dash}
      </td>
      {onCalc && (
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
      )}
    </tr>
  )
}

export function IndicatorsLegend() {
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

/** "2 Sobrecarga · 1 Equilíbrio · 0 Ociosidade" a partir do último snapshot de cada setor. */
export function StatusDistribution({ sectors }: { sectors: SectorIndicators[] }) {
  const count = (st: Status) => sectors.filter((s) => s.latest?.status === st).length
  const pending = sectors.filter((s) => !s.latest).length
  return (
    <ul className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-slate-600" aria-label="Setores por status">
      {(['overload', 'balanced', 'idle'] as const).map((st) => (
        <li key={st} className="flex items-center gap-1.5">
          <strong className="text-base text-slate-900 tabular-nums">{count(st)}</strong>
          <StatusBadge status={st} />
        </li>
      ))}
      {pending > 0 && (
        <li className="flex items-center gap-1.5">
          <strong className="text-base text-slate-900 tabular-nums">{pending}</strong>
          <StatusBadge status={null} />
        </li>
      )}
    </ul>
  )
}

const statusOrder: Record<string, number> = { overload: 0, balanced: 1, idle: 2 }

/** Lista compacta de setores com status e ocupação (sobrecarga primeiro). */
export function SectorStatusList({ sectors }: { sectors: SectorIndicators[] }) {
  const sorted = [...sectors].sort(
    (a, b) => (statusOrder[a.latest?.status ?? ''] ?? 3) - (statusOrder[b.latest?.status ?? ''] ?? 3) || a.name.localeCompare(b.name, 'pt-BR'),
  )
  return (
    <ul className="divide-y divide-slate-100" aria-label="Status por setor">
      {sorted.map((s) => (
        <li key={s.id} className="flex items-center justify-between gap-3 py-2.5" data-sector={s.name}>
          <div className="min-w-0">
            <p className="truncate font-medium text-slate-900">{s.name}</p>
            <p className="text-xs text-slate-500">
              {s.latest?.occupancy_index != null ? `Ocupação ${pct.format(s.latest.occupancy_index)}` : s.missing.length ? `Falta ${s.missing.join(', ')}` : 'Pronto para calcular'}
            </p>
          </div>
          <div className="flex shrink-0 flex-col items-end gap-1">
            <StatusBadge status={s.latest?.status} />
            {s.latest?.occupancy_index != null && <OccupancyBar value={s.latest.occupancy_index} status={s.latest.status} className="w-16" />}
          </div>
        </li>
      ))}
    </ul>
  )
}
