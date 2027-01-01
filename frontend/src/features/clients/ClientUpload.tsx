import { FileUp, ImageUp, X } from 'lucide-react'
import { useEffect, useRef, useState, type Ref } from 'react'
import { Button, FormField } from '../../components/ui/controls'
import { formSchema } from './validation'

type Props = {
  kind: 'logo' | 'inventory'
  file?: File
  existingLogo?: string | null
  error?: string
  disabled: boolean
  busy?: boolean
  optional?: boolean
  inputRef?: Ref<HTMLInputElement>
  onBlur?: () => void
  onChange: (next?: File) => void
}

export function ClientUpload({ kind, file, existingLogo, error, disabled, busy, optional, inputRef, onBlur, onChange }: Props) {
  const logo = kind === 'logo'
  const label = logo ? 'PNG logo' : 'JSON inventory'
  const Icon = logo ? ImageUp : FileUp
  const browse = useRef<HTMLButtonElement>(null)
  const [dragging, setDragging] = useState(false)
  const [check, setCheck] = useState<{ file: File; url?: string; error?: string }>()
  const result = check?.file === file ? check : undefined
  const image = file ? result?.url : existingLogo
  const hint = logo ? 'Static PNG up to 2 MiB and 2048 × 2048 pixels.' : 'JSON up to 10 MiB. Use reusable feedback prompts only.'
  useEffect(() => {
    if (!file) return
    let cancelled = false
    let url: string | undefined
    formSchema.shape[kind].safeParseAsync(file).then(parsed => {
      if (cancelled) return
      if (parsed.success && kind === 'logo' && URL.createObjectURL) url = URL.createObjectURL(file)
      setCheck({ file, url, error: parsed.error?.issues[0].message })
    }).catch(() => {
      if (!cancelled) setCheck({ file, error: 'Could not read the file. Please select it again.' })
    })
    return () => {
      cancelled = true
      if (url) URL.revokeObjectURL(url)
    }
  }, [file, kind])

  return <FormField label={label} helper={(optional ? 'Optional · ' : '') + hint} error={error || result?.error}>
    {props => <div className="grid min-w-0 grid-cols-1 gap-2" onDragOver={event => {
      event.preventDefault()
      if (!disabled) setDragging(true)
    }} onDragLeave={event => {
      if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false)
    }} onDrop={event => {
      event.preventDefault()
      setDragging(false)
      if (!disabled && event.dataTransfer.files.length) onChange(event.dataTransfer.files[0])
    }}>
      <input {...props} ref={inputRef} onBlur={onBlur} name={kind} type="file" tabIndex={-1}
        className="peer sr-only" disabled={disabled} accept={logo ? 'image/png' : 'application/json'}
        onChange={event => {
          const next = event.currentTarget.files?.[0]
          if (next) onChange(next)
          event.currentTarget.value = ''
        }} />
      <button type="button" ref={browse} disabled={disabled} aria-label={(file || image ? 'Replace selected ' : 'Browse for ') + label} aria-describedby={props['aria-describedby']}
        onClick={() => document.getElementById(props.id)?.click()}
        className={`grid min-h-36 w-full grid-cols-1 place-items-center content-center gap-2 rounded-ui border border-dashed p-4 transition-colors peer-focus-visible:outline-2 enabled:hover:border-primary disabled:cursor-not-allowed disabled:opacity-70 ${dragging ? 'border-primary bg-subtle' : 'border-zinc-400 bg-background'}`}>
        {image ? <img src={image} alt={file ? 'Selected logo' : 'Current logo'} className="h-16 w-full object-contain" /> : <Icon aria-hidden size={24} strokeWidth={1.5} />}
        <span className="max-w-full font-medium [overflow-wrap:anywhere]">{file ? file.name : 'Drop a ' + (logo ? 'PNG' : 'JSON') + ' file here'}</span>
        {file && <span className="text-xs text-secondary">{file.size.toLocaleString()} bytes</span>}
        <span className="underline underline-offset-4">{busy ? 'Processing…' : file || image ? 'Choose replacement' : 'Browse files'}</span>
      </button>
      {file && <div className="flex flex-wrap items-center justify-between text-xs">
        <span role="status">{!result ? 'Checking file…' : !error && !result.error && 'File checks passed'}</span>
        <Button variant="ghost" disabled={disabled} aria-label={'Clear selected ' + label} onClick={() => {
          onChange()
          browse.current?.focus()
        }}><X size={16} />Remove</Button>
      </div>}
    </div>}
  </FormField>
}
