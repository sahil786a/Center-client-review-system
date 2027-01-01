import { ArchivedActions } from './ArchivedActions'
import { ClientUpload } from './ClientUpload'
import { reviewHelp } from '../reviewLink'
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Link, useParams } from 'react-router-dom'
import { api } from '../../api/client'
import { Button, FormField, Input, Spinner } from '../../components/ui/controls'
import { Badge, Card, ErrorState, PageHeader } from '../../components/ui/display'
import { ConfirmDialog, Modal } from '../../components/ui/overlays'
import { logoSource, uploadLogo } from './api'
import { formSchema } from './validation'
import { ClientQr } from './ClientQr'
import { History } from './History'
import { Inventory } from './Inventory'
import { clientPath, dateTime, operation, profile, useClientChange, type Change, type Profile } from './profile'

const fields = formSchema.pick({ ownerName: true, businessName: true, googleReviewUrl: true })
const logoSchema = formSchema.shape.logo.unwrap()

function EditProfile({ client, change, close }: { client: Profile; change: Change; close: () => void }) {
  const { register, handleSubmit, formState: { errors } } = useForm({
    resolver: zodResolver(fields),
    defaultValues: { ownerName: client.ownerName, businessName: client.businessName, googleReviewUrl: client.googleReviewUrl },
  })
  return <form className="grid gap-4" noValidate onSubmit={handleSubmit(values => {
    change.run('Profile updated', () => api.patch(clientPath(client.id), values, operation()), close)
  })}>
    <FormField label="Owner name" error={errors.ownerName?.message}>{props => <Input {...props} {...register('ownerName')} />}</FormField>
    <FormField label="Business name" error={errors.businessName?.message}>{props => <Input {...props} {...register('businessName')} />}</FormField>
    <FormField label="Google Review URL" helper={errors.googleReviewUrl ? undefined : reviewHelp} error={errors.googleReviewUrl?.message}>{props => <Input {...props} {...register('googleReviewUrl')} />}</FormField>
    {change.error && <p role="alert">{change.error}</p>}
    <Button type="submit" loading={change.pending}>Save changes</Button>
  </form>
}

