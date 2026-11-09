import { useCallback, useEffect, useState } from 'react'
import { runConnectionChecks, type Check, type CheckStatus } from '../lib/connection'

const badge: Record<CheckStatus, string> = {
  ok: 'bg-emerald-100 text-emerald-800',
  warn: 'bg-amber-100 text-amber-800',
  fail: 'bg-red-100 text-red-800',
}
const badgeLabel: Record<CheckStatus, string> = { ok: 'OK', warn: 'Atenção', fail: 'Falha' }

/** Página técnica da fundação: confirma que o frontend fala com o Supabase. */
export default function ConnectionStatus() {
  const [checks, setChecks] = useState<Check[] | null>(null)
  const [loading, setLoading] = useState(true)

  const run = useCallback(async () => {
    setLoading(true)
    setChecks(await runConnectionChecks())
    setLoading(false)
  }, [])

  useEffect(() => {
    void run()
  }, [run])

  return (
    <main className="mx-auto max-w-2xl px-4 py-12">
      <header className="mb-8">
        <p className="text-xs font-semibold tracking-widest text-brand-700 uppercase">OTTIMIZZARE</p>
        <h1 className="mt-1 text-2xl font-bold text-brand-900">Workforce Planning</h1>
        <p className="mt-2 text-slate-600">Fundação do projeto — validação da conexão com o Supabase.</p>
      </header>

      <section className="rounded-xl border border-slate-200 bg-white shadow-sm">
        {loading && !checks ? (
          <p className="p-6 text-slate-500">Verificando conexão…</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {checks?.map((c) => (
              <li key={c.label} className="flex items-start justify-between gap-4 p-4 sm:p-5">
                <div className="min-w-0">
                  <p className="font-medium">{c.label}</p>
                  <p className="mt-0.5 text-sm break-words text-slate-600">{c.detail}</p>
                </div>
                <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ${badge[c.status]}`}>
                  {badgeLabel[c.status]}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <button
        type="button"
        onClick={() => void run()}
        disabled={loading}
        className="mt-6 rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-900 disabled:opacity-50"
      >
        {loading ? 'Verificando…' : 'Verificar novamente'}
      </button>
    </main>
  )
}
