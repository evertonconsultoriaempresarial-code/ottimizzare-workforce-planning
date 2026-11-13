import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { CompanyScope } from '../components/CompanyScope'
import { DataTable, EmptyState, ErrorBanner, Field, FormDialog, Notice, PageHeader, PrimaryButton, RowActions, inputCls, type NoticeValue } from '../components/ui'
import { friendlyDbError } from '../lib/db'
import { deleteEmployee, listEmployees, listSectorOptions, saveEmployee, type Employee, type SectorOption } from '../lib/employees'
import { useWorkingCompany } from '../lib/workingCompany'

/** /employees — colaboradores por setor e tarefas por colaborador (docs/PAGINAS.md, RS-07). */
export default function EmployeesPage() {
  return (
    <section>
      <CompanyScope title="Colaboradores">
        <Employees />
      </CompanyScope>
    </section>
  )
}

function Employees() {
  const { companyId } = useWorkingCompany()
  const [sectors, setSectors] = useState<SectorOption[] | null>(null)
  const [rows, setRows] = useState<Employee[] | null>(null)
  const [loadError, setLoadError] = useState(false)
  const [sectorFilter, setSectorFilter] = useState('')
  const [editing, setEditing] = useState<Employee | 'new' | null>(null)
  const [confirming, setConfirming] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [notice, setNotice] = useState<NoticeValue>(null)

  const load = useCallback(async () => {
    if (!companyId) return
    setLoadError(false)
    setRows(null)
    setSectors(null)
    try {
      const [s, e] = await Promise.all([listSectorOptions(companyId), listEmployees(companyId)])
      setSectors(s)
      setRows(e)
    } catch {
      setLoadError(true)
    }
  }, [companyId])

  useEffect(() => {
    void load()
  }, [load])

  const sectorName = useMemo(() => new Map((sectors ?? []).map((s) => [s.id, s.name])), [sectors])
  const counts = useMemo(() => (rows ?? []).reduce((m, r) => m.set(r.sector_id, (m.get(r.sector_id) ?? 0) + 1), new Map<string, number>()), [rows])
  const visible = (rows ?? []).filter((r) => !sectorFilter || r.sector_id === sectorFilter)
  const totalTasks = visible.reduce((sum, r) => sum + r.tasks_per_employee, 0)

  async function remove(emp: Employee) {
    setBusy(emp.id)
    try {
      await deleteEmployee(emp.id)
      setRows((r) => (r ?? []).filter((x) => x.id !== emp.id))
      setNotice({ kind: 'ok', text: `Colaborador "${emp.full_name}" excluído` })
    } catch (e) {
      setNotice({ kind: 'error', text: friendlyDbError(e, 'Não foi possível excluir o colaborador') })
    } finally {
      setBusy(null)
      setConfirming(null)
    }
  }

  const noSectors = sectors?.length === 0

  return (
    <>
      <PageHeader
        title="Colaboradores"
        description="Colaboradores por setor e a carga operacional (tarefas mapeadas por colaborador)."
        action={<PrimaryButton onClick={() => setEditing('new')} disabled={!sectors || noSectors}>Novo colaborador</PrimaryButton>}
      />
      <Notice value={notice} onClose={() => setNotice(null)} />

      {loadError ? (
        <ErrorBanner text="Não foi possível carregar os colaboradores" onRetry={() => void load()} />
      ) : noSectors ? (
        <EmptyState title="Nenhum setor cadastrado">
          Cada colaborador pertence a um setor. Cadastre os setores primeiro.
          <Link to="/sectors" className="mt-4 rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-900">
            Ir para Setores
          </Link>
        </EmptyState>
      ) : rows && rows.length === 0 ? (
        <EmptyState title="Nenhum colaborador cadastrado">
          Cadastre os colaboradores de cada setor e as tarefas mapeadas para cada um.
          <PrimaryButton className="mt-4" onClick={() => setEditing('new')}>
            Novo colaborador
          </PrimaryButton>
        </EmptyState>
      ) : (
        <>
          <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            {sectors ? (
              <select
                value={sectorFilter}
                onChange={(e) => setSectorFilter(e.target.value)}
                aria-label="Filtrar por setor"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-brand-500 sm:w-auto"
              >
                <option value="">Todos os setores ({rows?.length ?? '…'})</option>
                {sectors.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({counts.get(s.id) ?? 0})
                  </option>
                ))}
              </select>
            ) : (
              <div className="h-9 w-56 animate-pulse rounded-lg bg-slate-200" aria-hidden="true" />
            )}
            {rows && (
              <p className="text-sm text-slate-600">
                {visible.length} {visible.length === 1 ? 'colaborador' : 'colaboradores'} · {totalTasks.toLocaleString('pt-BR')} tarefas mapeadas
              </p>
            )}
          </div>
          <DataTable
            loading={!rows || !sectors}
            isEmpty={Boolean(rows) && visible.length === 0}
            emptyText="Nenhum colaborador neste setor."
            headers={[{ label: 'Nome' }, { label: 'Setor' }, { label: 'Tarefas por colaborador' }, { label: 'Ações', align: 'right' }]}
          >
            {visible.map((emp) => (
              <tr key={emp.id}>
                <td className="px-4 py-3 font-medium text-slate-900">{emp.full_name}</td>
                <td className="px-4 py-3 text-slate-700">{sectorName.get(emp.sector_id) ?? '—'}</td>
                <td className="px-4 py-3 text-slate-700">{emp.tasks_per_employee}</td>
                <td className="px-4 py-3 text-right whitespace-nowrap">
                  <RowActions
                    busy={busy === emp.id}
                    confirming={confirming === emp.id}
                    onEdit={() => setEditing(emp)}
                    onAskDelete={() => setConfirming(emp.id)}
                    onConfirmDelete={() => void remove(emp)}
                    onCancelDelete={() => setConfirming(null)}
                  />
                </td>
              </tr>
            ))}
          </DataTable>
        </>
      )}

      {editing && sectors && companyId && (
        <EmployeeDialog
          companyId={companyId}
          sectors={sectors}
          employee={editing === 'new' ? null : editing}
          defaultSector={sectorFilter}
          onClose={() => setEditing(null)}
          onSaved={(name, isNew) => {
            setEditing(null)
            setNotice({ kind: 'ok', text: isNew ? `Colaborador "${name}" cadastrado` : `Colaborador "${name}" atualizado` })
            void load()
          }}
        />
      )}
    </>
  )
}

