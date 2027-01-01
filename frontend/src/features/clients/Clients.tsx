import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { Building2, Plus } from 'lucide-react'
import { Button, SearchInput, Select } from '../../components/ui/controls'
import { Badge, EmptyState, ErrorState, PageHeader, Pagination, Skeleton, Table } from '../../components/ui/display'
import { listClients, logoSource, type Client } from './api'
import { name } from './validation'

const variants = { ACTIVE: 'success', INACTIVE: 'neutral', ARCHIVED: 'neutral' } as const
const date = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' })

function Logo({ path }: { path: string | null }) {
  const [broken, setBroken] = useState(false)
  const src = logoSource(path)
  return src && !broken
    ? <img alt="" className="size-9 shrink-0 rounded-ui object-contain" src={src} onError={() => setBroken(true)} />
    : <Building2 className="size-9 shrink-0 rounded-ui bg-background p-2 text-muted" aria-hidden />
}

function ClientRow({ client }: { client: Client }) {
  return <tr>
    <td data-label="Business"><div className="flex min-w-0 items-center gap-3 py-2 font-medium"><Logo key={client.logoUrl} path={client.logoUrl} />{client.businessName}</div></td>
    <td data-label="Owner">{client.ownerName}</td><td data-label="Client ID" className="lg:whitespace-nowrap">{client.clientId}</td>
    <td data-label="Status"><Badge variant={variants[client.status]}>{client.status}</Badge></td>
    <td data-label="Created"><time dateTime={client.createdAt}>{date.format(new Date(client.createdAt))}</time></td>
    <td data-label="Actions"><Link className="inline-flex min-h-control items-center rounded-ui border border-border bg-surface px-3 font-medium hover:bg-subtle"
      to={`/admin/clients/${client.id}${client.status === 'ARCHIVED' ? '?includeArchived=true' : ''}`}>
      View Profile<span className="sr-only"> for {client.businessName}</span>
    </Link></td>
  </tr>
}

export default function Clients() {
  const [input, setInput] = useState('')
  const [filters, setFilters] = useState({ page: 1, search: '', status: '' })
  const parsed = name(100).optional().safeParse(filters.search || undefined)
  useEffect(() => {
    const timer = setTimeout(() => {
      setFilters(previous => previous.search === input.trim() ? previous : { ...previous, search: input.trim(), page: 1 })
    }, 300)
    return () => clearTimeout(timer)
  }, [input])
  const query = useQuery({
    queryKey: ['clients', filters], staleTime: 30_000, enabled: parsed.success,
    queryFn: ({ signal }) => listClients({ page: filters.page, status: filters.status || undefined, search: parsed.data || undefined }, signal),
  })
  return <div className="grid grid-cols-1 gap-6">
    <PageHeader title="Clients" actions={<Link to="/admin/clients/new" className="inline-flex h-control items-center gap-2 rounded-ui bg-primary px-4 text-sm font-medium text-white">
      <Plus aria-hidden size={16} />Add Client</Link>} />
    <div className="grid gap-3 sm:grid-cols-[minmax(0,26rem)_12rem]">
      <SearchInput placeholder="Business, owner or ID" label="Search by business, owner or client ID" maxLength={100} value={input}
        onChange={event => setInput(event.target.value)} />
      <Select aria-label="Client status" value={filters.status} onChange={event =>
        setFilters({ ...filters, page: 1, status: event.target.value })}>
        <option value="">All non-archived</option><option value="ACTIVE">Active</option>
        <option value="INACTIVE">Inactive</option><option value="ARCHIVED">Archived</option>
      </Select>
    </div>
    {!parsed.success ? <p role="alert">Remove control characters and angle brackets.</p>
      : query.isPending ? <div role="status" aria-label="Loading clients"><Skeleton className="h-40" /></div>
      : query.isError ? <ErrorState title="Unable to load clients" action={<Button loading={query.isFetching} onClick={() => void query.refetch()}>Retry</Button>} />
      : <>
        {query.data.clients.length === 0 ? <EmptyState title="No clients found" description="Try a different business name, owner, client ID or status." /> :
          <Table className="stackable" caption="Clients"><thead><tr>{['Business', 'Owner', 'Client ID', 'Status', 'Created', 'Actions'].map(label =>
            <th scope="col" key={label}>{label}</th>)}</tr></thead>
            <tbody>{query.data.clients.map(client => <ClientRow key={client.id} client={client} />)}</tbody>
          </Table>}
        <Pagination page={filters.page} pages={query.data.pagination.pages}
          onPageChange={page => setFilters({ ...filters, page })} />
      </>}
  </div>
}
