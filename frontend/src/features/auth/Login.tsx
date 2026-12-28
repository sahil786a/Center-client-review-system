import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Eye, EyeOff, PanelsTopLeft } from 'lucide-react'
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

  return <main className="grid min-h-dvh grid-rows-[auto_1fr] bg-surface md:grid-cols-2 md:grid-rows-1">
    <div className="flex flex-col justify-between gap-10 bg-primary p-6 text-white md:p-12 lg:p-16">
      <div className="flex items-center gap-3 text-sm font-semibold tracking-wide">
        <PanelsTopLeft aria-hidden size={22} /> Center Client Review System
      </div>
      <p className="hidden max-w-md text-4xl font-medium tracking-tight md:block lg:text-5xl">
        Client management <br /><span className="text-zinc-400">and feedback.</span>
      </p>
      <span className="hidden text-sm text-zinc-400 md:block">Administration</span>
    </div>
    <div className="flex justify-center px-6 py-12 md:items-center">
      <form noValidate onSubmit={submit} className="grid w-full max-w-sm content-start gap-5">
        <div className="mb-3">
          <h1 className="text-3xl font-semibold tracking-tight">Admin login</h1>
          <p className="mt-2 text-sm text-zinc-600">Sign in with your Super Admin account.</p>
        </div>
        <FormField label="Email" error={errors.email?.message}>
          {field => <Input {...field} {...register('email')} type="email" autoComplete="username" required />}
        </FormField>
        <FormField label="Password" error={errors.password?.message}>
          {field => <div className="relative">
            <Input {...field} {...register('password')} type={visible ? 'text' : 'password'}
              className="pr-14" autoComplete="current-password" required />
            <Button variant="ghost" className="absolute top-0 right-0" aria-label={visible ? 'Hide password' : 'Show password'}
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
