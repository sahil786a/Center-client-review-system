import { Brand } from '../components/Brand'
import { DropdownMenu } from '../components/ui/overlays'
import { NotificationBell } from '../features/notifications/NotificationBell'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Bell, LayoutDashboard, Menu, MessagesSquare, PanelLeft, UserPlus, Users, X } from 'lucide-react'
import { Link, matchPath, Outlet, useLocation } from 'react-router-dom'
import { Button } from '../components/ui/controls'
import { Breadcrumb } from '../components/ui/display'
import { logout } from '../features/auth/session'

const clients = '/admin/clients'
const links = [
  { to: '/admin/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: clients, label: 'All Clients', icon: Users },
  { to: clients + '/new', label: 'Add Client', icon: UserPlus },
  { to: '/admin/alerts', label: 'Alerts', icon: Bell },
  { to: '/admin/enquiries', label: 'Enquiries', icon: MessagesSquare },
]

function Navigation({ active, compact = false, onNavigate }: {
  active?: string
  compact?: boolean
  onNavigate?: () => void
}) {
  return <nav aria-label="Admin navigation" className="grid gap-1 p-3">
    {links.map(({ to, label, icon: Icon }) =>
      <Link key={to} to={to} aria-current={active === to ? 'page' : undefined}
        title={compact ? label : undefined} onClick={onNavigate}
        className={`flex h-control items-center gap-3 rounded-ui ${compact ? 'justify-center' : 'px-3'} text-sm font-medium text-zinc-600 hover:bg-zinc-100 aria-[current=page]:bg-subtle aria-[current=page]:text-primary`}>
        <Icon aria-hidden size={18} /><span className={compact ? 'sr-only' : undefined}>{label}</span>
      </Link>)}
  </nav>
}

export function AdminLayout({ admin }: { admin: { email: string } }) {
  const { pathname } = useLocation()
  const [compact, setCompact] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const [failed, setFailed] = useState(false)
  const drawer = useRef<HTMLDialogElement>(null)
  const content = useRef<HTMLElement>(null)
  const current = links.find(link => matchPath(link.to, pathname))
  const details = !current && !!matchPath(clients + '/:id', pathname)
  const active = details ? clients : current?.to
  const crumbs = [
    ...(details || current?.to === clients + '/new' ? [{ label: 'All Clients', to: clients }] : []),
    { label: details ? 'Client details' : current?.label ?? 'Page not found' },
  ]

  useLayoutEffect(() => {
    const dialog = drawer.current
    if (dialog?.open) dialog.close()
    content.current?.focus({ preventScroll: true })
  }, [pathname])

  useEffect(() => {
    const desktop = window.matchMedia?.('(min-width: 64rem)')
    function dismiss() {
      if (desktop?.matches && drawer.current?.open) {
        drawer.current.close()
        content.current?.focus()
      }
    }
    desktop?.addEventListener('change', dismiss)
    return () => desktop?.removeEventListener('change', dismiss)
  }, [])

  async function signOut() {
    setLeaving(true)
    setFailed(false)
    try {
      await logout()
    } catch {
      setFailed(true)
    } finally {
      setLeaving(false)
    }
  }

  return <div className="flex min-h-dvh">
    <a href="#admin-content" className="sr-only focus:not-sr-only focus:fixed focus:z-20 focus:bg-surface focus:p-3">Skip to content</a>
    <aside id="sidebar" className={`sticky top-0 hidden h-dvh shrink-0 overflow-x-hidden overflow-y-auto border-r border-border bg-surface lg:block ${compact ? 'w-[68px]' : 'w-sidebar'}`}>
      <div className="grid grid-cols-1 h-header place-items-center border-b border-border px-2">
        <Brand />
      </div>
      <Navigation active={active} compact={compact} />
    </aside>
    <dialog id="mobile-navigation" ref={drawer} aria-label="Admin menu"
      className="fixed inset-y-0 left-0 m-0 h-dvh max-h-none w-sidebar max-w-[90vw] bg-surface text-text">
      <div className="flex h-header items-center justify-between border-b border-border px-4">
        <Brand />
        <Button variant="ghost" aria-label="Close navigation" onClick={() => drawer.current?.close()}><X size={18} /></Button>
      </div>
      <Navigation active={active} onNavigate={() => {
        drawer.current?.close()
        content.current?.focus()
      }} />
      <p className="mx-4 border-t border-border py-4 text-sm break-all">{admin.email}</p>
    </dialog>
    <div className="min-w-0 flex-1">
      <header aria-label="Admin header" className="sticky top-0 z-10 flex h-header items-center gap-2 border-b border-border bg-surface px-2 sm:px-content">
        <Button variant="ghost" aria-label="Open navigation" aria-haspopup="dialog" aria-controls="mobile-navigation"
          className="lg:hidden" onClick={() => drawer.current?.showModal()}><Menu size={18} /></Button>
        <Button variant="ghost" aria-label={compact ? 'Expand sidebar' : 'Collapse sidebar'}
          aria-controls="sidebar" aria-expanded={!compact} className="hidden lg:inline-flex"
          onClick={() => setCompact(!compact)}><PanelLeft size={18} /></Button>
        <div className="hidden sm:block"><Breadcrumb items={crumbs} /></div>
        <NotificationBell />
        <div className="border-l border-border pl-2">
          <DropdownMenu label="Admin profile" items={[{ label: 'Sign out', disabled: leaving, onSelect: signOut }]}
            triggerContent={<>
              <span aria-hidden className="grid size-8 place-items-center rounded-full bg-subtle font-semibold">{admin.email.charAt(0).toUpperCase()}</span>
              <span className="hidden text-left sm:block">
                <span className="block text-[13px]">Super Admin</span>
                <span className="block max-w-48 truncate text-xs font-normal text-secondary">{leaving ? 'Signing out…' : admin.email}</span>
              </span>
            </>} />
        </div>
      </header>
      <main ref={content} id="admin-content" tabIndex={-1} className="mx-auto max-w-[1480px] scroll-mt-header p-4 sm:p-content">
        <div className="mb-4 sm:hidden"><Breadcrumb items={crumbs} /></div>
        {failed && <p className="mb-4 text-sm text-red-700" role="alert">Sign out failed. Please try again.</p>}
        <Outlet />
      </main>
    </div>
  </div>
}
