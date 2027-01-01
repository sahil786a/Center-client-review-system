import { CircleAlert, TriangleAlert } from 'lucide-react'
import { useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import toast from 'react-hot-toast'
import { api } from '../../api/client'
import { Button, Select, Spinner } from '../../components/ui/controls'
import { Badge, EmptyState, ErrorState, PageHeader, Pagination, Skeleton, StatCard, Table } from '../../components/ui/display'
import { ConfirmDialog } from '../../components/ui/overlays'
import { base, directoryQuery, notifications, summaryQuery, type Filters } from './queries'

export default function Alerts() {
  const cache = useQueryClient()
  const [filters, setFilters] = useState<Filters>({ status: 'ACTIVE' })
  const [page, setPage] = useState(1)
  const [confirm, setConfirm] = useState(false)
  const lock = useRef(false)
  const summary = useQuery(summaryQuery(filters))
  const list = useQuery({
    queryKey: ['notifications', 'list', filters, page],
    queryFn: ({ signal }) => notifications(filters, page, 20, signal),
    staleTime: 30_000,
  })
  const clients = useQuery(directoryQuery(false))
  const archived = useQuery({ ...directoryQuery(true), enabled: filters.status !== 'ACTIVE' })
  const names = new Map([...clients.data ?? [], ...archived.data ?? []])
  const mark = useMutation({
    retry: false, networkMode: 'always',
    mutationFn: async (id: string | null) => {
      if (id) {
        await api.patch(base + '/' + id + '/read')
        return 'Alert marked as read'
      }
      const { clientId, severity, status } = filters
      const result = await api.patch<{ markedRead: number }>(base + '/read-all', {}, { params: { clientId, severity, status } })
      return `${result.data.markedRead} marked as read`
    },
    onSuccess: message => { toast.success(message); setPage(1) },
    onSettled: async () => {
      await Promise.all(['notifications', 'dashboard'].map(key => cache.invalidateQueries({ queryKey: [key] })))
      lock.current = false
    },
  })

  function read(id: string | null) {
    if (lock.current) return
    lock.current = true
    setConfirm(false)
    mark.mutate(id)
  }
  function filter(key: keyof Filters, value: string) {
    setFilters({ ...filters, [key]: value || undefined, ...(key === 'status' ? { clientId: undefined } : {}) })
    setPage(1)
  }

  return <div className="grid grid-cols-1 gap-6">
    <PageHeader title="Alerts" description="Reading an alert leaves its inventory status unchanged."
      actions={<Button disabled={!summary.data?.unread || mark.isPending} onClick={() => setConfirm(true)}>Mark all as read</Button>} />
    <ConfirmDialog open={confirm} title="Mark all as read?" confirmLabel="Confirm mark all"
      message="Mark every unread alert matching the current filters across all pages as read."
      onClose={() => setConfirm(false)} onConfirm={() => read(null)} />
    <fieldset disabled={mark.isPending} className="grid min-w-0 gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <Select aria-label="Alert status" value={filters.status ?? ''} onChange={e => filter('status', e.target.value)}>
        <option value="">All history</option><option value="ACTIVE">Active</option><option value="RESOLVED">Resolved</option>
      </Select>
      <Select aria-label="Read status" value={filters.readStatus ?? ''} onChange={e => filter('readStatus', e.target.value)}>
        <option value="">Read and unread</option><option value="UNREAD">Unread</option><option value="READ">Read</option>
      </Select>
      <Select aria-label="Severity" value={filters.severity ?? ''} onChange={e => filter('severity', e.target.value)}>
        <option value="">All severities</option><option value="WARNING">Warning</option><option value="CRITICAL">Critical</option>
      </Select>
      <Select aria-label="Client" value={filters.clientId ?? ''} onChange={e => filter('clientId', e.target.value)}>
        <option value="">All clients</option>
        {Array.from(names, ([id, name]) => <option key={id} value={id}>{name}</option>)}
      </Select>
    </fieldset>
    {clients.isError || archived.isError ? <ErrorState title="Client names unavailable" action={
      <Button onClick={() => { if (clients.isError) void clients.refetch(); if (archived.isError) void archived.refetch() }}>Retry</Button>
    } /> : null}
    {summary.isError ? <ErrorState title="Unable to load alert summary" action={<Button onClick={() => void summary.refetch()}>Retry</Button>} />
      : summary.data ? <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Active" value={summary.data.active} />
        <StatCard label="Resolved" value={summary.data.resolved} />
        <StatCard label="Unread" value={summary.data.unread} />
        <StatCard label="Critical" value={summary.data.critical} />
      </div> : <Spinner label="Loading alert summary" />}
    {mark.isError && <p role="alert">Could not update read status. Check the list before retrying.</p>}
    {mark.isPending && <Spinner label="Updating alerts" />}
    {list.isError ? <ErrorState title="Unable to load alerts" action={<Button onClick={() => void list.refetch()}>Retry</Button>} />
      : !list.data ? <div role="status" aria-label="Loading alerts"><Skeleton className="h-64" /></div>
      : !list.data.notifications.length ? <EmptyState title="No matching alerts" /> :
        <Table className="stackable" caption="Inventory notifications">
          <thead><tr>{['Client', 'Message', 'Available', 'Severity', 'Created', 'Status', 'Read status'].map(label =>
            <th key={label}>{label}</th>)}</tr></thead>
          <tbody>{list.data.notifications.map(row => <tr key={row.id} className={!row.readAt && row.status === 'ACTIVE' ? 'bg-blue-50/40' : undefined}>
            <td data-label="Client"><Link className="font-medium underline underline-offset-4" to={'/admin/clients/' + row.clientId}>
              {names.get(row.clientId) ?? row.clientId}
            </Link></td>
            <td data-label="Message" className="py-3">{row.message}</td>
            <td data-label="Available">{row.availableCount}</td>
            <td data-label="Severity"><Badge variant={row.status === 'RESOLVED' ? 'neutral' : row.severity === 'CRITICAL' ? 'danger' : 'warning'}><span className="inline-flex items-center gap-1">{row.severity === 'CRITICAL' ? <CircleAlert aria-hidden size={14} /> : <TriangleAlert aria-hidden size={14} />}{row.severity}</span></Badge></td>
            <td data-label="Created">{new Date(row.createdAt).toLocaleString()}</td><td data-label="Status">{row.status}</td>
            <td data-label="Read status">{row.readAt ? 'Read' : <Button variant="outline" className="whitespace-nowrap" disabled={mark.isPending}
              onClick={() => read(row.id)}>Mark as read</Button>}</td>
          </tr>)}</tbody>
        </Table>}
    {list.data && <Pagination page={page} pages={list.data.pagination.pages} onPageChange={setPage} />}
  </div>
}
