import { ErrorBanner, Notice, type NoticeValue } from '../../components/ui'
import { CompanyActivation } from '../../components/CompanyActivation'
import { useResponsiveTable } from '../../lib/useResponsiveTable'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { clientTypeLabel, listClientCompanies, type CompanyRow } from '../../lib/companies'

type StatusFilter = 'all' | 'active' | 'inactive'
type Created = { name: string; email: string }

const dateFmt = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short' })

/** /master/companies — lista de empresas-clientes (docs/PAGINAS.md). */
export default function CompaniesList() {
  const tableRef = useResponsiveTable<HTMLTableElement>()
  const [rows, setRows] = useState<CompanyRow[] | null>(null)
  const [notice, setNotice] = useState<NoticeValue>(null)
  const [error, setError] = useState(false)
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState<StatusFilter>('all')
  const location = useLocation()
  const navigate = useNavigate()
  const [created] = useState<Created | null>(() => (location.state as { created?: Created } | null)?.created ?? null)

  // limpa o aviso de "cadastrada" do histórico para não reaparecer ao recarregar
  useEffect(() => {
    if (created) navigate(location.pathname, { replace: true, state: null })
  }, [created, navigate, location.pathname])

  const load = useCallback(async () => {
    setError(false)
    setRows(null)
    try {
      setRows(await listClientCompanies())
    } catch {
      setError(true)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const filtered = useMemo(() => {
    const q = query.trim().toLocaleLowerCase('pt-BR')
    return (rows ?? []).filter(
      (c) =>
        (!q || c.name.toLocaleLowerCase('pt-BR').includes(q)) &&
        (status === 'all' || (status === 'active' ? c.active : !c.active)),
    )
  }, [rows, query, status])

  const summary = error ? { total: null, active: null, overload: null } : rows && {
    total: rows.length,
    active: rows.filter((c) => c.active).length,
    overload: rows.filter((c) => c.hasOverload).length,
  }

  return (
    <section>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-bold text-brand-900">Empresas-clientes</h1>
        <Link to="/master/companies/new" className="rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-900">
          Cadastrar empresa
        </Link>
      </div>

      <Notice value={notice} onClose={() => setNotice(null)} />
      {created && (
        <p role="status" className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          Empresa <strong>{created.name}</strong> cadastrada. O gestor já pode entrar com <strong>{created.email}</strong> e a senha
          inicial definida.
        </p>
      )}

      {/* cards de resumo */}
      <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3">
        <SummaryCard label="Total de empresas" value={summary?.total} />
        <SummaryCard label="Empresas ativas" value={summary?.active} />
        <SummaryCard label="Com setor em sobrecarga" value={summary?.overload} hint="último cálculo de indicadores" />
      </div>

      {error ? (
        <ErrorBanner text="Não foi possível carregar as empresas" onRetry={() => void load()} />
      ) : rows && rows.length === 0 ? (
        <div className="mt-6 rounded-xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
          <svg viewBox="0 0 48 48" className="mx-auto size-12 text-slate-300" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <path d="M8 40V14l12-6v32M20 40V20l20-6v26M4 40h40M26 26h4m-4 6h4m6-6h0m0 6h0M12 20h4m-4 6h4m-4 6h4" strokeLinecap="round" />
          </svg>
          <p className="mt-3 font-medium text-slate-700">Nenhuma empresa-cliente cadastrada ainda</p>
          <Link to="/master/companies/new" className="mt-4 inline-block rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-900">
            Cadastrar primeira empresa
          </Link>
        </div>
      ) : (
        <>
          <div className="mt-6 flex flex-col gap-3 sm:flex-row">
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar por nome"
              aria-label="Buscar por nome"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/30 sm:max-w-xs"
            />
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as StatusFilter)}
              aria-label="Filtrar por status"
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-brand-500"
            >
              <option value="all">Todas</option>
              <option value="active">Ativas</option>
              <option value="inactive">Inativas</option>
            </select>
          </div>

          <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table ref={tableRef} className="rtable w-full min-w-[560px] text-left text-sm" aria-busy={!rows || undefined}>
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold tracking-wide text-slate-500 uppercase">
                <tr>
                  <th className="px-4 py-3">Nome</th>
                  <th className="px-4 py-3">Tipo de cliente</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Criada em</th>
                  <th className="px-4 py-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {!rows
                  ? Array.from({ length: 4 }, (_, i) => (
                      <tr key={i} aria-hidden="true">
                        {Array.from({ length: 5 }, (_, j) => (
                          <td key={j} className="px-4 py-3">
                            <div className="h-4 animate-pulse rounded bg-slate-200" />
                          </td>
                        ))}
                      </tr>
                    ))
                  : filtered.map((c) => (
                      <tr key={c.id}>
                        <td className="px-4 py-3 font-medium text-slate-900">
                          <Link to={`/master/companies/${c.id}`} className="hover:text-brand-500 hover:underline">
                            {c.name}
                          </Link>
                          {c.hasOverload && (
                            <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800">sobrecarga</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-slate-700">{clientTypeLabel[c.client_type]}</td>
                        <td className="px-4 py-3">
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                              c.active ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-600'
                            }`}
                          >
                            {c.active ? 'Ativa' : 'Inativa'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-slate-600">{dateFmt.format(new Date(c.created_at))}</td>
                        <td className="px-4 py-3 text-right">
                          <span className="inline-flex flex-wrap items-center justify-end gap-x-4 gap-y-1">
                            <Link to={`/master/companies/${c.id}`} className="font-medium text-brand-500 hover:underline">
                              Abrir
                            </Link>
                            <CompanyActivation
                              company={c}
                              onNotice={setNotice}
                              onChanged={(active) => setRows((list) => (list ?? []).map((x) => (x.id === c.id ? { ...x, active } : x)))}
                            />
                          </span>
                        </td>
                      </tr>
                    ))}
                {rows && filtered.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                      Nenhuma empresa encontrada com esses filtros.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  )
}

function SummaryCard({ label, value, hint }: { label: string; value: number | null | undefined; hint?: string }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3 sm:p-4">
      <p className="text-sm text-slate-600">{label}</p>
      {value === undefined ? (
        <div className="mt-2 h-7 w-12 animate-pulse rounded bg-slate-200" aria-hidden="true" />
      ) : (
        <p className="mt-1 text-2xl font-bold text-brand-900">{value ?? '—'}</p>
      )}
      {hint && <p className="mt-1 text-xs text-slate-400">{hint}</p>}
    </div>
  )
}
