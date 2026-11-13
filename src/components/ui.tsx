// Componentes de UI compartilhados pelas telas de cadastro.
import { useEffect, useRef, type FormEvent, type ReactNode } from 'react'
import { useResponsiveTable } from '../lib/useResponsiveTable'
import { Spinner } from './Spinner'

export function PageHeader({ title, description, action }: { title: string; description?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 className="text-xl font-bold text-brand-900">{title}</h1>
        {description && <p className="mt-1 text-sm text-slate-600">{description}</p>}
      </div>
      {action}
    </div>
  )
}

export function PrimaryButton({ children, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      {...props}
      className={`rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-900 disabled:cursor-not-allowed disabled:opacity-50 ${props.className ?? ''}`}
    >
      {children}
    </button>
  )
}

export type NoticeValue = { kind: 'ok' | 'error'; text: string } | null

export function Notice({ value, onClose }: { value: NoticeValue; onClose: () => void }) {
  if (!value) return null
  return (
    <p
      role={value.kind === 'error' ? 'alert' : 'status'}
      className={`mt-4 flex items-start justify-between gap-3 rounded-lg border px-4 py-3 text-sm ${
        value.kind === 'ok' ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-red-200 bg-red-50 text-red-700'
      }`}
    >
      {value.text}
      <button onClick={onClose} aria-label="Fechar aviso" className="opacity-60 hover:opacity-100">
        ✕
      </button>
    </p>
  )
}

export function ErrorBanner({ text, onRetry, hint = 'Verifique sua conexão e tente novamente. Se o problema continuar, contate a OTTIMIZZARE.' }: { text: string; onRetry: () => void; hint?: string }) {
  return (
    <div role="alert" className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
      <span>
        <strong className="block font-semibold">{text}</strong>
        {hint && <span className="text-red-600/90">{hint}</span>}
      </span>
      <button onClick={onRetry} className="rounded-md border border-red-300 bg-white px-3 py-1.5 font-medium hover:bg-red-100">
        Tentar novamente
      </button>
    </div>
  )
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="mt-6 rounded-xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
      <svg viewBox="0 0 48 48" className="mx-auto size-12 text-slate-300" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <rect x="8" y="10" width="32" height="28" rx="3" />
        <path d="M8 18h32M16 26h16M16 32h10" strokeLinecap="round" />
      </svg>
      <p className="mt-3 font-medium text-slate-700">{title}</p>
      <div className="mx-auto mt-1 flex max-w-md flex-col items-center text-sm text-slate-500">{children}</div>
    </div>
  )
}

