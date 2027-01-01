import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import { api } from '../../api/client'
import Clients from './Clients'
import NewClient from './NewClient'
import { formSchema } from './validation'

const base = '/admin/clients'
const details = { ownerName: 'Test Owner', businessName: 'Example', googleReviewUrl: 'https://g.page/r/Test_ID/review' }
const client = {
  ...details, id: '67aa00000000000000000002', clientId: 'CL-EXAMPLE', publicId: 'example',
  publicUrl: 'https://example.org/r/example', logoUrl: null, status: 'ACTIVE', createdAt: '2026-12-01T00:00:00Z',
}
const profile = base + '/' + client.id
const preview = { valid: true, totalDrafts: 1, validRecords: 1, duplicates: 0, errorCount: 0, errors: [],
  categoryCounts: [{ categoryId: 'service', count: 1 }], previewDigest: 'preview' }

function mount(newClient = false) {
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } })
  render(<QueryClientProvider client={cache}><MemoryRouter initialEntries={[newClient ? base + '/new' : base]}>
    <Routes>
      <Route path={base} element={<Clients />} />
      <Route path={base + '/new'} element={<NewClient />} />
      <Route path={profile} element={<h1>Profile</h1>} />
    </Routes>
  </MemoryRouter></QueryClientProvider>)
}

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

it('pages on the server and resets to the first page for search and status filters', async () => {
  const get = vi.spyOn(api, 'get').mockResolvedValue({ data: {
    clients: [client], pagination: { page: 1, limit: 20, total: 21, pages: 2 },
  } })
  mount()
  expect(screen.getByRole('status')).toBeTruthy()
  expect(await screen.findByText(client.clientId)).toBeTruthy()
  expect(screen.getByText(client.ownerName)).toBeTruthy()
  const user = userEvent.setup()
  await user.click(screen.getByLabelText('Next page'))
  expect(get).toHaveBeenLastCalledWith(base, expect.objectContaining({ params: expect.objectContaining({ page: 2 }) }))
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'Ex' } })
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'Example' } })
  expect(get).toHaveBeenCalledTimes(2)
  await waitFor(() => expect(get).toHaveBeenCalledTimes(3))
  await user.selectOptions(screen.getByRole('combobox'), 'INACTIVE')
  expect(get).toHaveBeenLastCalledWith(base, expect.objectContaining({
    params: { search: 'Example', status: 'INACTIVE', page: 1, limit: 20 },
  }))
  await user.click(await screen.findByRole('link', { name: /View Profile/ }))
  expect(screen.getByText('Profile')).toBeTruthy()
})

it('retries errors, displays empty results and links archived profiles explicitly', async () => {
  const pagination = { page: 1, limit: 20, total: 0, pages: 0 }
  vi.spyOn(api, 'get').mockRejectedValueOnce(new Error())
    .mockResolvedValueOnce({ data: { clients: [], pagination } })
    .mockResolvedValue({ data: { clients: [{ ...client, status: 'ARCHIVED' }], pagination } })
  mount()
  await userEvent.click(await screen.findByText('Retry'))
  expect(await screen.findByText('No clients found')).toBeTruthy()
  await userEvent.selectOptions(screen.getByRole('combobox'), 'ARCHIVED')
  expect((await screen.findByRole('link', { name: /View Profile/ })).getAttribute('href')).toBe(profile + '?includeArchived=true')
  await userEvent.click(screen.getByText('Add Client'))
  expect(screen.getByText('New client')).toBeTruthy()
})

function fill() {
  for (const [label, value] of [['Owner name', details.ownerName], ['Business name', details.businessName], ['Google Review URL', details.googleReviewUrl]]) {
    fireEvent.change(screen.getByLabelText(label), { target: { value } })
  }
}

