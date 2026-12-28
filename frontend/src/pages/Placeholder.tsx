import { Link } from 'react-router-dom'

export function Placeholder({ title }: { title: string }) {
  return (
    <main className="mx-auto max-w-2xl px-6 py-16">
      <h1 className="text-3xl font-semibold">{title}</h1>
      <p className="mt-3 text-slate-600">This page is under development.</p>
    </main>
  )
}

export function NotFound() {
  return (
    <main className="mx-auto max-w-2xl px-6 py-16">
      <h1 className="text-3xl font-semibold">Page not found</h1>
      <Link className="mt-4 inline-block underline" to="/">Return home</Link>
    </main>
  )
}
