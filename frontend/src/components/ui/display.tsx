import { ChevronLeft, ChevronRight, CircleAlert, Inbox } from 'lucide-react'
import type { ComponentProps, ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Button } from './controls'

export function Card({ className = '', ...props }: ComponentProps<'div'>) {
  return <div {...props} className={`panel ${className}`} />
}

export function StatCard({ label, value, detail, icon }: { icon?: ReactNode; label: string; value: ReactNode; detail?: ReactNode }) {
  return <Card className="flex flex-col justify-between">
    <dl><dt className="flex items-center justify-between gap-2 text-[13px] font-medium text-secondary">{label}{icon}</dt>
      <dd className="mt-2 text-[clamp(24px,2vw,30px)] leading-9 font-semibold tracking-tight tabular-nums">{value}</dd></dl>
    {detail && <div className="mt-2 text-[13px] text-secondary">{detail}</div>}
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
  return <span className={`inline-flex items-center gap-1.5 rounded-md px-2 py-1 before:size-1.5 before:shrink-0 before:rounded-full before:bg-current text-xs font-medium ${tones[variant]}`}>{children}</span>
}

export function Table({ caption, children, className = '', ...props }: ComponentProps<'table'> & { caption: string }) {
  return <div className="table-frame min-w-0 max-w-full overflow-x-auto rounded-xl border border-border bg-surface" role="region" aria-label={caption} tabIndex={0}>
    <table {...props} className={`data-table w-full text-sm ${className}`}>
      <caption className="sr-only">{caption}</caption>{children}
    </table>
  </div>
}

export function Pagination({ page, pages, onPageChange }: { page: number; pages: number; onPageChange: (page: number) => void }) {
  if (pages < 2) return null
  return <nav aria-label="Pagination" className="flex flex-wrap items-center justify-end gap-2 text-[13px] text-secondary tabular-nums">
    <span aria-live="polite">Page {page} of {pages}</span>
    <Button variant="outline" aria-label="Previous page" disabled={page <= 1} onClick={() => onPageChange(page - 1)}><ChevronLeft size={16} /></Button>
    <Button variant="outline" aria-label="Next page" disabled={page >= pages} onClick={() => onPageChange(page + 1)}><ChevronRight size={16} /></Button>
  </nav>
}

export function PageHeader({ title, description, actions }: { title: string; description?: string; actions?: ReactNode }) {
  return <header className="flex min-w-0 flex-wrap items-center justify-between gap-3">
    <div className="min-w-0"><h1 className="text-2xl leading-9 sm:text-[28px] font-semibold tracking-tight">{title}</h1>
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
  return <div aria-hidden className={`skeleton rounded-ui bg-subtle ${className}`} />
}

type StateProps = { title: string; description?: string; action?: ReactNode }

export function EmptyState({ title, description, action }: StateProps) {
  return <div className="grid justify-items-center gap-2 rounded-xl border border-dashed border-zinc-300 bg-surface p-5 sm:p-8 text-center">
    <Inbox aria-hidden className="text-muted" /><h2 className="font-medium">{title}</h2>
    {description && <p className="text-sm text-zinc-600">{description}</p>}{action}
  </div>
}

export function ErrorState({ title, description, action }: StateProps) {
  return <div className="flex flex-wrap items-center gap-3 rounded-ui border border-red-200 bg-red-50 p-4">
    <CircleAlert aria-hidden className="text-danger" />
    <div role="alert" className="min-w-0 flex-[1_1_12rem] text-sm text-red-900"><strong>{title}</strong>{description && <p>{description}</p>}</div>
    {action}
  </div>
}
