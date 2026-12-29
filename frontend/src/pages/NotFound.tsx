import { Link } from 'react-router-dom'

export function NotFound() {
  return (
    <main className="mx-auto max-w-2xl px-6 py-16">
      <h1 className="text-3xl font-semibold">Page not found</h1>
      <Link className="mt-4 inline-block underline" to="/">Return home</Link>
    </main>
  )
}
