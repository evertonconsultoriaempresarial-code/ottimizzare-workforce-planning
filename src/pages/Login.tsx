import { useEffect, useState, type FormEvent } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { envProblems } from '../lib/env'
import { homeFor, isRoleArea } from '../lib/roles'
import { Spinner } from '../components/Spinner'

/** /login — porta única de entrada, e-mail + senha (docs/PAGINAS.md). */
export default function Login() {
  const { status, profile, accessError, signIn } = useAuth()
  const location = useLocation()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [showHelp, setShowHelp] = useState(false)

  // Após o login o AuthProvider carrega o perfil; aqui só acompanhamos o resultado
  useEffect(() => {
    if (status !== 'loading') setSubmitting(false)
  }, [status])

  // Já autenticado → vai direto para o painel (ou para a rota que pediu antes)
  if (status === 'ready' && profile) {
    const from = (location.state as { from?: string } | null)?.from
    const target = from && from !== '/' && isRoleArea(profile.role, from) ? from : homeFor(profile.role)
    return <Navigate to={target} replace />
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setSubmitting(true)
    const result = await signIn(email, password)
    if (result.error) {
      setError(result.error)
      setSubmitting(false)
    }
  }

  const configError = envProblems.length > 0
  const message = error ?? accessError
  const canSubmit = email.trim() !== '' && password !== '' && !submitting && !configError

  return (
    <main className="flex min-h-screen items-center justify-center bg-gradient-to-b from-brand-900 to-brand-700 px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-8 text-center text-white">
          <p className="text-xs font-semibold tracking-[0.3em] text-brand-100/80 uppercase">OTTIMIZZARE</p>
          <h1 className="mt-1 text-2xl font-bold">Workforce Planning</h1>
          <p className="mt-1 text-sm text-brand-100/80">Dimensionamento de equipes · Metodologia OTZ</p>
        </div>

        <form onSubmit={onSubmit} noValidate className="rounded-2xl bg-white p-6 shadow-xl sm:p-8">
          <h2 className="text-lg font-semibold text-slate-900">Entrar</h2>

          {configError && (
            <p role="alert" className="mt-4 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
              Sistema não configurado: {envProblems.join(' · ')}
            </p>
          )}
          {message && (
            <p role="alert" className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
              {message}
            </p>
          )}

          <label className="mt-5 block text-sm font-medium text-slate-700" htmlFor="email">
            E-mail
          </label>
          <input
            id="email"
            type="email"
            autoComplete="email"
            inputMode="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-slate-900 outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/30"
          />

          <label className="mt-4 block text-sm font-medium text-slate-700" htmlFor="password">
            Senha
          </label>
          <input
            id="password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-slate-900 outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/30"
          />

          <button
            type="submit"
            disabled={!canSubmit}
            className="mt-6 flex w-full items-center justify-center gap-2 rounded-lg bg-brand-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-900 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {submitting && <Spinner />}
            {submitting ? 'Entrando…' : 'Entrar'}
          </button>

          <button
            type="button"
            onClick={() => setShowHelp((v) => !v)}
            className="mt-4 w-full text-center text-xs text-slate-500 underline-offset-2 hover:underline"
            aria-expanded={showHelp}
          >
            Esqueceu a senha ou não tem acesso?
          </button>
          {showHelp && (
            <p className="mt-2 text-center text-xs text-slate-500">
              Os acessos são criados pela OTTIMIZZARE. Entre em contato com a consultoria para recuperar ou solicitar o seu.
            </p>
          )}
        </form>

        <p className="mt-6 text-center text-xs text-brand-100/70">Acesso restrito a usuários autorizados pela OTTIMIZZARE.</p>
      </div>
    </main>
  )
}