it('rejects invalid names, links and upload filenames before creating', async () => {
  const post = vi.spyOn(api, 'post')
  mount(true)
  fill()
  fireEvent.change(screen.getByLabelText('Owner name'), { target: { value: '<bad>' } })
  fireEvent.change(screen.getByLabelText('Google Review URL'), { target: { value: 'https://g.page.invalid/r/X/review' } })
  fireEvent.change(screen.getByLabelText('JSON inventory'), { target: { files: [new File(['{}'], 'bad.exe.json', { type: 'application/json' })] } })
  await userEvent.click(screen.getByText('Create client'))
  expect(await screen.findAllByRole('alert')).toHaveLength(3)
  expect(screen.getByText('Enter a valid HTTPS Google link.')).toBeTruthy()
  expect(screen.queryByText(/Paste your Google review/)).toBeNull()
  expect(post).not.toHaveBeenCalled()
  expect((await formSchema.safeParseAsync({ ...details, googleReviewUrl: 'https://search.google.com/local/writereview?placeid=abc' })).success).toBe(true)
})

function mockQr() {
  vi.spyOn(api, 'get').mockResolvedValue({ data: new Blob(['image'], { type: 'image/png' }) })
  Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: () => 'blob:qr' })
  Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: vi.fn() })
}

it('creates once, displays QR and resumes preview after failure before explicit confirmation', async () => {
  mockQr()
  const post = vi.spyOn(api, 'post').mockResolvedValueOnce({ data: { client } })
    .mockRejectedValueOnce({ status: 400 }).mockResolvedValueOnce({ data: preview })
    .mockResolvedValueOnce({ data: { outcome: 'SUCCEEDED', recordCount: 1, categoryCounts: preview.categoryCounts } })
  mount(true)
  fill()
  const file = new File(['{}'], 'inventory.json', { type: 'application/json' })
  await userEvent.upload(screen.getByLabelText('JSON inventory'), file)
  await userEvent.dblClick(screen.getByText('Create client'))
  expect(await screen.findByText(/Preview failed/)).toBeTruthy()
  expect(screen.getByText(/Client created/).textContent).toContain(client.clientId)
  expect(post).toHaveBeenCalledWith(base, details, expect.anything())
  expect(screen.getByText('Download PNG').getAttribute('download')).toBe('client-qr.png')
  await userEvent.click(screen.getByText('Retry failed step'))
  expect(await screen.findByText('service: 1')).toBeTruthy()
  expect(post.mock.calls.map(call => call[0])).toEqual([base, profile + '/imports/preview', profile + '/imports/preview'])
  await userEvent.click(screen.getByText('Confirm import'))
  expect(await screen.findByText('Imported 1 prompts.')).toBeTruthy()
  expect(post.mock.calls[3][0]).toBe(profile + '/imports/replace')
  expect(post.mock.calls[3][2]?.headers).toMatchObject({ 'X-Preview-Digest': 'preview', 'X-Import-Confirmation': 'REPLACE' })
  expect((post.mock.calls[3][1] as FormData).get('file')).toBe(file)
  await userEvent.click(screen.getByText('View Profile'))
  expect(screen.getByText('Profile')).toBeTruthy()
})

it('retains the client and retries only the failed logo', async () => {
  mockQr()
  const logo = new File(['image'], 'brand.png', { type: 'image/png' })
  const header = new Uint8Array(24)
  header.set([137, 80, 78, 71, 13, 10, 26, 10])
  header[19] = header[23] = 32
  Object.defineProperty(logo, 'slice', { value: () => ({ arrayBuffer: async () => header.buffer }) })
  const post = vi.spyOn(api, 'post').mockResolvedValueOnce({ data: { client } })
    .mockRejectedValueOnce({ status: 400 }).mockResolvedValueOnce({ data: { client } })
  mount(true)
  fill()
  await userEvent.upload(screen.getByLabelText('PNG logo'), logo)
  await userEvent.click(screen.getByText('Create client'))
  await userEvent.click(await screen.findByText('Retry failed step'))
  expect(await screen.findByText('Logo uploaded')).toBeTruthy()
  expect(post.mock.calls.map(call => call[0])).toEqual([base, profile + '/logo', profile + '/logo'])
  expect(post.mock.calls[1][2]?.headers).toEqual(post.mock.calls[2][2]?.headers)
})

