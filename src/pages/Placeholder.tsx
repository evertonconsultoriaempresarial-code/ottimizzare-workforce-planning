/** Página reservada: a rota e o guard já existem; o conteúdo entra na Fase 2. */
export default function Placeholder({ title, description }: { title: string; description: string }) {
  return (
    <section>
      <h1 className="text-xl font-bold text-brand-900">{title}</h1>
      <p className="mt-1 text-sm text-slate-600">{description}</p>
      <div className="mt-6 rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
        Em construção — esta tela será implementada na Fase 2 (docs/PLANO.md).
      </div>
    </section>
  )
}
