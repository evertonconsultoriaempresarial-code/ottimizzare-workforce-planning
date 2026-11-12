import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useWorkingCompany } from '../lib/workingCompany'
import { CompanyScope } from '../components/CompanyScope'
import { ACCEPT_ATTR, ALLOWED_EXTENSIONS, MAX_FILE_BYTES, deletePop, displayFileName, downloadUrl, fileProblem, listPops, listSectors, uploadPop, type Pop, type Sector } from '../lib/pops'
import { Spinner } from '../components/Spinner'

const dateFmt = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' })
const sizeFmt = (b: number) => (b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1024 / 1024).toFixed(1)} MB`)

/** /pops — POPs por setor, upload manual via upload-pop (docs/PAGINAS.md). */
export default function PopsPage() {
  return (
    <section>
      <CompanyScope>
        <Pops />
      </CompanyScope>
    </section>
  )
}

function Pops() {
  const { companyId } = useWorkingCompany()
  const [sectors, setSectors] = useState<Sector[] | null>(null)
  const [pops, setPops] = useState<Pop[] | null>(null)
  const [loadError, setLoadError] = useState(false)
  const [sectorFilter, setSectorFilter] = useState('')
  const [uploadOpen, setUploadOpen] = useState(false)
  const [notice, setNotice] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null)
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)

  const load = useCallback(async () => {
    if (!companyId) return
    setLoadError(false)
    setPops(null)
    try {
      const [s, p] = await Promise.all([listSectors(companyId), listPops(companyId)])
      setSectors(s)
      setPops(p)
    } catch {
      setLoadError(true)
    }
  }, [companyId])

  useEffect(() => {
    void load()
  }, [load])

  const sectorLabel = useMemo(() => new Map((sectors ?? []).map((s) => [s.id, s.label])), [sectors])
  const visible = (pops ?? []).filter((p) => !sectorFilter || p.sector_id === sectorFilter)
  const countBySector = useMemo(() => {
    const m = new Map<string, number>()
    for (const p of pops ?? []) m.set(p.sector_id, (m.get(p.sector_id) ?? 0) + 1)
    return m
  }, [pops])

  async function onDownload(pop: Pop) {
    setBusyId(pop.id)
    try {
      window.location.assign(await downloadUrl(pop))
    } catch {
      setNotice({ kind: 'error', text: 'Não foi possível gerar o link de download' })
    } finally {
      setBusyId(null)
    }
  }

  async function onDelete(pop: Pop) {
    setBusyId(pop.id)
    try {
      await deletePop(pop)
      setPops((list) => (list ?? []).filter((p) => p.id !== pop.id))
      setNotice({ kind: 'ok', text: `POP "${pop.title}" excluído` })
    } catch {
      setNotice({ kind: 'error', text: 'Não foi possível excluir o POP' })
    } finally {
      setBusyId(null)
      setConfirmDelete(null)
    }
  }

  const noSectors = sectors !== null && sectors.length === 0

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-brand-900">POPs</h1>
          <p className="mt-1 text-sm text-slate-600">Procedimentos Operacionais Padrão por setor — definem a complexidade documental.</p>
        </div>
        <button
          onClick={() => setUploadOpen(true)}
          disabled={!sectors || noSectors}
          className="rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-900 disabled:cursor-not-allowed disabled:opacity-50"
        >
          Enviar POP
        </button>
      </div>

      {notice && (
        <p
          role={notice.kind === 'error' ? 'alert' : 'status'}
          className={`mt-4 flex items-start justify-between gap-3 rounded-lg border px-4 py-3 text-sm ${
            notice.kind === 'ok' ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-red-200 bg-red-50 text-red-700'
          }`}
        >
          {notice.text}
          <button onClick={() => setNotice(null)} aria-label="Fechar aviso" className="text-current opacity-60 hover:opacity-100">
            ✕
          </button>
        </p>
      )}

      {loadError ? (
        <div role="alert" className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          Não foi possível carregar os POPs
          <button onClick={() => void load()} className="rounded-md border border-red-300 bg-white px-3 py-1.5 font-medium hover:bg-red-100">
            Tentar novamente
          </button>
        </div>
      ) : noSectors ? (
        <EmptyBox title="Nenhum setor cadastrado">
          Os POPs são enviados por setor. Cadastre os setores da empresa antes de enviar os arquivos.
          <Link to="/sectors" className="mt-4 inline-block rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-900">
            Ir para Setores
          </Link>
        </EmptyBox>
      ) : pops && pops.length === 0 ? (
        <EmptyBox title="Nenhum POP enviado">
          Faça upload dos POPs já separados por setor (os arquivos baixados do Drive).
          <button onClick={() => setUploadOpen(true)} className="mt-4 rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-900">
            Enviar POP
          </button>
        </EmptyBox>
      ) : (
        <>
          <div className="mt-6">
            <select
              value={sectorFilter}
              onChange={(e) => setSectorFilter(e.target.value)}
              aria-label="Filtrar por setor"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-brand-500 sm:w-auto"
            >
              <option value="">Todos os setores ({pops?.length ?? '…'})</option>
              {sectors?.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label} ({countBySector.get(s.id) ?? 0})
                </option>
              ))}
            </select>
          </div>

          <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold tracking-wide text-slate-500 uppercase">
                <tr>
                  <th className="px-4 py-3">Título</th>
                  <th className="px-4 py-3">Setor</th>
                  <th className="px-4 py-3">Arquivo</th>
                  <th className="px-4 py-3">Enviado em</th>
                  <th className="px-4 py-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {!pops
                  ? Array.from({ length: 4 }, (_, i) => (
                      <tr key={i} aria-hidden="true">
                        {Array.from({ length: 5 }, (_, j) => (
                          <td key={j} className="px-4 py-3">
                            <div className="h-4 animate-pulse rounded bg-slate-200" />
                          </td>
                        ))}
                      </tr>
                    ))
                  : visible.map((p) => (
                      <tr key={p.id}>
                        <td className="px-4 py-3 font-medium text-slate-900">{p.title}</td>
                        <td className="px-4 py-3 text-slate-700">{sectorLabel.get(p.sector_id) ?? '—'}</td>
                        <td className="max-w-[220px] truncate px-4 py-3">
                          <button onClick={() => void onDownload(p)} className="text-brand-500 hover:underline" title={displayFileName(p.storage_path)}>
                            {displayFileName(p.storage_path)}
                          </button>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap text-slate-600">{dateFmt.format(new Date(p.created_at))}</td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          {busyId === p.id ? (
                            <Spinner className="ml-auto size-4 text-slate-400" />
                          ) : confirmDelete === p.id ? (
                            <span className="inline-flex items-center gap-2">
                              <span className="text-slate-600">Excluir?</span>
                              <button onClick={() => void onDelete(p)} className="font-semibold text-red-600 hover:underline">
                                Sim
                              </button>
                              <button onClick={() => setConfirmDelete(null)} className="text-slate-500 hover:underline">
                                Não
                              </button>
                            </span>
                          ) : (
                            <span className="inline-flex gap-4">
                              <button onClick={() => void onDownload(p)} className="font-medium text-brand-500 hover:underline">
                                Baixar
                              </button>
                              <button onClick={() => setConfirmDelete(p.id)} className="font-medium text-red-600 hover:underline">
                                Excluir
                              </button>
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                {pops && visible.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                      Nenhum POP enviado para este setor.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </>
      )}

      {uploadOpen && sectors && (
        <UploadDialog
          sectors={sectors}
          initialSector={sectorFilter}
          onClose={() => setUploadOpen(false)}
          onUploaded={(pop) => {
            setPops((list) => [pop, ...(list ?? [])])
            setUploadOpen(false)
            setNotice({ kind: 'ok', text: `POP "${pop.title}" enviado para ${sectorLabel.get(pop.sector_id) ?? 'o setor'}` })
          }}
        />
      )}
    </>
  )
}

function EmptyBox({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mt-6 rounded-xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
      <svg viewBox="0 0 48 48" className="mx-auto size-12 text-slate-300" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <path d="M12 6h16l10 10v26H12zM28 6v10h10M18 26h12M18 32h12" strokeLinejoin="round" strokeLinecap="round" />
      </svg>
      <p className="mt-3 font-medium text-slate-700">{title}</p>
      <div className="mx-auto mt-1 flex max-w-md flex-col items-center text-sm text-slate-500">{children}</div>
    </div>
  )
}

function UploadDialog({
  sectors,
  initialSector,
  onClose,
  onUploaded,
}: {
  sectors: Sector[]
  initialSector: string
  onClose: () => void
  onUploaded: (pop: Pop) => void
}) {
  const [title, setTitle] = useState('')
  const [sectorId, setSectorId] = useState(initialSector || (sectors.length === 1 ? sectors[0].id : ''))
  const [file, setFile] = useState<File | null>(null)
  const [progress, setProgress] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const titleRef = useRef<HTMLInputElement>(null)
  const uploading = progress !== null

  useEffect(() => {
    titleRef.current?.focus()
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !uploading && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, uploading])

  const localFileError = file ? fileProblem(file) : null
  const errs: Record<string, string | undefined> = { ...fieldErrors, ...(localFileError ? { file: localFileError } : {}) }
  const canSubmit = title.trim() && sectorId && file && !localFileError && !uploading

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (!canSubmit || !file) return
    setError(null)
    setFieldErrors({})
    setProgress(0)
    const result = await uploadPop({ sectorId, title: title.trim(), file }, setProgress)
    if (result.ok) return onUploaded(result.pop)
    // mantém o formulário preenchido
    setProgress(null)
    setError(result.message)
    setFieldErrors(result.fields ?? {})
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4">
      <button aria-label="Fechar" className="absolute inset-0 bg-slate-900/50" onClick={() => !uploading && onClose()} tabIndex={-1} />
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby="upload-title"
        onSubmit={onSubmit}
        noValidate
        className="relative max-h-[90vh] w-full overflow-y-auto rounded-t-2xl bg-white p-6 shadow-xl sm:max-w-lg sm:rounded-2xl"
      >
        <h2 id="upload-title" className="text-lg font-semibold text-slate-900">
          Enviar POP
        </h2>
        <p className="mt-1 text-sm text-slate-500">Upload manual do arquivo baixado do Drive, vinculado a um setor.</p>

        {error && (
          <p role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            {error}
          </p>
        )}

        <label htmlFor="pop-title" className="mt-5 block text-sm font-medium text-slate-700">
          Título do POP
        </label>
        <input
          id="pop-title"
          ref={titleRef}
          value={title}
          maxLength={200}
          disabled={uploading}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Ex.: POP - Emissão de ASO"
          className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/30 disabled:bg-slate-50"
        />
        {errs.title && <p className="mt-1 text-xs text-red-600">{errs.title}</p>}

        <label htmlFor="pop-sector" className="mt-4 block text-sm font-medium text-slate-700">
          Setor
        </label>
        <select
          id="pop-sector"
          value={sectorId}
          disabled={uploading}
          onChange={(e) => setSectorId(e.target.value)}
          className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 outline-none focus:border-brand-500 disabled:bg-slate-50"
        >
          <option value="">Selecione…</option>
          {sectors.map((s) => (
            <option key={s.id} value={s.id}>
              {s.label}
            </option>
          ))}
        </select>
        {errs.sector_id && <p className="mt-1 text-xs text-red-600">{errs.sector_id}</p>}

        <label htmlFor="pop-file" className="mt-4 block text-sm font-medium text-slate-700">
          Arquivo
        </label>
        <input
          id="pop-file"
          type="file"
          accept={ACCEPT_ATTR}
          disabled={uploading}
          onChange={(e) => {
            setFile(e.target.files?.[0] ?? null)
            setFieldErrors(({ file: _, ...rest }) => rest)
          }}
          className="mt-1 block w-full text-sm text-slate-600 file:mr-3 file:rounded-md file:border-0 file:bg-brand-100 file:px-3 file:py-2 file:text-sm file:font-medium file:text-brand-900 hover:file:bg-brand-100/70"
        />
        <p className="mt-1 text-xs text-slate-500">
          {file ? `${file.name} · ${sizeFmt(file.size)}` : `${ALLOWED_EXTENSIONS.join(', ').toUpperCase()} · até ${MAX_FILE_BYTES / 1024 / 1024} MB`}
        </p>
        {errs.file && <p className="mt-1 text-xs text-red-600">{errs.file}</p>}

        {uploading && (
          <div className="mt-5" aria-live="polite">
            <div className="h-2 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)}>
              <div className="h-full rounded-full bg-brand-500 transition-[width]" style={{ width: `${Math.round(progress * 100)}%` }} />
            </div>
            <p className="mt-1 text-xs text-slate-500">{progress < 1 ? `Enviando… ${Math.round(progress * 100)}%` : 'Processando…'}</p>
          </div>
        )}

        <div className="mt-6 flex flex-wrap justify-end gap-3">
          <button type="button" onClick={onClose} disabled={uploading} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50">
            Cancelar
          </button>
          <button
            type="submit"
            disabled={!canSubmit}
            className="flex items-center gap-2 rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-900 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {uploading && <Spinner />}
            {uploading ? 'Enviando…' : 'Enviar'}
          </button>
        </div>
      </form>
    </div>
  )
}
