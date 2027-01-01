import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { api } from '../../api/client'
import ClientProfile from './ClientProfile'

vi.mock('./ClientQr', () => ({ ClientQr: () => <div>QR preview</div> }))

const id = '67aa00000000000000000002'
const path = '/admin/clients/' + id
const batchId = '67aa00000000000000000003'
const now = '2026-12-28T09:00:00.000Z'
const totals = { total: 120, used: 20, available: 100, state: 'LOW' }
const inventory = { ...totals, batchId, epoch: 3, categories: [
  { ...totals, categoryId: 'food and service', name: 'Service', enabled: true },
] }
const client = {
  id, clientId: 'CL-EXAMPLE', publicId: 'example', publicUrl: 'https://example.org/r/example',
  businessName: 'Example', ownerName: 'Owner', slug: 'example', status: 'ACTIVE',
  googleReviewUrl: 'https://g.page/r/Test_ID/review', logoUrl: '/api/v1/assets/logos/test.png',
  createdAt: now, updatedAt: now, deletedAt: null, inventory,
  inventoryState: 'LOW', inventoryWarning: { type: 'INVENTORY_LOW', severity: 'WARNING', message: '100 available', availableCount: 100 },
  importSummary: { total: 1, successful: 1, latestAttemptAt: now, latestSuccessAt: now }, latestActivity: null,
}
const pagination = { page: 1, limit: 5, total: 6, pages: 2 }
const preview = { valid: true, totalDrafts: 1, validRecords: 1, categoryCounts: [{ categoryId: 'service', count: 1 }],
  duplicates: 0, errorCount: 0, errors: [], previewDigest: 'digest' }

function mount(overrides: Record<string, unknown> = {}, fail = false) {
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } })
  const get = vi.spyOn(api, 'get').mockImplementation(async url => {
    if (url === path) return { data: { client: { ...client, ...overrides } } }
    if (url.endsWith('/inventory')) return { data: { ...inventory, total: 10, used: 2, available: 8 } }
    if (url.endsWith('/activity')) return { data: { pagination, activities: [
      { id: 'event', action: 'PROFILE_UPDATED', actorType: 'ADMIN', createdAt: now },
    ] } }
    return { data: { pagination, imports: [
      { batchId, outcome: 'SUCCEEDED', recordCount: 120, categoryCounts: [], createdAt: now, completedAt: now },
    ] } }
  })
  if (fail) get.mockRejectedValueOnce(new Error('offline'))
  render(<QueryClientProvider client={cache}><MemoryRouter initialEntries={[path]}>
    <Routes><Route path="/admin/clients" element={<h1>All clients</h1>} /><Route path="/admin/clients/:id" element={<ClientProfile />} /></Routes>
  </MemoryRouter></QueryClientProvider>)
  return { get, cache }
}

const originalDialog = Object.getOwnPropertyDescriptors(HTMLDialogElement.prototype)
beforeEach(() => {
  Object.defineProperties(HTMLDialogElement.prototype, {
    showModal: { configurable: true, value(this: HTMLDialogElement) { this.open = true } },
    close: { configurable: true, value(this: HTMLDialogElement) { this.open = false } },
  })
})
afterEach(() => {
  for (const method of ['showModal', 'close'] as const) {
    Reflect.deleteProperty(HTMLDialogElement.prototype, method)
    if (originalDialog[method]) Object.defineProperty(HTMLDialogElement.prototype, method, originalDialog[method])
  }
  cleanup()
  vi.restoreAllMocks()
})

it('recovers from a failed read and pages histories independently', async () => {
  const { get } = mount({}, true)
  await userEvent.click(await screen.findByText('Retry'))
  expect(await screen.findByText('Profile updated')).toBeTruthy()
  expect(await screen.findByText('SUCCEEDED')).toBeTruthy()
  const buttons = screen.getAllByLabelText('Next page')
  await userEvent.click(buttons[0])
  expect(get).toHaveBeenCalledWith(path + '/activity', expect.objectContaining({ params: { page: 2, limit: 5 } }))
  await userEvent.click(buttons[1])
  expect(get).toHaveBeenCalledWith(path + '/imports', expect.objectContaining({ params: { page: 2, limit: 5 } }))
})

