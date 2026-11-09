import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { homeFor, type Role } from '../lib/roles'
import { FullPageLoader } from '../components/Spinner'

/** Exige sessão + perfil válido. Sem login → /login (guardando a rota pedida). */
export function RequireAuth() {
  const { status, reload, signOut } = useAuth()
  const location = useLocation()

  if (status === 'loading') return <FullPageLoader label="Verificando acesso…" />
  if (status === 'error')
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 px-4 text-center">
        <p className="text-slate-700">Não foi possível carregar seu perfil.</p>
        <div className="flex gap-3">
          <button onClick={reload} className="rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-900">
            Tentar novamente
          </button>
          <button onClick={() => void signOut()} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100">
            Sair
          </button>
        </div>
      </div>
    )
  if (status === 'signed_out') return <Navigate to="/login" replace state={{ from: location.pathname }} />
  return <Outlet />
}

/** Restringe a um papel; quem não tem o papel volta ao próprio painel. */
export function RequireRole({ role }: { role: Role }) {
  const { profile } = useAuth()
  if (!profile) return null
  if (profile.role !== role) return <Navigate to={homeFor(profile.role)} replace />
  return <Outlet />
}

/** "/" → painel do papel do usuário. */
export function HomeRedirect() {
  const { profile } = useAuth()
  return profile ? <Navigate to={homeFor(profile.role)} replace /> : null
}
