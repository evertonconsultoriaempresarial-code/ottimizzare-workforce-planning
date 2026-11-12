import { useCallback, useEffect, useState } from 'react'
import { CompanyScope } from '../components/CompanyScope'
import { ErrorBanner, Notice, PageHeader, type NoticeValue } from '../components/ui'
import { Spinner } from '../components/Spinner'
import { getCompanyProfile, updateClientType, type ClientType, type CompanyProfile as Profile } from '../lib/companies'
import { friendlyDbError } from '../lib/db'
import { useWorkingCompany } from '../lib/workingCompany'

const OPTIONS: Array<{ value: ClientType; title: string; text: string }> = [
  { value: 'b2b', title: 'B2B — empresas', text: 'Atende outras empresas por contrato (ex.: conveniadas com ASO, PCMSO, e-Social). A carga vem de contratos ativos e permanentes.' },
  { value: 'b2c', title: 'B2C — pessoas físicas', text: 'Atende o consumidor final diretamente. A demanda tende a variar com o volume de atendimentos.' },
]

/** /company-profile — tipo de cliente (B2B/B2C) e dados básicos (docs/PAGINAS.md). */
export default function CompanyProfilePage() {
  return (
    <section className="max-w-2xl">
      <PageHeader title="Perfil da empresa" description="Tipo de cliente atendido e dados básicos." />
      <div className="mt-6">
        <CompanyScope>
          <ProfileForm />
        </CompanyScope>
      </div>
    </section>
  )
}

function ProfileForm() {
  const { companyId } = useWorkingCompany()
  const [profile, setProfile] = useState<Profile | null>(null)
  const [loadError, setLoadError] = useState(false)
  const [clientType, setClientType] = useState<ClientType | null>(null)
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState<NoticeValue>(null)

  const load = useCallback(async () => {
    if (!companyId) return
    setLoadError(false)
    setProfile(null)
    try {
      const p = await getCompanyProfile(companyId)
      setProfile(p)
      setClientType(p.client_type)
    } catch {
      setLoadError(true)
    }
  }, [companyId])

  useEffect(() => {
    void load()
  }, [load])

  async function save() {
    if (!companyId || !clientType) return
    setSaving(true)
    setNotice(null)
    try {
      await updateClientType(companyId, clientType)
      setProfile((p) => (p ? { ...p, client_type: clientType } : p))
      setNotice({ kind: 'ok', text: 'Perfil salvo' })
    } catch (e) {
      // mantém a seleção do usuário
      setNotice({ kind: 'error', text: `Não foi possível salvar o perfil. ${friendlyDbError(e, '')}`.trim() })
    } finally {
      setSaving(false)
    }
  }

  if (loadError) return <ErrorBanner text="Não foi possível carregar o perfil da empresa" onRetry={() => void load()} />
  const dirty = profile && clientType !== profile.client_type

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        void save()
      }}
      className="rounded-xl border border-slate-200 bg-white p-5"
    >
      <Notice value={notice} onClose={() => setNotice(null)} />
      <h2 className="text-sm font-semibold text-slate-900">Dados da empresa</h2>

      <label htmlFor="company-name" className="mt-4 block text-sm font-medium text-slate-700">
        Nome
      </label>
      {profile ? (
        <input id="company-name" value={profile.name} readOnly className="mt-1 block w-full cursor-not-allowed rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-600" />
      ) : (
        <div className="mt-1 h-10 animate-pulse rounded-lg bg-slate-200" aria-hidden="true" />
      )}
      <p className="mt-1 text-xs text-slate-500">Definido pela OTTIMIZZARE no cadastro da empresa.</p>

      <fieldset className="mt-5">
        <legend className="text-sm font-medium text-slate-700">Tipo de cliente atendido</legend>
        <div className="mt-2 grid gap-3 sm:grid-cols-2">
          {OPTIONS.map((o) =>
            profile ? (
              <label
                key={o.value}
                className={`cursor-pointer rounded-lg border p-3 text-sm ${
                  clientType === o.value ? 'border-brand-500 bg-brand-100/50' : 'border-slate-300 hover:bg-slate-50'
                }`}
              >
                <span className="flex items-center gap-2 font-semibold text-slate-900">
                  <input type="radio" name="client_type" value={o.value} checked={clientType === o.value} onChange={() => setClientType(o.value)} className="accent-brand-700" />
                  {o.title}
                </span>
                <span className="mt-1 block text-slate-600">{o.text}</span>
              </label>
            ) : (
              <div key={o.value} className="h-24 animate-pulse rounded-lg bg-slate-200" aria-hidden="true" />
            ),
          )}
        </div>
      </fieldset>
      <p className="mt-4 rounded-lg bg-brand-100/60 px-3 py-2 text-xs text-brand-900">
        O tipo de cliente caracteriza a natureza da operação e é considerado na interpretação dos indicadores OTZ e nas recomendações da IA.
      </p>

      <button
        type="submit"
        disabled={!dirty || saving}
        className="mt-5 flex items-center gap-2 rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-900 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {saving && <Spinner />}
        {saving ? 'Salvando…' : 'Salvar alterações'}
      </button>
    </form>
  )
}