it('limits edits to profile fields and invalidates dependent data', async () => {
  const patch = vi.spyOn(api, 'patch').mockResolvedValue({})
  const { cache } = mount()
  const invalidate = vi.spyOn(cache, 'invalidateQueries')
  await userEvent.click(await screen.findByRole('button', { name: 'Edit profile' }))
  fireEvent.change(screen.getByLabelText('Business name'), { target: { value: 'Updated' } })
  await userEvent.click(screen.getByText('Save changes'))
  await waitFor(() => expect(patch).toHaveBeenCalledWith(path, {
    ownerName: 'Owner', businessName: 'Updated', googleReviewUrl: client.googleReviewUrl,
  }, expect.objectContaining({ headers: { 'Idempotency-Key': expect.any(String) } })))
  for (const key of ['clients', 'dashboard', 'notifications']) {
    expect(invalidate).toHaveBeenCalledWith({ queryKey: [key] })
  }
})

it('requires confirmation for removal and archival', async () => {
  const remove = vi.spyOn(api, 'delete').mockResolvedValue({})
  mount()
  await userEvent.click(await screen.findByText('Remove logo'))
  expect(remove).not.toHaveBeenCalled()
  await userEvent.click(screen.getByText('Confirm removal'))
  await waitFor(() => expect(remove).toHaveBeenCalledWith(path + '/logo', expect.anything()))
  await userEvent.click(screen.getByText('Archive'))
  await userEvent.click(screen.getByText('Cancel'))
  expect(remove).toHaveBeenCalledTimes(1)
  await userEvent.click(screen.getByText('Archive'))
  await userEvent.click(screen.getByText('Confirm archive'))
  expect(remove).toHaveBeenCalledWith(path, expect.anything())
})

it('keeps archived history visible while withholding mutation, asset and QR controls', async () => {
  const { get } = mount({ status: 'ARCHIVED', deletedAt: now, inventoryState: 'SUPPRESSED', inventoryWarning: null })
  expect(await screen.findByText(/Read only/)).toBeTruthy()
  expect(await screen.findByText('Profile updated')).toBeTruthy()
  expect(get).toHaveBeenCalledWith(path, expect.objectContaining({ params: { includeArchived: true } }))
  expect(screen.queryByText('QR preview')).toBeNull()
  expect(screen.queryByRole('img')).toBeNull()
  expect(screen.queryByText('Edit profile')).toBeNull()
  expect(screen.queryByText('Activate')).toBeNull()
  expect(screen.queryByText('Reset inventory')).toBeNull()
  expect(screen.queryByRole('switch')).toBeNull()
  expect(screen.queryByLabelText('JSON inventory')).toBeNull()
})

it('suppresses inactive warnings and can reactivate', async () => {
  const patch = vi.spyOn(api, 'patch').mockResolvedValue({})
  mount({ status: 'INACTIVE', inventoryState: 'SUPPRESSED', inventoryWarning: null })
  await userEvent.click(await screen.findByText('Activate'))
  expect(screen.queryByText('Exhausted')).toBeNull()
  expect(patch).toHaveBeenCalledWith(path + '/status', { status: 'ACTIVE' }, expect.anything())
})

it('distinguishes no import from exhausted stock', async () => {
  mount({ inventory: { ...inventory, batchId: null, categories: [], available: 0, state: 'EXHAUSTED' },
    inventoryState: 'NOT_IMPORTED', inventoryWarning: null })
  expect(await screen.findByText('No inventory imported')).toBeTruthy()
  expect(screen.queryByText('Exhausted')).toBeNull()
  expect(screen.queryByText('Reset inventory')).toBeNull()
})

it('shows an exhausted alert only for imported available count zero', async () => {
  mount({ inventory: { ...inventory, available: 0, state: 'EXHAUSTED' }, inventoryState: 'EXHAUSTED',
    inventoryWarning: { type: 'INVENTORY_EXHAUSTED', severity: 'CRITICAL', message: 'No prompts left', availableCount: 0 } })
  expect(await screen.findByText('Exhausted')).toBeTruthy()
})

it('scopes category changes and confirms whole-batch reset despite filters', async () => {
  const patch = vi.spyOn(api, 'patch').mockResolvedValue({})
  const post = vi.spyOn(api, 'post').mockResolvedValue({})
  const { get } = mount()
  expect(await screen.findByText('Low inventory')).toBeTruthy()
  await userEvent.click(screen.getByRole('switch'))
  expect(patch).toHaveBeenCalledWith(path + '/categories/food%20and%20service', { batchId, enabled: false }, expect.anything())
  await userEvent.click(screen.getByLabelText('Rename Service'))
  fireEvent.change(screen.getByLabelText('Display name'), { target: { value: 'Food' } })
  await userEvent.click(screen.getByText('Save name'))
  expect(patch).toHaveBeenCalledWith(path + '/categories/food%20and%20service', { batchId, name: 'Food' }, expect.anything())
  await userEvent.selectOptions(screen.getByLabelText('Language'), 'hindi')
  await userEvent.selectOptions(screen.getByLabelText('Category'), 'food and service')
  expect(await screen.findByText('10 total · 2 used · 8 available')).toBeTruthy()
  expect(get).toHaveBeenCalledWith(path + '/inventory', expect.objectContaining({ params: { language: 'hindi', category: 'food and service' } }))
  await userEvent.click(screen.getByText('Reset inventory'))
  expect(post).not.toHaveBeenCalled()
  await userEvent.click(within(screen.getByRole('dialog')).getByText('Confirm reset'))
  expect(post).toHaveBeenCalledWith(path + '/inventory/reset', { batchId, epoch: 3, confirm: 'RESET' }, expect.anything())
})

