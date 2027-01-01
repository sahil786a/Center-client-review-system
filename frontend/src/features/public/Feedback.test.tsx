import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import { api } from '../../api/client'
import Feedback from './Feedback'

const id = '0a18098c-62c4-4931-866e-2850133bbfa2'
const path = '/public/clients/' + id
const profile = {
  businessName: 'Example', logoUrl: '/api/v1/assets/logos/demo.png',
  availability: 'AVAILABLE', googleReviewUrl: 'https://g.page/r/Example/review',
}
const topic = { categoryId: 'service', name: 'Service', available: true }
const prompt = { promptId: crypto.randomUUID(), language: 'english', text: 'What stood out about your visit?', usageToken: crypto.randomUUID() }

function mount(publicId = id) {
  render(<QueryClientProvider client={new QueryClient()}><MemoryRouter initialEntries={['/r/' + publicId]}>
    <Routes><Route path="/r/:publicId" element={<Feedback />} /></Routes>
  </MemoryRouter></QueryClientProvider>)
}

function mockSelection() {
  return vi.spyOn(api, 'get').mockImplementation(async url => {
    if (url === path) return { data: profile }
    if (url.endsWith('/categories')) return { data: { categories: [topic] } }
    return { data: { prompts: [prompt], googleReviewUrl: profile.googleReviewUrl } }
  })
}

function mockNavigation() {
  const assign = vi.fn()
  vi.stubGlobal('window', new Proxy(window, {
    get: (target, key) => key === 'location' ? { assign } : Reflect.get(target, key),
  }))
  return assign
}

afterEach(() => { vi.unstubAllGlobals(); cleanup(); vi.restoreAllMocks() })

it('copies the exact question without an editor, records one use and opens the stored Google URL', async () => {
  const get = mockSelection()
  const post = vi.spyOn(api, 'post').mockResolvedValue({ status: 204 })
  mount()
  const user = userEvent.setup()
  expect(await screen.findByText('Example')).toBeTruthy()
  expect(screen.getByRole('link').getAttribute('href')).toBe(profile.googleReviewUrl)
  await user.selectOptions(await screen.findByLabelText('Prompt language'), 'english')
  expect(get).toHaveBeenCalledWith(path + '/categories', { params: { language: 'english' } })
  await user.click(await screen.findByRole('button', { name: 'Service' }))
  expect(await screen.findByText(prompt.text)).toBeTruthy()
  expect(get).toHaveBeenCalledWith(path + '/prompts', { params: { category: 'service', page: 1, language: 'english' } })
  expect(screen.queryByRole('textbox')).toBeNull()
  const open = mockNavigation()
  const copy = vi.spyOn(navigator.clipboard, 'writeText')
  expect(post).not.toHaveBeenCalled()
  await user.dblClick(screen.getByText(prompt.text))
  expect(copy).toHaveBeenCalledExactlyOnceWith(prompt.text)
  expect(copy).toHaveBeenCalledBefore(post)
  expect(document.querySelector('textarea')).toBeNull()
  expect(open).toHaveBeenCalledExactlyOnceWith(profile.googleReviewUrl)
  expect(post).toHaveBeenCalledBefore(open)
  expect(post).toHaveBeenCalledExactlyOnceWith(path + '/prompts/' + prompt.promptId + '/use', { usageToken: prompt.usageToken })
  expect(screen.queryByText(prompt.text)).toBeNull()
  expect(screen.getByRole('button', { name: 'Service' })).toBeTruthy()
})

it.each([403, 409])('discards rejected tokens and fetches fresh prompts after %s', async status => {
  const get = mockSelection()
  const post = vi.spyOn(api, 'post').mockRejectedValue({ status })
  mount()
  await userEvent.click(await screen.findByRole('button', { name: 'Service' }))
  const user = userEvent.setup()
  const use = await screen.findByText(prompt.text)
  get.mockResolvedValueOnce({ data: { prompts: [], googleReviewUrl: profile.googleReviewUrl } })
  await user.click(use)
  expect(await screen.findByText(/No prompts left/)).toBeTruthy()
  expect(screen.queryByText(prompt.text)).toBeNull()
  expect(post).toHaveBeenCalledOnce()
  expect(screen.getByRole('link')).toBeTruthy()
})

it.each([404, 503])('shows an unavailable page for HTTP %s', async status => {
  const get = vi.spyOn(api, 'get').mockRejectedValue({ status })
  mount()
  expect((await screen.findByRole('alert')).textContent).toMatch(status === 503 ? /paused/ : /no longer available/)
  expect(screen.queryByRole('link')).toBeNull()
  expect(get).toHaveBeenCalledOnce()
})

it.each([true, false])('keeps direct access with missing or exhausted prompts (missing %s)', async missing => {
  vi.spyOn(api, 'get').mockResolvedValueOnce({ data: { ...profile, availability: 'DIRECT_ONLY' } })
    .mockResolvedValueOnce({ data: { categories: missing ? [] : [{ ...topic, available: false }] } })
  mount()
  await waitFor(() => expect(screen.getByText(missing ? /No feedback topics/ : /No prompts are available/)).toBeTruthy())
  expect(screen.getByRole('link').getAttribute('href')).toBe(profile.googleReviewUrl)
  expect(screen.queryByRole('textbox')).toBeNull()
})