it('blocks invalid previews and requires a fresh confirmation after a stale replacement', async () => {
  mockQr()
  const post = vi.spyOn(api, 'post').mockResolvedValueOnce({ data: { client } })
    .mockResolvedValueOnce({ data: { ...preview, valid: false, previewDigest: null, duplicates: 1, errorCount: 1,
      errors: [{ path: 'drafts.1', code: 'DUPLICATE' }] } })
    .mockResolvedValueOnce({ data: preview })
    .mockRejectedValueOnce({ status: 409 })
    .mockResolvedValueOnce({ data: { ...preview, previewDigest: 'new-preview' } })
  mount(true)
  fill()
  const upload = (name: string) => userEvent.upload(screen.getByLabelText('JSON inventory'),
    new File(['{}'], name, { type: 'application/json' }))
  await upload('invalid.json')
  await userEvent.click(screen.getByText('Create client'))
  expect(await screen.findByText('drafts.1 DUPLICATE')).toBeTruthy()
  expect(screen.queryByText('Confirm import')).toBeNull()
  await upload('updated.json')
  await userEvent.click(screen.getByText('Process files'))
  await userEvent.click(await screen.findByText('Confirm import'))
  expect(await screen.findByText(/Import could not be confirmed/)).toBeTruthy()
  expect(screen.queryByText('Confirm import')).toBeNull()
  await userEvent.click(screen.getByText('Process files'))
  expect(await screen.findByText('Confirm import')).toBeTruthy()
  expect(post.mock.calls.filter(([url]) => url === base)).toHaveLength(1)
  expect(post.mock.calls.filter(([url]) => url.endsWith('/replace'))).toHaveLength(1)
})

const validLinks = [
  'https://g.page/r/Example_ID/review', 'https://search.google.com/local/writereview?placeid=abc',
  'https://search.google.com/local/writereview', 'https://google.com/search?q=shop',
  'https://www.google.com/search?q=shop&biw=1440#lrd=0x123:0x456,3,,,,',
  'https://google.co.in/search?q=tea', 'https://www.google.co.in/maps/place/A%20B',
  'https://maps.google.com/?cid=123', 'https://maps.app.goo.gl/AbC?x=%2F%3D#xy',
  'https://goo.gl/maps/AbC', 'https://share.google/Ab_C', 'https://business.google.com/profile',
  'https://www.google.com/maps/place/shop/data=' + 'a'.repeat(1980),
]
const invalidLinks = [
  'https://goo.gl/abc', 'https://goo.gl/mapsfake/abc', 'https://google.com.evil.test/',
  'https://evilgoogle.com/', 'https://user@google.com/', 'https://google.com:444/',
  'http://g.page/shop', 'javascript:alert(1)', 'https://', 'https://google.com/maps/%ZZ',
  'https://google.com/url?q=x', 'https://www.google.co.in/%75rl?url=x',
  'https://www.google.com/local_url?q=x', 'https://google.com/imgres?imgurl=x',
  'https://maps.google.com/redirect?url=x', 'https://google.com/pagead/aclk?x=y',
  'https://www.google.com/maps/' + 'a'.repeat(2048),
]

it('checks Google hosts and preserves opaque links in both forms', () => {
  const field = formSchema.shape.googleReviewUrl
  for (const url of validLinks) expect(field.parse(' ' + url + ' ')).toBe(url)
  for (const url of invalidLinks) expect(field.safeParse(url).success).toBe(false)
})

it('validates dropped inventory, allows replacement and clears the selection without submitting', async () => {
  const post = vi.spyOn(api, 'post')
  mount(true)
  const input = screen.getByLabelText('JSON inventory')
  const drop = (name: string) => fireEvent.drop(input, {
    dataTransfer: { files: [new File(['{}'], name, { type: 'application/json' })] },
  })
  drop('bad.exe.json')
  expect(await screen.findByText('Use a simple JSON filename.')).toBeTruthy()
  drop('inventory.json')
  expect(await screen.findByText('File checks passed')).toBeTruthy()
  expect(screen.getByText('inventory.json')).toBeTruthy()
  await userEvent.click(screen.getByLabelText('Clear selected JSON inventory'))
  expect(screen.queryByText('inventory.json')).toBeNull()
  expect(post).not.toHaveBeenCalled()
})