function EmployeeDialog({
  companyId,
  sectors,
  employee,
  defaultSector,
  onClose,
  onSaved,
}: {
  companyId: string
  sectors: SectorOption[]
  employee: Employee | null
  defaultSector: string
  onClose: () => void
  onSaved: (name: string, isNew: boolean) => void
}) {
  const [name, setName] = useState(employee?.full_name ?? '')
  const [sectorId, setSectorId] = useState(employee?.sector_id ?? (defaultSector || (sectors.length === 1 ? sectors[0].id : '')))
  const [tasks, setTasks] = useState(employee ? String(employee.tasks_per_employee) : '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const trimmed = name.trim()
  const tasksNum = Number(tasks)
  const errs: Record<string, string | undefined> = {}
  if (name && !trimmed) errs.name = 'Informe o nome'
  if (tasks !== '' && (!Number.isInteger(tasksNum) || tasksNum < 0)) errs.tasks = 'Use um número inteiro maior ou igual a zero'
  const canSubmit = Boolean(trimmed) && Boolean(sectorId) && tasks !== '' && !errs.name && !errs.tasks

  async function submit() {
    setSaving(true)
    setError(null)
    try {
      await saveEmployee(companyId, { full_name: trimmed, sector_id: sectorId, tasks_per_employee: tasksNum }, employee?.id)
      onSaved(trimmed, !employee)
    } catch (e) {
      setError(friendlyDbError(e, 'Não foi possível salvar o colaborador'))
      setSaving(false)
    }
  }

  return (
    <FormDialog
      title={employee ? 'Editar colaborador' : 'Novo colaborador'}
      error={error}
      submitting={saving}
      canSubmit={canSubmit}
      submitLabel={employee ? 'Salvar' : 'Cadastrar'}
      onSubmit={() => void submit()}
      onClose={onClose}
    >
      <Field id="emp-name" label="Nome" error={errs.name}>
        <input id="emp-name" value={name} maxLength={200} onChange={(e) => setName(e.target.value)} className={inputCls(errs.name)} />
      </Field>
      <Field id="emp-sector" label="Setor" error={!sectorId && name ? 'Selecione o setor' : undefined}>
        <select id="emp-sector" value={sectorId} onChange={(e) => setSectorId(e.target.value)} className={inputCls()}>
          <option value="">Selecione…</option>
          {sectors.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </Field>
      <Field id="emp-tasks" label="Tarefas por colaborador" error={errs.tasks} hint="Quantidade de tarefas mapeadas para este colaborador (carga operacional).">
        <input id="emp-tasks" type="number" inputMode="numeric" min={0} step={1} value={tasks} onChange={(e) => setTasks(e.target.value)} className={inputCls(errs.tasks)} />
      </Field>
    </FormDialog>
  )
}
