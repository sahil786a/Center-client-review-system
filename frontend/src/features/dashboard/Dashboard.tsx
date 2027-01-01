import { useState, type ReactNode } from 'react'
import { useQuery, type UseQueryResult } from '@tanstack/react-query'
import { Distribution } from './Distribution'
import { Bell, Layers, MessagesSquare, Plus, Users } from 'lucide-react'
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
      <StatCard icon={<Users aria-hidden size={20} />} label="Total clients" value={clients.total.toLocaleString()}
        detail={`${clients.active.toLocaleString()} active · ${clients.inactive.toLocaleString()} inactive`} />
      <StatCard icon={<Layers aria-hidden size={20} />} label="Total prompts" value={inventory.total.toLocaleString()}
        detail={`${inventory.used.toLocaleString()} used`} />
      <StatCard icon={<Bell aria-hidden size={20} />} label="Unread alerts" value={notifications.unread.toLocaleString()}
        detail={`${notifications.critical.toLocaleString()} critical`} />
      <StatCard icon={<MessagesSquare aria-hidden size={20} />} label="New enquiries" value={enquiries.new.toLocaleString()}
        detail={<Link className="underline underline-offset-4" to="/admin/enquiries">View enquiries</Link>} />
    </div>
    <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
      <Distribution title="Client distribution" donut entries={[
        ['Active', clients.active], ['Inactive', clients.inactive], ['Archived', clients.archived],
      ]} />
      <Distribution title="Prompt inventory" entries={[
        ['Available', inventory.available], ['Used', inventory.used], ['Unavailable', inventory.unavailable],
      ]} />
      <Distribution title="Enquiry status" entries={[
        ['New', enquiries.new], ['Contacted', enquiries.contacted], ['Closed', enquiries.closed],
      ]} />
    </div>
    <Card>
      <h2 className="font-semibold">Inventory health</h2>
      <p className="mt-1 text-sm text-zinc-600">
        {inventory.available.toLocaleString()} available prompts · {inventory.unavailable.toLocaleString()} unavailable
      </p>
      {inventory.total > 0 && <div className="mt-3 h-2 overflow-hidden rounded-full bg-subtle" role="meter" aria-label="Prompt availability"
        aria-valuenow={inventory.available} aria-valuemin={0} aria-valuemax={inventory.total}>
        <div className="chart-bar h-full rounded-full bg-slate-500" style={{ width: inventory.available / inventory.total * 100 + '%' }} />
      </div>}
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
      {alerts.length ? <Table className="stackable" caption="Inventory alerts">
        <thead><tr><th>Client</th><th>State</th><th>Available</th></tr></thead>
        <tbody>{alerts.map(row => <tr key={row.id}>
          <td data-label="Business"><Link to={`/admin/clients/${row.id}`} className="font-medium underline underline-offset-4">
            {row.businessName}</Link><span className="block text-xs text-muted">{row.clientId}</span></td>
          <td data-label="State"><Badge variant={states[row.inventoryState].variant}>{states[row.inventoryState].label}</Badge></td>
          <td data-label="Available" className="tabular-nums">{row.available.toLocaleString()}</td>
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
      {activities.length ? <Card>
        <ol aria-label="Recent activity" className="ml-1 border-l border-border pl-5">
          {activities.map(row => <li key={row.id} className="relative grid gap-1 pb-4 last:pb-0">
            <span className="absolute top-1.5 -left-[25px] size-2 rounded-full bg-slate-500 ring-4 ring-white" />
            <span className="font-medium">{row.client?.businessName ?? 'Unknown client'}</span>
            <span className="text-[13px] text-secondary">{row.action[0] + row.action.slice(1).toLowerCase().replaceAll('_', ' ')}</span>
            <time className="text-xs text-muted" dateTime={row.createdAt}>{formatDate.format(new Date(row.createdAt))}</time>
          </li>)}
        </ol>
      </Card> : <EmptyState title="No recent activity" />}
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
