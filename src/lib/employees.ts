import { db, ensureAffected, fetchAll } from './db'

export type Employee = { id: string; full_name: string; sector_id: string; tasks_per_employee: number }
export type SectorOption = { id: string; name: string }

export async function listSectorOptions(companyId: string): Promise<SectorOption[]> {
  return fetchAll<SectorOption>((a, b) => db().from('sectors').select('id, name').eq('company_id', companyId).order('name').range(a, b))
}

export async function listEmployees(companyId: string): Promise<Employee[]> {
  return fetchAll<Employee>((a, b) =>
    db().from('employees').select('id, full_name, sector_id, tasks_per_employee').eq('company_id', companyId).order('full_name').range(a, b),
  )
}

export type EmployeeInput = { full_name: string; sector_id: string; tasks_per_employee: number }

export async function saveEmployee(companyId: string, input: EmployeeInput, id?: string): Promise<void> {
  if (id) {
    const { data, error } = await db().from('employees').update(input).eq('id', id).eq('company_id', companyId).select('id')
    if (error) throw error
    return ensureAffected(data)
  }
  const { error } = await db().from('employees').insert({ ...input, company_id: companyId })
  if (error) throw error
}

export async function deleteEmployee(id: string): Promise<void> {
  const { data, error } = await db().from('employees').delete().eq('id', id).select('id')
  if (error) throw error
  ensureAffected(data)
}
