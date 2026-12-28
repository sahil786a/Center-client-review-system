import { useState, type ReactNode } from 'react'
import { useQuery, type UseQueryResult } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Button } from '../../components/ui/controls'
import { Badge, Card, EmptyState, ErrorState, PageHeader, Pagination, Skeleton, StatCard, Table } from '../../components/ui/display'
import { dashboard, type Summary } from './queries'

const formatDate = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })
const states = {
  LOW: { label: 'Low', variant: 'warning' },
  EXHAUSTED: { label: 'Exhausted', variant: 'danger' },
  NOT_IMPORTED: { label: 'Not imported', variant: 'neutral' },
} as const

function Panel<T>({ label, query, children }: {
  label: string
  query: UseQueryResult<T>
  children: (data: T) => ReactNode
}) {
  if (query.isPending) return <div role="status" aria-label={`Loading ${label}`}><Skeleton className="h-32" /></div>
  if (query.isError) return <ErrorState title={`Unable to load ${label}`}
    action={<Button variant="outline" loading={query.isFetching} onClick={() => void query.refetch()}>Retry</Button>} />
  return children(query.data)
}

function Overview({ clients, inventory, inventoryClients, notifications, enquiries }: Summary) {
  const health = [
    ['Normal', inventoryClients.normal], ['Low', inventoryClients.low],
    ['Exhausted', inventoryClients.exhausted], ['Not imported', inventoryClients.notImported],
  ] as const
  return <section aria-label="Dashboard summary" className="grid gap-4">
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <StatCard label="Total clients" value={clients.total.toLocaleString()}
        detail={`${clients.active.toLocaleString()} active · ${clients.inactive.toLocaleString()} inactive`} />
      <StatCard label="Total prompts" value={inventory.total.toLocaleString()}
        detail={`${inventory.used.toLocaleString()} used`} />
      <StatCard label="Unread alerts" value={notifications.unread.toLocaleString()}
        detail={`${notifications.critical.toLocaleString()} critical`} />
      <StatCard label="New enquiries" value={enquiries.new.toLocaleString()}
        detail={<Link className="underline underline-offset-4" to="/admin/enquiries">View enquiries</Link>} />
    </div>
    <Card>
      <h2 className="font-semibold">Inventory health</h2>
      <p className="mt-1 text-sm text-zinc-600">
        {inventory.available.toLocaleString()} available prompts · {inventory.unavailable.toLocaleString()} unavailable
      </p>
      {clients.active === 0 ? <p className="mt-4 text-sm">No active clients.</p> :
        <dl className="mt-4 grid grid-cols-2 gap-4 border-t border-border pt-4 sm:grid-cols-4">
          {health.map(([label, count]) => <div key={label}>
            <dt className="text-sm text-muted">{label}</dt>
            <dd className="mt-1 font-medium tabular-nums">{count.toLocaleString()} {count === 1 ? 'client' : 'clients'}</dd>
          </div>)}
        </dl>}
    </Card>
  </section>
}

function InventoryAlerts() {
  const [page, setPage] = useState(1)
  const query = useQuery(dashboard.alerts(page))
  return <section className="grid min-w-0 content-start gap-3">
    <h2 className="font-semibold">Inventory alerts</h2>
    <Panel label="inventory alerts" query={query}>{({ alerts, pagination }) => <>
      {alerts.length ? <Table caption="Inventory alerts">
        <thead><tr><th>Client</th><th>State</th><th>Available</th></tr></thead>
        <tbody>{alerts.map(row => <tr key={row.id}>
          <td><Link to={`/admin/clients/${row.id}`} className="font-medium underline underline-offset-4">
            {row.businessName}</Link><span className="block text-xs text-muted">{row.clientId}</span></td>
          <td><Badge variant={states[row.inventoryState].variant}>{states[row.inventoryState].label}</Badge></td>
          <td className="tabular-nums">{row.available.toLocaleString()}</td>
        </tr>)}</tbody>
      </Table> : <EmptyState title="No inventory alerts" />}
      <Pagination page={page} pages={pagination.pages} onPageChange={setPage} />
    </>}</Panel>
  </section>
}

function RecentActivity() {
  const [page, setPage] = useState(1)
  const query = useQuery(dashboard.activity(page))
  return <section className="grid min-w-0 content-start gap-3">
    <h2 className="font-semibold">Recent activity</h2>
    <Panel label="recent activity" query={query}>{({ activities, pagination }) => <>
      {activities.length ? <Table caption="Recent activity">
        <thead><tr><th>Client</th><th>Action</th><th>Time</th></tr></thead>
        <tbody>{activities.map(row => <tr key={row.id}>
          <td>{row.client?.businessName ?? 'Unknown client'}</td>
          <td>{row.action[0] + row.action.slice(1).toLowerCase().replaceAll('_', ' ')}</td>
          <td><time dateTime={row.createdAt}>{formatDate.format(new Date(row.createdAt))}</time></td>
        </tr>)}</tbody>
      </Table> : <EmptyState title="No recent activity" />}
      <Pagination page={page} pages={pagination.pages} onPageChange={setPage} />
    </>}</Panel>
  </section>
}

export default function Dashboard() {
  const summary = useQuery(dashboard.summary())
  return <div className="grid min-w-0 grid-cols-1 gap-6">
    <PageHeader title="Dashboard" actions={
      <Link to="/admin/clients/new" className="inline-flex h-control items-center gap-2 rounded-ui bg-primary px-4 text-sm font-medium text-white hover:bg-zinc-800">
        <Plus aria-hidden size={16} />Add Client
      </Link>
    } />
    <Panel label="dashboard summary" query={summary}>{data => <Overview {...data} />}</Panel>
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
      <InventoryAlerts />
      <RecentActivity />
    </div>
  </div>
}
