import { useEffect, useId, useLayoutEffect, useRef } from 'react'
import { X } from 'lucide-react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation } from '@tanstack/react-query'
import { z } from 'zod'
import { api } from '../../api/client'
import { Button, FormField, Input, Textarea } from '../../components/ui/controls'
import './enquiry.css'

const phoneError = 'Enter 7–15 digits, optionally starting with a country code.'
const schema = z.strictObject({
  name: z.string().trim().normalize().min(1, 'Enter your name.').max(120)
    .regex(/^[^\p{Cc}\p{Cf}<>]+$/u, 'Use plain text.').transform(value => value.replace(/\s+/gu, ' ')),
  email: z.string().trim().toLowerCase().max(254).pipe(z.email('Enter a valid email address.')),
  contactNumber: z.string().trim().max(32)
    .refine(value => /^\+?\d+(?:[ .-]\d+)*$/.test(value.replace(/\((\d+)\)/g, '$1')), phoneError)
    .transform(value => value.replace(/[ ().-]/g, ''))
    .pipe(z.string().regex(/^(?:\+[1-9]|\d)\d{6,14}$/, phoneError)),
  description: z.string().trim().normalize().min(1, 'Describe your enquiry.').max(2000)
    .refine(value => !/[\p{Cc}\p{Cf}<>]/u.test(value.replace(/[\r\n\t]/g, '')), 'Use plain text.'),
})

export function EnquiryForm({ active = true, onDone }: { active?: boolean; onDone?: () => void } = {}) {
  const lock = useRef(false)
  const { register, handleSubmit, reset, formState: { errors } } = useForm({ resolver: zodResolver(schema) })
  const submit = useMutation({
    retry: false, networkMode: 'always', gcTime: 0,
    mutationFn: async (values: z.infer<typeof schema>) => {
      const response = await api.post('/public/enquiries', values)
      if (response.status !== 201 || response.data?.received !== true) throw new Error('Unconfirmed')
    },
    onError: () => { lock.current = false },
  })
  function send(values: z.infer<typeof schema>) {
    if (lock.current) return
    lock.current = true
    submit.mutate(values)
  }
  const { isSuccess, reset: resetSubmission } = submit
  useEffect(() => {
    // Preserve unfinished drafts between openings, but never reuse a sent draft.
    if (!active && isSuccess) {
      lock.current = false
      reset()
      resetSubmission()
    }
  }, [active, isSuccess, reset, resetSubmission])

  if (isSuccess) return <div className="grid gap-4">
    <p role="status">Thank you. Your enquiry has been sent.</p>
    {onDone && <Button onClick={onDone}>Done</Button>}
  </div>

  return <form noValidate className="enquiry-form grid gap-4" onSubmit={event => void handleSubmit(send)(event)}>
    <FormField label="Name" error={errors.name?.message}>
      {props => <Input {...props} {...register('name')} autoComplete="name" required />}
    </FormField>
    <FormField label="Email" error={errors.email?.message}>
      {props => <Input {...props} {...register('email')} type="email" autoComplete="email" required />}
    </FormField>
    <FormField label="Contact number" error={errors.contactNumber?.message}>
      {props => <Input {...props} {...register('contactNumber')} type="tel" autoComplete="tel" required />}
    </FormField>
    <FormField label="Description" error={errors.description?.message}>
      {props => <Textarea {...props} {...register('description')} required />}
    </FormField>
    {submit.isError && <p role="alert">Could not send. Please try again.</p>}
    <Button className="enquiry-submit" type="submit" disabled={submit.isPending} aria-busy={submit.isPending}>
      {submit.isPending ? 'Sending...' : 'Submit enquiry'}
    </Button>
  </form>
}

export function EnquiryDialog({ open, close }: { open: boolean; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const title = useId()
  useLayoutEffect(() => {
    const node = dialog.current
    if (!open || !node) return
    const opener = document.activeElement
    node.showModal()
    return () => {
      node.close()
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true })
    }
  }, [open])

  return <dialog ref={dialog} className="enquiry-dialog" aria-labelledby={title}
    onCancel={event => { event.preventDefault(); close() }}
    onClick={event => {
      if (event.target !== event.currentTarget) return
      const box = event.currentTarget.getBoundingClientRect()
      if (event.clientX < box.left || event.clientX > box.right ||
          event.clientY < box.top || event.clientY > box.bottom) close()
    }}
    onKeyDown={event => {
      if (event.key !== 'Tab') return
      const controls = event.currentTarget.querySelectorAll<HTMLElement>('button:enabled,input:enabled,textarea:enabled')
      const first = controls[0]
      const last = controls[controls.length - 1]
      if (event.target === (event.shiftKey ? first : last) || event.target === event.currentTarget) {
        event.preventDefault()
        const next = event.shiftKey ? last : first
        next.focus()
      }
    }}>
    <div className="mb-4 flex items-center justify-between gap-3">
      <h2 id={title} className="text-lg font-semibold">Send an enquiry</h2>
      <Button aria-label="Close" variant="ghost" onClick={close}><X size={18} /></Button>
    </div>
    <EnquiryForm active={open} onDone={close} />
  </dialog>
}
