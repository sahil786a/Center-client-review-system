import { useEffect, useRef, useState } from 'react'
import { Bell, LayoutDashboard, LogOut, Menu, MessagesSquare, PanelLeft, PanelsTopLeft, UserPlus, Users, X } from 'lucide-react'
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
        className="flex h-control items-center gap-3 rounded-ui px-3 text-sm font-medium text-zinc-600 hover:bg-zinc-100 aria-[current=page]:bg-primary aria-[current=page]:text-white">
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

  useEffect(() => {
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
    <aside id="sidebar" className={`sticky top-0 hidden h-dvh shrink-0 overflow-y-auto border-r border-border bg-surface lg:block ${compact ? 'w-[68px]' : 'w-sidebar'}`}>
      <div className="flex h-header items-center gap-3 border-b border-border px-5 font-semibold">
        <PanelsTopLeft aria-hidden size={24} /><span className={compact ? 'sr-only' : undefined}>CCRS</span>
      </div>
      <Navigation active={active} compact={compact} />
    </aside>
    <dialog id="mobile-navigation" ref={drawer} aria-label="Admin menu"
      className="fixed inset-y-0 left-0 m-0 h-dvh max-h-none w-sidebar max-w-[90vw] bg-surface text-text">
      <div className="flex h-header items-center justify-between border-b border-border px-4">
        <strong>CCRS</strong>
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
        <Link to="/admin/alerts" aria-label="View notifications" className="ml-auto grid size-control shrink-0 place-items-center rounded-ui hover:bg-zinc-100">
          <Bell aria-hidden size={18} />
        </Link>
        <div className="flex min-w-0 items-center gap-2 border-l border-border pl-3" title={admin.email}>
          <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-full bg-zinc-100 text-sm font-semibold">{admin.email.charAt(0).toUpperCase()}</span>
          <div className="sr-only sm:not-sr-only sm:min-w-0">
            <p className="text-sm font-medium">Super Admin</p>
            <p className="max-w-48 truncate text-xs text-muted">{admin.email}</p>
          </div>
        </div>
        <Button variant="ghost" aria-label="Sign out" loading={leaving} onClick={signOut}>
          <LogOut aria-hidden size={16} /><span className="hidden lg:inline">Sign out</span>
        </Button>
      </header>
      <main ref={content} id="admin-content" tabIndex={-1} className="scroll-mt-header p-4 sm:p-content">
        <div className="mb-4 sm:hidden"><Breadcrumb items={crumbs} /></div>
        {failed && <p className="mb-4 text-sm text-red-700" role="alert">Sign out failed. Please try again.</p>}
        <Outlet />
      </main>
    </div>
  </div>
}
