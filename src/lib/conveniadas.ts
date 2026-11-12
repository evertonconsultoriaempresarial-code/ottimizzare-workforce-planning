import { db, ensureAffected, fetchAll } from './db'

export type Conveniada = { id: string; name: string; active: boolean; notes: string | null }

export async function listConveniadas(companyId: string): Promise<Conveniada[]> {
  return fetchAll<Conveniada>((a, b) =>
    db().from('conveniadas').select('id, name, active, notes').eq('company_id', companyId).order('name').range(a, b),
  )
}

export type ConveniadaInput = { name: string; active: boolean; notes: string | null }

export async function saveConveniada(companyId: string, input: ConveniadaInput, id?: string): Promise<void> {
  if (id) {
    const { data, error } = await db().from('conveniadas').update(input).eq('id', id).eq('company_id', companyId).select('id')
    if (error) throw error
    return ensureAffected(data)
  }
  const { error } = await db().from('conveniadas').insert({ ...input, company_id: companyId })
  if (error) throw error
}

export async function setConveniadaActive(id: string, active: boolean): Promise<void> {
  const { data, error } = await db().from('conveniadas').update({ active }).eq('id', id).select('id')
  if (error) throw error
  ensureAffected(data)
}

export async function deleteConveniada(id: string): Promise<void> {
  const { data, error } = await db().from('conveniadas').delete().eq('id', id).select('id')
  if (error) throw error
  ensureAffected(data)
}

/** Cadastro em lote (um nome por linha), em blocos de 500. Retorna quantas foram criadas. */
export async function insertConveniadasBulk(companyId: string, names: string[]): Promise<number> {
  let created = 0
  for (let i = 0; i < names.length; i += 500) {
    const chunk = names.slice(i, i + 500).map((name) => ({ company_id: companyId, name, active: true }))
    const { error } = await db().from('conveniadas').insert(chunk)
    if (error) throw Object.assign(error, { created })
    created += chunk.length
  }
  return created
}

/** Normaliza a lista colada: apara, remove vazios e duplicados (também os já cadastrados). */
export function parseBulkNames(text: string, existing: string[]): { names: string[]; duplicates: number } {
  const seen = new Set(existing.map((n) => n.trim().toLocaleLowerCase('pt-BR')))
  const names: string[] = []
  let duplicates = 0
  for (const raw of text.split(/\r?\n/)) {
    const name = raw.trim().replace(/\s+/g, ' ')
    if (!name) continue
    const key = name.toLocaleLowerCase('pt-BR')
    if (seen.has(key)) {
      duplicates++
      continue
    }
    seen.add(key)
    names.push(name.slice(0, 200))
  }
  return { names, duplicates }
}
