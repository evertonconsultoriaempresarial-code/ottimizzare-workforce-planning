import { db, fetchAll } from './db'

// Espelham os parâmetros de calculate_sector_indicators (docs/OTZ_CALCULO.md).
// Usados só na legenda e na checagem prévia de dados-base; o cálculo é no banco.
export const OTZ = { hoursPerTask: 0.5, overloadAbove: 1.0, idleBelow: 0.7 }

export type Status = 'overload' | 'balanced' | 'idle'
export const statusLabel: Record<Status, string> = { overload: 'Sobrecarga', balanced: 'Equilíbrio', idle: 'Ociosidade' }

export type Snapshot = {
  id: string
  sector_id: string
  clients_per_employee: number | null
  operational_load: number | null
  documental_complexity: number | null
  available_productive_hours: number | null
  occupancy_index: number | null
  status: Status | null
  calculated_at: string
}

export type SectorIndicators = {
  id: string
  name: string
  /** dados-base faltando (vazio = pode calcular) — mesma regra da RPC */
  missing: string[]
  latest: Snapshot | null
  history: number
}

export type IndicatorsView = {
  sectors: SectorIndicators[]
  activeConveniadas: number
  employeesTotal: number
  popsTotal: number
  lastCalculatedAt: string | null
}

const num = (v: unknown) => (v === null || v === undefined ? null : Number(v))

export async function loadIndicators(companyId: string): Promise<IndicatorsView> {
  const [sectors, employees, pops, conv, snaps] = await Promise.all([
    fetchAll<{ id: string; name: string; daily_productive_hours: number }>((a, b) =>
      db().from('sectors').select('id, name, daily_productive_hours').eq('company_id', companyId).order('name').range(a, b),
    ),
    fetchAll<{ sector_id: string; tasks_per_employee: number }>((a, b) =>
      db().from('employees').select('sector_id, tasks_per_employee').eq('company_id', companyId).range(a, b),
    ),
    fetchAll<{ sector_id: string }>((a, b) => db().from('pops').select('sector_id').eq('company_id', companyId).range(a, b)),
    db().from('conveniadas').select('id', { count: 'exact', head: true }).eq('company_id', companyId).eq('active', true),
    fetchAll<Snapshot>((a, b) =>
      db()
        .from('sector_indicators')
        .select('id, sector_id, clients_per_employee, operational_load, documental_complexity, available_productive_hours, occupancy_index, status, calculated_at')
        .eq('company_id', companyId)
        .order('calculated_at', { ascending: false })
        .range(a, b),
    ),
  ])
  if (conv.error) throw conv.error
  const activeConveniadas = conv.count ?? 0

  const emp = new Map<string, { n: number; tasks: number }>()
  for (const e of employees) {
    const cur = emp.get(e.sector_id) ?? { n: 0, tasks: 0 }
    emp.set(e.sector_id, { n: cur.n + 1, tasks: cur.tasks + e.tasks_per_employee })
  }
  const popCount = pops.reduce((m, p) => m.set(p.sector_id, (m.get(p.sector_id) ?? 0) + 1), new Map<string, number>())
  const latest = new Map<string, Snapshot>()
  const history = new Map<string, number>()
  for (const s of snaps) {
    if (!latest.has(s.sector_id))
      latest.set(s.sector_id, {
        ...s,
        clients_per_employee: num(s.clients_per_employee),
        operational_load: num(s.operational_load),
        available_productive_hours: num(s.available_productive_hours),
        occupancy_index: num(s.occupancy_index),
      })
    history.set(s.sector_id, (history.get(s.sector_id) ?? 0) + 1)
  }

  return {
    activeConveniadas,
    employeesTotal: employees.length,
    popsTotal: pops.length,
    lastCalculatedAt: snaps[0]?.calculated_at ?? null,
    sectors: sectors.map((s) => {
      const e = emp.get(s.id) ?? { n: 0, tasks: 0 }
      const missing: string[] = []
      if (activeConveniadas === 0) missing.push('conveniadas ativas')
      if (e.n === 0) missing.push('colaboradores')
      if (e.n > 0 && e.tasks === 0) missing.push('tarefas dos colaboradores')
      if (!popCount.get(s.id)) missing.push('POPs')
      if (!(Number(s.daily_productive_hours) > 0)) missing.push('horas produtivas')
      return { id: s.id, name: s.name, missing, latest: latest.get(s.id) ?? null, history: history.get(s.id) ?? 0 }
    }),
  }
}

/** Mensagem para erros das RPCs (OTZ01 = dados-base incompletos). */
export function rpcErrorMessage(error: { code?: string; message?: string } | null): string {
  if (error?.code === 'OTZ01' && error.message) return error.message
  if (error?.code === '42501') return 'Você não tem permissão para calcular os indicadores desta empresa'
  return 'Não foi possível calcular os indicadores'
}

export async function calculateSector(sectorId: string): Promise<void> {
  const { error } = await db().rpc('calculate_sector_indicators', { p_sector_id: sectorId })
  if (error) throw new Error(rpcErrorMessage(error))
}

export type CompanyCalcResult = { calculated: number; skipped: Array<{ sector_id: string; name: string; missing: string[] }> }

export async function calculateCompany(companyId: string): Promise<CompanyCalcResult> {
  const { data, error } = await db().rpc('calculate_company_indicators', { p_company_id: companyId })
  if (error) throw new Error(rpcErrorMessage(error))
  return data as CompanyCalcResult
}
