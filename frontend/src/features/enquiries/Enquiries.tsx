import { useEffect, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import toast from 'react-hot-toast'
import { Button, FormField, SearchInput, Select, Spinner, Textarea } from '../../components/ui/controls'
import { Badge, EmptyState, ErrorState, PageHeader, Pagination, Skeleton, StatCard, Table } from '../../components/ui/display'
import { Modal } from '../../components/ui/overlays'
import { getDetails, getList, getSummary, update, type Update } from './queries'

const variants = { NEW: 'information', CONTACTED: 'success', CLOSED: 'neutral' } as const

function EnquiryDetails({ id, close }: { id: string; close: () => void }) {
  const cache = useQueryClient()
  const lock = useRef(false)
  const [draft, setDraft] = useState<string>()
  const queryKey = ['enquiries', 'detail', id]
  const query = useQuery({ queryKey, queryFn: ({ signal }) => getDetails(id, signal) })
  const mutation = useMutation({
    retry: false, networkMode: 'always',
    mutationFn: (body: Update) => update(id, body),
    onMutate: () => cache.cancelQueries({ queryKey }),
    onSuccess: (record, body) => {
      cache.setQueryData(queryKey, record)
      if ('adminNotes' in body) setDraft(undefined)
      toast.success('Enquiry updated')
    },
    onSettled: async (_, error, body) => {
      const keys = 'status' in body ? [['enquiries', 'list'], ['enquiries', 'summary'], ['dashboard', 'summary']] : [['enquiries', 'list']]
      if (error) keys.push(queryKey)
      await Promise.all(keys.map(key => cache.invalidateQueries({ queryKey: key })))
      lock.current = false
    },
  })
  function save(body: Update) {
    if (lock.current) return
    lock.current = true
    mutation.mutate(body)
  }
  const item = query.data
  const notes = draft ?? item?.adminNotes ?? ''
  const invalid = /[<>]/.test(notes) || notes.trim().length > 4000
  return <Modal open title="Enquiry details" onClose={() => { if (!mutation.isPending) close() }}>
    {query.isError ? <ErrorState title="Unable to load enquiry" action={<Button onClick={() => void query.refetch()}>Retry</Button>} />
      : !item ? <Spinner label="Loading enquiry" /> :
        <div className="grid grid-cols-1 gap-4 wrap-anywhere text-sm">
          <div className="grid grid-cols-1 gap-2 rounded-ui bg-background p-4">
            <p className="font-semibold">{item.name}</p>
            <a className="text-zinc-600 underline-offset-4 hover:underline" href={'mailto:' + item.email}>{item.email}</a>
            <a className="text-zinc-600 underline-offset-4 hover:underline" href={'tel:' + item.contactNumber}>{item.contactNumber}</a>
          </div>
          <p className="whitespace-pre-wrap leading-6">{item.description}</p>
          <div className="grid gap-1 text-zinc-600">
            <p>Submitted {new Date(item.createdAt).toLocaleString()}</p>
            {item.contactedAt && <p>Contacted {new Date(item.contactedAt).toLocaleString()}</p>}
            {item.closedAt && <p>Closed {new Date(item.closedAt).toLocaleString()}</p>}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={variants[item.status]}>{item.status}</Badge>
            {item.status === 'NEW' && <Button disabled={mutation.isPending} onClick={() => save({ status: 'CONTACTED' })}>Mark contacted</Button>}
            {item.status !== 'CLOSED' && <Button variant="outline" disabled={mutation.isPending} onClick={() => save({ status: 'CLOSED' })}>Close enquiry</Button>}
          </div>
          <FormField label="Private admin notes" helper="Clear the text and save to remove notes."
            error={invalid ? 'Use up to 4000 characters without angle brackets.' : undefined}>
            {props => <Textarea {...props} value={notes} disabled={mutation.isPending} onChange={event => setDraft(event.target.value)} />}
          </FormField>
          <Button disabled={invalid || notes.trim() === item.adminNotes || mutation.isPending}
            onClick={() => save({ adminNotes: notes.trim() })}>Save notes</Button>
          {mutation.isPending && <Spinner label="Saving enquiry" />}
          {mutation.isError && <p role="alert">Update failed. Check the current details before trying again.</p>}
        </div>}
  </Modal>
}

export default function Enquiries() {
  const [selected, setSelected] = useState<string>()
  const [input, setInput] = useState('')
  const [filters, setFilters] = useState({ status: '', search: '', page: 1 })
  useEffect(() => {
    const timer = setTimeout(() => {
      setFilters(prev => prev.search === input.trim() ? prev : { ...prev, page: 1, search: input.trim() })
    }, 300)
    return () => clearTimeout(timer)
  }, [input])
  const summary = useQuery({ queryKey: ['enquiries', 'summary'], queryFn: getSummary, staleTime: 30_000 })
  const list = useQuery({
    queryKey: ['enquiries', 'list', filters],
    queryFn: ({ signal }) => getList(filters.page, filters.status, filters.search, signal),
    staleTime: 30_000,
  })
  const page = list.data?.pagination
  return <div className="grid grid-cols-1 gap-6">
    <PageHeader title="Enquiries" />
    {summary.isError ? <ErrorState title="Unable to load enquiry counts" action={<Button onClick={() => void summary.refetch()}>Retry</Button>} />
      : !summary.data ? <Spinner label="Loading enquiry counts" /> :
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard label="Total enquiries" value={summary.data.total} />
          <StatCard label="New" value={summary.data.new} />
          <StatCard label="Contacted" value={summary.data.contacted} />
          <StatCard label="Closed" value={summary.data.closed} />
        </div>}
    <div className="grid gap-3 sm:grid-cols-[minmax(0,26rem)_12rem]">
      <SearchInput label="Search name, email or phone" value={input} maxLength={100} onChange={event => setInput(event.target.value)} />
      <Select aria-label="Enquiry status" value={filters.status} onChange={event => setFilters({ ...filters, page: 1, status: event.target.value })}>
        <option value="">All statuses</option><option value="NEW">New</option>
        <option value="CONTACTED">Contacted</option><option value="CLOSED">Closed</option>
      </Select>
    </div>
    {list.isError ? <ErrorState title="Unable to load enquiries" action={<Button onClick={() => void list.refetch()}>Retry</Button>} />
      : !list.data ? <div role="status" aria-label="Loading enquiries"><Skeleton className="h-64" /></div>
      : !list.data.enquiries.length ? <EmptyState title="No matching enquiries" action={filters.page > 1 &&
        <Button onClick={() => setFilters({ ...filters, page: 1 })}>First page</Button>} /> :
        <Table className="stackable" caption="Submitted enquiries">
          <thead><tr><th>Name</th><th>Email</th><th>Contact number</th><th>Status</th><th>Submitted</th><th>Details</th></tr></thead>
          <tbody>{list.data.enquiries.map(row => <tr key={row.id}>
            <td data-label="Name" className="font-medium">{row.name}</td><td data-label="Email">{row.email}</td><td data-label="Contact">{row.contactNumber}</td>
            <td data-label="Status"><Badge variant={variants[row.status]}>{row.status}</Badge></td>
            <td data-label="Submitted">{new Date(row.createdAt).toLocaleString()}</td>
            <td data-label="Details"><Button variant="outline" aria-label={`View ${row.name}`} onClick={() => setSelected(row.id)}>View</Button></td>
          </tr>)}</tbody>
        </Table>}
    {page && <Pagination page={page.page} pages={page.pages} onPageChange={value => setFilters({ ...filters, page: value })} />}
    {selected && <EnquiryDetails id={selected} close={() => setSelected(undefined)} />}
  </div>
}
