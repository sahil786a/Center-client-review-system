import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Button, Spinner } from '../../components/ui/controls'
import { EmptyState, ErrorState, Pagination, Table } from '../../components/ui/display'
import { actionLabel, dateTime, getHistory } from './profile'

export function History({ id, kind }: { id: string; kind: 'activity' | 'imports' }) {
  const [page, setPage] = useState(1)
  const title = kind === 'activity' ? 'Activity history' : 'Import history'
  const query = useQuery({
    queryKey: ['clients', id, kind, page],
    queryFn: ({ signal }) => getHistory(id, kind, page, signal),
  })
  const data = query.data
  return <section className="grid min-w-0 content-start gap-3">
    <h2 className="font-semibold">{title}</h2>
    {query.isError ? <ErrorState title="History unavailable" action={
      <Button loading={query.isFetching} onClick={() => void query.refetch()}>Retry</Button>
    } /> : !data ? <Spinner label={`Loading ${title}`} /> : <>
      {!data.pagination.total ? <EmptyState title={`No ${kind} yet`} /> :
        'activities' in data ? <Table className="stackable" caption={title}>
          <thead><tr><th>Action</th><th>Actor</th><th>Time</th></tr></thead>
          <tbody>{data.activities.map(row => <tr key={row.id}>
            <td data-label="Action">{actionLabel(row.action)}</td><td data-label="Actor">{row.actorType}</td><td data-label="Time">{dateTime(row.createdAt)}</td>
          </tr>)}</tbody>
        </Table> : <Table className="stackable" caption={title}>
          <thead><tr><th>Outcome</th><th>Prompts</th><th>Started</th></tr></thead>
          <tbody>{data.imports.map(row => <tr key={row.batchId}>
            <td data-label="Outcome">{row.outcome}</td><td data-label="Prompts">{row.recordCount}</td><td data-label="Started">{dateTime(row.createdAt)}</td>
          </tr>)}</tbody>
        </Table>}
      <Pagination page={page} pages={data.pagination.pages} onPageChange={setPage} />
    </>}
  </section>
}
