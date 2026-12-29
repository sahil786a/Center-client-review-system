import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { api } from '../../api/client'
import Enquiries from './Enquiries'
import { base } from './queries'

const record = {
  id: 'item', name: 'Example', email: 'example@example.org', contactNumber: '+12025550123',
  createdAt: '2026-12-29', updatedAt: '2026-12-29', contactedAt: null, closedAt: null,
  description: 'Tell me more', adminNotes: '', status: 'NEW',
}
const original = Object.getOwnPropertyDescriptors(HTMLDialogElement.prototype)
beforeEach(() => {
  Object.defineProperties(HTMLDialogElement.prototype, {
    showModal: { configurable: true, value(this: HTMLDialogElement) { this.open = true } },
    close: { configurable: true, value(this: HTMLDialogElement) { this.open = false } },
  })
})
afterEach(() => {
  cleanup()
  for (const key of ['showModal', 'close'] as const) {
    Reflect.deleteProperty(HTMLDialogElement.prototype, key)
    if (original[key]) Object.defineProperty(HTMLDialogElement.prototype, key, original[key])
  }
  vi.restoreAllMocks()
})

function mount() {
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } })
  const get = vi.spyOn(api, 'get').mockImplementation(async url => {
    if (url === base + '/summary') return { data: { total: 21, new: 21, contacted: 0, closed: 0 } }
    if (url === base + '/item') return { data: { enquiry: record } }
    return { data: { pagination: { page: 1, pages: 2, limit: 20, total: 21 }, enquiries: [record] } }
  })
  render(<QueryClientProvider client={cache}><Enquiries /></QueryClientProvider>)
  return { get, cache }
}

it('debounces list search and resets pagination for status filters', async () => {
  const { get } = mount()
  await userEvent.click(await screen.findByLabelText('Next page'))
  expect(get).toHaveBeenLastCalledWith(base, expect.objectContaining({ params: expect.objectContaining({ page: 2 }) }))
  const search = screen.getByRole('searchbox')
  fireEvent.change(search, { target: { value: 'Exam' } })
  fireEvent.change(search, { target: { value: 'Example' } })
  expect(get).toHaveBeenCalledTimes(3)
  await waitFor(() => expect(get).toHaveBeenCalledTimes(4))
  await userEvent.selectOptions(screen.getByLabelText('Enquiry status'), 'NEW')
  expect(get).toHaveBeenLastCalledWith(base, expect.objectContaining({
    params: { search: 'Example', status: 'NEW', page: 1, limit: 20 },
  }))
})

it('loads private details on demand and limits transitions through closure', async () => {
  const { cache } = mount()
  const invalidation = vi.spyOn(cache, 'invalidateQueries')
  const patch = vi.spyOn(api, 'patch')
    .mockResolvedValueOnce({ data: { enquiry: { ...record, status: 'CONTACTED' } } })
    .mockResolvedValueOnce({ data: { enquiry: { ...record, status: 'CLOSED' } } })
  expect(screen.queryByText(record.description)).toBeNull()
  await userEvent.click(await screen.findByText('View'))
  expect(await screen.findByText(record.description)).toBeTruthy()
  await userEvent.click(screen.getByText('Mark contacted'))
  expect(patch).toHaveBeenCalledWith(base + '/item/status', { status: 'CONTACTED' })
  expect(await screen.findByText('CONTACTED')).toBeTruthy()
  expect(screen.queryByText('Mark contacted')).toBeNull()
  await userEvent.click(screen.getByText('Close enquiry'))
  expect(await screen.findByText('CLOSED')).toBeTruthy()
  expect(screen.queryByText('Close enquiry')).toBeNull()
  expect(invalidation).toHaveBeenCalledWith({ queryKey: ['dashboard', 'summary'] })
})

it('saves only trimmed notes, rejects unsafe text and allows direct closure', async () => {
  mount()
  const patch = vi.spyOn(api, 'patch')
    .mockResolvedValueOnce({ data: { enquiry: { ...record, adminNotes: 'Call' } } })
    .mockResolvedValueOnce({ data: { enquiry: { ...record, status: 'CLOSED' } } })
  await userEvent.click(await screen.findByText('View'))
  const field = await screen.findByLabelText('Private admin notes')
  fireEvent.change(field, { target: { value: '<invalid>' } })
  await userEvent.click(screen.getByText('Save notes'))
  expect(patch).not.toHaveBeenCalled()
  fireEvent.change(field, { target: { value: ' Call ' } })
  await userEvent.click(screen.getByText('Save notes'))
  expect(patch).toHaveBeenCalledWith(base + '/item/notes', { adminNotes: 'Call' })
  await userEvent.click(screen.getByText('Close enquiry'))
  expect(patch).toHaveBeenLastCalledWith(base + '/item/status', { status: 'CLOSED' })
})
