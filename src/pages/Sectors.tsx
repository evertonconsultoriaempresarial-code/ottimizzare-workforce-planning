import { useCallback, useEffect, useState } from 'react'
import { CompanyScope } from '../components/CompanyScope'
import { DataTable, EmptyState, ErrorBanner, Field, FormDialog, Notice, PageHeader, PrimaryButton, RowActions, inputCls, type NoticeValue } from '../components/ui'
import { friendlyDbError } from '../lib/db'
import { deleteSector, listSectorsWithCounts, saveSector, type SectorRow } from '../lib/sectors'
import { useWorkingCompany } from '../lib/workingCompany'

const hoursFmt = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 })
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/** /sectors — setores e horas produtivas diárias (docs/PAGINAS.md, RS-06). */
export default function SectorsPage() {
  return (
    <section>
      <CompanyScope title="Setores">
        <Sectors />
      </CompanyScope>
    </section>
  )
}

function Sectors() {
  const { companyId } = useWorkingCompany()
  const [rows, setRows] = useState<SectorRow[] | null>(null)
  const [loadError, setLoadError] = useState(false)
  const [editing, setEditing] = useState<SectorRow | 'new' | null>(null)
  const [confirming, setConfirming] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [notice, setNotice] = useState<NoticeValue>(null)

  const load = useCallback(async () => {
    if (!companyId) return
    setLoadError(false)
    setRows(null)
    try {
      setRows(await listSectorsWithCounts(companyId))
    } catch {
      setLoadError(true)
    }
  }, [companyId])

  useEffect(() => {
    void load()
  }, [load])

  async function remove(s: SectorRow) {
    setBusy(s.id)
    try {
      await deleteSector(s.id)
      setRows((r) => (r ?? []).filter((x) => x.id !== s.id))
      setNotice({ kind: 'ok', text: `Setor "${s.name}" excluído` })
    } catch (e) {
      const code = (e as { code?: string }).code
      setNotice({
        kind: 'error',
        text: code === '23503' ? `O setor "${s.name}" tem colaboradores ou POPs vinculados. Realoque-os antes de excluir.` : friendlyDbError(e, 'Não foi possível excluir o setor'),
      })
    } finally {
      setBusy(null)
      setConfirming(null)
    }
  }

  return (
    <>
      <PageHeader
        title="Setores"
        description="Setores da empresa e as horas produtivas diárias disponíveis em cada um."
        action={<PrimaryButton onClick={() => setEditing('new')} disabled={!rows}>Novo setor</PrimaryButton>}
      />
      <Notice value={notice} onClose={() => setNotice(null)} />

      {loadError ? (
        <ErrorBanner text="Não foi possível carregar os setores" onRetry={() => void load()} />
      ) : rows && rows.length === 0 ? (
        <EmptyState title="Nenhum setor cadastrado">
          Comece criando setores como Medicina do Trabalho ou Administrativo.
          <PrimaryButton className="mt-4" onClick={() => setEditing('new')}>
            Novo setor
          </PrimaryButton>
        </EmptyState>
      ) : (
        <DataTable
          loading={!rows}
          isEmpty={false}
          emptyText=""
          headers={[{ label: 'Nome' }, { label: 'Horas produtivas diárias' }, { label: 'Colaboradores' }, { label: 'POPs' }, { label: 'Ações', align: 'right' }]}
        >
          {rows?.map((s) => (
            <tr key={s.id}>
              <td className="px-4 py-3 font-medium text-slate-900">{s.name}</td>
              <td className="px-4 py-3 text-slate-700">{hoursFmt.format(s.daily_productive_hours)} h</td>
              <td className="px-4 py-3 text-slate-700">{s.employees}</td>
              <td className="px-4 py-3 text-slate-700">{s.pops}</td>
              <td className="px-4 py-3 text-right whitespace-nowrap">
                <RowActions
                  busy={busy === s.id}
                  confirming={confirming === s.id}
                  onEdit={() => setEditing(s)}
                  onAskDelete={() => setConfirming(s.id)}
                  onConfirmDelete={() => void remove(s)}
                  onCancelDelete={() => setConfirming(null)}
                  deleteDisabledReason={
                    s.employees || s.pops
                      ? `Tem ${plural(s.employees, 'colaborador', 'colaboradores')} e ${plural(s.pops, 'POP', 'POPs')} — realoque antes de excluir`
                      : undefined
                  }
                />
              </td>
            </tr>
          ))}
        </DataTable>
      )}

      {editing && rows && companyId && (
        <SectorDialog
          companyId={companyId}
          sector={editing === 'new' ? null : editing}
          existingNames={rows.filter((r) => editing === 'new' || r.id !== editing.id).map((r) => r.name)}
          onClose={() => setEditing(null)}
          onSaved={(name, isNew) => {
            setEditing(null)
            setNotice({ kind: 'ok', text: isNew ? `Setor "${name}" criado` : `Setor "${name}" atualizado` })
            void load()
          }}
        />
      )}
    </>
  )
}

function SectorDialog({
  companyId,
  sector,
  existingNames,
  onClose,
  onSaved,
}: {
  companyId: string
  sector: SectorRow | null
  existingNames: string[]
  onClose: () => void
  onSaved: (name: string, isNew: boolean) => void
}) {
  const [name, setName] = useState(sector?.name ?? '')
  const [hours, setHours] = useState(sector ? String(sector.daily_productive_hours) : '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const trimmed = name.trim()
  const hoursNum = Number(hours.replace(',', '.'))
  const errs: Record<string, string | undefined> = {}
  if (name && !trimmed) errs.name = 'Informe o nome do setor'
  else if (existingNames.some((n) => n.toLocaleLowerCase('pt-BR') === trimmed.toLocaleLowerCase('pt-BR'))) errs.name = 'Já existe um setor com este nome'
  if (hours !== '' && (!Number.isFinite(hoursNum) || hoursNum < 0)) errs.hours = 'As horas não podem ser negativas'
  else if (hours !== '' && hoursNum > 10000) errs.hours = 'Valor muito alto'
  const canSubmit = Boolean(trimmed) && hours !== '' && !errs.name && !errs.hours

  async function submit() {
    setSaving(true)
    setError(null)
    try {
      await saveSector(companyId, { name: trimmed, daily_productive_hours: hoursNum }, sector?.id)
      onSaved(trimmed, !sector)
    } catch (e) {
      setError(friendlyDbError(e, 'Não foi possível salvar o setor'))
      setSaving(false)
    }
  }

  return (
    <FormDialog
      title={sector ? 'Editar setor' : 'Novo setor'}
      error={error}
      submitting={saving}
      canSubmit={canSubmit}
      submitLabel={sector ? 'Salvar' : 'Criar setor'}
      onSubmit={() => void submit()}
      onClose={onClose}
    >
      <Field id="sector-name" label="Nome do setor" error={errs.name}>
        <input id="sector-name" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Medicina do Trabalho" className={inputCls(errs.name)} />
      </Field>
      <Field id="sector-hours" label="Horas produtivas diárias" error={errs.hours} hint="Total de horas produtivas disponíveis por dia no setor (somando a equipe).">
        <input id="sector-hours" type="number" inputMode="decimal" min={0} step={0.5} value={hours} onChange={(e) => setHours(e.target.value)} className={inputCls(errs.hours)} />
      </Field>
    </FormDialog>
  )
}
