import { useCallback, useEffect, useMemo, useState } from 'react'
import { CompanyScope } from '../components/CompanyScope'
import { DataTable, EmptyState, ErrorBanner, Field, FormDialog, Notice, PageHeader, PrimaryButton, RowActions, SummaryCard, inputCls, type NoticeValue } from '../components/ui'
import {
  deleteConveniada,
  insertConveniadasBulk,
  listConveniadas,
  parseBulkNames,
  saveConveniada,
  setConveniadaActive,
  type Conveniada,
} from '../lib/conveniadas'
import { friendlyDbError } from '../lib/db'
import { useWorkingCompany } from '../lib/workingCompany'

type StatusFilter = 'all' | 'active' | 'inactive'
const PAGE = 100

/** /conveniadas — contratos ativos e permanentes (docs/PAGINAS.md, RS-08). */
export default function ConveniadasPage() {
  return (
    <section>
      <CompanyScope title="Conveniadas">
        <Conveniadas />
      </CompanyScope>
    </section>
  )
}

function Conveniadas() {
  const { companyId } = useWorkingCompany()
  const [rows, setRows] = useState<Conveniada[] | null>(null)
  const [loadError, setLoadError] = useState(false)
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState<StatusFilter>('all')
  const [limit, setLimit] = useState(PAGE)
  const [editing, setEditing] = useState<Conveniada | 'new' | null>(null)
  const [bulkOpen, setBulkOpen] = useState(false)
  const [confirming, setConfirming] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [notice, setNotice] = useState<NoticeValue>(null)

  const load = useCallback(async () => {
    if (!companyId) return
    setLoadError(false)
    setRows(null)
    try {
      setRows(await listConveniadas(companyId))
    } catch {
      setLoadError(true)
    }
  }, [companyId])

  useEffect(() => {
    void load()
  }, [load])

  const filtered = useMemo(() => {
    const q = query.trim().toLocaleLowerCase('pt-BR')
    return (rows ?? []).filter(
      (c) =>
        (status === 'all' || (status === 'active' ? c.active : !c.active)) &&
        (!q || c.name.toLocaleLowerCase('pt-BR').includes(q) || (c.notes ?? '').toLocaleLowerCase('pt-BR').includes(q)),
    )
  }, [rows, query, status])

  useEffect(() => setLimit(PAGE), [query, status])

  const activeCount = rows ? rows.filter((c) => c.active).length : undefined

  async function toggle(c: Conveniada) {
    setBusy(c.id)
    try {
      await setConveniadaActive(c.id, !c.active)
      setRows((r) => (r ?? []).map((x) => (x.id === c.id ? { ...x, active: !c.active } : x)))
      setNotice({ kind: 'ok', text: `"${c.name}" ${c.active ? 'desativada' : 'reativada'}` })
    } catch (e) {
      setNotice({ kind: 'error', text: friendlyDbError(e, 'Não foi possível alterar o status') })
    } finally {
      setBusy(null)
    }
  }

  async function remove(c: Conveniada) {
    setBusy(c.id)
    try {
      await deleteConveniada(c.id)
      setRows((r) => (r ?? []).filter((x) => x.id !== c.id))
      setNotice({ kind: 'ok', text: `"${c.name}" excluída` })
    } catch (e) {
      setNotice({ kind: 'error', text: friendlyDbError(e, 'Não foi possível excluir') })
    } finally {
      setBusy(null)
      setConfirming(null)
    }
  }

  return (
    <>
      <PageHeader
        title="Conveniadas"
        description="Contratos ativos e permanentes que geram carga administrativa contínua (ASO, PCMSO, e-Social…)."
        action={
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => setBulkOpen(true)}
              disabled={!rows}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
            >
              Adicionar em lote
            </button>
            <PrimaryButton onClick={() => setEditing('new')} disabled={!rows}>
              Nova conveniada
            </PrimaryButton>
          </div>
        }
      />
      <Notice value={notice} onClose={() => setNotice(null)} />

      <div className="mt-6 grid gap-3 sm:grid-cols-3">
        <SummaryCard label="Conveniadas ativas" value={loadError ? null : activeCount} hint="contam para clientes por colaborador" />
      </div>

      {loadError ? (
        <ErrorBanner text="Não foi possível carregar as conveniadas" onRetry={() => void load()} />
      ) : rows && rows.length === 0 ? (
        <EmptyState title="Nenhuma conveniada cadastrada">
          Registre os contratos ativos permanentes da empresa — um a um ou colando a lista inteira.
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            <button onClick={() => setBulkOpen(true)} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100">
              Adicionar em lote
            </button>
            <PrimaryButton onClick={() => setEditing('new')}>Nova conveniada</PrimaryButton>
          </div>
        </EmptyState>
      ) : (
        <>
          <div className="mt-6 flex flex-col gap-3 sm:flex-row">
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar por nome ou observação"
              aria-label="Buscar conveniada"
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
            {rows && <p className="self-center text-sm text-slate-500 sm:ml-auto">{filtered.length.toLocaleString('pt-BR')} resultado(s)</p>}
          </div>
          <DataTable
            loading={!rows}
            isEmpty={Boolean(rows) && filtered.length === 0}
            emptyText="Nenhuma conveniada encontrada com esses filtros."
            minWidth={640}
            headers={[{ label: 'Nome' }, { label: 'Status' }, { label: 'Observações' }, { label: 'Ações', align: 'right' }]}
          >
            {filtered.slice(0, limit).map((c) => (
              <tr key={c.id}>
                <td className="px-4 py-3 font-medium text-slate-900">{c.name}</td>
                <td className="px-4 py-3">
                  <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap ${c.active ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-600'}`}>
                    {c.active ? 'Ativa' : 'Inativa'}
                  </span>
                </td>
                <td className="max-w-xs truncate px-4 py-3 text-slate-600" title={c.notes ?? ''}>
                  {c.notes || '—'}
                </td>
                <td className="px-4 py-3 text-right whitespace-nowrap">
                  <RowActions
                    busy={busy === c.id}
                    confirming={confirming === c.id}
                    onEdit={() => setEditing(c)}
                    onAskDelete={() => setConfirming(c.id)}
                    onConfirmDelete={() => void remove(c)}
                    onCancelDelete={() => setConfirming(null)}
                    extra={
                      <button onClick={() => void toggle(c)} className="font-medium text-slate-600 hover:underline">
                        {c.active ? 'Desativar' : 'Reativar'}
                      </button>
                    }
                  />
                </td>
              </tr>
            ))}
          </DataTable>
          {filtered.length > limit && (
            <div className="mt-3 text-center">
              <button onClick={() => setLimit((l) => l + PAGE)} className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100">
                Mostrar mais ({(filtered.length - limit).toLocaleString('pt-BR')} restantes)
              </button>
            </div>
          )}
        </>
      )}

      {editing && companyId && rows && (
        <ConveniadaDialog
          companyId={companyId}
          conveniada={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={(name, isNew) => {
            setEditing(null)
            setNotice({ kind: 'ok', text: isNew ? `"${name}" cadastrada` : `"${name}" atualizada` })
            void load()
          }}
        />
      )}
      {bulkOpen && companyId && rows && (
        <BulkDialog
          companyId={companyId}
          existing={rows.map((r) => r.name)}
          onClose={() => setBulkOpen(false)}
          onSaved={(created, skipped) => {
            setBulkOpen(false)
            setNotice({ kind: 'ok', text: `${created.toLocaleString('pt-BR')} conveniada(s) cadastrada(s)${skipped ? ` · ${skipped} repetida(s) ignorada(s)` : ''}` })
            void load()
          }}
        />
      )}
    </>
  )
}

function ConveniadaDialog({
  companyId,
  conveniada,
  onClose,
  onSaved,
}: {
  companyId: string
  conveniada: Conveniada | null
  onClose: () => void
  onSaved: (name: string, isNew: boolean) => void
}) {
  const [name, setName] = useState(conveniada?.name ?? '')
  const [active, setActive] = useState(conveniada?.active ?? true)
  const [notes, setNotes] = useState(conveniada?.notes ?? '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const trimmed = name.trim()

  async function submit() {
    setSaving(true)
    setError(null)
    try {
      await saveConveniada(companyId, { name: trimmed, active, notes: notes.trim() || null }, conveniada?.id)
      onSaved(trimmed, !conveniada)
    } catch (e) {
      setError(friendlyDbError(e, 'Não foi possível salvar a conveniada'))
      setSaving(false)
    }
  }

  return (
    <FormDialog
      title={conveniada ? 'Editar conveniada' : 'Nova conveniada'}
      error={error}
      submitting={saving}
      canSubmit={Boolean(trimmed)}
      submitLabel={conveniada ? 'Salvar' : 'Cadastrar'}
      onSubmit={() => void submit()}
      onClose={onClose}
    >
      <Field id="conv-name" label="Nome do contrato" error={name && !trimmed ? 'Informe o nome' : undefined}>
        <input id="conv-name" value={name} maxLength={200} onChange={(e) => setName(e.target.value)} className={inputCls()} />
      </Field>
      <label className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 px-3 py-2.5">
        <span>
          <span className="block text-sm font-medium text-slate-700">Contrato ativo e permanente</span>
          <span className="block text-xs text-slate-500">Só conveniadas ativas entram no cálculo dos indicadores.</span>
        </span>
        <input id="conv-active" type="checkbox" role="switch" checked={active} onChange={(e) => setActive(e.target.checked)} className="size-5 accent-brand-700" />
      </label>
      <Field id="conv-notes" label="Observações" hint="Ex.: ASO, PCMSO, vencimentos, laudos.">
        <textarea id="conv-notes" rows={3} maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)} className={inputCls()} />
      </Field>
    </FormDialog>
  )
}

