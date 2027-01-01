import { ChevronDown, X } from 'lucide-react'
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Button, type ButtonProps } from './controls'

type ModalProps = { open: boolean; title: string; onClose: () => void; children: ReactNode }

export function Modal({ open, title, onClose, children }: ModalProps) {
  const dialog = useRef<HTMLDialogElement>(null)
  const id = useId()
  // Close before unmount so the native dialog can restore focus to its opener.
  useLayoutEffect(() => {
    const node = dialog.current
    if (!open || !node) return
    node.showModal()
    return () => node.close()
  }, [open])
  return <dialog ref={dialog} aria-labelledby={id} onCancel={event => {
    event.preventDefault()
    onClose()
  }} className="m-auto max-h-[90svh] w-[min(30rem,92vw)] max-w-none overflow-y-auto overscroll-contain rounded-xl border border-border bg-surface p-4 sm:p-6 shadow-sm text-text">
    <div className="mb-4 flex items-center justify-between gap-3">
      <h2 id={id} className="text-lg font-semibold">{title}</h2>
      <Button aria-label="Close" variant="ghost" onClick={onClose}><X size={16} /></Button>
    </div>
    {open && children}
  </dialog>
}

export function ConfirmDialog({ message, confirmLabel, onConfirm, ...props }: Omit<ModalProps, 'children'> & {
  message: string; confirmLabel: string; onConfirm: () => void
}) {
  return <Modal {...props}>
    <p className="text-sm text-zinc-700">{message}</p>
    <div className="mt-6 flex flex-wrap justify-end gap-2">
      <Button variant="outline" onClick={props.onClose}>Cancel</Button>
      <Button variant="destructive" onClick={onConfirm}>{confirmLabel}</Button>
    </div>
  </Modal>
}

export function DropdownMenu({ label, items, triggerContent }: {
  label: string
  triggerContent?: ReactNode
  items: { label: string; onSelect: () => void; disabled?: boolean }[]
}) {
  const [open, setOpen] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  const root = useRef<HTMLDivElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  const start = useRef(0)
  const id = useId()

  useEffect(() => {
    if (!open) return
    const buttons = menu.current?.querySelectorAll<HTMLButtonElement>('button:enabled')
    buttons?.item(start.current === 0 ? 0 : buttons.length - 1)?.focus()
    function dismiss(event: PointerEvent) {
      if (!root.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', dismiss)
    return () => document.removeEventListener('pointerdown', dismiss)
  }, [open])

  function close() {
    setOpen(false)
    trigger.current?.focus()
  }

  return <div ref={root} className="relative inline-block"
    onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false) }}>
    <Button ref={trigger} variant={triggerContent ? "ghost" : "outline"} aria-label={label} aria-haspopup="menu" aria-expanded={open}
      aria-controls={open ? id : undefined}
      onClick={() => { start.current = 0; setOpen(!open) }}
      onKeyDown={event => {
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault()
          start.current = event.key === 'ArrowUp' ? -1 : 0
          setOpen(true)
        }
      }} disabled={!items.some(item => !item.disabled)}>
      {triggerContent ?? label}<ChevronDown aria-hidden size={16} />
    </Button>
    {open && <div ref={menu} role="menu" aria-label={label} id={id}
      className="absolute top-full z-20 mt-2 w-48 max-w-[calc(100vw-2rem)] rounded-ui border border-border bg-surface p-1 shadow-sm" style={triggerContent ? { right: 0 } : { left: 0 }}
      onKeyDown={event => {
        if (event.key === 'Escape') { event.preventDefault(); close(); return }
        const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button:enabled'))
        const index = buttons.indexOf(document.activeElement as HTMLButtonElement)
        const targets: Record<string, number> = {
          ArrowDown: (index + 1) % buttons.length,
          ArrowUp: (index + buttons.length - 1) % buttons.length,
          Home: 0, End: buttons.length - 1,
        }
        if (Object.hasOwn(targets, event.key)) {
          event.preventDefault()
          buttons[targets[event.key]]?.focus()
        }
      }}>
      {items.map(item => <button type="button" role="menuitem" key={item.label}
        tabIndex={-1} disabled={item.disabled} className="block min-h-control w-full rounded-ui px-3 py-2.5 text-left text-sm hover:bg-background focus:bg-zinc-100"
        onClick={() => { close(); item.onSelect() }}>{item.label}</button>)}
    </div>}
  </div>
}

export function Tooltip({ text, ...props }: ButtonProps & { text: string }) {
  const [visible, setVisible] = useState(false)
  const id = useId()
  useEffect(() => {
    if (!visible) return
    function dismiss(event: KeyboardEvent) {
      if (event.key === 'Escape') setVisible(false)
    }
    document.addEventListener('keydown', dismiss)
    return () => document.removeEventListener('keydown', dismiss)
  }, [visible])
  return <span className="relative inline-flex" onFocus={() => setVisible(true)} onBlur={() => setVisible(false)}
    onMouseEnter={() => setVisible(true)} onMouseLeave={() => setVisible(false)}>
    <Button variant="ghost" {...props} aria-describedby={visible ? id : undefined} />
    {visible && <span role="tooltip" id={id} className="absolute bottom-full left-1/2 z-20 w-max mb-2 max-w-[min(13rem,55vw)] text-center -translate-x-1/2 rounded-ui bg-primary px-2 py-1.5 text-xs text-white">{text}</span>}
  </span>
}
