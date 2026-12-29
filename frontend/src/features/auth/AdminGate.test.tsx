import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import { App } from '../../app/App'
import { queryClient } from '../../app/queryClient'
import { api } from '../../api/client'
import * as auth from './session'

const admin = { id: 'super-admin', email: 'admin@example.org', role: 'SUPER_ADMIN' } as const

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  queryClient.clear()
})

function visit(path: string, from?: string) {
  render(<MemoryRouter initialEntries={[{ pathname: path, state: { from } }]}><App /></MemoryRouter>)
}

async function submit() {
  const user = userEvent.setup()
  await user.type(await screen.findByLabelText('Email'), admin.email)
  await user.type(screen.getByLabelText('Password'), crypto.randomUUID())
  await user.click(screen.getByText('Sign in'))
}

it('hides protected content until checked and restores the requested page after login', async () => {
  vi.spyOn(auth, 'restoreSession').mockResolvedValue(null)
  const post = vi.spyOn(api, 'post').mockResolvedValue({ status: 204 })
  vi.spyOn(api, 'get').mockResolvedValue({ data: { admin } })
  visit('/admin/clients/123')
  expect(screen.queryByText('Client details')).toBeNull()
  await submit()
  expect(await screen.findByRole('heading', { name: 'Client details' })).toBeTruthy()
  expect(post.mock.calls[0][0]).toBe('/auth/login')
  expect(Object.keys(post.mock.calls[0][1] as object)).toEqual(['email', 'password'])
})

it('validates fields and toggles visibility without posting', async () => {
  vi.spyOn(auth, 'restoreSession').mockResolvedValue(null)
  const post = vi.spyOn(api, 'post')
  const user = userEvent.setup()
  visit('/admin/login')
  await user.click(await screen.findByText('Sign in'))
  expect(await screen.findAllByRole('alert')).toHaveLength(2)
  await user.click(screen.getByLabelText('Show password'))
  expect(screen.getByLabelText('Password').getAttribute('type')).toBe('text')
  expect(post).not.toHaveBeenCalled()
})

it.each([[401, /Invalid email or password/], [429, /Too many attempts/], [undefined, /Check your connection/]] as const)(
  'handles login failure %s', async (status, message) => {
    vi.spyOn(auth, 'restoreSession').mockResolvedValue(null)
    vi.spyOn(api, 'post').mockRejectedValue({ status })
    visit('/admin/login')
    await submit()
    expect(await screen.findByText(message)).toBeTruthy()
    expect(screen.queryByText('Dashboard')).toBeNull()
  },
)

it.each(['//example.org', 'https://example.org', '/admin/login', '/admin/clients/..', '/admin/clients/%2f'])(
  'ignores unsafe or looping destinations %s', async from => {
    vi.spyOn(auth, 'restoreSession').mockResolvedValue(admin)
    // Isolate route assertions from dashboard HTTP requests.
    vi.spyOn(api, 'get').mockImplementation(() => new Promise(() => {}))
    visit('/admin/login', from)
    expect(await screen.findByRole('heading', { name: 'Dashboard' })).toBeTruthy()
  },
)

it('offers recovery on a temporary failure without displaying private content', async () => {
  vi.spyOn(auth, 'restoreSession').mockRejectedValueOnce(new Error()).mockResolvedValue(admin)
  vi.spyOn(api, 'get').mockImplementation(() => new Promise(() => {}))
  visit('/admin/alerts')
  const retry = await screen.findByText('Try again')
  expect(screen.queryByText('Admin login')).toBeNull()
  expect(screen.queryByText('Alerts')).toBeNull()
  await userEvent.click(retry)
  expect(await screen.findByRole('heading', { name: 'Alerts' })).toBeTruthy()
})
