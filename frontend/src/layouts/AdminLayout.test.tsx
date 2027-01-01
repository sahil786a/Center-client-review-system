import { api } from '../api/client'
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import { App } from '../app/App'
import { queryClient } from '../app/queryClient'
import * as auth from '../features/auth/session'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  queryClient.clear()
})

async function visit(path: string, signedIn = true) {
  // Isolate route assertions from dashboard HTTP requests.
  vi.spyOn(api, 'get').mockImplementation(() => new Promise(() => {}))
  vi.spyOn(auth, 'restoreSession').mockResolvedValue(signedIn
    ? { id: 'super-admin', email: 'admin@example.org', role: 'SUPER_ADMIN' } : null)
  render(<MemoryRouter initialEntries={[path]}><App /></MemoryRouter>)
  await screen.findByRole('heading', { level: 1 }, { timeout: 3000 })
  return userEvent.setup()
}

it('shows the session identity and keeps navigation accessible when collapsed', async () => {
  const user = await visit('/admin/dashboard')
  const header = within(screen.getByRole('banner', { name: 'Admin header' }))
  expect(header.getByText('admin@example.org')).toBeTruthy()
  expect(header.getByText('Super Admin')).toBeTruthy()
  const toggle = header.getByRole('button', { name: 'Collapse sidebar' })
  toggle.focus()
  await user.keyboard('{Enter}')
  expect(toggle.getAttribute('aria-expanded')).toBe('false')
  const sidebar = within(screen.getByRole('complementary'))
  expect(sidebar.getAllByRole('link').map(link => link.textContent)).toEqual([
    'Dashboard', 'All Clients', 'Add Client', 'Alerts', 'Enquiries',
  ])
  await user.click(header.getByRole('link', { name: 'View notifications' }))
  expect(await sidebar.findByRole('link', { name: 'Alerts', current: 'page' })).toBeTruthy()
  expect(document.activeElement).toBe(screen.getByRole('main'))
  expect(header.getByRole('button', { name: 'Expand sidebar' })).toBeTruthy()
})

it('distinguishes details and creation, with a working parent breadcrumb', async () => {
  const user = await visit('/admin/clients/123')
  const sidebar = within(screen.getByRole('complementary'))
  expect(sidebar.getByRole('link', { current: 'page' }).textContent).toBe('All Clients')
  await user.click(sidebar.getByRole('link', { name: 'Add Client' }))
  expect(await sidebar.findByRole('link', { current: 'page', name: 'Add Client' })).toBeTruthy()
  await user.click(within(screen.getByRole('banner', { name: 'Admin header' })).getByRole('link', { name: 'All Clients' }))
  expect(await screen.findByRole('heading', { name: 'Clients' })).toBeTruthy()
})

it('closes the mobile drawer and focuses the destination after keyboard selection', async () => {
  const user = await visit('/admin/dashboard')
  const dialog = document.querySelector('dialog')!
  dialog.showModal = () => { dialog.open = true }
  dialog.close = () => { dialog.open = false }
  await user.click(screen.getByRole('button', { name: 'Open navigation' }))
  expect(screen.getByRole('dialog', { name: 'Admin menu' })).toBe(dialog)
  within(dialog).getByRole('link', { name: 'Enquiries' }).focus()
  await user.keyboard('{Enter}')
  expect(dialog.open).toBe(false)
  expect(await screen.findByRole('heading', { name: 'Enquiries' })).toBeTruthy()
  expect(document.activeElement).toBe(screen.getByRole('main'))
})

it('offers retry on logout failure and leaves the layout after logout', async () => {
  const user = await visit('/admin/dashboard')
  const logout = vi.spyOn(auth, 'logout').mockRejectedValueOnce(new Error()).mockImplementation(async () => {
    queryClient.setQueryData(auth.sessionKey, null)
  })
  const profile = screen.getByRole('button', { name: 'Admin profile' })
  await user.click(profile)
  await user.click(screen.getByRole('menuitem', { name: 'Sign out' }))
  expect(screen.getByRole('alert').textContent).toContain('Sign out failed')
  await user.click(profile)
  await user.click(screen.getByRole('menuitem', { name: 'Sign out' }))
  expect(logout).toHaveBeenCalledTimes(2)
  expect(await screen.findByText('Admin login')).toBeTruthy()
  expect(screen.queryByRole('banner')).toBeNull()
})

it.each(['/', '/admin/login', '/r/example'])('keeps %s outside the layout', async path => {
  await visit(path, false)
  expect(screen.queryByRole('complementary')).toBeNull()
  expect(screen.queryByRole('button', { name: 'Sign out' })).toBeNull()
})
