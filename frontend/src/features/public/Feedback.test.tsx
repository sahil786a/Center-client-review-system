import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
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
const prompt = { promptId: crypto.randomUUID(), language: 'english', text: 'Describe your visit.', usageToken: crypto.randomUUID() }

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

afterEach(() => { cleanup(); vi.restoreAllMocks() })

it('uses the selected language and topic, keeps writing local and records only explicit use once', async () => {
  const get = mockSelection()
  const post = vi.spyOn(api, 'post').mockResolvedValue({ status: 204 })
  mount()
  const user = userEvent.setup()
  expect(await screen.findByText('Example')).toBeTruthy()
  expect(screen.getByRole('link').getAttribute('href')).toBe(profile.googleReviewUrl)
  await user.selectOptions(await screen.findByLabelText('Prompt language'), 'english')
  expect(get).toHaveBeenCalledWith(path + '/categories', { params: { language: 'english' } })
  await user.selectOptions(await screen.findByLabelText('Topic'), 'service')
  expect(await screen.findByText(prompt.text)).toBeTruthy()
  expect(get).toHaveBeenCalledWith(path + '/prompts', { params: { category: 'service', language: 'english' } })
  await user.type(screen.getByRole('textbox'), 'My draft')
  expect(post).not.toHaveBeenCalled()
  await user.dblClick(screen.getByText('Use this prompt'))
  expect(post).toHaveBeenCalledExactlyOnceWith(path + '/prompts/' + prompt.promptId + '/use', { usageToken: prompt.usageToken })
  expect((screen.getByRole('textbox') as HTMLTextAreaElement).value).toBe('My draft')
  expect(screen.queryByText('Use this prompt')).toBeNull()
})

it.each([403, 409])('discards rejected tokens and fetches fresh prompts after %s', async status => {
  const get = mockSelection()
  const post = vi.spyOn(api, 'post').mockRejectedValue({ status })
  mount()
  await userEvent.selectOptions(await screen.findByLabelText('Topic'), 'service')
  const use = await screen.findByText('Use this prompt')
  get.mockResolvedValueOnce({ data: { prompts: [], googleReviewUrl: profile.googleReviewUrl } })
  await userEvent.click(use)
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
  expect(screen.getByRole('textbox')).toBeTruthy()
})

it('rejects malformed IDs before dispatch', () => {
  const get = vi.spyOn(api, 'get')
  mount('bad-id')
  expect(screen.getByText(/QR link is invalid/)).toBeTruthy()
  expect(get).not.toHaveBeenCalled()
})
