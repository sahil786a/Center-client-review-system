import { lazy, Suspense } from 'react'
import { Spinner } from '../components/ui/controls'
import { PageHeader } from '../components/ui/display'
import { AdminGate } from '../features/auth/AdminGate'
import { queryClient } from './queryClient'
import { QueryClientProvider } from '@tanstack/react-query'
import { Toaster } from 'react-hot-toast'
import { Navigate, Route, Routes } from 'react-router-dom'
import { readEnvironment } from '../config/env'
import { NotFound, Placeholder } from '../pages/Placeholder'

const Dashboard = lazy(() => import('../features/dashboard/Dashboard'))
const Showcase = import.meta.env.DEV ? lazy(() => import('../pages/Showcase')) : null

function AdminPlaceholder({ title }: { title: string }) {
  return <PageHeader title={title} description="This page is under development." />
}

export function App() {
  readEnvironment(import.meta.env)
  return (
    <QueryClientProvider client={queryClient}>
      <Routes>
        <Route path="/" element={<Placeholder title="Center Client Review System" />} />
        <Route path="/about" element={<Placeholder title="About" />} />
        <Route path="/services" element={<Placeholder title="Services" />} />
        <Route path="/admin" element={<AdminGate />}>
          <Route index element={<Navigate to="/admin/dashboard" replace />} />
          <Route path="login" element={null} />
          <Route path="dashboard" element={<Suspense fallback={<Spinner />}><Dashboard /></Suspense>} />
          <Route path="clients" element={<AdminPlaceholder title="Clients" />} />
          <Route path="clients/new" element={<AdminPlaceholder title="New client" />} />
          <Route path="clients/:id" element={<AdminPlaceholder title="Client details" />} />
          <Route path="alerts" element={<AdminPlaceholder title="Alerts" />} />
          <Route path="enquiries" element={<AdminPlaceholder title="Enquiries" />} />
          <Route path="*" element={<PageHeader title="Page not found" />} />
        </Route>
        <Route path="/r/:publicId" element={<Placeholder title="Customer feedback" />} />
        {Showcase && <Route path="/dev/components" element={
          <Suspense fallback={<Spinner />}><Showcase /></Suspense>
        } />}
        <Route path="*" element={<NotFound />} />
      </Routes>
      <Toaster position="top-right" toastOptions={{
        className: 'text-sm',
        style: {
          background: 'var(--color-surface)', color: 'var(--color-text)',
          border: '1px solid var(--color-border)', borderRadius: 'var(--radius-ui)',
          boxShadow: '0 2px 6px rgb(0 0 0 / 6%)',
        },
        success: { iconTheme: { primary: 'var(--color-success)', secondary: 'white' } },
        error: { iconTheme: { primary: 'var(--color-danger)', secondary: 'white' } },
      }} />
    </QueryClientProvider>
  )
}
