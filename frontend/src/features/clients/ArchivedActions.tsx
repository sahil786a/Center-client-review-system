import { useRef, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import { api } from '../../api/client'
import { Button, FormField, Input } from '../../components/ui/controls'
import { Modal } from '../../components/ui/overlays'
import { clientPath, operation, type Change, type Profile } from './profile'

export function ArchivedActions({ client, change }: { client: Profile; change: Change }) {
  const [dialog, setDialog] = useState<'restore' | 'delete' | null>(null)
  const [confirmation, setConfirmation] = useState('')
  const locked = useRef(false)
  const cache = useQueryClient()
  const navigate = useNavigate()
  const path = clientPath(client.id)
  const deletion = useMutation({
    retry: false,
    networkMode: 'always',
    mutationFn: (clientId: string) => api.delete(path + '/permanent', { ...operation(), data: { clientId } }),
    onSuccess: () => {
      toast.success('Client permanently deleted')
      navigate('/admin/clients', { replace: true })
      cache.removeQueries({ queryKey: ['clients', client.id] })
      cache.removeQueries({ queryKey: ['client-qr', client.id] })
      cache.removeQueries({ queryKey: ['public', client.publicId] })
      for (const key of ['clients', 'dashboard', 'notifications']) {
        void cache.invalidateQueries({ queryKey: [key] })
      }
    },
    onSettled: () => { locked.current = false },
  })
  const busy = change.pending || deletion.isPending
  const removing = dialog === 'delete'
  const matches = confirmation === client.clientId
  const close = () => {
    if (locked.current || busy) return
    setDialog(null)
    setConfirmation('')
    deletion.reset()
  }
  return <>
    <div className="grid gap-1 text-sm text-zinc-600">
      <p>Archived · Read only. Public access is disabled.</p>
      <p className="break-all">{client.publicUrl}</p>
    </div>
    <div className="flex flex-wrap gap-2">
      <Button disabled={busy} onClick={() => setDialog('restore')}>Restore Client</Button>
      <Button disabled={busy} variant="destructive" onClick={() => setDialog('delete')}>Permanently Delete Client</Button>
    </div>
    <Modal open={!!dialog} onClose={close} title={removing ? 'Permanently delete this client?' : 'Restore this client?'}>
      <form className="grid grid-cols-1 gap-4 text-sm" onSubmit={event => {
        event.preventDefault()
        if (locked.current || busy) return
        if (removing) {
          if (!matches) return
          locked.current = true
          deletion.mutate(confirmation)
        } else {
          close()
          change.run('Client restored as inactive', () => api.post(path + '/restore', {}, operation()))
        }
      }}>
        {removing ? <>
          <p>This permanently removes the client profile, inventory, categories, history, notifications and associated assets. This cannot be undone.</p>
          <FormField label="Client ID" helper={`Type ${client.clientId} exactly to confirm.`}>
            {props => <Input {...props} autoComplete="off" spellCheck={false} value={confirmation}
              disabled={busy} onChange={event => setConfirmation(event.target.value)} />}
          </FormField>
          {deletion.isError && <p role="alert">Deletion could not be confirmed. Refresh the profile before retrying.</p>}
        </> : <p>Business details, inventory, QR code and history will be preserved. The client will remain inactive until manually activated.</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" disabled={busy} onClick={close}>Cancel</Button>
          <Button type="submit" variant={removing ? 'destructive' : 'primary'} disabled={busy || (removing && !matches)} loading={deletion.isPending}>
            {removing ? 'Permanently Delete Client' : 'Restore Client'}
          </Button>
        </div>
      </form>
    </Modal>
  </>
}
