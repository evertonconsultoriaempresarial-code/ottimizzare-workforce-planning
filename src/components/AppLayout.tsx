import { useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { roleLabel } from '../lib/roles'
import { navByRole } from '../routes/nav'
import { WorkingCompanyProvider } from '../lib/workingCompany'

/** Layout base das áreas logadas: menu lateral por papel + barra superior. */
export default function AppLayout() {
  const { profile, company, signOut } = useAuth()
  const [menuOpen, setMenuOpen] = useState(false)
  const location = useLocation()

  // fecha o menu móvel ao navegar
  useEffect(() => setMenuOpen(false), [location.pathname])

  if (!profile) return null
  const items = navByRole[profile.role]

  const sidebar = (
    <nav aria-label="Menu principal" className="flex h-full flex-col">
      <div className="px-5 py-5">
        <p className="text-[11px] font-semibold tracking-widest text-brand-100/70 uppercase">OTTIMIZZARE</p>
        <p className="text-base font-bold text-white">Workforce Planning</p>
      </div>
      <ul className="flex-1 space-y-0.5 px-3">
        {items.map((item) => (
          <li key={item.to}>
            <NavLink
              to={item.to}
              end
              className={({ isActive }) =>
                `block rounded-md px-3 py-2 text-sm font-medium transition-colors ${
                  isActive || isCompanyDetail(item.to, location.pathname) ? 'bg-white/15 text-white' : 'text-brand-100/80 hover:bg-white/10 hover:text-white'
                }`
              }
            >
              {item.label}
            </NavLink>
          </li>
        ))}
      </ul>
      <div className="border-t border-white/10 px-5 py-4 text-xs text-brand-100/70">{roleLabel[profile.role]}</div>
    </nav>
  )

  return (
    <div className="min-h-screen lg:flex">
      {/* menu fixo no desktop */}
      <aside className="hidden w-60 shrink-0 bg-brand-900 lg:block">
        <div className="sticky top-0 h-screen">{sidebar}</div>
      </aside>

      {/* menu gaveta no celular */}
      {menuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button aria-label="Fechar menu" className="absolute inset-0 bg-slate-900/50" onClick={() => setMenuOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-64 bg-brand-900 shadow-xl">{sidebar}</aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-slate-200 bg-white px-4">
          <button
            type="button"
            className="-ml-1 rounded-md p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
            aria-label="Abrir menu"
            onClick={() => setMenuOpen(true)}
          >
            <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M4 6h16M4 12h16M4 18h16" strokeLinecap="round" />
            </svg>
          </button>
          <p className="min-w-0 flex-1 truncate text-sm font-semibold text-slate-800">{company?.name}</p>
          <div className="hidden text-right sm:block">
            <p className="text-sm font-medium text-slate-800">{profile.full_name || profile.email}</p>
            <p className="text-xs text-slate-500">{profile.email}</p>
          </div>
          <button
            type="button"
            onClick={() => void signOut()}
            className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-100"
          >
            Sair
          </button>
        </header>
        <main className="flex-1 px-4 py-6 sm:px-6 lg:px-8">
          <WorkingCompanyProvider>
            <Outlet />
          </WorkingCompanyProvider>
        </main>
      </div>
    </div>
  )
}

/** O detalhe /master/companies/:id pertence ao item "Empresas-clientes" (mas /new não). */
function isCompanyDetail(to: string, pathname: string) {
  return to === '/master/companies' && /^\/master\/companies\/(?!new$)[^/]+$/.test(pathname)
}
