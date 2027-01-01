import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import { Distribution } from './Distribution'
import { api } from '../../api/client'
import Dashboard from './Dashboard'

const summary = {
  clients: { total: 8, active: 6, inactive: 2, archived: 3 },
  inventory: { total: 250, used: 60, available: 150, unavailable: 40 },
  inventoryClients: { normal: 1, low: 2, exhausted: 3, notImported: 0 },
  notifications: { unread: 7, critical: 4 },
  enquiries: { new: 5, total: 9, contacted: 2, closed: 2 },
}
const pagination = { page: 1, limit: 5, total: 0, pages: 0 }
const alert = {
  id: '67aa00000000000000000002', clientId: 'CL-1234567890ABCDEF', businessName: 'Example',
  status: 'ACTIVE', inventoryState: 'LOW', severity: 'WARNING', notificationId: null,
  total: 10, used: 6, available: 4, unavailable: 0,
}
const event = {
  id: 'event', client: null, action: 'PROFILE_UPDATED', metadata: { fields: ['businessName'] },
  createdAt: '2026-12-28T09:00:00.000Z',
}

function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } })
  render(<MemoryRouter><QueryClientProvider client={client}><Dashboard /></QueryClientProvider></MemoryRouter>)
}

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

it('renders independent counts, activity, link targets and alert state', async () => {
  const get = vi.spyOn(api, 'get').mockImplementation(async url => {
    if (url.endsWith('/summary')) return { data: summary }
    if (url.endsWith('/activity')) return { data: { activities: [event], pagination } }
    return { data: { alerts: [alert], pagination } }
  })
  mount()
  const cards = await screen.findByRole('region', { name: 'Dashboard summary' })
  for (const [label, value] of [['Total clients', '8'], ['Total prompts', '250'], ['Unread alerts', '7'], ['New enquiries', '5']]) {
    expect(within(cards).getByText(label).nextElementSibling?.textContent).toBe(value)
  }
  for (const text of ['6 active · 2 inactive', '60 used', '4 critical', '150 available prompts · 40 unavailable', '3 clients']) {
    expect(within(cards).getByText(text)).toBeTruthy()
  }
  expect(screen.getByLabelText('Archived, 3, 27.3%')).toBeTruthy()
  expect(screen.getByLabelText('Available, 150, 60%')).toBeTruthy()
  expect(screen.getByLabelText('Closed, 2, 22.2%')).toBeTruthy()
  expect(await screen.findByText('Unknown client')).toBeTruthy()
  expect(screen.getByText('Profile updated')).toBeTruthy()
  expect((await screen.findByRole('link', { name: 'Example' })).getAttribute('href')).toBe('/admin/clients/' + alert.id)
  expect(screen.getByRole('link', { name: 'Add Client' }).getAttribute('href')).toBe('/admin/clients/new')
  expect(within(screen.getByRole('table', { name: 'Inventory alerts' })).getByText('Low')).toBeTruthy()
  expect(get).toHaveBeenCalledTimes(3)
  expect(get).toHaveBeenCalledWith('/admin/dashboard/summary', expect.objectContaining({ params: undefined }))
})

it('distinguishes loading, malformed summary, empty lists and a successful isolated retry', async () => {
  let attempts = 0
  const get = vi.spyOn(api, 'get').mockImplementation(async url => {
    if (url.endsWith('/summary')) return { data: ++attempts === 1 ? {} : summary }
    return { data: { alerts: [], activities: [], pagination } }
  })
  mount()
  expect(screen.getAllByRole('status')).toHaveLength(3)
  expect(await screen.findByText('Unable to load dashboard summary')).toBeTruthy()
  expect(await screen.findByText('No recent activity')).toBeTruthy()
  expect(await screen.findByText('No inventory alerts')).toBeTruthy()
  await userEvent.click(screen.getByText('Retry'))
  expect(await screen.findByText('Total clients')).toBeTruthy()
  expect(get).toHaveBeenCalledTimes(4)
})

it('pages alerts independently, retains missing-import semantics and reuses the cached first page', async () => {
  const get = vi.spyOn(api, 'get').mockImplementation(async (url, config) => {
    if (url.endsWith('/summary')) return { data: summary }
    if (url.endsWith('/activity')) throw new Error('offline')
    const params = config?.params
    if (!params || typeof params !== 'object' || !('page' in params)) throw new Error('Missing page')
    const page = params.page
    const next = { ...alert, businessName: 'Other', inventoryState: 'NOT_IMPORTED', severity: null, total: 0, used: 0, available: 0 }
    return { data: { alerts: [page === 1 ? alert : next], pagination: { ...pagination, page, total: 6, pages: 2 } } }
  })
  mount()
  expect(await screen.findByText('Unable to load recent activity')).toBeTruthy()
  await userEvent.click(await screen.findByLabelText('Next page'))
  expect(await screen.findByText('Other')).toBeTruthy()
  expect(within(screen.getByRole('table')).getByText('Not imported')).toBeTruthy()
  expect(get).toHaveBeenCalledWith('/admin/dashboard/inventory-alerts', expect.objectContaining({ params: { page: 2, limit: 5 } }))
  await userEvent.click(screen.getByLabelText('Previous page'))
  expect(await screen.findByText('Example')).toBeTruthy()
  expect(get).toHaveBeenCalledTimes(4)
})

it('shows an empty distribution without percentages or chart segments for zero totals', () => {
  const { container } = render(<Distribution title="Clients" entries={[['Active', 0], ['Archived', 0]]} donut />)
  expect(screen.getByText('No data available.')).toBeTruthy()
  expect(container.querySelector('circle')).toBeNull()
  expect(container.textContent).not.toContain('%')
})
