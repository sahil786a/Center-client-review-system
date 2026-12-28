import { AdminLayout } from '../../layouts/AdminLayout'
import { useQuery } from '@tanstack/react-query'
import { Navigate, useLocation, useMatch } from 'react-router-dom'
import { Button, Spinner } from '../../components/ui/controls'
import { ErrorState } from '../../components/ui/display'
import { Login } from './Login'
import { restoreSession, sessionKey } from './session'

function destination(value: unknown) {
  return typeof value === 'string' &&
    /^\/admin\/(dashboard|alerts|enquiries|clients(?:\/[a-zA-Z0-9_-]+)?)\/?(?:[?#][^\\\s]*)?$/.test(value)
    ? value : '/admin/dashboard'
}

export function AdminGate() {
  const location = useLocation()
  const isLogin = useMatch('/admin/login')
  const session = useQuery({ queryKey: sessionKey, queryFn: restoreSession, gcTime: 0 })

  if (session.isPending) return <main className="grid min-h-dvh place-items-center"><Spinner label="Checking session" /></main>
  if (session.isError) return <main className="mx-auto max-w-xl p-6">
    <ErrorState title="Unable to check your session" description="Check your connection and try again."
      action={<Button loading={session.isFetching} onClick={() => void session.refetch()}>Try again</Button>} />
  </main>
  if (!session.data) {
    if (isLogin) return <Login />
    const from = destination(location.pathname + location.search + location.hash)
    return <Navigate to="/admin/login" state={{ from }} replace />
  }
  if (isLogin) return <Navigate to={destination(location.state?.from)} replace />

  return <AdminLayout admin={session.data} />
}