it('rejects malformed IDs before dispatch', () => {
  const get = vi.spyOn(api, 'get')
  mount('bad-id')
  expect(screen.getByText(/QR link is invalid/)).toBeTruthy()
  expect(get).not.toHaveBeenCalled()
})

it.each([
  'https://www.google.com/search?q=shop#lrd=0x123:0x456,3,,,,',
  'https://maps.app.goo.gl/ABC?share=1#place',
  'https://google.co.in/search?q=shop',
])('preserves the public Google link %s', async googleReviewUrl => {
  vi.spyOn(api, 'get').mockResolvedValueOnce({ data: { ...profile, googleReviewUrl } })
    .mockResolvedValue({ data: { categories: [] } })
  mount()
  expect((await screen.findByRole('link', { name: /Open on Google/ })).getAttribute('href')).toBe(googleReviewUrl)
})

it('pages within a topic and clears old prompts when switching cards', async () => {
  const get = mockSelection()
  get.mockResolvedValueOnce({ data: { ...profile, availability: 'DIRECT_ONLY' } })
    .mockResolvedValueOnce({ data: { categories: [topic, { ...topic, categoryId: 'food_experience', name: 'food_experience' }] } })
    .mockResolvedValueOnce({ data: { googleReviewUrl: profile.googleReviewUrl, prompts: [prompt], hasMore: true } })
    .mockResolvedValueOnce({ data: { googleReviewUrl: profile.googleReviewUrl, prompts: [{ ...prompt, promptId: crypto.randomUUID(), text: 'What stood out?' }], hasMore: false } })
    .mockResolvedValueOnce({ data: { googleReviewUrl: profile.googleReviewUrl, prompts: [], hasMore: false } })
  mount()
  const service = await screen.findByRole('button', { name: 'Service' })
  await userEvent.click(service)
  expect(service.getAttribute('aria-pressed')).toBe('true')
  await userEvent.click(await screen.findByText('Load More'))
  expect(await screen.findByText('What stood out?')).toBeTruthy()
  expect(screen.getByText(prompt.text)).toBeTruthy()
  expect(get).toHaveBeenLastCalledWith(path + '/prompts', { params: { category: 'service', page: 2 } })
  await userEvent.click(screen.getByRole('button', { name: 'Food Experience' }))
  expect(await screen.findByText(/No prompts left/)).toBeTruthy()
  expect(screen.queryByText('What stood out?')).toBeNull()
  expect(get).toHaveBeenLastCalledWith(path + '/prompts', { params: { category: 'food_experience', page: 1 } })
  expect(screen.getByRole('link')).toBeTruthy()
})

it.each(['clipboard', 'usage'])('keeps the question and avoids navigation on %s failure', async failure => {
  mockSelection()
  const user = userEvent.setup()
  const post = vi.spyOn(api, 'post').mockRejectedValue({ status: 500 })
  if (failure === 'clipboard') vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error())
  mount()
  await user.click(await screen.findByRole('button', { name: 'Service' }))
  const card = await screen.findByText(prompt.text)
  const open = mockNavigation()
  await user.click(card)
  expect(await screen.findByText(failure === 'clipboard' ? /Clipboard unavailable/ : /could not be confirmed/)).toBeTruthy()
  expect(post).toHaveBeenCalledTimes(failure === 'clipboard' ? 0 : 1)
  expect(open).not.toHaveBeenCalled()
  expect(screen.getByText(prompt.text)).toBeTruthy()
})

it('keeps the business identity and direct link when a logo fails', async () => {
  mockSelection().mockResolvedValueOnce({ data: profile })
  mount()
  const header = (await screen.findByRole('heading', { name: profile.businessName, level: 1 })).closest('header')!
  const logo = header.querySelector('img')!
  expect(logo.getAttribute('src')).toContain(profile.logoUrl)
  fireEvent.error(logo)
  expect(header.querySelector('img')).toBeNull()
  expect(header.querySelector('svg.lucide-store')).toBeTruthy()
  expect(screen.getByRole('link').getAttribute('href')).toBe(profile.googleReviewUrl)
})

it('supports keyboard selection and keeps unavailable topics disabled', async () => {
  const get = mockSelection()
  get.mockResolvedValueOnce({ data: profile }).mockResolvedValueOnce({ data: { categories: [
    { ...topic, name: 'food_experience', categoryId: 'food_experience' },
    { ...topic, name: 'other_topic', available: false },
  ] } })
  mount()
  const user = userEvent.setup()
  const button = await screen.findByRole('button', { name: 'Food Experience' })
  expect(screen.getByRole('button', { name: /Other Topic/ }).hasAttribute('disabled')).toBe(true)
  button.focus()
  await user.keyboard('{Enter}')
  expect(button.getAttribute('aria-pressed')).toBe('true')
  expect(await screen.findByRole('button', { name: /Copy for reference/ })).toBeTruthy()
  expect(get).toHaveBeenCalledWith(path + '/prompts', { params: { category: 'food_experience', page: 1 } })
})
