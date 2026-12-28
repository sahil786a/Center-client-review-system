import { ChevronLeft, ChevronRight, CircleAlert, Inbox } from 'lucide-react'
import type { ComponentProps, ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Button } from './controls'

export function Card({ className = '', ...props }: ComponentProps<'div'>) {
  return <div {...props} className={`min-w-0 rounded-ui border border-border bg-surface p-5 ${className}`} />
}

export function StatCard({ label, value, detail }: { label: string; value: ReactNode; detail?: ReactNode }) {
  return <Card>
    <dl><dt className="text-sm text-muted">{label}</dt>
      <dd className="mt-2 text-2xl font-semibold tabular-nums">{value}</dd></dl>
    {detail && <div className="mt-2 text-sm">{detail}</div>}
  </Card>
}

const tones = {
  neutral: 'bg-zinc-100 text-zinc-800',
  success: 'bg-green-50 text-green-800',
  warning: 'bg-amber-50 text-amber-900',
  danger: 'bg-red-50 text-red-800',
  information: 'bg-blue-50 text-blue-800',
}

export function Badge({ variant = 'neutral', children }: { variant?: keyof typeof tones; children: ReactNode }) {
  return <span className={`inline-flex rounded-ui px-2 py-1 text-xs font-medium ${tones[variant]}`}>{children}</span>
}

export function Table({ caption, children, className = '', ...props }: ComponentProps<'table'> & { caption: string }) {
  return <div className="overflow-x-auto rounded-ui border border-border bg-surface" role="region" aria-label={caption} tabIndex={0}>
    <table {...props} className={`data-table w-full text-sm ${className}`}>
      <caption className="sr-only">{caption}</caption>{children}
    </table>
  </div>
}

export function Pagination({ page, pages, onPageChange }: { page: number; pages: number; onPageChange: (page: number) => void }) {
  if (pages < 2) return null
  return <nav aria-label="Pagination" className="flex flex-wrap items-center justify-end gap-3 text-sm">
    <span aria-live="polite">Page {page} of {pages}</span>
    <Button variant="outline" aria-label="Previous page" disabled={page <= 1} onClick={() => onPageChange(page - 1)}><ChevronLeft size={16} /></Button>
    <Button variant="outline" aria-label="Next page" disabled={page >= pages} onClick={() => onPageChange(page + 1)}><ChevronRight size={16} /></Button>
  </nav>
}

export function PageHeader({ title, description, actions }: { title: string; description?: string; actions?: ReactNode }) {
  return <header className="flex flex-wrap items-center justify-between gap-4">
    <div><h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      {description && <p className="mt-1 text-sm text-zinc-600">{description}</p>}</div>
    {actions}
  </header>
}

export function Breadcrumb({ items }: { items: { label: string; to?: string }[] }) {
  return <nav aria-label="Breadcrumb">
    <ol className="flex flex-wrap gap-2 text-sm">{items.map(({ label, to }, index) =>
      <li key={index} className="flex items-center gap-2">
        {index > 0 && <ChevronRight aria-hidden size={14} className="text-muted" />}
        {index === items.length - 1 ? <span aria-current="page">{label}</span>
          : to ? <Link className="text-zinc-600 hover:underline" to={to}>{label}</Link> : label}
      </li>)}</ol>
  </nav>
}

export function Skeleton({ className = 'h-5 w-full' }: { className?: string }) {
  return <div aria-hidden className={`rounded-ui bg-zinc-200 ${className}`} />
}

type StateProps = { title: string; description?: string; action?: ReactNode }

export function EmptyState({ title, description, action }: StateProps) {
  return <div className="grid justify-items-center gap-2 p-6 text-center">
    <Inbox aria-hidden className="text-muted" /><h2 className="font-medium">{title}</h2>
    {description && <p className="text-sm text-zinc-600">{description}</p>}{action}
  </div>
}

export function ErrorState({ title, description, action }: StateProps) {
  return <div className="flex flex-wrap items-center gap-3 rounded-ui border border-red-200 bg-red-50 p-4">
    <CircleAlert aria-hidden className="text-danger" />
    <div role="alert" className="min-w-0 flex-1 text-sm text-red-900"><strong>{title}</strong>{description && <p>{description}</p>}</div>
    {action}
  </div>
}
