import { lazy, Suspense } from 'react'
import { Spinner } from '../components/ui/controls'
import { PageHeader } from '../components/ui/display'
import { queryClient } from './queryClient'
import { QueryClientProvider } from '@tanstack/react-query'
import { Toaster } from 'react-hot-toast'
import { Navigate, Route, Routes } from 'react-router-dom'
import { readEnvironment } from '../config/env'
import { NotFound } from '../pages/NotFound'

const AdminGate = lazy(() => import('../features/auth/AdminGate').then(({ AdminGate }) => ({ default: AdminGate })))
const loadWebsite = () => import('../features/public/Website')
const Website = lazy(loadWebsite)
const WebsitePage = lazy(() => loadWebsite().then(({ WebsitePage }) => ({ default: WebsitePage })))
const Feedback = lazy(() => import('../features/public/Feedback'))
const ClientProfile = lazy(() => import('../features/clients/ClientProfile'))
const Clients = lazy(() => import('../features/clients/Clients'))
const NewClient = lazy(() => import('../features/clients/NewClient'))
const Dashboard = lazy(() => import('../features/dashboard/Dashboard'))
const Showcase = import.meta.env.DEV ? lazy(() => import('../pages/Showcase')) : null

const Alerts = lazy(() => import('../features/notifications/Alerts'))
const Enquiries = lazy(() => import('../features/enquiries/Enquiries'))

export function App() {
  readEnvironment(import.meta.env)
  return (
    <QueryClientProvider client={queryClient}>
      <Routes>
        <Route element={<Suspense fallback={<Spinner />}><Website /></Suspense>}>
          <Route index element={<WebsitePage page="Home" />} />
          <Route path="about" element={<WebsitePage page="About" />} />
          <Route path="services" element={<WebsitePage page="Services" />} />
        </Route>
        <Route path="/admin" element={<Suspense fallback={<Spinner label="Loading admin" />}><AdminGate /></Suspense>}>
          <Route index element={<Navigate to="/admin/dashboard" replace />} />
          <Route path="login" element={null} />
          <Route path="dashboard" element={<Suspense fallback={<Spinner />}><Dashboard /></Suspense>} />
          <Route path="clients" element={<Suspense fallback={<Spinner />}><Clients /></Suspense>} />
          <Route path="clients/new" element={<Suspense fallback={<Spinner />}><NewClient /></Suspense>} />
          <Route path="clients/:id" element={<Suspense fallback={<Spinner />}><ClientProfile /></Suspense>} />
          <Route path="alerts" element={<Suspense fallback={<Spinner />}><Alerts /></Suspense>} />
          <Route path="enquiries" element={<Suspense fallback={<Spinner />}><Enquiries /></Suspense>} />
          <Route path="*" element={<PageHeader title="Page not found" />} />
        </Route>
        <Route path="/r/:publicId" element={<Suspense fallback={<Spinner />}><Feedback /></Suspense>} />
        {Showcase && <Route path="/dev/components" element={
          <Suspense fallback={<Spinner />}><Showcase /></Suspense>
        } />}
        <Route path="*" element={<NotFound />} />
      </Routes>
      <Toaster position="top-right" toastOptions={{
        className: 'text-sm', duration: 4500,
        style: {
          background: 'var(--color-surface)', color: 'var(--color-text)',
          border: '1px solid var(--color-border)', borderRadius: 'var(--radius-ui)',
          boxShadow: '0 4px 16px rgb(0 0 0 / 6%)',
        },
        success: { iconTheme: { primary: 'var(--color-success)', secondary: 'white' } },
        error: { iconTheme: { primary: 'var(--color-danger)', secondary: 'white' } },
      }} />
    </QueryClientProvider>
  )
}
