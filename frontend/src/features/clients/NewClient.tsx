import { ClientUpload } from './ClientUpload'
import { reviewHelp } from '../reviewLink'
import { useRef, useState } from 'react'
import { Controller, useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import type { z } from 'zod'
import { Button, FormField, Input } from '../../components/ui/controls'
import { Card, PageHeader } from '../../components/ui/display'
import { createClient, previewImport, replaceInventory, uploadLogo } from './api'
import { ClientQr } from './ClientQr'
import { formSchema } from './validation'

const files = ['logo', 'inventory'] as const

type Values = z.infer<typeof formSchema>

export default function NewClient() {
  const cache = useQueryClient()
  const { register, control, handleSubmit, getValues, formState: { errors, isSubmitting } } =
    useForm<Values>({ resolver: zodResolver(formSchema) })
  const [createKey] = useState(() => crypto.randomUUID())
  const [logoKey, setLogoKey] = useState(() => crypto.randomUUID())
  const [importKey, setImportKey] = useState(() => crypto.randomUUID())
  const locked = useRef(false)
  function invalidate() {
    for (const key of ['clients', 'dashboard', 'notifications']) void cache.invalidateQueries({ queryKey: [key] })
  }
  const options = { retry: false, networkMode: 'always', onSuccess: invalidate } as const
  const create = useMutation({ ...options, mutationFn: createClient })
  const logo = useMutation({ ...options, mutationFn: uploadLogo })
  const preview = useMutation({ mutationFn: previewImport, retry: false, networkMode: 'always' })
  const replace = useMutation({ ...options, mutationFn: replaceInventory })
  const client = create.data
  const report = preview.data
  const [selectedLogo, selectedInventory] = useWatch({ control, name: ['logo', 'inventory'] })
  const needsProcessing = (selectedLogo && !logo.isSuccess) || (selectedInventory && !replace.isSuccess)
  const busy = isSubmitting || replace.isPending
  const step = create.isPending ? 'Creating client' : logo.isPending ? 'Uploading logo'
    : preview.isPending ? 'Checking inventory' : replace.isPending ? 'Importing inventory' : ''

  async function submit({ logo: image, inventory, ...details }: Values) {
    if (locked.current || (client && (report || !needsProcessing))) return
    locked.current = true
    try {
      const { id } = client ?? await create.mutateAsync({ details, key: createKey })
      if (image && !logo.isSuccess) await logo.mutateAsync({ id, file: image, key: logoKey })
      if (inventory && !replace.isSuccess) {
        replace.reset()
        await preview.mutateAsync({ id, file: inventory })
      }
    } catch {
      // The failing mutation owns its error state. Preserve all completed steps.
    } finally {
      locked.current = false
    }
  }

  function confirm() {
    const file = getValues('inventory')
    if (locked.current || !file || !client || !report?.valid || !report.previewDigest) return
    locked.current = true
    replace.mutate({ id: client.id, file, digest: report.previewDigest, key: importKey }, {
      onError: () => preview.reset(),
      onSettled: () => { locked.current = false },
    })
  }

  return <div className="grid grid-cols-1 gap-6">
    <PageHeader title="New client" description="Enter business details, then review any imported prompts before confirming." actions={<Link className="text-sm underline" to="/admin/clients">All Clients</Link>} />
    <div className={'grid grid-cols-1 items-start gap-6 ' + (client ? 'xl:grid-cols-[minmax(0,1fr)_19rem]' : 'max-w-5xl')}>
      <Card>
        <form noValidate onSubmit={event => void handleSubmit(submit)(event)} className="grid grid-cols-1 gap-5">
          <h2 className="font-semibold">Business details</h2>
          <div className="grid grid-cols-1 items-start gap-4 sm:grid-cols-2">
          <FormField label="Owner name" error={errors.ownerName?.message}>
            {props => <Input {...props} {...register('ownerName')} required readOnly={!!client || busy} />}
          </FormField>
          <FormField label="Business name" error={errors.businessName?.message}>
            {props => <Input {...props} {...register('businessName')} required readOnly={!!client || busy} />}
          </FormField>
          </div>
          <FormField label="Google Review URL" helper={errors.googleReviewUrl ? undefined : reviewHelp}
            error={errors.googleReviewUrl?.message}>
            {props => <Input {...props} {...register('googleReviewUrl')} type="url" required readOnly={!!client || busy} />}
          </FormField>
          <h2 className="border-t border-border pt-5 font-semibold">Logo and inventory</h2>
          <div className="grid grid-cols-1 items-start gap-4 sm:grid-cols-2">
            {files.map(kind => <Controller key={kind} control={control} name={kind}
              render={({ field, fieldState }) => <ClientUpload kind={kind} optional file={field.value}
                inputRef={field.ref} onBlur={field.onBlur} error={fieldState.error?.message}
                busy={kind === 'logo' ? logo.isPending : preview.isPending || replace.isPending}
                disabled={busy || (kind === 'logo' ? logo.isSuccess || !!report : replace.isSuccess)}
                onChange={next => {
                  field.onChange(next)
                  if (kind === 'logo') {
                    logo.reset()
                    setLogoKey(crypto.randomUUID())
                  } else {
                    preview.reset()
                    replace.reset()
                    setImportKey(crypto.randomUUID())
                  }
                }} />} />)}
          </div>
          <div className="grid gap-2 text-sm text-green-800 empty:hidden" aria-live="polite">
            {client && <p>Client created · <strong>{client.clientId}</strong></p>}
            {logo.isSuccess && <p>Logo uploaded</p>}
            {step && <p>{step}…</p>}
            {create.isError && <p role="alert">Creation could not be confirmed. Check All Clients before retrying.</p>}
            {logo.isError && <p role="alert">Logo upload failed. Check the PNG and retry.</p>}
            {preview.isError && <p role="alert">Preview failed. Check the JSON file and retry.</p>}
            {replace.isError && <p role="alert">Import could not be confirmed. Check the inventory and preview again.</p>}
            {replace.data && <p>Imported {replace.data.recordCount} prompts.</p>}
          </div>
          {report && !replace.isSuccess && <section className="grid gap-3 rounded-ui bg-background p-4 tabular-nums text-sm">
            <h2 className="font-semibold">Inventory preview</h2>
            <p>{report.validRecords} valid · {report.duplicates} duplicates · {report.errorCount} errors</p>
            <ul className="max-h-40 overflow-auto break-all">
              {report.categoryCounts.map(row => <li key={row.categoryId}>{row.categoryId}: {row.count}</li>)}
            </ul>
            {!report.valid ? <div role="alert">Correct the file before importing.
              <ul className="max-h-40 overflow-auto break-all">{report.errors.map((error, i) =>
                <li key={i}>{error.path} {error.code}</li>)}</ul></div> :
              <p>Confirm to replace the entire inventory with {report.totalDrafts} prompts.</p>}
          </section>}
          <div className="flex flex-wrap items-center gap-4">
            {!client ? <Button key="create" type="submit" loading={busy}>Create client</Button>
              : !report && needsProcessing && <Button key="files" type="submit" loading={busy}>
                {logo.isError || preview.isError ? 'Retry failed step' : 'Process files'}
              </Button>}
            {client && report?.valid && !replace.isSuccess && <Button loading={busy} onClick={confirm}>Confirm import</Button>}
            {!client && !busy && <Link className="inline-flex min-h-control items-center text-sm hover:underline" to="/admin/clients">Cancel</Link>}
            {client && <Link className="text-sm underline" to={`/admin/clients/${client.id}`}>View Profile</Link>}
          </div>
        </form>
      </Card>
      {client && <ClientQr client={client} />}
    </div>
  </div>
}
