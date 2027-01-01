import { ClientUpload } from './ClientUpload'
import { useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { api } from '../../api/client'
import { Button, FormField, Input, Select, Switch, Spinner } from '../../components/ui/controls'
import { Badge, Card, EmptyState, ErrorState, Table } from '../../components/ui/display'
import { ConfirmDialog, Modal } from '../../components/ui/overlays'
import { previewImport, replaceInventory } from './api'
import { clientPath, inventory, operation, type Change, type Profile } from './profile'
import { formSchema, name } from './validation'

type Category = Profile['inventory']['categories'][number]
type Props = { client: Profile; change: Change }

function ImportPanel({ id, change }: { id: string; change: Change }) {
  const [file, setFile] = useState<File>()
  const [error, setError] = useState('')
  const [submitted, setSubmitted] = useState(false)
  const preview = useMutation({ mutationFn: previewImport, retry: false, networkMode: 'always' })
  const report = preview.data
  const busy = preview.isPending || change.pending
  return <Card className="grid grid-cols-1 content-start gap-4">
    <h2 className="font-semibold">Import inventory</h2>
    <ClientUpload kind="inventory" file={file} disabled={busy} busy={preview.isPending} error={error}
      onChange={next => {
        preview.reset()
        setSubmitted(false)
        const result = formSchema.shape.inventory.safeParse(next)
        setFile(next)
        setError(result.success ? '' : result.error.issues[0].message)
      }} />
    {preview.isError && <p role="alert">Preview failed. Check the file and try again.</p>}
    {!report && <Button disabled={!file || !!error || busy} loading={preview.isPending}
      onClick={() => { if (file) { setSubmitted(false); preview.mutate({ id, file }) } }}>Preview inventory</Button>}
    {report && <div className="grid gap-3 rounded-ui bg-background p-4 text-sm tabular-nums">
      <p>{report.validRecords} valid · {report.duplicates} duplicates · {report.errorCount} errors</p>
      <ul className="max-h-40 overflow-auto break-all">{report.categoryCounts.map(row =>
        <li key={row.categoryId}>{row.categoryId}: {row.count}</li>)}</ul>
      {!report.valid ? <div role="alert">Correct the file before importing.
        <ul className="max-h-40 overflow-auto">{report.errors.map((item, index) =>
          <li key={index}>{item.path} {item.code}</li>)}</ul></div> :
        <>
          <p>This replaces the entire current inventory with {report.totalDrafts} prompts. Matching prompts stay used until reset. Import history is preserved.</p>
          <Button variant="destructive" disabled={busy || !report.previewDigest} onClick={() => {
            const digest = report.previewDigest
            if (!digest || !file) return
            preview.reset()
            setSubmitted(true)
            change.run('Inventory imported', () => replaceInventory({ id, file, digest, key: crypto.randomUUID() }))
          }}>Confirm replacement</Button>
        </>}
    </div>}
    {submitted && change.error && <p className="text-sm text-red-700">Preview again before retrying an import.</p>}
  </Card>
}

function CategoryRow({ category, update, pending }: {
  category: Category
  update?: (patch: { name: string } | { enabled: boolean }) => void
  pending: boolean
}) {
  const [edit, setEdit] = useState(false)
  const [error, setError] = useState('')
  return <tr>
    <td data-label="Category" className="break-all">{category.name}<span className="block text-xs text-muted">{category.categoryId}</span></td>
    <td data-label="Total">{category.total}</td><td data-label="Used">{category.used}</td>{!update && <td data-label="Unused">{category.total - category.used}</td>}
    <td data-label={update ? 'Available' : 'Publicly available'}>{update ? category.available : 0}</td>
    <td data-label="Enabled">{update ? <label className="inline-flex min-h-11 items-center"><Switch aria-label={`Enable ${category.name}`} checked={category.enabled} disabled={pending}
      onChange={event => update({ enabled: event.target.checked })} /></label> : category.enabled ? 'Yes' : 'No'}</td>
    {update && <td data-label="Actions">
      <Button variant="ghost" disabled={pending} aria-label={`Rename ${category.name}`}
        onClick={() => { setError(''); setEdit(true) }}>Rename</Button>
      <Modal open={edit} title="Rename category" onClose={() => setEdit(false)}>
        <form className="grid gap-4" onSubmit={event => {
          event.preventDefault()
          const result = name(160).safeParse(new FormData(event.currentTarget).get('name'))
          if (!result.success) return setError(result.error.issues[0].message)
          setEdit(false)
          update({ name: result.data })
        }}>
          <FormField label="Display name" error={error}>
            {props => <Input {...props} name="name" defaultValue={category.name} />}
          </FormField>
          <Button type="submit" disabled={pending}>Save name</Button>
        </form>
      </Modal>
    </td>}
  </tr>
}

function Batch({ client, change }: Props) {
  const [category, setCategory] = useState('')
  const [language, setLanguage] = useState('')
  const [reset, setReset] = useState(false)
  const readOnly = client.status === 'ARCHIVED'
  const { batchId, epoch, categories } = client.inventory
  const path = clientPath(client.id)
  const filtered = !readOnly && !!(category || language)
  const query = useQuery({
    queryKey: ['clients', client.id, 'inventory', batchId, epoch, category, language],
    enabled: filtered,
    queryFn: async ({ signal }) => {
      const params = { category: category || undefined, language: language || undefined }
      const response = await api.get(path + '/inventory', { signal, params })
      return inventory.parse(response.data)
    },
  })
  const data = filtered ? query.data : client.inventory
  return <>
    {!readOnly && <div className="flex flex-wrap items-center gap-3">
      <Select aria-label="Category" className="sm:max-w-56" value={category} onChange={event => setCategory(event.target.value)}>
        <option value="">All categories</option>
        {categories.map(item => <option key={item.categoryId} value={item.categoryId}>{item.name}</option>)}
      </Select>
      <Select aria-label="Language" className="sm:max-w-48" value={language} onChange={event => setLanguage(event.target.value)}>
        <option value="">All languages</option>
        {['english', 'hindi', 'hinglish'].map(value => <option key={value} value={value}>{value}</option>)}
      </Select>
      <Button variant="outline" disabled={change.pending} onClick={() => setReset(true)}>Reset inventory</Button>
      <ConfirmDialog title="Reset inventory?" open={reset} onClose={() => setReset(false)}
        message="Restore all reusable prompts in this batch, including disabled categories and other languages. This also allows previously used prompts to return in future imports. Usage and import history stay intact."
        confirmLabel="Confirm reset" onConfirm={() => {
          setReset(false)
          change.run('Inventory reset', () => api.post(path + '/inventory/reset', { batchId, epoch, confirm: 'RESET' }, operation()))
        }} />
    </div>}
    {filtered && query.isError ? <ErrorState title="Could not load inventory" action={<Button loading={query.isFetching} onClick={() => void query.refetch()}>Retry</Button>} />
      : !data ? <Spinner label="Loading inventory" /> : <>
        {!readOnly && <p className="text-sm tabular-nums">{data.total} total · {data.used} used · {data.available} available</p>}
        {!data.categories.length ? <EmptyState title="No categories" /> :
          <Table className="stackable" caption="Inventory by category">
            <thead><tr><th>Category</th><th>Total</th><th>Used</th> {readOnly && <th>Unused</th>}<th>{readOnly ? 'Publicly available' : 'Available'}</th><th>Enabled</th>{!readOnly && <th>Actions</th>}</tr></thead>
            <tbody>{data.categories.map(item => <CategoryRow key={item.categoryId} category={item} pending={change.pending}
              update={readOnly ? undefined : patch => change.run('Category updated', () =>
                api.patch(path + '/categories/' + encodeURIComponent(item.categoryId), { batchId: data.batchId, ...patch }, operation()))} />)}</tbody>
          </Table>}
      </>}
  </>
}

export function Inventory({ client, change }: Props) {
  const { inventory: data, inventoryWarning: warning } = client
  return <>
    <Card className="grid grid-cols-1 gap-4">
      <h2 className="font-semibold">Prompt inventory</h2>
      {client.status !== 'ACTIVE' && <p className="text-sm">Public access and warnings are suspended.</p>}
      {client.status === 'ARCHIVED' && <dl className="grid grid-cols-2 gap-4 rounded-ui bg-background p-4 sm:grid-cols-4">
        {Object.entries({ Total: data.total, Used: data.used, Unused: data.total - data.used, 'Publicly available': 0 })
          .map(([label, count]) => <div key={label}><dt className="text-xs text-zinc-600">{label}</dt>
            <dd className="mt-1 text-lg font-semibold tabular-nums">{count}</dd></div>)}
      </dl>}
      {warning && <p role="status" className="text-sm">
        <Badge variant={warning.severity === 'CRITICAL' ? 'danger' : 'warning'}>
          {client.inventoryState === 'LOW' ? 'Low inventory' : 'Exhausted'}
        </Badge> {warning.message}
      </p>}
      {!data.batchId ? <EmptyState title="No inventory imported" /> :
        <Batch key={data.batchId + ':' + data.epoch} client={client} change={change} />}
    </Card>
    {client.status !== 'ARCHIVED' && <ImportPanel key={data.batchId} id={client.id} change={change} />}
  </>
}