/** Tabela com cabeçalho, skeleton enquanto rows === null e linha de "sem resultados". */
export function DataTable({
  headers,
  loading,
  emptyText,
  isEmpty,
  minWidth = 560,
  children,
}: {
  headers: Array<{ label: string; align?: 'right' }>
  loading: boolean
  isEmpty: boolean
  emptyText: string
  minWidth?: number
  children: ReactNode
}) {
  const ref = useResponsiveTable<HTMLTableElement>()
  return (
    <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200 bg-white">
      <table ref={ref} className="rtable w-full text-left text-sm" style={{ minWidth }} aria-busy={loading || undefined}>
        <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold tracking-wide text-slate-500 uppercase">
          <tr>
            {headers.map((h) => (
              <th key={h.label} className={`px-4 py-3 ${h.align === 'right' ? 'text-right' : ''}`}>
                {h.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {loading
            ? Array.from({ length: 4 }, (_, i) => (
                <tr key={i} aria-hidden="true">
                  {headers.map((h) => (
                    <td key={h.label} className="px-4 py-3">
                      <div className="h-4 animate-pulse rounded bg-slate-200" />
                    </td>
                  ))}
                </tr>
              ))
            : children}
          {!loading && isEmpty && (
            <tr>
              <td colSpan={headers.length} className="px-4 py-8 text-center text-slate-500">
                {emptyText}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  )
}

/** Ações de linha com exclusão confirmada inline ("Excluir? Sim / Não"). */
export function RowActions({
  busy,
  confirming,
  onEdit,
  onAskDelete,
  onConfirmDelete,
  onCancelDelete,
  deleteLabel = 'Excluir',
  deleteDisabledReason,
  extra,
}: {
  busy: boolean
  confirming: boolean
  onEdit: () => void
  onAskDelete: () => void
  onConfirmDelete: () => void
  onCancelDelete: () => void
  deleteLabel?: string
  deleteDisabledReason?: string
  extra?: ReactNode
}) {
  if (busy) return <Spinner className="ml-auto size-4 text-slate-400" />
  if (confirming)
    return (
      <span className="inline-flex items-center gap-2">
        <span className="text-slate-600">{deleteLabel}?</span>
        <button onClick={onConfirmDelete} className="font-semibold text-red-600 hover:underline">
          Sim
        </button>
        <button onClick={onCancelDelete} className="text-slate-500 hover:underline">
          Não
        </button>
      </span>
    )
  return (
    <span className="inline-flex gap-4">
      <button onClick={onEdit} className="font-medium text-brand-500 hover:underline">
        Editar
      </button>
      {extra}
      <button
        onClick={onAskDelete}
        disabled={Boolean(deleteDisabledReason)}
        title={deleteDisabledReason}
        className="font-medium text-red-600 hover:underline disabled:cursor-not-allowed disabled:text-slate-300 disabled:no-underline"
      >
        {deleteLabel}
      </button>
    </span>
  )
}

/** Janela modal com formulário (vira "folha" de baixo no celular). Esc fecha. */
export function FormDialog({
  title,
  description,
  error,
  submitting,
  canSubmit,
  submitLabel,
  onSubmit,
  onClose,
  children,
}: {
  title: string
  description?: string
  error: string | null
  submitting: boolean
  canSubmit: boolean
  submitLabel: string
  onSubmit: () => void
  onClose: () => void
  children: ReactNode
}) {
  const formRef = useRef<HTMLFormElement>(null)
  useEffect(() => {
    formRef.current?.querySelector<HTMLElement>('input, select, textarea')?.focus()
  }, [])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !submitting && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, submitting])

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4">
      <button aria-label="Fechar" tabIndex={-1} className="absolute inset-0 bg-slate-900/50" onClick={() => !submitting && onClose()} />
      <form
        ref={formRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        noValidate
        onSubmit={(e: FormEvent) => {
          e.preventDefault()
          if (canSubmit && !submitting) onSubmit()
        }}
        className="relative max-h-[90vh] w-full overflow-y-auto rounded-t-2xl bg-white p-6 shadow-xl sm:max-w-lg sm:rounded-2xl"
      >
        <h2 className="text-lg font-semibold text-slate-900">{title}</h2>
        {description && <p className="mt-1 text-sm text-slate-500">{description}</p>}
        {error && (
          <p role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            {error}
          </p>
        )}
        <div className="mt-5 space-y-4">{children}</div>
        <div className="mt-6 flex flex-wrap justify-end gap-3">
          <button type="button" onClick={onClose} disabled={submitting} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50">
            Cancelar
          </button>
          <button
            type="submit"
            disabled={!canSubmit || submitting}
            className="flex items-center gap-2 rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-900 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {submitting && <Spinner />}
            {submitting ? 'Salvando…' : submitLabel}
          </button>
        </div>
      </form>
    </div>
  )
}

export const inputCls = (err?: string) =>
  `mt-1 block w-full rounded-lg border bg-white px-3 py-2 text-slate-900 outline-none focus:ring-2 disabled:bg-slate-50 ${
    err ? 'border-red-400 focus:ring-red-500/30' : 'border-slate-300 focus:border-brand-500 focus:ring-brand-500/30'
  }`

export function Field({ id, label, error, hint, children }: { id: string; label: string; error?: string; hint?: string; children: ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium text-slate-700">
        {label}
      </label>
      {children}
      {hint && !error && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
    </div>
  )
}

export function SummaryCard({ label, value, hint }: { label: string; value: number | null | undefined; hint?: string }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3 sm:p-4">
      <p className="text-sm text-slate-600">{label}</p>
      {value === undefined ? (
        <div className="mt-2 h-7 w-12 animate-pulse rounded bg-slate-200" aria-hidden="true" />
      ) : (
        <p className="mt-1 text-2xl font-bold text-brand-900">{value === null ? '—' : value.toLocaleString('pt-BR')}</p>
      )}
      {hint && <p className="mt-1 text-xs text-slate-400">{hint}</p>}
    </div>
  )
}