function BulkDialog({
  companyId,
  existing,
  onClose,
  onSaved,
}: {
  companyId: string
  existing: string[]
  onClose: () => void
  onSaved: (created: number, skipped: number) => void
}) {
  const [text, setText] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const parsed = useMemo(() => parseBulkNames(text, existing), [text, existing])

  async function submit() {
    setSaving(true)
    setError(null)
    try {
      onSaved(await insertConveniadasBulk(companyId, parsed.names), parsed.duplicates)
    } catch (e) {
      const created = (e as { created?: number }).created ?? 0
      setError(`${friendlyDbError(e, 'Não foi possível cadastrar a lista')}${created ? ` — ${created} já foram cadastradas; recarregue antes de tentar de novo.` : ''}`)
      setSaving(false)
    }
  }

  return (
    <FormDialog
      title="Adicionar conveniadas em lote"
      description="Cole os nomes dos contratos ativos, um por linha (por exemplo, copiados de uma planilha). Todas entram como ativas."
      error={error}
      submitting={saving}
      canSubmit={parsed.names.length > 0}
      submitLabel={parsed.names.length ? `Cadastrar ${parsed.names.length.toLocaleString('pt-BR')}` : 'Cadastrar'}
      onSubmit={() => void submit()}
      onClose={onClose}
    >
      <Field id="bulk-names" label="Nomes (um por linha)">
        <textarea id="bulk-names" rows={10} value={text} onChange={(e) => setText(e.target.value)} className={`${inputCls()} font-mono text-xs`} />
      </Field>
      <p className="text-xs text-slate-500" aria-live="polite">
        {parsed.names.length.toLocaleString('pt-BR')} nova(s)
        {parsed.duplicates ? ` · ${parsed.duplicates} repetida(s) ou já cadastrada(s) serão ignoradas` : ''}
      </p>
    </FormDialog>
  )
}
