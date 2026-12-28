import { api } from '../api/client'
import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import { App } from './App'
import * as auth from '../features/auth/session'
import { queryClient } from './queryClient'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  queryClient.clear()
})

it.each([
  ['/', 'Center Client Review System'],
  ['/about', 'About'],
  ['/services', 'Services'],
  ['/admin/login', 'Admin login'],
  ['/admin/dashboard', 'Dashboard'],
  ['/admin/clients', 'Clients'],
  ['/admin/clients/new', 'New client'],
  ['/admin/clients/123', 'Client details'],
  ['/admin/alerts', 'Alerts'],
  ['/admin/enquiries', 'Enquiries'],
  ['/r/example', 'Customer feedback'],
  ['/missing', 'Page not found'],
])('renders %s', async (path, name) => {
  // Isolate route assertions from dashboard HTTP requests.
  vi.spyOn(api, 'get').mockImplementation(() => new Promise(() => {}))
  const restore = vi.spyOn(auth, 'restoreSession').mockResolvedValue(path === '/admin/login'
    ? null : { id: 'super-admin', email: 'admin@example.org', role: 'SUPER_ADMIN' })
  render(<MemoryRouter initialEntries={[path]}><App /></MemoryRouter>)
  expect(await screen.findByRole('heading', { name })).toBeTruthy()
  if (!path.startsWith('/admin')) expect(restore).not.toHaveBeenCalled()
})
