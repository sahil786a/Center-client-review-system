import { useRef } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation } from '@tanstack/react-query'
import { z } from 'zod'
import { api } from '../../api/client'
import { Button, FormField, Input, Textarea } from '../../components/ui/controls'
import { Modal } from '../../components/ui/overlays'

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

export function EnquiryForm({ close }: { close: () => void }) {
  const lock = useRef(false)
  const { register, handleSubmit, formState: { errors } } = useForm({ resolver: zodResolver(schema) })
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
  const error = submit.error && 'status' in submit.error ? submit.error.status : undefined
  return <Modal open title="Send an enquiry" onClose={() => { if (!submit.isPending) close() }}>
    {submit.isSuccess ? <div className="grid gap-4">
      <p role="status">Thank you. Your enquiry has been received.</p><Button onClick={close}>Done</Button>
    </div> : <form noValidate className="grid gap-4" onSubmit={event => void handleSubmit(send)(event)}>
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
      {submit.isError && <p role="alert" className="text-sm text-red-700">
        {error === 429 ? 'Too many enquiries. Please wait before trying again.' :
          error === 400 || error === 413 ? 'Check your details and shorten the message.' :
          'We could not confirm receipt. Check your connection before retrying.'}
      </p>}
      <Button type="submit" loading={submit.isPending}>Submit enquiry</Button>
    </form>}
  </Modal>
}
