import { LoaderCircle, Search } from 'lucide-react'
import { useId, type ComponentProps, type ReactNode } from 'react'

const variants = {
  primary: 'bg-primary text-white hover:bg-zinc-800',
  secondary: 'bg-zinc-100 text-text hover:bg-zinc-200',
  outline: 'border border-border bg-surface hover:bg-zinc-100',
  ghost: 'hover:bg-zinc-100',
  destructive: 'bg-danger text-white hover:bg-red-700',
}

export function Spinner({ label = 'Loading' }: { label?: string }) {
  return <span role="status" className="inline-flex">
    <LoaderCircle aria-hidden size={16} className="motion-safe:animate-spin" />
    <span className="sr-only">{label}</span>
  </span>
}

export type ButtonProps = ComponentProps<'button'> & {
  variant?: keyof typeof variants
  loading?: boolean
}

export function Button({ variant = 'primary', type = 'button', disabled, loading, children, className = '', ...props }: ButtonProps) {
  return <button {...props} type={type} disabled={disabled || loading} aria-busy={loading}
    className={`inline-flex h-control items-center justify-center gap-2 rounded-ui px-4 text-sm font-medium ${variants[variant]} ${className}`}>
    {loading && <Spinner />}{children}
  </button>
}

type InputProps = ComponentProps<'input'>

export function Input({ className = '', ...props }: InputProps) {
  return <input {...props} className={`field h-control ${className}`} />
}

export function Textarea({ className = '', ...props }: ComponentProps<'textarea'>) {
  return <textarea {...props} className={`field min-h-24 py-2 ${className}`} />
}

export function Select({ className = '', ...props }: ComponentProps<'select'>) {
  return <select {...props} className={`field h-control ${className}`} />
}

export function Checkbox({ className = '', ...props }: Omit<InputProps, 'type'>) {
  return <input {...props} type="checkbox" className={`size-5 accent-primary ${className}`} />
}

export function Switch({ className = '', ...props }: Omit<InputProps, 'type' | 'role'>) {
  return <input {...props} type="checkbox" role="switch"
    className={`h-6 w-11 appearance-none rounded-full bg-muted p-1 before:block before:size-4 before:rounded-full before:bg-white checked:bg-primary checked:before:translate-x-5 forced-colors:appearance-auto ${className}`} />
}

export function SearchInput({ label, ...props }: Omit<InputProps, 'type'> & { label: string }) {
  return <div className="relative">
    <Search aria-hidden size={16} className="pointer-events-none absolute top-3 left-3 text-muted" />
    <Input placeholder={label} {...props} type="search" aria-label={label} className={`pl-10 ${props.className ?? ''}`} />
  </div>
}

type FieldAttributes = { id: string; 'aria-invalid': boolean; 'aria-describedby'?: string }

export function FormField({ label, helper, error, children }: {
  label: string
  helper?: string
  error?: string
  children: (attributes: FieldAttributes) => ReactNode
}) {
  const id = useId()
  const description = [helper && id + '-hint', error && id + '-error'].filter(Boolean).join(' ')
  return <div className="grid min-w-0 gap-1.5 text-sm">
    <label className="font-medium" htmlFor={id}>{label}</label>
    {children({ id, 'aria-invalid': !!error, 'aria-describedby': description || undefined })}
    {helper && <p id={id + '-hint'} className="text-zinc-600">{helper}</p>}
    {error && <p id={id + '-error'} role="alert" className="text-red-700">{error}</p>}
  </div>
}
