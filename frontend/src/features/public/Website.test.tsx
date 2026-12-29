import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { api } from '../../api/client'
import Website from './Website'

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
  render(<QueryClientProvider client={new QueryClient()}><MemoryRouter><Website /></MemoryRouter></QueryClientProvider>)
}

async function fill() {
  await userEvent.click(screen.getByText('Enquire now'))
  await screen.findByRole('dialog')
  for (const [label, value] of [
    ['Name', ' Example Visitor '], ['Email', 'Person@Example.org'], ['Contact number', '+44 (20) 7946-0123'],
    ['Description', ' Tell me about the service. '],
  ]) fireEvent.change(screen.getByLabelText(label), { target: { value } })
}

it('navigates via the shared website header and footer without auth calls', async () => {
  const get = vi.spyOn(api, 'get')
  mount()
  const user = userEvent.setup()
  const header = within(screen.getByRole('navigation', { name: 'Website' }))
  for (const name of ['About', 'Services']) {
    await user.click(header.getByText(name))
    expect(screen.getByRole('heading', { name, level: 1 })).toBeTruthy()
  }
  await user.click(within(screen.getByRole('contentinfo')).getByText('Home'))
  expect(screen.getByText('How it works')).toBeTruthy()
  expect(get).not.toHaveBeenCalled()
})

it('validates all four required fields before sending', async () => {
  const post = vi.spyOn(api, 'post')
  mount()
  await userEvent.click(screen.getByText('Enquire now'))
  await userEvent.click(await screen.findByText('Submit enquiry'))
  expect(await screen.findAllByRole('alert')).toHaveLength(4)
  expect(post).not.toHaveBeenCalled()
})

it('sends only normalized public fields once and displays the generic acknowledgement', async () => {
  const post = vi.spyOn(api, 'post').mockResolvedValue({ status: 201, data: { received: true } })
  mount()
  await fill()
  await userEvent.dblClick(screen.getByText('Submit enquiry'))
  expect(await screen.findByText(/enquiry has been received/)).toBeTruthy()
  expect(post).toHaveBeenCalledExactlyOnceWith('/public/enquiries', {
    name: 'Example Visitor', email: 'person@example.org', contactNumber: '+442079460123',
    description: 'Tell me about the service.',
  })
})

it.each([429, 500])('handles HTTP %s without automatic resubmission', async status => {
  const post = vi.spyOn(api, 'post').mockRejectedValue({ status })
  mount()
  await fill()
  await userEvent.click(await screen.findByText('Submit enquiry'))
  expect((await screen.findByRole('alert')).textContent).toMatch(status === 429 ? /Too many/ : /could not confirm/)
  expect(post).toHaveBeenCalledOnce()
})