it('blocks invalid inventory and discards stale confirmation before retry', async () => {
  const post = vi.spyOn(api, 'post')
    .mockResolvedValueOnce({ data: { ...preview, valid: false, previewDigest: null, errorCount: 1, errors: [{ path: 'drafts.0', code: 'INVALID' }] } })
    .mockResolvedValueOnce({ data: preview })
    .mockRejectedValueOnce({ status: 409 })
  mount()
  const field = await screen.findByLabelText('JSON inventory')
  await userEvent.upload(field, new File(['{}'], 'one.json', { type: 'application/json' }))
  await userEvent.click(screen.getByText('Preview inventory'))
  expect(await screen.findByText('drafts.0 INVALID')).toBeTruthy()
  expect(screen.queryByText('Confirm replacement')).toBeNull()
  const file = new File(['{}'], 'two.json', { type: 'application/json' })
  await userEvent.upload(field, file)
  await userEvent.click(screen.getByText('Preview inventory'))
  expect(post).toHaveBeenCalledTimes(2)
  await userEvent.click(await screen.findByText('Confirm replacement'))
  expect(await screen.findByText(/The data changed/)).toBeTruthy()
  expect(screen.queryByText('Confirm replacement')).toBeNull()
  expect(post).toHaveBeenCalledTimes(3)
  expect(post.mock.calls[2][0]).toBe(path + '/imports/replace')
  expect(post.mock.calls[2][2]?.headers).toMatchObject({ 'X-Import-Confirmation': 'REPLACE', 'X-Preview-Digest': 'digest' })
  expect((post.mock.calls[2][1] as FormData).get('file')).toBe(file)
})

it('restores an archive only on confirmation and refetches inactive controls', async () => {
  const state = { status: 'ARCHIVED', deletedAt: now as string | null, inventoryState: 'SUPPRESSED', inventoryWarning: null }
  const post = vi.spyOn(api, 'post').mockImplementation(async () => {
    state.status = 'INACTIVE'
    state.deletedAt = null
    return { data: {} }
  })
  mount(state)
  await userEvent.click(await screen.findByText('Restore Client'))
  expect(post).not.toHaveBeenCalled()
  await userEvent.click(within(screen.getByRole('dialog')).getByText('Restore Client'))
  expect(await screen.findByText('Activate')).toBeTruthy()
  expect(post).toHaveBeenCalledWith(path + '/restore', {}, expect.anything())
})

it('requires exact client ID and waits for confirmed deletion before navigating', async () => {
  let done!: () => void
  const remove = vi.spyOn(api, 'delete').mockImplementation(() => new Promise(resolve => {
    done = () => resolve({ data: undefined })
  }))
  const { cache } = mount({ status: 'ARCHIVED', deletedAt: now, inventoryState: 'SUPPRESSED', inventoryWarning: null })
  await userEvent.click(await screen.findByText('Permanently Delete Client'))
  const dialog = within(screen.getByRole('dialog'))
  const confirm = dialog.getByText('Permanently Delete Client') as HTMLButtonElement
  const input = dialog.getByLabelText('Client ID')
  for (const value of ['', 'CL-EXAMPLE ', 'cl-example']) {
    fireEvent.change(input, { target: { value } })
    expect(confirm.disabled).toBe(true)
  }
  fireEvent.change(input, { target: { value: client.clientId } })
  await userEvent.dblClick(confirm)
  expect(remove).toHaveBeenCalledTimes(1)
  expect(remove).toHaveBeenCalledWith(path + '/permanent', expect.objectContaining({ data: { clientId: client.clientId } }))
  expect(screen.queryByText('All clients')).toBeNull()
  done()
  expect(await screen.findByText('All clients')).toBeTruthy()
  expect(cache.getQueryData(['clients', id, 'profile'])).toBeUndefined()
})
