import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useAuth } from './auth'
import { db } from './db'

/**
 * Empresa em que as telas de operação (/sectors, /employees, /pops…) trabalham.
 * Gestor: sempre a própria empresa. Master: a empresa-cliente que ele escolheu
 * acompanhar (docs/PAGINAS.md, "Observações gerais de navegação").
 * O RLS continua sendo a garantia; isto só define o escopo das telas.
 */
type CompanyOption = { id: string; name: string; active: boolean }
type WorkingCompany = {
  companyId: string | null
  companyName: string | null
  isMaster: boolean
  /** Master: lista de empresas-clientes (null = carregando). */
  options: CompanyOption[] | null
  optionsError: boolean
  reloadOptions: () => void
  select: (id: string) => void
}

const Ctx = createContext<WorkingCompany | null>(null)
const STORAGE_KEY = 'ott.master.workingCompany'

function readStored(): string | null {
  try {
    return sessionStorage.getItem(STORAGE_KEY)
  } catch {
    return null
  }
}

export function WorkingCompanyProvider({ children }: { children: ReactNode }) {
  const { profile, company } = useAuth()
  const isMaster = profile?.role === 'master'
  const [selected, setSelected] = useState<string | null>(readStored)
  const [options, setOptions] = useState<CompanyOption[] | null>(null)
  const [optionsError, setOptionsError] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)
  const reloadOptions = useCallback(() => {
    setOptionsError(false)
    setOptions(null)
    setReloadKey((k) => k + 1)
  }, [])

  useEffect(() => {
    if (!isMaster) return
    db()
      .from('companies')
      .select('id, name, active')
      .eq('is_master', false)
      .order('name')
      .then(({ data, error }) => {
        if (error) setOptionsError(true)
        else setOptions(data)
      }, () => setOptionsError(true))
  }, [isMaster, reloadKey])

  const select = useCallback((id: string) => {
    setSelected(id || null)
    try {
      if (id) sessionStorage.setItem(STORAGE_KEY, id)
      else sessionStorage.removeItem(STORAGE_KEY)
    } catch {
      /* armazenamento indisponível: vale só nesta aba */
    }
  }, [])

  const value = useMemo<WorkingCompany>(() => {
    if (!isMaster) return { companyId: profile?.company_id ?? null, companyName: company?.name ?? null, isMaster: false, options: null, optionsError: false, reloadOptions, select }
    const chosen = options?.find((o) => o.id === selected) ?? null
    return { companyId: chosen?.id ?? null, companyName: chosen?.name ?? null, isMaster: true, options, optionsError, reloadOptions, select }
  }, [isMaster, profile, company, options, optionsError, selected, select, reloadOptions])

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useWorkingCompany(): WorkingCompany {
  const ctx = useContext(Ctx)
  if (!ctx) throw new Error('useWorkingCompany precisa estar dentro de <WorkingCompanyProvider>')
  return ctx
}
