import { focusManager, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import toast from 'react-hot-toast'
import { afterEach, expect, it, vi } from 'vitest'
import { api } from '../../api/client'
import { NotificationBell } from './NotificationBell'
import Alerts from './Alerts'
import { base } from './queries'

vi.mock('react-hot-toast', () => ({ default: Object.assign(vi.fn(), { success: vi.fn() }) }))
const row = {
  id: 'item', clientId: 'client', message: 'Low inventory', availableCount: 100, type: 'INVENTORY_LOW',
  status: 'ACTIVE', severity: 'WARNING', readAt: null, createdAt: '2026-12-29', updatedAt: '2026-12-29', resolvedAt: null,
}
const pagination = { page: 1, limit: 20, pages: 1, total: 1 }
const summary = { active: 1, unread: 1, total: 1, critical: 0, resolved: 0 }

function mount(bellOnly = false) {
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } })
  return render(<QueryClientProvider client={cache}><MemoryRouter>
    <NotificationBell />{!bellOnly && <Alerts />}
  </MemoryRouter></QueryClientProvider>)
}

afterEach(() => {
  cleanup()
  focusManager.setFocused(undefined)
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.clearAllMocks()
})

it('polls while visible, suppresses baseline and duplicates, and detects low and escalation', async () => {
  vi.useFakeTimers()
  let notice = row
  let unread = 1
  let polls = 0
  vi.spyOn(api, 'get').mockImplementation(async url => {
    if (url.endsWith('/summary')) {
      polls++
      return { data: { ...summary, unread } }
    }
    return { data: { pagination, notifications: [notice] } }
  })
  const advance = async (ms: number) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms) }) }
  const view = mount(true)
  await advance(50)
  expect(screen.getByText('1 unread active alerts')).toBeTruthy()
  expect(toast).not.toHaveBeenCalled()
  focusManager.setFocused(false)
  await advance(60_000)
  expect(polls).toBe(1)
  unread = 0
  focusManager.setFocused(true)
  await advance(50)
  expect(screen.getByText('0 unread active alerts')).toBeTruthy()
  unread = 1
  notice = { ...row, id: 'new', availableCount: 1 }
  await advance(60_050)
  expect(toast).toHaveBeenCalledTimes(1)
  await advance(60_050)
  expect(toast).toHaveBeenCalledTimes(1)
  notice = { ...notice, type: 'INVENTORY_EXHAUSTED', severity: 'CRITICAL', message: 'Exhausted', availableCount: 0 }
  await advance(60_050)
  expect(toast).toHaveBeenLastCalledWith('Exhausted', { id: 'new:INVENTORY_EXHAUSTED' })
  expect(toast).toHaveBeenCalledTimes(2)
  view.unmount()
  const stopped = polls
  await advance(120_000)
  expect(polls).toBe(stopped)
})

function requests() {
  return vi.spyOn(api, 'get').mockImplementation(async url => {
    if (url === '/admin/clients') return { data: { clients: [{ id: 'client', businessName: 'Example', clientId: 'CL-123' }], pagination } }
    if (url.endsWith('/summary')) return { data: summary }
    return { data: { pagination, notifications: [row] } }
  })
}

it('shares active summary, links client identity and marks an individual alert read', async () => {
  const get = requests()
  const patch = vi.spyOn(api, 'patch').mockResolvedValue({ status: 204 })
  mount()
  expect((await screen.findByRole('link', { name: /Example/ })).getAttribute('href')).toBe('/admin/clients/client')
  expect(get.mock.calls.filter(([url]) => url.endsWith('/summary'))).toHaveLength(1)
  await userEvent.click(screen.getByText('Mark as read'))
  expect(patch).toHaveBeenCalledWith(base + '/item/read')
})

it('scopes mark-all to the supported filters after confirmation', async () => {
  const get = requests()
  const patch = vi.spyOn(api, 'patch').mockResolvedValue({ data: { markedRead: 1 } })
  mount()
  const dialog = document.querySelector('dialog')!
  dialog.showModal = () => { dialog.open = true }
  dialog.close = () => { dialog.open = false }
  const user = userEvent.setup()
  await user.selectOptions(screen.getByLabelText('Alert status'), 'RESOLVED')
  await user.selectOptions(screen.getByLabelText('Read status'), 'UNREAD')
  await user.selectOptions(screen.getByLabelText('Severity'), 'WARNING')
  await user.selectOptions(screen.getByLabelText('Client'), 'client')
  const filters = { status: 'RESOLVED', severity: 'WARNING', clientId: 'client' }
  await waitFor(() => expect(get).toHaveBeenCalledWith(base, expect.objectContaining({
    params: { ...filters, readStatus: 'UNREAD', page: 1, limit: 20 },
  })))
  await user.click(screen.getByText('Mark all as read'))
  expect(patch).not.toHaveBeenCalled()
  await user.click(screen.getByText('Confirm mark all'))
  expect(patch).toHaveBeenCalledWith(base + '/read-all', {}, { params: filters })
})
