import { useState } from 'react'
import { Spinner } from './Spinner'
import { setCompanyActive } from '../lib/companies'
import type { NoticeValue } from './ui'

/**
 * Ação Desativar/Reativar empresa com confirmação (lista e painel do Master).
 * Desativar bloqueia o acesso de todos os usuários da empresa; os dados ficam
 * guardados (soft-delete) e voltam ao reativar.
 */
export function CompanyActivation({
  company,
  onChanged,
  onNotice,
  variant = 'link',
}: {
  company: { id: string; name: string; active: boolean }
  onChanged: (active: boolean) => void
  onNotice: (n: NoticeValue) => void
  variant?: 'link' | 'button'
}) {
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const next = !company.active

  async function run() {
    setBusy(true)
    const r = await setCompanyActive(company.id, next)
    setBusy(false)
    setConfirming(false)
    if (r.ok) {
      onChanged(r.active)
      onNotice({
        kind: 'ok',
        text: r.active
          ? `Empresa "${company.name}" reativada. Os usuários dela voltam a ter acesso.`
          : `Empresa "${company.name}" desativada. Os usuários dela não conseguem mais acessar o sistema; os dados ficam guardados.`,
      })
    } else {
      if (r.active !== undefined && r.active !== company.active) onChanged(r.active) // falha parcial: reflete o estado real
      onNotice({ kind: 'error', text: r.message })
    }
  }

  const label = company.active ? 'Desativar' : 'Reativar'
  if (busy)
    return (
      <span className="inline-flex items-center gap-2 text-slate-500" role="status">
        <Spinner className="size-4" /> {company.active ? 'Desativando…' : 'Reativando…'}
      </span>
    )

  if (confirming)
    return (
      <span className={`inline-flex flex-wrap items-center gap-x-3 gap-y-1 ${variant === 'button' ? 'rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm' : ''}`}>
        <span className="text-slate-700">
          {company.active ? `Desativar ${company.name}? O gestor perde o acesso.` : `Reativar ${company.name}?`}
        </span>
        <button onClick={() => void run()} className={`font-semibold hover:underline ${company.active ? 'text-red-600' : 'text-emerald-700'}`}>
          Sim, {label.toLowerCase()}
        </button>
        <button onClick={() => setConfirming(false)} className="text-slate-500 hover:underline">
          Cancelar
        </button>
      </span>
    )

  return variant === 'button' ? (
    <button
      onClick={() => setConfirming(true)}
      className={`rounded-lg border px-4 py-2 text-sm font-semibold ${
        company.active ? 'border-red-300 bg-white text-red-700 hover:bg-red-50' : 'border-emerald-300 bg-white text-emerald-800 hover:bg-emerald-50'
      }`}
    >
      {label} empresa
    </button>
  ) : (
    <button onClick={() => setConfirming(true)} className={`font-medium hover:underline ${company.active ? 'text-red-600' : 'text-emerald-700'}`}>
      {label}
    </button>
  )
}
