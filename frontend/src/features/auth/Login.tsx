import { Brand } from '../../components/Brand'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Eye, EyeOff } from 'lucide-react'
import { z } from 'zod'
import { Button, FormField, Input } from '../../components/ui/controls'
import { login, statusOf } from './session'

const schema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email('Enter a valid email address.').max(254)),
  password: z.string().min(1, 'Enter your password.').refine(
    value => new TextEncoder().encode(value).length <= 72, 'Password must be at most 72 bytes.',
  ),
})

function loginError(error: unknown) {
  switch (statusOf(error)) {
    case 401: return 'Invalid email or password.'
    case 429: return 'Too many attempts. Please wait before trying again.'
    case 403: return 'Sign-in was blocked. Check the site address and try again.'
    default: return 'Unable to sign in. Check your connection and try again.'
  }
}

export function Login() {
  const [visible, setVisible] = useState(false)
  const { register, handleSubmit, setError, formState: { errors, isSubmitting } } =
    useForm<z.infer<typeof schema>>({ resolver: zodResolver(schema) })
  const submit = handleSubmit(async values => {
    try {
      await login(values)
    } catch (error) {
      setError('root', { message: loginError(error) })
    }
  })

  return <main className="grid grid-cols-1 min-h-dvh place-items-center p-4">
    <div className="panel grid grid-cols-1 w-full max-w-[420px] gap-6 p-6 sm:p-8">
      <div className="justify-self-center"><Brand /></div>
      <form noValidate onSubmit={submit} className="grid grid-cols-1 w-full max-w-sm content-start gap-5">
        <div className="mb-1">
          <h1 className="text-2xl font-semibold tracking-tight">Admin login</h1>
          <p className="mt-2 text-sm text-zinc-600">Sign in with your Super Admin account.</p>
        </div>
        <FormField label="Email" error={errors.email?.message}>
          {field => <Input {...field} {...register('email')} type="email" autoComplete="username" required />}
        </FormField>
        <FormField label="Password" error={errors.password?.message}>
          {field => <div className="relative">
            <Input {...field} {...register('password')} type={visible ? 'text' : 'password'}
              className="pr-14" autoComplete="current-password" required />
            <Button variant="ghost" className="absolute top-0 right-0 h-control" aria-label={visible ? 'Hide password' : 'Show password'}
              onClick={() => setVisible(!visible)}>
              {visible ? <EyeOff aria-hidden size={16} /> : <Eye aria-hidden size={16} />}
            </Button>
          </div>}
        </FormField>
        {errors.root && <p role="alert" className="text-sm text-red-700">{errors.root.message}</p>}
        <Button type="submit" loading={isSubmitting}>Sign in</Button>
      </form>
    </div>
  </main>
}