function Details({ client, change }: { client: Profile; change: Change }) {
  const [dialog, setDialog] = useState<'edit' | 'remove' | 'archive' | null>(null)
  const [file, setFile] = useState<File>()
  const [error, setError] = useState('')
  const archived = client.status === 'ARCHIVED'
  const active = client.status === 'ACTIVE'
  const path = clientPath(client.id)
  const close = () => setDialog(null)
  const archive = dialog === 'archive'
  const logo = logoSource(client.logoUrl)
  return <Card className="grid grid-cols-1 content-start gap-5">
    <div className="flex flex-wrap items-center gap-3">
      {!archived && logo && <img src={logo} className="size-14 rounded-ui object-contain" alt="Business logo" />}
      <h2 className="wrap-anywhere text-xl font-semibold">{client.businessName}</h2>
      <Badge variant={active ? 'success' : 'neutral'}>{client.status}</Badge>
    </div>
    <dl className="grid grid-cols-1 gap-4 rounded-ui bg-background p-4 text-sm sm:grid-cols-2">
      {Object.entries({
        Owner: client.ownerName, 'Client ID': client.clientId, 'Public ID': client.publicId, Slug: client.slug,
        Created: dateTime(client.createdAt), Updated: dateTime(client.updatedAt),
        ...(client.deletedAt && { Archived: dateTime(client.deletedAt) }),
      }).map(([label, value]) => <div key={label}><dt className="mb-1 text-xs text-secondary">{label}</dt><dd className="break-all">{value}</dd></div>)}
      <div className="sm:col-span-2"><dt className="mb-1 text-xs text-secondary">Google Review URL</dt>
        <dd><a className="break-all underline" href={client.googleReviewUrl} target="_blank" rel="noreferrer">{client.googleReviewUrl}</a></dd></div>
    </dl>
    {archived ? <ArchivedActions client={client} change={change} /> : <>
      <div className="flex flex-wrap gap-2">
        <Button disabled={change.pending} onClick={() => { change.clear(); setDialog('edit') }}>Edit profile</Button>
        <Button variant="outline" disabled={change.pending} onClick={() => change.run('Status updated', () =>
          api.patch(path + '/status', { status: active ? 'INACTIVE' : 'ACTIVE' }, operation()))}>
          {active ? 'Deactivate' : 'Activate'}
        </Button>
        <Button variant="outline" disabled={change.pending} onClick={() => setDialog('archive')}>Archive</Button>
      </div>
      <ClientUpload kind="logo" file={file} existingLogo={logo} error={error} disabled={change.pending}
        onChange={next => { setFile(next); setError('') }} />
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" disabled={!file || change.pending} onClick={async () => {
          const result = await logoSchema.safeParseAsync(file)
          if (!result.success) return setError(result.error.issues[0].message)
          change.run('Logo saved', () => uploadLogo({ id: client.id, file: result.data, key: crypto.randomUUID() }), () => setFile(undefined))
        }}>{logo ? 'Replace logo' : 'Upload logo'}</Button>
        {logo && <Button variant="outline" disabled={change.pending} onClick={() => setDialog('remove')}>Remove logo</Button>}
      </div>
      <Modal title="Edit profile" open={dialog === 'edit'} onClose={close}>
        <EditProfile client={client} change={change} close={close} />
      </Modal>
      <ConfirmDialog open={archive || dialog === 'remove'} title={archive ? 'Archive client?' : 'Remove logo?'}
        message={archive ? 'Public access stops and the profile becomes read-only. You can restore the client as inactive.' : 'The current logo will be removed.'}
        confirmLabel={archive ? 'Confirm archive' : 'Confirm removal'} onClose={close} onConfirm={() => {
          close()
          change.run(archive ? 'Client archived' : 'Logo removed', () => api.delete(archive ? path : path + '/logo', operation()), () => setFile(undefined))
        }} />
    </>}
  </Card>
}

function Content({ id }: { id: string }) {
  const change = useClientChange()
  const query = useQuery({
    queryKey: ['clients', id, 'profile'],
    enabled: /^[a-f\d]{24}$/i.test(id),
    queryFn: async ({ signal }) => {
      const response = await api.get(clientPath(id), { signal, params: { includeArchived: true } })
      return profile.parse(response.data.client)
    },
  })
  const client = query.data
  if (!query.isEnabled) return <ErrorState title="Invalid client ID" />
  if (query.isError) return <ErrorState title="Unable to load client" action={<Button loading={query.isFetching} onClick={() => void query.refetch()}>Retry</Button>} />
  if (!client) return <Spinner label="Loading profile" />
  return <>
    {change.pending && <Spinner label="Updating client" />}
    {change.error && <ErrorState title={change.error} />}
    <div className={client.status === 'ARCHIVED' ? '' : 'grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_20rem]'}>
      <Details client={client} change={change} />
      {client.status !== 'ARCHIVED' && <ClientQr client={client} />}
    </div>
    <Inventory client={client} change={change} />
    <p className="text-[13px] text-secondary tabular-nums">Successful imports: {client.importSummary.successful} of {client.importSummary.total}
      {client.importSummary.latestSuccessAt && ' · Latest success ' + dateTime(client.importSummary.latestSuccessAt)}</p>
    <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
      <History id={id} kind="activity" /><History id={id} kind="imports" />
    </div>
  </>
}

export default function ClientProfile() {
  const { id = '' } = useParams()
  return <div className="grid grid-cols-1 gap-6">
    <PageHeader title="Client details" actions={<Link className="text-sm underline" to="/admin/clients">All Clients</Link>} />
    <Content key={id} id={id} />
  </div>
}
