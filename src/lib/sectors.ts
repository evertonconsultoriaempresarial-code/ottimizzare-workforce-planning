import { db, ensureAffected, fetchAll } from './db'

export type SectorRow = {
  id: string
  name: string
  daily_productive_hours: number
  employees: number
  pops: number
}

/** Setores da empresa com nº de colaboradores e de POPs (colunas da tela /sectors). */
export async function listSectorsWithCounts(companyId: string): Promise<SectorRow[]> {
  const [sectors, employees, pops] = await Promise.all([
    fetchAll<{ id: string; name: string; daily_productive_hours: number }>((a, b) =>
      db().from('sectors').select('id, name, daily_productive_hours').eq('company_id', companyId).order('name').range(a, b),
    ),
    fetchAll<{ sector_id: string }>((a, b) => db().from('employees').select('sector_id').eq('company_id', companyId).range(a, b)),
    fetchAll<{ sector_id: string }>((a, b) => db().from('pops').select('sector_id').eq('company_id', companyId).range(a, b)),
  ])
  const count = (rows: { sector_id: string }[]) => rows.reduce((m, r) => m.set(r.sector_id, (m.get(r.sector_id) ?? 0) + 1), new Map<string, number>())
  const e = count(employees)
  const p = count(pops)
  return sectors.map((s) => ({ ...s, daily_productive_hours: Number(s.daily_productive_hours), employees: e.get(s.id) ?? 0, pops: p.get(s.id) ?? 0 }))
}

export type SectorInput = { name: string; daily_productive_hours: number }

export async function saveSector(companyId: string, input: SectorInput, id?: string): Promise<void> {
  if (id) {
    const { data, error } = await db().from('sectors').update(input).eq('id', id).eq('company_id', companyId).select('id')
    if (error) throw error
    return ensureAffected(data)
  }
  const { error } = await db().from('sectors').insert({ ...input, company_id: companyId })
  if (error) throw error
}

export async function deleteSector(id: string): Promise<void> {
  const { data, error } = await db().from('sectors').delete().eq('id', id).select('id')
  if (error) throw error
  ensureAffected(data)
}
