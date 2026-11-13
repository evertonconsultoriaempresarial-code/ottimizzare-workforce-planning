import { useState } from 'react'
import type { NoticeValue } from '../components/ui'
import { calculateCompany, calculateSector, type SectorIndicators } from './indicators'

/**
 * Estado e ações de cálculo dos indicadores (botões "Recalcular empresa" e
 * "Calcular" por setor), compartilhado por /indicators e pelo painel do Master.
 */
export function useIndicatorsCalc(companyId: string | null, reload: () => Promise<void>) {
  const [running, setRunning] = useState<string | null>(null) // 'company' | id do setor
  const [calcError, setCalcError] = useState<{ text: string; retry: () => void } | null>(null)
  const [notice, setNotice] = useState<NoticeValue>(null)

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
      await reload()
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
      await reload()
    } catch (e) {
      setCalcError({ text: (e as Error).message, retry: () => void runSector(s) })
    } finally {
      setRunning(null)
    }
  }

  return { running, calcError, notice, setNotice, runCompany, runSector }
}

export function CalcErrorBanner({ error }: { error: { text: string; retry: () => void } | null }) {
  if (!error) return null
  return (
    <div role="alert" className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
      <span>
        <strong className="block">Não foi possível calcular os indicadores</strong>
        {error.text !== 'Não foi possível calcular os indicadores' && error.text}
      </span>
      <button onClick={error.retry} className="rounded-md border border-red-300 bg-white px-3 py-1.5 font-medium hover:bg-red-100">
        Tentar novamente
      </button>
    </div>
  )
}
