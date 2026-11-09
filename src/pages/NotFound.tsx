import { Link } from 'react-router-dom'

export default function NotFound() {
  return (
    <section className="mx-auto flex min-h-[60vh] max-w-md flex-col items-center justify-center gap-4 px-4 text-center">
      <p className="text-sm font-semibold text-brand-700">404</p>
      <h1 className="text-2xl font-bold">Página não encontrada</h1>
      <Link to="/" className="text-brand-500 underline">
        Voltar ao início
      </Link>
    </section>
  )
}
