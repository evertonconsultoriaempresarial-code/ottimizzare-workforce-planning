import type { ReactNode } from 'react'
import { useWorkingCompany } from '../lib/workingCompany'

/**
 * Para o Master: seletor "Empresa em acompanhamento" no topo das telas de
 * operação. Enquanto nenhuma empresa estiver escolhida, a tela não é exibida.
 * Para o Gestor: não mostra nada e renderiza a tela direto.
 */
export function CompanyScope({ title, children }: { title?: string; children: ReactNode }) {
  const { isMaster, companyId, options, optionsError, reloadOptions, select } = useWorkingCompany()
  if (!isMaster) return <>{children}</>

  return (
    <>
      <div className="mb-6 flex flex-col gap-2 rounded-xl border border-brand-100 bg-brand-100/40 px-4 py-3 sm:flex-row sm:items-center">
        <label htmlFor="working-company" className="text-sm font-medium text-brand-900">
          Empresa em acompanhamento
        </label>
        <select
          id="working-company"
          value={companyId ?? ''}
          onChange={(e) => select(e.target.value)}
          disabled={!options}
          className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm outline-none focus:border-brand-500 sm:min-w-64"
        >
          <option value="">{options ? 'Selecione…' : optionsError ? 'Erro ao carregar empresas' : 'Carregando…'}</option>
          {options?.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
              {o.active ? '' : ' (inativa)'}
            </option>
          ))}
        </select>
        {optionsError && (
          <span role="alert" className="flex items-center gap-2 text-sm text-red-700">
            Não foi possível carregar as empresas.
            <button onClick={reloadOptions} className="rounded-md border border-red-300 bg-white px-2 py-1 text-xs font-medium hover:bg-red-50">
              Tentar novamente
            </button>
          </span>
        )}
      </div>
      {companyId ? (
        children
      ) : (
        <>
          {/* sem empresa escolhida a página ainda não renderiza; o título situa o Master */}
          {title && <h1 className="mb-4 text-xl font-bold text-brand-900">{title}</h1>}
          <p className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-10 text-center text-sm text-slate-500">
            Selecione a empresa-cliente que deseja acompanhar.
          </p>
        </>
      )}
    </>
  )
}
