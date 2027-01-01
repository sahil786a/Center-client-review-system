import { ChevronDown, LoaderCircle, Search } from 'lucide-react'
import { useId, type ComponentProps, type ReactNode } from 'react'

const variants = {
  primary: 'bg-primary text-white enabled:hover:bg-primary-hover',
  secondary: 'border border-border bg-subtle text-text enabled:hover:bg-zinc-200',
  outline: 'border border-border bg-surface enabled:hover:bg-zinc-100',
  ghost: 'enabled:hover:bg-zinc-100',
  destructive: 'bg-danger text-white enabled:hover:bg-red-700',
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
    className={`ui-button min-h-control max-w-full items-center justify-center gap-2 rounded-ui px-3 py-2 text-sm font-medium leading-5 ${variants[variant]} ${className}`}>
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
  return <span className={`relative block w-full min-w-0 ${className}`}>
    <select {...props} className="field h-control" />
    <ChevronDown size={16} aria-hidden className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-secondary" />
  </span>
}

export function Checkbox({ className = '', ...props }: Omit<InputProps, 'type'>) {
  return <input {...props} type="checkbox" className={`size-5 shrink-0 cursor-pointer rounded accent-primary ${className}`} />
}

export function Switch({ className = '', ...props }: Omit<InputProps, 'type' | 'role'>) {
  return <input {...props} type="checkbox" role="switch"
    className={`switch h-6 w-11 shrink-0 cursor-pointer appearance-none rounded-full bg-muted p-1 before:block before:size-4 before:rounded-full before:bg-white checked:bg-primary checked:before:translate-x-5 forced-colors:appearance-auto ${className}`} />
}

export function SearchInput({ label, ...props }: Omit<InputProps, 'type'> & { label: string }) {
  return <div className="relative min-w-0">
    <Search aria-hidden size={16} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted" />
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
  return <div className="grid min-w-0 grid-cols-1 gap-2 text-sm">
    <label className="font-medium" htmlFor={id}>{label}</label>
    {children({ id, 'aria-invalid': !!error, 'aria-describedby': description || undefined })}
    {helper && <p id={id + '-hint'} className="text-[13px] text-secondary">{helper}</p>}
    {error && <p id={id + '-error'} role="alert" className="text-red-700">{error}</p>}
  </div>
}
