import { useState, type FormEvent, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { createCompanyClient, type ClientType } from '../../lib/companies'
import { Spinner } from '../../components/Spinner'

const MIN_PASSWORD = 8 // espelha MIN_PASSWORD do handler da Edge Function
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** /master/companies/new — cadastro de empresa-cliente + acesso do gestor (docs/PAGINAS.md). */
export default function CompanyNew() {
  const navigate = useNavigate()
  const [name, setName] = useState('')
  const [clientType, setClientType] = useState<ClientType | ''>('')
  const [managerName, setManagerName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})

  // validação local (o servidor valida de novo)
  const local: Record<string, string> = {}
  if (email && !EMAIL_RE.test(email.trim())) local.manager_email = 'E-mail inválido'
  if (password && password.length < MIN_PASSWORD) local.manager_password = `Mínimo de ${MIN_PASSWORD} caracteres`
  const errs = { ...fieldErrors, ...local }

  const complete = name.trim() && clientType && managerName.trim() && email.trim() && password
  const canSubmit = Boolean(complete) && Object.keys(local).length === 0 && !submitting

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (!canSubmit || !clientType) return
    setSubmitting(true)
    setError(null)
    setFieldErrors({})
    const result = await createCompanyClient({
      name: name.trim(),
      client_type: clientType,
      manager_full_name: managerName.trim(),
      manager_email: email.trim(),
      manager_password: password,
    })
    if (result.ok) {
      navigate('/master/companies', { state: { created: { name: result.company.name, email: result.manager_profile.email } } })
      return
    }
    // mantém os dados preenchidos e mostra o erro específico
    setError(result.message)
    setFieldErrors(result.fields ?? {})
    setSubmitting(false)
  }

  // ao editar um campo, some o erro do servidor daquele campo
  const edit = (field: string, set: (v: string) => void) => (v: string) => {
    set(v)
    if (fieldErrors[field]) setFieldErrors(({ [field]: _, ...rest }) => rest)
  }

  return (
    <section className="max-w-2xl">
      <Link to="/master/companies" className="inline-flex min-h-10 items-center text-sm text-brand-500 hover:underline">
        ← Empresas-clientes
      </Link>
      <h1 className="mt-2 text-xl font-bold text-brand-900">Cadastrar empresa</h1>

      <form onSubmit={onSubmit} noValidate className="mt-6 space-y-6">
        {error && (
          <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </p>
        )}

        <fieldset className="rounded-xl border border-slate-200 bg-white p-5">
          <legend className="px-1 text-sm font-semibold text-slate-900">Dados da empresa</legend>
          <Field id="name" label="Nome da empresa" error={errs.name}>
            <input id="name" value={name} onChange={(e) => edit('name', setName)(e.target.value)} placeholder="Ex.: Promed" maxLength={200} className={inputCls(errs.name)} />
          </Field>
          <div className="mt-4">
            <p className="block text-sm font-medium text-slate-700" id="client-type-label">
              Tipo de cliente atendido
            </p>
            <div role="radiogroup" aria-labelledby="client-type-label" className="mt-2 grid grid-cols-2 gap-3">
              {(['b2b', 'b2c'] as const).map((t) => (
                <label
                  key={t}
                  className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2.5 text-sm ${
                    clientType === t ? 'border-brand-500 bg-brand-100/50 text-brand-900' : 'border-slate-300 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <input type="radio" name="client_type" value={t} checked={clientType === t} onChange={() => edit('client_type', (v) => setClientType(v as ClientType))(t)} className="accent-brand-700" />
                  <span>
                    <strong>{t.toUpperCase()}</strong> — {t === 'b2b' ? 'empresas' : 'pessoas físicas'}
                  </span>
                </label>
              ))}
            </div>
            {errs.client_type && <p className="mt-1 text-xs text-red-600">{errs.client_type}</p>}
          </div>
        </fieldset>

        <fieldset className="rounded-xl border border-slate-200 bg-white p-5">
          <legend className="px-1 text-sm font-semibold text-slate-900">Acesso do gestor</legend>
          <Field id="manager_full_name" label="Nome do gestor" error={errs.manager_full_name}>
            <input id="manager_full_name" value={managerName} onChange={(e) => edit('manager_full_name', setManagerName)(e.target.value)} autoComplete="off" className={inputCls(errs.manager_full_name)} />
          </Field>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <Field id="manager_email" label="E-mail (login)" error={errs.manager_email}>
              <input id="manager_email" type="email" inputMode="email" value={email} onChange={(e) => edit('manager_email', setEmail)(e.target.value)} autoComplete="off" className={inputCls(errs.manager_email)} />
            </Field>
            <Field id="manager_password" label="Senha inicial" error={errs.manager_password}>
              <div className="relative">
                <input
                  id="manager_password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => edit('manager_password', setPassword)(e.target.value)}
                  autoComplete="new-password"
                  className={`${inputCls(errs.manager_password)} pr-16`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute inset-y-0 right-0 px-3 text-xs font-medium text-slate-500 hover:text-slate-800"
                >
                  {showPassword ? 'Ocultar' : 'Mostrar'}
                </button>
              </div>
            </Field>
          </div>
          <p className="mt-4 rounded-lg bg-brand-100/60 px-3 py-2 text-xs text-brand-900">
            O gestor usará este e-mail e esta senha no primeiro acesso. Envie as credenciais a ele por um canal seguro — o sistema não
            envia e-mails.
          </p>
        </fieldset>

        <div className="flex flex-wrap gap-3">
          <button
            type="submit"
            disabled={!canSubmit}
            className="flex items-center gap-2 rounded-lg bg-brand-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-900 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {submitting && <Spinner />}
            {submitting ? 'Criando empresa…' : 'Criar empresa'}
          </button>
          <Link to="/master/companies" className="rounded-lg border border-slate-300 px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-100">
            Cancelar
          </Link>
        </div>
      </form>
    </section>
  )
}

const inputCls = (err?: string) =>
  `mt-1 block w-full rounded-lg border px-3 py-2 text-slate-900 outline-none focus:ring-2 ${
    err ? 'border-red-400 focus:ring-red-500/30' : 'border-slate-300 focus:border-brand-500 focus:ring-brand-500/30'
  }`

function Field({ id, label, error, children }: { id: string; label: string; error?: string; children: ReactNode }) {
  return (
    <div className="mt-2 first:mt-0">
      <label htmlFor={id} className="block text-sm font-medium text-slate-700">
        {label}
      </label>
      {children}
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
    </div>
  )
}
